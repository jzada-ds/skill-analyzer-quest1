// Market map, part 2: Haiku's groups and fields applied, then per skill: postings in 7 and
// in 30 days, Must count, demand score = sum over its postings of age weight x (Must 1, Nice 0.5),
// rank, trend since last week's snapshot, and my status. Then the request for the gap analysis.
// If the Haiku call failed, every name stays its own group and untagged postings are left out.
const settings = $('Settings').first().json;
const plan = $('Plan market').first().json;
const inventory = $('Build inventory').first().json;
const all = (node) => $(node).all().flatMap((i) => i.json.records || []);
const res = $input.first().json;
let haiku = null;
let haikuCost = 0;
if (!res.error && res.stop_reason === 'end_turn') {
  try { haiku = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || 'null'); } catch (e) { haiku = null; }
}
if (res.usage) haikuCost = ((res.usage.input_tokens || 0) * 0.1 + (res.usage.output_tokens || 0) * 0.5) / 1e6;

// ---------- postings in my fields (Haiku tags the untagged ones; those tags are saved later)
const tags = {};
for (const p of haiku?.postings || []) if (plan.untagged.includes(p.id)) tags[p.id] = p.role_field;
const fields = settings.relevant_fields;
const postings = plan.postings
  .map((p) => ({ ...p, role_field: p.role_field || tags[p.id] || '' }))
  .filter((p) => fields.includes(p.role_field));
const inField = new Set(postings.map((p) => p.id));
const ageOf = Object.fromEntries(postings.map((p) => [p.id, p.age]));
if (!postings.length) throw new Error(`No postings in your fields in the last ${settings.window_days} days: nothing to report`);

// ---------- groups: key -> group (Haiku's, checked; anything missing stays alone)
const byLabel = Object.fromEntries(Object.entries(plan.names).map(([k, v]) => [v.label, k]));
const groupOf = {};
const groups = [];
for (const g of haiku?.groups || []) {
  const members = [...new Set((g.keys || []).map((l) => byLabel[l]).filter((k) => k && !groupOf[k]))];
  if (!members.length) continue;
  const saved = members.find((k) => k.startsWith('S:'));
  const group = { name: saved ? plan.names[saved].name : String(g.canonical || plan.names[members[0]].name).trim(), members, is_skill: g.is_skill !== false };
  members.forEach((k) => { groupOf[k] = group; });
  groups.push(group);
}
for (const k of Object.keys(plan.names)) {
  if (!groupOf[k]) { const group = { name: plan.names[k].name, members: [k], is_skill: true }; groupOf[k] = group; groups.push(group); }
}

// ---------- my status per group, from its Skills rows (and the judgments, for names not saved)
const rows = Object.fromEntries(all('Get skills').map((r) => [r.id, r]));
const statusOf = (group, reqs) => {
  const mine = group.members.filter((k) => k.startsWith('S:')).map((k) => rows[k.slice(2)]).filter(Boolean);
  const has = (f, v) => mine.some((r) => r.fields[f] === v);
  if (has('profile_status', 'In CV')) return 'In CV';
  if (has('profile_status', 'Hidden strength')) return 'Hidden strength';
  if (has('learning_status', 'Done')) return 'Learned';
  if (has('learning_status', 'In progress')) return 'Learning';
  // Judged Met in most postings although not saved under this name: not a gap
  const judged = reqs.filter((r) => r.match);
  if (judged.length && judged.filter((r) => r.match === 'Met').length / judged.length >= 0.5) return 'Matched';
  return 'Gap';
};

// A group counts when one of its rows says Skill or Language, or Haiku says it is a skill.
// Without Haiku's answer, names from rows with no kind (saved by an early version) are left out.
const counts = (g) => g.members.some((k) => plan.names[k].typed) || (haiku && g.is_skill);

// ---------- demand per group: each posting counts once, with its strongest importance
const W = (age) => (age < settings.recent_days ? 1 : settings.older_weight);
const stats = new Map();
for (const r of plan.requirements) {
  if (!inField.has(r.posting)) continue;
  const g = groupOf[r.key];
  if (!counts(g)) continue;
  if (!stats.has(g)) stats.set(g, { postings: new Map(), reqs: [] });
  const s = stats.get(g);
  s.reqs.push(r);
  s.postings.set(r.posting, s.postings.get(r.posting) === 'Must' ? 'Must' : r.importance);
}

// ---------- last week's snapshot, for the trend
const snaps = all('Get snapshots').filter((r) => r.fields.week_start && r.fields.week_start < plan.week_start);
const lastWeek = snaps.reduce((m, r) => (r.fields.week_start > m ? r.fields.week_start : m), '');
const lastRank = {};
for (const r of snaps) {
  if (r.fields.week_start !== lastWeek) continue;
  const name = String(r.fields.demand_name || '').split(' · ').slice(1).join(' · ').toLowerCase();
  if (name) lastRank[name] = r.fields.rank;
}

const market = [...stats.entries()].map(([g, s]) => {
  const list = [...s.postings.entries()];
  const score = list.reduce((sum, [pid, imp]) => sum + W(ageOf[pid]) * (imp === 'Must' ? 1 : 0.5), 0);
  const skillIds = g.members.filter((k) => k.startsWith('S:')).map((k) => k.slice(2));
  return {
    name: g.name,
    skill_id: skillIds[0] || null,
    postings_30d: list.length,
    postings_7d: list.filter(([pid]) => ageOf[pid] < settings.recent_days).length,
    must_count: list.filter(([, imp]) => imp === 'Must').length,
    demand_score: Math.round(score * 100) / 100,
    status: statusOf(g, s.reqs),
    other_names: [...new Set(g.members.flatMap((k) => plan.names[k].raw))].filter((n) => n.toLowerCase() !== g.name.toLowerCase()),
  };
}).sort((a, b) => b.demand_score - a.demand_score || b.postings_30d - a.postings_30d || a.name.localeCompare(b.name));
market.forEach((m, i) => {
  m.rank = i + 1;
  const before = lastRank[m.name.toLowerCase()];
  m.trend = !lastWeek ? '' : before == null ? 'new' : before > m.rank ? `up ${before - m.rank}` : before < m.rank ? `down ${m.rank - before}` : 'same';
});

// ---------- the gap analysis request (Sonnet, structured, no tools: the web search is a second call)
const top = market.slice(0, settings.map_size);
const statusNote = 'Gap = no evidence anywhere. In CV = shown in the CV. Hidden strength = shown on GitHub or the personal site but not in the CV. Learning = being learned now. Learned = marked done. Matched = judged met in most postings, though not saved under this name.';
const system = `You write the weekly skill plan for a job-search tool. The candidate is a third-year Information Systems Engineering student in Israel looking for a student position in: ${fields.join(', ')}. You get this week's market map (the skills the job postings in those fields ask for, ranked by demand) with the candidate's status for each, and the candidate's verified profile.

Statuses: ${statusNote}

Return
Keep it short: the report is read on a phone.
- summary: at most two short sentences (40 words): what the market asks for this week, and where the candidate stands.
- gaps: the 2 or 3 skills with status Gap whose learning would most raise the candidate's match with these postings. Prefer high demand, Must over Nice to have, many postings this week, and skills that build on what the candidate already knows. Skip what a student cannot reasonably show (years of experience, clearances, seniority). For each:
  - why: one short sentence (at most 20 words) with the numbers from the map.
  - learning_topics: 3 to 5 concrete topics in learning order, each at most 8 words, sized for a student who learns part time.
  - mini_project: a small portfolio project, about one week part time, that uses this skill together with skills the candidate already has, ending in something concrete on GitHub. title, description (at most two short sentences), done_when (one short sentence).
  - search_query: one English web search query (at most 8 words) that would find the best current learning resources for these topics.
- hidden_strengths: up to 3 skills from the map with status Hidden strength that the CV should show. evidence_ids: the profile items (E ids) that prove it. cv_line: one CV bullet that states only what those items show, with no invented numbers or claims.
- weekly_task: one concrete task for this week, 3 to 5 hours, usually the first steps of the first gap's mini-project or its first topic. title, steps (3 to 5, each at most 15 words), done_when.

Use only skills from the map. Never invent experience.`;

const mapLines = top.map((m) => `${m.rank}. ${m.name} | demand ${m.demand_score} | ${m.postings_7d} postings this week, ${m.postings_30d} in 30 days | Must in ${m.must_count} | status ${m.status}${m.other_names.length ? ` | also written: ${m.other_names.slice(0, 3).join(', ')}` : ''}`);
const userContent = [
  `<market_map postings_in_fields="${postings.length}" this_week="${postings.filter((p) => p.age < settings.recent_days).length}">`, mapLines.join('\n'), '</market_map>', '',
  '<profile_experience>', inventory.prompt_text.experience, '</profile_experience>', '',
  '<profile_skills>', inventory.prompt_text.skills, '</profile_skills>', '',
  'Write the weekly skill plan.',
].join('\n');

const names = (status) => top.filter((m) => status.includes(m.status)).map((m) => m.name);
const enumOr = (list) => (list.length ? { type: 'string', enum: list } : { type: 'string' });
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'gaps', 'hidden_strengths', 'weekly_task'],
  properties: {
    summary: { type: 'string' },
    gaps: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['skill', 'why', 'learning_topics', 'mini_project', 'search_query'],
      properties: {
        skill: enumOr(names(['Gap'])),
        why: { type: 'string' },
        learning_topics: { type: 'array', items: { type: 'string' } },
        mini_project: { type: 'object', additionalProperties: false, required: ['title', 'description', 'done_when'],
          properties: { title: { type: 'string' }, description: { type: 'string' }, done_when: { type: 'string' } } },
        search_query: { type: 'string' },
      } } },
    hidden_strengths: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['skill', 'evidence_ids', 'cv_line'],
      properties: {
        skill: enumOr(names(['Hidden strength'])),
        evidence_ids: { type: 'array', items: enumOr(inventory.experience.map((e) => e.id)) },
        cv_line: { type: 'string' },
      } } },
    weekly_task: { type: 'object', additionalProperties: false, required: ['title', 'steps', 'done_when'],
      properties: { title: { type: 'string' }, steps: { type: 'array', items: { type: 'string' } }, done_when: { type: 'string' } } },
  },
};

return [{
  json: {
    week_start: plan.week_start,
    today: plan.today,
    last_week: lastWeek,
    postings,
    tags,
    market,
    haiku_ok: Boolean(haiku),
    cost_usd: haikuCost,
    body: {
      model: settings.model_sonnet,
      max_tokens: 8000,
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: userContent }],
      output_config: { format: { type: 'json_schema', schema } },
    },
  },
}];
