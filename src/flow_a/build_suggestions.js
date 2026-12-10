// The Telegram message: the best new student postings with score, range and a /tailor
// command that tailors the saved posting (its requirements are reused, so the score matches).
// Only roles in my fields and not too far from home, ordered by priority = score x distance factor.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const settings = $('Settings').first().json;
const first = $('Pick new jobs').first().json;
const summary = first.summary || {};
const lines = [];
// Gmail job alerts, when they are read
const alertLine = summary.alert_emails === undefined ? '' : `Gmail: ${summary.alert_emails} alert email(s), ${summary.alert_jobs} new job link(s)`
  + `${summary.alert_not_student ? `, ${summary.alert_not_student} not student titles` : ''}`
  + `${summary.hidden_links ? `, ${summary.hidden_resolved}/${summary.hidden_links} hidden links opened` : ''}.`;
const learnedLine = summary.learned?.length ? `Learned ${summary.learned.length} new board(s) from job links: ${summary.learned.map((b) => esc(b.name)).join(', ')}.` : '';
if (first.none) {
  lines.push(`<b>No new student postings</b> (${summary.lists} lists checked, ${summary.student_jobs} student roles, all seen before${summary.too_far ? ` or too far (${summary.too_far})` : ''}).`);
  if (alertLine) lines.push(alertLine);
  if (learnedLine) lines.push(learnedLine);
  if (summary.failed?.length) lines.push(`Could not read: ${summary.failed.map(esc).join('; ')}`);
  return [{ json: { text: lines.join('\n') } }];
}
// When nothing could be read, nothing was scored or saved
const scored = $('Score posting').isExecuted ? $('Score posting').all().map((i) => i.json) : [];
const asked = $('Build score requests').isExecuted ? $('Build score requests').all().map((i) => i.json) : [];
const ids = {};
if ($('Write postings').isExecuted) for (const page of $('Write postings').all()) for (const r of page.json.records || []) ids[r.fields.unique_key] = r.id;
const ok = scored.map((a, n) => ({ a, req: asked[n] })).filter(({ a }) => !a.error && a.score !== undefined);
const student = ok.filter(({ a }) => ['Student', 'Intern'].includes(a.position_level));
const inField = student.filter(({ a }) => (settings.relevant_fields || []).includes(a.role_field));
const list = inField.filter(({ a }) => a.location_relevant !== false)
  .sort((x, y) => (y.a.priority ?? y.a.score) - (x.a.priority ?? x.a.score) || y.a.score - x.a.score);
const skipped = { notStudent: ok.length - student.length, otherField: student.length - inField.length,
  tooFar: inField.length - list.length + (summary.too_far || 0) };
const top = list.slice(0, Number(settings.top_n) || 5);
const cost = scored.reduce((s, a) => s + (a.cost_usd || 0), 0);

lines.push(`<b>${list.length} new student posting(s)</b>${list.length > top.length ? `, the best ${top.length}` : ''}:`);
top.forEach(({ a, req }, i) => {
  const id = ids[req.posting.unique_key];
  lines.push('',
    `${i + 1}. <b>${[a.company, a.job_title].filter(Boolean).map(esc).join(' - ')}</b>`,
    `${a.score}/100 (${a.score_low}–${a.score_high}) → ${a.recommendation}${a.borderline ? ' (borderline)' : ''}`,
    `📍 ${esc(a.location || '?')}: ${esc(a.location_note || '')}`,
    ...(a.must_missing?.length ? [`Missing: ${esc(a.must_missing.slice(0, 3).join(', '))}`] : []),
    ...(a.logistics?.length ? [`Check yourself: ${esc(a.logistics.slice(0, 3).map((r) => r.wording_in_posting || r.name).join('; '))}`] : []),
    // Required, but not in the score (2026-12-09)
    ...(a.soft_skills?.length ? [`Soft skills (not scored): ${esc(a.soft_skills.slice(0, 4).map((r) => r.name).join(', '))}`] : []),
    ...(req.posting.url ? [esc(req.posting.url)] : []),
    ...(id ? [`/tailor_${id}`] : []));
});
const unreadable = $('Clean postings').all().map((i) => i.json).filter((p) => !p.ok && !p.skipped);
if (unreadable.length) {
  lines.push('', '<b>Could not read (open the link and send /tailor with the text)</b>',
    ...unreadable.map((p) => `• ${esc(p.company)} - ${esc(p.title)}: ${esc(p.url)}`));
}
const notStudentPage = $('Clean postings').all().filter((i) => i.json.skipped === 'not a student title').length;
const left = [
  notStudentPage && `${notStudentPage} alert jobs that are not student roles`,
  skipped.notStudent && `${skipped.notStudent} not student roles`,
  skipped.otherField && `${skipped.otherField} outside your fields`,
  skipped.tooFar && `${skipped.tooFar} too far from home`,
].filter(Boolean);
lines.push('', `${summary.lists} lists checked${left.length ? `; left out: ${left.join(', ')}` : ''}. Cost: $${cost.toFixed(3)}`);
if (alertLine) lines.push(alertLine);
if (learnedLine) lines.push(learnedLine);
if (summary.failed?.length) lines.push(`Could not read: ${summary.failed.map(esc).join('; ')}`);
return [{ json: { text: lines.join('\n').slice(0, 4000) } }];
