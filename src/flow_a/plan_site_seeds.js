// Job Sites I found are added once, when their name is not in the table yet.
// A site I set inactive stays as it is. added_by is Claude unless the seed says Me.
const settings = $('Settings').first().json;
const have = new Set(($input.first().json.records || []).map((r) => String(r.fields.site_name || '').toLowerCase()));
const today = $now.toFormat('yyyy-MM-dd');
const rows = settings.default_sites
  .filter((s) => !have.has(s.site_name.toLowerCase()))
  .map((s) => ({ fields: { added_by: 'Claude', ...s, search_urls: s.search_urls.join('\n'), active: true, last_checked: today } }));
const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Job Sites')}`;
return rows.length ? [{ json: { url: table, body: { records: rows, typecast: true } } }] : [];
