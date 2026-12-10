// Market map, part 1: which postings count, and which skill names they ask for.
// Postings: first seen in the last window_days, in my fields (role_field). A posting saved before
// role_field existed is sent to Haiku once to get its field, and the field is saved.
// Requirements: kind Skill or Language (Other was never scored). Each one gets a key: its
// Skills row when it is linked to one (or its name or alias matches one), else its own name.
// Haiku then groups keys that name the same skill (k8s = Kubernetes), in the same call, and says
// whether each group is a skill at all: rows saved by an early version have no kind, and some are degrees,
// years of experience or availability ("1.5+ years of studies remaining").
const settings = $('Settings').first().json;
const all = (node) => $(node).all().flatMap((i) => i.json.records || []);
const key = (s) => String(s || '').trim().toLowerCase();

// ---------- the week (Sunday to Saturday, Israel time) and the age of each posting
// Dates as YYYY-MM-DD; settings.today (tests) replaces today's date in Israel
const today = settings.today || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const day = (s) => Date.parse(`${s}T00:00:00Z`) / 86400000;
const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
const weekStart = iso(day(today) - new Date(`${today}T00:00:00Z`).getUTCDay());
const age = (date) => day(today) - day(String(date).slice(0, 10));

// ---------- my Skills rows, found by id, name or alias
const skillRows = all('Get skills');
const byName = {};
for (const r of skillRows) {
  for (const n of [r.fields.skill_name, ...String(r.fields.aliases || '').split(',')]) if (key(n)) byName[key(n)] ??= r.id;
}
const rowById = Object.fromEntries(skillRows.map((r) => [r.id, r]));

// ---------- postings in the window: tagged in my fields, or untagged (Haiku tags them)
const fields = settings.relevant_fields;
const postings = all('Get postings')
  .map((r) => ({ id: r.id, f: r.fields, age: r.fields.first_seen ? age(r.fields.first_seen) : 999 }))
  .filter((p) => p.age >= 0 && p.age < settings.window_days);
const tagged = postings.filter((p) => fields.includes(p.f.role_field));
const untagged = postings.filter((p) => !p.f.role_field);
const candidates = new Set([...tagged, ...untagged].map((p) => p.id));
if (!candidates.size) throw new Error(`No postings in your fields in the last ${settings.window_days} days: nothing to report`);

// ---------- requirements of those postings, each with a key
const reqs = [];
const names = {};
for (const r of all('Get requirements')) {
  const pid = (r.fields.job_posting || [])[0];
  if (!candidates.has(pid)) continue;
  if (!['Skill', 'Language', undefined].includes(r.fields.kind)) continue;
  const name = String(r.fields.requirement_name || '').trim();
  if (!name) continue;
  const sid = (r.fields.skill || [])[0] || byName[key(name)];
  const k = sid && rowById[sid] ? `S:${sid}` : `N:${key(name)}`;
  names[k] ??= { name: sid && rowById[sid] ? rowById[sid].fields.skill_name : name, saved: Boolean(sid && rowById[sid]), raw: new Set(), typed: false };
  names[k].raw.add(name);
  if (r.fields.kind) names[k].typed = true;
  reqs.push({ posting: pid, key: k, importance: r.fields.importance || 'Must', match: r.fields.match_level || '' });
}
const keys = Object.keys(names);
const label = Object.fromEntries(keys.map((k, i) => [k, `K${i + 1}`]));

// ---------- one Haiku call: the field of untagged postings, and groups of names
const ROLE_FIELDS = ['Data & analytics', 'Software development', 'QA & automation', 'Information systems & IT', 'Hardware & electronics', 'Business & operations', 'Other'];
const system = `You clean data for a weekly job-market report.

1. postings: give each posting its role_field, the main field of the work itself:
- Data & analytics: data analysis, BI, data engineering, data science, machine learning.
- Software development: writing software (backend, frontend, full stack, mobile, embedded software).
- QA & automation: software testing, test automation, validation by writing tests or scripts.
- Information systems & IT: information systems, ERP/CRM, IT, system administration, networks, cyber operations.
- Hardware & electronics: hardware, electronics, chips, mechanical or other non-software engineering.
- Business & operations: office, administration, HR, finance, sales, marketing, customer support, operations.
- Other: anything else.

2. groups: skill names from job requirements, each with a key. Group the keys that name the same skill: another spelling, an abbreviation, a version or a wording ("k8s" and "Kubernetes", "Python 3" and "Python", "MS Excel" and "Excel"). Do not group related but different skills ("SQL" and "PostgreSQL" stay apart, "AWS" and "Cloud" stay apart). An alternative ("Python or R") goes with the group of its first alternative. Every key is in exactly one group, a group of one is fine. canonical: a name marked (saved) when the group has one, else the most standard name.
is_skill: true for a skill, tool, technology, method, domain knowledge or human language; false for a degree, student status, years of experience, availability, location or any other condition that is not a skill.`;

const postingLines = untagged.map((p) => `[${p.id}] ${p.f.job_title || ''} at ${p.f.company || ''}: ${String(p.f.full_text || '').slice(0, 600).replace(/\s+/g, ' ')}`);
const nameLines = keys.map((k) => `[${label[k]}] ${names[k].name}${names[k].saved ? ' (saved)' : ''}`);
const userContent = [
  '<postings>', postingLines.length ? postingLines.join('\n') : '(none)', '</postings>', '',
  '<names>', nameLines.join('\n'), '</names>',
].join('\n');

const idSchema = untagged.length ? { type: 'string', enum: untagged.map((p) => p.id) } : { type: 'string' };
const keySchema = keys.length ? { type: 'string', enum: keys.map((k) => label[k]) } : { type: 'string' };
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['postings', 'groups'],
  properties: {
    postings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'role_field'],
      properties: { id: idSchema, role_field: { type: 'string', enum: ROLE_FIELDS } } } },
    groups: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['canonical', 'keys', 'is_skill'],
      properties: { canonical: { type: 'string' }, keys: { type: 'array', items: keySchema }, is_skill: { type: 'boolean' } } } },
  },
};

return [{
  json: {
    week_start: weekStart,
    today,
    postings: postings.filter((p) => candidates.has(p.id)).map((p) => ({ id: p.id, age: p.age, role_field: p.f.role_field || '',
      job_title: p.f.job_title || '', company: p.f.company || '', match_score: p.f.match_score, recommendation: p.f.recommendation || '',
      priority: p.f.priority, distance_km: p.f.distance_km, position_level: p.f.position_level || '', location: p.f.location || '' })),
    untagged: untagged.map((p) => p.id),
    requirements: reqs,
    names: Object.fromEntries(keys.map((k) => [k, { name: names[k].name, saved: names[k].saved, raw: [...names[k].raw], label: label[k], typed: names[k].typed }])),
    body: {
      model: settings.model_haiku,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content: userContent }],
      output_config: { format: { type: 'json_schema', schema } },
    },
  },
}];
