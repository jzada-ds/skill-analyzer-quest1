// Decides which Skills rows to create and which to update.
// Every existing row follows the latest sources.
// Output = one Airtable request per item, up to 10 records each.
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const { inventory } = $('Check answer').first().json;
const existing = $('Get skills').all().flatMap((i) => i.json.records || []);

const key = (s) => String(s || '').trim().toLowerCase();
const splitAliases = (s) => String(s || '').split(',').map((a) => a.trim()).filter(Boolean);

// Existing rows, found by name or by any alias
const rowByKey = {};
for (const row of existing) {
  rowByKey[key(row.fields.skill_name)] = row;
  for (const alias of splitAliases(row.fields.aliases)) rowByKey[key(alias)] ??= row;
}

// Only skills that some experience item uses (keep the spelling Claude used)
const usedNames = {};
for (const item of inventory.experience) {
  for (const name of item.skills) usedNames[key(name)] ??= name.trim();
}

const creates = [];
const updates = [];
const done = new Set();
const consider = (name, aliases, category) => {
  const k = key(name);
  if (done.has(k) || !usedNames[k]) return;
  done.add(k);
  const row = rowByKey[k];
  if (!row) {
    const fields = { skill_name: name.trim(), aliases: aliases.join(', '), user: [user.record_id] };
    if (category) fields.category = category;
    creates.push({ fields });
    return;
  }
  if (done.has(row.id)) return;
  done.add(row.id);
  // Aliases follow the latest answer
  const fresh = [...new Set(aliases.map((a) => a.trim()))].filter((a) => a && key(a) !== key(row.fields.skill_name));
  const fields = { aliases: fresh.join(', ') };
  if (category) fields.category = category;
  if (fields.aliases !== (row.fields.aliases || '') || (category && category !== row.fields.category)) {
    updates.push({ id: row.id, fields });
  }
};

for (const skill of inventory.skills) consider(skill.skill_name, skill.aliases, skill.category);
// A skill an item uses but Claude left out of the skills list: create it without a category
for (const [k, name] of Object.entries(usedNames)) if (!done.has(k)) consider(name, [], null);

const url = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Skills')}`;
const inTens = (rows) => Array.from({ length: Math.ceil(rows.length / 10) }, (_, i) => rows.slice(i * 10, i * 10 + 10));
return [
  ...inTens(creates).map((records) => ({ json: { method: 'POST', url, body: { records, typecast: true } } })),
  ...inTens(updates).map((records) => ({ json: { method: 'PATCH', url, body: { records, typecast: true } } })),
];
