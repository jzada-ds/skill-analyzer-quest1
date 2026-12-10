// A skill a posting asks for that is not in Skills yet gets a row (as in 04's Plan gap skills),
// so requirements can link to it; with no evidence it shows as "Gap" for the market demand
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const rows = $('Get skills').all().flatMap((i) => i.json.records || []);
const key = (s) => String(s || '').trim().toLowerCase();
const known = new Set();
for (const r of rows) {
  known.add(key(r.fields.skill_name));
  for (const a of String(r.fields.aliases || '').split(',')) if (a.trim()) known.add(key(a));
}
const creates = [];
for (const item of $('Score posting').all()) {
  for (const r of item.json.requirements || []) {
    if (r.kind !== 'Skill' && r.kind !== 'Language') continue;
    if (r.match_level === 'Met' || known.has(key(r.name))) continue;
    known.add(key(r.name));
    const fields = { skill_name: r.name.trim(), user: [user.record_id] };
    if (r.kind === 'Language') fields.category = 'Spoken language';
    creates.push({ fields });
  }
}
const url = `https://api.airtable.com/v0/${settings.base_id}/Skills`;
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
return inTens(creates).map((records) => ({ json: { url, body: { records, typecast: true } } }));
