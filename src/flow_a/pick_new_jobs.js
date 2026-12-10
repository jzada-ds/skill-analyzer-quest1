// From every list: student and intern roles in Israel that were never seen before
// (unique_key, the same key /tailor uses), newest first, at most max_new. Also the boards
// learned from job links (a site's job that points to a company's own board).
// A job whose listed place is too far from home (the south) is skipped before it costs anything.
// With Gmail on (settings.gmail): the jobs in my alert emails join through the same dedupe.
const settings = $('Settings').first().json;
const asked = $('Plan lists').all().map((i) => i.json);

const known = new Set();
for (const page of $('Get known postings').all()) {
  for (const r of page.json.records || []) if (r.fields.unique_key) known.add(r.fields.unique_key);
}
const haveBoard = new Set();
for (const r of $('Get companies').first().json.records || []) {
  haveBoard.add(`${r.fields.job_board}|${String(r.fields.board_slug || '').toLowerCase()}`);
}

const seen = new Set();
const fresh = [];
const learned = new Map();
const scanned = { lists: asked.length, failed: [], jobs: 0, student_jobs: 0, already_seen: 0, too_far: 0 };
$('Fetch lists').all().forEach((item, n) => {
  const list = asked[n];
  const read = list.kind === 'board' ? readBoard(list.board, item.json, list.slug) : readSite(list.site_type, item.json, list.url);
  if (!read.ok) { scanned.failed.push(`${list.name}: ${read.problem}`); return; }
  scanned.jobs += read.jobs.length;
  for (const job of read.jobs) {
    // A site's job in Israel that points to a company's own board teaches us that board
    if (list.kind === 'site' && job.israel === true) {
      const b = boardFromUrl(job.url);
      if (b && !haveBoard.has(`${b.board}|${b.slug.toLowerCase()}`)) learned.set(`${b.board}|${b.slug.toLowerCase()}`, { ...b, name: job.company || b.slug });
    }
    if (!job.student || job.israel === false) continue;
    if (list.kind === 'board' && job.israel !== true) continue;
    scanned.student_jobs += 1;
    if (job.location && locationFit(job.location, 'Unknown').relevant === false) { scanned.too_far += 1; continue; }
    let plan;
    try { plan = planInput(job.url); } catch (e) { continue; }
    if (plan.kind !== 'link') continue;
    if (known.has(plan.unique_key) || seen.has(plan.unique_key)) { scanned.already_seen += known.has(plan.unique_key) ? 1 : 0; continue; }
    seen.add(plan.unique_key);
    fresh.push({ plan, title: job.title, company: job.company || (list.kind === 'board' ? list.name : ''), found_on: list.kind === 'board' ? list.board : list.name,
      source: list.kind === 'board' ? list.board : 'Job site', updated: job.updated || '', location: job.location || '' });
  }
});

// Job alert emails. 'Read alerts' gives one item per hidden link (or one 'none' item);
// when there were hidden links, this node's input is the answer to each, in the same order.
if (settings.gmail) {
  const alertItems = $('Read alerts').all().map((i) => i.json);
  const alerts = alertItems[0]?.alerts || { messages: 0, jobs: [] };
  const answers = alertItems[0]?.none ? [] : $input.all().map((it, n) => ({ ...alertItems[n], location: it.json.headers?.location || '' }));
  const alertJobs = [...alerts.jobs, ...jobsFromRedirects(answers)];
  Object.assign(scanned, { alert_emails: alerts.messages, alert_jobs: 0, alert_not_student: 0,
    hidden_links: answers.length, hidden_resolved: answers.filter((a) => a.location).length });
  if (alerts.error) scanned.failed.push(`Gmail: ${alerts.error}`);
  for (const a of alertJobs) {
    // My alerts are for students, but they add "similar jobs": a title that is clearly not a
    // student role is skipped. A job with no title in the email (AllJobs) is checked by the title on its
    // page, which is free to read (Clean postings).
    if (a.title && !STUDENT.test(a.title)) { scanned.alert_not_student += 1; continue; }
    if (known.has(a.plan.unique_key) || seen.has(a.plan.unique_key)) { scanned.already_seen += known.has(a.plan.unique_key) ? 1 : 0; continue; }
    seen.add(a.plan.unique_key);
    scanned.alert_jobs += 1;
    // AllJobs puts my user id and a key in the email's links: the job's public address is saved instead
    const plan = a.plan.source === 'alljobs' ? { ...a.plan, page_url: a.plan.fetch_url } : a.plan;
    fresh.push({ plan, title: a.title, company: '', found_on: `${a.site} alert`, source: 'Gmail', updated: a.date || '', check_title: !a.title });
  }
}

fresh.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
// Known student roles first. Jobs with no title yet come after them and do not use their places:
// Clean postings keeps the student roles among them, at most max_new in all.
const take = [...fresh.filter((j) => !j.check_title).slice(0, Number(settings.max_new) || 15),
  ...fresh.filter((j) => j.check_title).slice(0, Number(settings.max_check) || 60)];
const summary = { ...scanned, new_found: fresh.length, taken: take.length, learned: [...learned.values()] };
if (!take.length) return [{ json: { none: true, summary } }];
return take.map((j, i) => ({ json: { ...j, ...(i === 0 ? { summary } : {}) } }));
