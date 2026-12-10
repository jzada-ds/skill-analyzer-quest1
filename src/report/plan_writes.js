// Everything the report writes to Airtable, one request per item (up to 10 records each).
// Running the report again in the same week replaces that week's rows (upsert by name).
//   Weekly Skill Demand: a snapshot of the top skills (never recalculated later)
//   Skills: the learning plan on each gap skill (learning_status To learn if empty), new aliases
//   Job Postings: the field Haiku gave postings saved before role_field existed
//   Weekly Reports: this week's task and the report text
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const map = $('Build market map').first().json;
const { analysis } = $('Read resources').first().json;
const report = $('Build report').first().json;
const url = (table) => `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent(table)}`;
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
const requests = [];
const upsert = (table, merge, records) => inTens(records).forEach((recs) => requests.push({
  method: 'PATCH', url: url(table), body: { performUpsert: { fieldsToMergeOn: [merge] }, records: recs, typecast: true } }));

// ---------- Weekly Skill Demand
upsert('Weekly Skill Demand', 'demand_name', map.market.slice(0, settings.snapshot_size).map((m) => ({ fields: {
  demand_name: `${map.week_start} · ${m.name}`,
  week_start: map.week_start,
  rank: m.rank,
  postings_count: m.postings_30d,
  postings_7d: m.postings_7d,
  must_count: m.must_count,
  demand_score: m.demand_score,
  ...(m.skill_id ? { skill: [m.skill_id] } : {}),
  user: [user.record_id],
} })));

// ---------- Skills: the learning plan, and names written another way become aliases
const rows = Object.fromEntries($('Get skills').all().flatMap((i) => i.json.records || []).map((r) => [r.id, r]));
const byMarket = Object.fromEntries(map.market.map((m) => [m.name, m]));
const patches = {};
const creates = [];
for (const g of analysis.gaps) {
  const plan = {
    learning_topics: g.learning_topics.map((t, i) => `${i + 1}. ${t}`).join('\n'),
    mini_project: `${g.mini_project.title}\n${g.mini_project.description}\nDone when: ${g.mini_project.done_when}`,
    resources: g.resources.length ? g.resources.map((x) => `${x.title} (${x.kind}): ${x.url}`).join('\n') : `Search: ${g.search_query}`,
  };
  const id = byMarket[g.skill]?.skill_id;
  if (id && rows[id]) {
    patches[id] = { ...plan, ...(rows[id].fields.learning_status ? {} : { learning_status: 'To learn' }) };
  } else {
    creates.push({ fields: { skill_name: g.skill, learning_status: 'To learn', ...plan, user: [user.record_id] } });
  }
}
for (const m of map.market) {
  const row = m.skill_id && rows[m.skill_id];
  if (!row || !m.other_names.length) continue;
  const have = String(row.fields.aliases || '').split(',').map((s) => s.trim()).filter(Boolean);
  const lower = new Set([row.fields.skill_name, ...have].map((s) => String(s).toLowerCase()));
  const add = m.other_names.filter((n) => !lower.has(n.toLowerCase()) && n.length <= 60 && !/ or |\//i.test(n));
  if (add.length) patches[m.skill_id] = { ...(patches[m.skill_id] || {}), aliases: [...have, ...add].join(', ') };
}
inTens(Object.entries(patches).map(([id, fields]) => ({ id, fields }))).forEach((records) =>
  requests.push({ method: 'PATCH', url: url('Skills'), body: { records, typecast: true } }));
inTens(creates).forEach((records) => requests.push({ method: 'POST', url: url('Skills'), body: { records, typecast: true } }));

// ---------- Job Postings: fields for postings saved before role_field existed
inTens(Object.entries(map.tags).map(([id, role_field]) => ({ id, fields: { role_field } }))).forEach((records) =>
  requests.push({ method: 'PATCH', url: url('Job Postings'), body: { records, typecast: true } }));

// ---------- Weekly Reports
const t = analysis.weekly_task;
upsert('Weekly Reports', 'report_name', [{ fields: {
  report_name: `Week of ${map.week_start}`,
  week_start: map.week_start,
  weekly_task: `${t.title}\n${t.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\nDone when: ${t.done_when}`,
  report_text: report.plain,
  sent_at: map.today,
  user: [user.record_id],
} }]);

return requests.map((json) => ({ json }));
