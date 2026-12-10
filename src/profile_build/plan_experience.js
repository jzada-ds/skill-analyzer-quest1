// Decides which Experience rows to create and which to update, and links
// each one to its skills (read again, so skills created a moment ago are included).
// Every existing row follows the latest sources: fix facts in the CV or site, not here.
// The exception is cv_text: a draft is written once, into an empty field; after that the text
// and cv_approved are mine and never overwritten.
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const { inventory } = $('Check answer').first().json;
const existing = $('Get experience').first().json.records || [];
// Every page of Skills (the node reads all pages, one item per page)
const skillsBody = { records: $input.all().flatMap((i) => i.json.records || []) };

const key = (s) => String(s || '').trim().toLowerCase();
const splitAliases = (s) => String(s || '').split(',').map((a) => a.trim()).filter(Boolean);

const skillId = {};
for (const row of skillsBody.records || []) {
  skillId[key(row.fields.skill_name)] = row.id;
  for (const alias of splitAliases(row.fields.aliases)) skillId[key(alias)] ??= row.id;
}
const rowByTitle = Object.fromEntries(existing.map((row) => [key(row.fields.title), row]));

const creates = [];
const updates = [];
const done = new Set();
for (const item of inventory.experience) {
  const k = key(item.title);
  if (done.has(k)) continue;
  done.add(k);
  const row = rowByTitle[k];

  const fields = {
    type: item.type,
    appears_in: item.appears_in,
    summary: item.summary,
    achievements: item.achievements.map((a) => `- ${a.text} [${a.sources.join(', ')}]`).join('\n'),
    skills_used: [...new Set(item.skills.map((name) => skillId[key(name)]).filter(Boolean))],
  };
  // An empty answer never erases a link that is already there
  if (item.url) fields.url = item.url;
  const bullets = (item.cv_bullets || []).map((b) => b.trim()).filter(Boolean);
  if (item.type === 'Project' && !item.appears_in.includes('CV') && item.cv_heading && bullets.length >= 2
    && !String(row?.fields.cv_text || '').trim()) {
    fields.cv_text = [item.cv_heading.trim(), ...bullets.map((b) => `* ${b}`)].join('\n');
  }

  if (row) updates.push({ id: row.id, fields });
  else creates.push({ fields: { title: item.title.trim(), ...fields, user: [user.record_id] } });
}

const url = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Experience')}`;
const inTens = (rows) => Array.from({ length: Math.ceil(rows.length / 10) }, (_, i) => rows.slice(i * 10, i * 10 + 10));
return [
  ...inTens(creates).map((records) => ({ json: { method: 'POST', url, body: { records, typecast: true } } })),
  ...inTens(updates).map((records) => ({ json: { method: 'PATCH', url, body: { records, typecast: true } } })),
];
