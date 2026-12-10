// /add: a company with a job board that answers becomes a Target Companies row (07 reads its board
// twice a week); a page without one becomes a Job Sites row (read as a page of job links). Nothing
// is written when the company or the page is already there (a row set inactive is set active again).
// readBoard, readSite (flow_a/boards.js) and htmlToText (tailor/posting_tools.js) are added before this code.
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const lists = $('Read list').all().map((i) => i.json);
const asked = $('Find board').all().map((i) => i.json);
const companies = $('Get companies').all().flatMap((i) => i.json.records || []);
const sites = $('Get sites').all().flatMap((i) => i.json.records || []);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const today = $now.toFormat('yyyy-MM-dd');
const table = (name) => `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent(name)}`;
const counts = (jobs) => {
  const israel = jobs.filter((j) => j.israel !== false);
  return `${jobs.length} open job(s), ${israel.length} in Israel, ${israel.filter((j) => j.student).length} student/intern now`;
};

// The board to use: the one found in the link or on the page, else the first name guess with jobs in Israel
let found = null;
let read = null;
asked.forEach((a, n) => {
  if (found || !a.board) return;
  const r = readBoard(a.board, lists[n], a.slug);
  // A name guess counts only with jobs in Israel: the same name on a board is often another company
  if (!a.guessed || (r.ok && r.jobs.some((j) => j.israel))) { found = a; read = r; }
});
const page = asked[asked.length - 1];

let write = null;
let reply;
if (found) {
  const same = companies.find((r) => r.fields.job_board === found.board
    && String(r.fields.board_slug || '').toLowerCase() === found.slug.toLowerCase());
  const where = `${found.board} (<code>${esc(found.slug)}</code>)`;
  const first = read.ok ? read.jobs.find((j) => j.israel) || read.jobs[0] : null;
  const sample = first ? `\nFor example: ${esc(first.title)}${first.location ? ` (${esc(first.location)})` : ''}` : '';
  const check = found.guessed ? '\nFound by the company\'s name, not by a link: check it is the right company.' : '';
  if (!read.ok) {
    reply = `Found ${where} for ${esc(found.name)}, but its job list did not answer (${esc(read.problem)}). Nothing was saved.`;
  } else if (same && same.fields.active) {
    reply = `<b>${esc(same.fields.company_name)}</b> is already in Target Companies (${where}). ${counts(read.jobs)}.`;
  } else if (same) {
    write = { url: `${table('Target Companies')}/${same.id}`, method: 'PATCH',
      body: { fields: { active: true, last_checked: today }, typecast: true } };
    reply = `<b>${esc(same.fields.company_name)}</b> was in Target Companies but inactive: set active again. ${where}: ${counts(read.jobs)}.`;
  } else {
    write = { url: table('Target Companies'), method: 'POST', body: { records: [{ fields: {
      company_name: found.name, job_board: found.board, board_slug: found.slug, active: true, added_by: 'Me',
      reason: `Added with /add: ${found.link}`, last_checked: today, user: [user.record_id],
    } }], typecast: true } };
    reply = `Added <b>${esc(found.name)}</b> to Target Companies: ${where}, ${counts(read.jobs)}.${sample}${check}\n`
      + 'Its student and intern roles are collected from the next run of 07 (Sunday and Wednesday 12:00).';
  }
} else if (page.page_status >= 400 || page.page_status === 0) {
  reply = `The page did not open (status ${page.page_status || 'none'}) and no job board was found by the company's name. Nothing was saved.`;
} else {
  const r = readSite('Page', lists[lists.length - 1], page.link);
  const same = sites.find((s) => String(s.fields.search_urls || '').split('\n').some((u) => u.trim() === page.link));
  if (same && same.fields.active) {
    reply = `This page is already in Job Sites (<b>${esc(same.fields.site_name)}</b>).`;
  } else if (same) {
    write = { url: `${table('Job Sites')}/${same.id}`, method: 'PATCH', body: { fields: { active: true, last_checked: today }, typecast: true } };
    reply = `This page was in Job Sites but inactive: set active again (<b>${esc(same.fields.site_name)}</b>).`;
  } else if (!r.ok || !r.jobs.length) {
    // A job site or careers page with no job links in its HTML (drawn by JavaScript): 07 could
    // never read it, so it is not saved
    reply = `No job board (Greenhouse, Lever, SmartRecruiters, Comeet) and no job links found on <b>${esc(page.name)}</b>: `
      + 'the page probably draws its jobs with JavaScript, so 07 cannot read it. Nothing was saved.\n'
      + 'For a company, send /add with a link to one of its jobs. For a job site, its email alerts can come in through the job-alerts label.';
  } else {
    // A job site (or a careers page without a known board): read as a page of job links
    write = { url: table('Job Sites'), method: 'POST', body: { records: [{ fields: {
      site_name: page.name, site_type: 'Page', search_urls: page.link, active: true, added_by: 'Me',
      notes: 'Added with /add: read as a page of job links', last_checked: today,
    } }], typecast: true } };
    const now = r.jobs.filter((j) => j.student).length;
    reply = `Added <b>${esc(page.name)}</b> to Job Sites: ${r.jobs.length} job link(s) on the page, ${now} student/intern now.\n`
      + 'Its student and intern roles are collected from the next run of 07 (Sunday and Wednesday 12:00).';
  }
}
return [{ json: { reply, ...(write || {}) } }];
