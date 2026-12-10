// Writes this run's comparison as Job Requirements rows, each linked to the posting and,
// for skills, to the Skills row (gap skills were created a step earlier).
// Rows from an earlier /tailor of the same posting were deleted in the branch above.
const settings = $('Settings').first().json;
const analysis = $('Check analysis').first().json;
const posting = $('Write posting').first().json;
// Every page of Skills (the node reads all pages, one item per page)
const skillsBody = { records: $input.all().flatMap((i) => i.json.records || []) };

const key = (s) => String(s || '').trim().toLowerCase();
const skillId = {};
for (const r of skillsBody.records || []) {
  skillId[key(r.fields.skill_name)] = r.id;
  for (const a of String(r.fields.aliases || '').split(',')) if (a.trim()) skillId[key(a)] ??= r.id;
}

const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Job Requirements')}`;
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));

// Logistics (kind Other) are saved too, without a match level, so 05 can reuse the full list
// Soft skills (2026-12-09) too: asked for, not scored
const creates = [...analysis.requirements, ...(analysis.logistics || []), ...(analysis.soft_skills || [])].map((r) => {
  const fields = {
    requirement_name: r.name,
    importance: r.importance,
    wording_in_posting: r.wording_in_posting,
    ...(r.match_level ? { match_level: r.match_level } : {}),
    // Kind lets 05 reuse these rows; the probability is the share of the 5 judgments that met it
    kind: r.kind,
    ...(r.match_probability != null ? { match_probability: r.match_probability } : {}),
    job_posting: [posting.id],
  };
  const sid = (r.kind === 'Skill' || r.kind === 'Language') && skillId[key(r.name)];
  if (sid) fields.skill = [sid];
  return { fields };
});

return inTens(creates).map((records) => ({ json: { url: table, body: { records, typecast: true } } }));
