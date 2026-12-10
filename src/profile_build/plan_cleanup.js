// Finds skills that nothing uses any more: no experience item proves them,
// no job posting requires them, no weekly demand row counts them, and they
// have no learning plan. Such a row holds no information, so deleting it
// loses nothing. Output = one delete request per 10 rows.
const settings = $('Settings').first().json;
// Every page of Skills (the node reads all pages, one item per page)
const body = { records: $input.all().flatMap((i) => i.json.records || []) };

// Airtable leaves empty fields out of the answer
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const USED_IF_FILLED = ['proven_by', 'requirements', 'weekly_demand', 'learning_status', 'learning_topics', 'mini_project', 'resources'];
const unused = (body.records || []).filter((row) => USED_IF_FILLED.every((f) => isEmpty(row.fields[f])));

const base = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Skills')}`;
const inTens = (rows) => Array.from({ length: Math.ceil(rows.length / 10) }, (_, i) => rows.slice(i * 10, i * 10 + 10));
return inTens(unused).map((rows) => ({
  json: {
    names: rows.map((r) => r.fields.skill_name),
    url: `${base}?${rows.map((r) => `records%5B%5D=${r.id}`).join('&')}`,
  },
}));
