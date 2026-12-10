// Job Requirements rows of every saved posting, linked to the posting and, for skills, to Skills
const settings = $('Settings').first().json;
// Every page of Skills (the node reads all pages, one item per page)
const skillsBody = { records: $input.all().flatMap((i) => i.json.records || []) };
const key = (s) => String(s || '').trim().toLowerCase();
const skillId = {};
for (const r of skillsBody.records || []) {
  skillId[key(r.fields.skill_name)] = r.id;
  for (const a of String(r.fields.aliases || '').split(',')) if (a.trim()) skillId[key(a)] ??= r.id;
}
const postingId = {};
for (const page of $('Write postings').all()) for (const r of page.json.records || []) postingId[r.fields.unique_key] = r.id;
const asked = $('Build score requests').all().map((i) => i.json);
const creates = [];
$('Score posting').all().forEach((item, n) => {
  const pid = postingId[asked[n].posting.unique_key];
  if (!pid || item.json.error) return;
  // Logistics (kind Other) are saved without a match level, so 05 reuses the full list
  // Soft skills (2026-12-09) too: asked for, not scored
  for (const r of [...(item.json.requirements || []), ...(item.json.logistics || []), ...(item.json.soft_skills || [])]) {
    const fields = { requirement_name: r.name, importance: r.importance, wording_in_posting: r.wording_in_posting,
      kind: r.kind, job_posting: [pid] };
    if (r.match_level) fields.match_level = r.match_level;
    if (r.match_probability != null) fields.match_probability = r.match_probability;
    const sid = (r.kind === 'Skill' || r.kind === 'Language') && skillId[key(r.name)];
    if (sid) fields.skill = [sid];
    creates.push({ fields });
  }
});
const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Job Requirements')}`;
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
return inTens(creates).map((records) => ({ json: { url: table, body: { records, typecast: true } } }));
