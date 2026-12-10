// The Telegram answer to /tailor, short points only (2026-12-10): score and links, strongest
// matches, main gaps, what changed, what the check removed, what was cut for one page.
// The full detail (sources, every fit step) is in Airtable. The PDF follows as a second message.
// Sent as HTML (not Telegram's default Markdown, which ate the "_" in Doc links),
// so every text from outside is escaped.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const a = $('Check analysis').first().json;
const { url } = $('Clean posting').first().json;
const cv = $('Apply check').first().json;
const doc = $('Upload as Doc').first().json;
const { pages } = $('Page check').first().json;
const { fit } = $('Render HTML').first().json;
const cost = a.cost_usd + fit.cost;

const count = (importance) => {
  const list = a.requirements.filter((r) => r.importance === importance);
  const n = (level) => list.filter((r) => r.match_level === level).length;
  return list.length ? `${n('Met')}/${list.length} met, ${n('Partial')} partial, ${n('Missing')} missing` : 'none listed';
};
const rank = { 'Must|Missing': 0, 'Must|Partial': 1, 'Nice to have|Missing': 2, 'Nice to have|Partial': 3 };
const gaps = a.requirements
  .filter((r) => r.match_level !== 'Met')
  .sort((x, y) => rank[`${x.importance}|${x.match_level}`] - rank[`${y.importance}|${y.match_level}`])
  .slice(0, 5)
  .map((r, i) => `${i + 1}. ${esc(r.name)} (${r.importance}, ${r.match_level.toLowerCase()})`);
const strengths = (a.strengths || []).map((s, i) => `${i + 1}. ${esc(s.name)}${s.proof ? ` - ${esc(s.proof)}` : ''}`);

const lines = [
  `<b>${esc(a.company)} - ${esc(a.job_title)}</b>`,
  ...(url ? [`<a href="${esc(url).replace(/"/g, '&quot;')}">Open the job posting</a>`] : []),
  // The score is the mean of 5 independent judgments; their range is kept in Airtable
  `Match: <b>${a.score}/100 → ${a.recommendation}</b>${a.borderline ? ' (borderline)' : ''}`,
  `Must: ${count('Must')}`,
  `Nice to have: ${count('Nice to have')}`,
  // Where the job is and how far from home; it orders suggestions, it does not change the score
  ...(a.location_note ? [`Where: ${esc(a.location || '?')} (${esc(a.location_note)})${a.location_relevant === false ? ' ⚠️' : ''}`] : []),
  ...(strengths.length ? ['', '<b>Strongest matches</b>', ...strengths] : []),
  '',
  gaps.length ? '<b>Main gaps</b>' : 'No gaps found.',
  ...gaps,
  // Logistics are not scored, the profile cannot show them
  ...((a.logistics || []).length ? ['', '<b>Check yourself</b>', ...a.logistics.map((r) => `• ${esc(r.wording_in_posting || r.name)}`)] : []),
  // Soft skills are listed as required but do not change the score (2026-12-09)
  ...((a.soft_skills || []).length ? ['', '<b>Soft skills required</b> (not in the score)',
    ...a.soft_skills.map((r) => `• ${esc(r.name)} (${r.importance})`)] : []),
  '',
  '<b>What changed in the CV</b>',
  ...cv.change_notes.slice(0, 4).map((n) => `• ${esc(n)}`),
];
if (fit.check_removed.length) {
  lines.push('', `<b>Removed by the check (${fit.check_removed.length})</b>`,
    ...fit.check_removed.map((r) => `• ${esc(r.what)}: "${esc(r.text)}" - ${esc(r.problem)}`));
}
const cuts = describeFitShort(fit);
if (cuts.length) lines.push('', '<b>One page</b>', ...cuts.map((l) => `• ${esc(l)}`));
if (pages > 1) lines.push('', `⚠️ Still ${pages} pages after every step. Shorten it in the Doc before sending.`);
lines.push('', `<a href="${esc(doc.webViewLink)}">Open the Google Doc</a> (to edit before sending)`, `Cost of this run: $${cost.toFixed(3)}`);

// Telegram allows 4096 characters per message: cut whole lines, never inside a tag
let text = '';
for (const line of lines) {
  if (text.length + line.length + 1 > 4000) { text += '\n[...]'; break; }
  text += (text ? '\n' : '') + line;
}
return [{ json: { text } }];
