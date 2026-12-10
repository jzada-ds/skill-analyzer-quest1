// The weekly Telegram report: top 3 skills, the gaps with topics, resources and a
// mini-project, one task for the week, hidden strengths for the CV, and the week's best postings.
// Two messages (overview, then the learning plan), each under Telegram's limit. Sent as HTML, so
// every text from outside is escaped. Also a plain-text copy of both for Weekly Reports.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const settings = $('Settings').first().json;
const map = $('Build market map').first().json;
const r = $input.first().json;
const a = r.analysis;

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nice = (d) => `${Number(d.slice(8, 10))} ${months[Number(d.slice(5, 7)) - 1]}`;
const STATUS = { 'In CV': '✅ in your CV', 'Hidden strength': '💎 on GitHub/site, not in CV', Learned: '🎓 learned', Learning: '📚 learning', Matched: '✅ you have it', Gap: '❌ gap' };
const trend = (t) => ({ new: ' · new', same: '' }[t] ?? (t.startsWith('up') ? ` · ⬆️${t.slice(3)}` : t.startsWith('down') ? ` · ⬇️${t.slice(5)}` : ''));
const thisWeek = map.postings.filter((p) => p.age < settings.recent_days);

const lines = [
  `<b>📊 Weekly report · week of ${nice(map.week_start)}</b>`,
  `${thisWeek.length} new postings in your fields this week, ${map.postings.length} in the last 30 days.`,
  esc(a.summary),
  '',
  '<b>🔥 Top 3 skills</b>',
  ...map.market.slice(0, 3).map((m) => `${m.rank}. <b>${esc(m.name)}</b>: ${m.postings_7d} this week, ${m.postings_30d} in 30 days, Must in ${m.must_count}${trend(m.trend)}\n    ${STATUS[m.status] || m.status}`),
  '',
  `<b>🎯 ${a.gaps.length} gap${a.gaps.length > 1 ? 's' : ''} to close</b> (learning plan in the next message)`,
  ...a.gaps.map((g, i) => `${i + 1}. <b>${esc(g.skill)}</b>: ${esc(g.why)}`),
  '',
];

const t = a.weekly_task;
lines.push('<b>✅ This week\'s task</b>', `<b>${esc(t.title)}</b>`, ...t.steps.slice(0, 5).map((s, i) => `${i + 1}. ${esc(s)}`), `Done when: ${esc(t.done_when)}`, '');

if (a.hidden_strengths.length) {
  lines.push('<b>💎 Add to your CV</b>', ...a.hidden_strengths.map((h) => `• <b>${esc(h.skill)}</b>: "${esc(h.cv_line)}"`), '');
}

// The week's best postings for me: student or intern, in my fields, not too far, not Skip, by priority
const best = thisWeek
  .filter((p) => ['Student', 'Intern', ''].includes(p.position_level) && p.priority !== 0 && p.match_score != null && p.recommendation !== 'Skip')
  .sort((x, y) => (y.priority ?? y.match_score) - (x.priority ?? x.match_score))
  .slice(0, 3);
if (best.length) {
  lines.push('<b>📌 Best postings this week</b>',
    ...best.map((p) => `• ${esc(p.company)} - ${esc(p.job_title)}: ${p.match_score}/100 → ${esc(p.recommendation)}${p.distance_km != null ? `, ${p.distance_km} km` : ''}\n   /tailor_${p.id}`), '');
}
lines.push(`Full map: Airtable, Weekly Skill Demand. Cost: $${r.cost_usd.toFixed(3)}`);

// Message 2: the learning plan of each gap (topics, project, resources)
const plan = ['<b>📚 Learning plan</b>', ''];
a.gaps.forEach((g, i) => {
  plan.push(`${i + 1}. <b>${esc(g.skill)}</b>`,
    ...g.learning_topics.map((x, j) => `   ${j + 1}) ${esc(x)}`),
    `Project: <i>${esc(g.mini_project.title)}</i>. ${esc(g.mini_project.description)}`,
    `Done when: ${esc(g.mini_project.done_when)}`);
  if (g.resources.length) plan.push(...g.resources.map((x) => `• <a href="${esc(x.url)}">${esc(x.title)}</a> (${esc(x.kind)})`));
  plan.push('');
});
if (r.resources_problem) plan.push(`(Resources: ${esc(r.resources_problem)}.)`);

// Telegram allows 4096 characters per message: a long part goes on in another message,
// cut between whole lines, never inside a tag
const messages = [];
for (const part of [lines, plan]) {
  let text = '';
  for (const line of part) {
    if (text && text.length + line.length + 1 > 4000) { messages.push(text); text = ''; }
    text += (text ? '\n' : '') + line;
  }
  if (text.trim()) messages.push(text);
}
const plain = messages.join('\n\n').replace(/<a href="([^"]+)">([^<]*)<\/a>/g, '$2 ($1)').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
return messages.map((text, i) => ({ json: { text, ...(i === 0 ? { plain } : {}) } }));
