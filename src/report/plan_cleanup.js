// A report run again in the same week replaces that week's snapshot: the rows of this week that
// are not in the new snapshot (a skill that left the top, or a name fixed since) are deleted.
// Earlier weeks are never touched.
const settings = $('Settings').first().json;
const map = $('Build market map').first().json;
const keep = new Set(map.market.slice(0, settings.snapshot_size).map((m) => `${map.week_start} · ${m.name}`));
const stale = $('Get snapshots').all().flatMap((i) => i.json.records || [])
  .filter((r) => r.fields.week_start === map.week_start && !keep.has(r.fields.demand_name))
  .map((r) => r.id);
const url = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Weekly Skill Demand')}`;
return Array.from({ length: Math.ceil(stale.length / 10) }, (_, i) => stale.slice(i * 10, i * 10 + 10))
  .map((ids) => ({ json: { url: `${url}?${ids.map((id) => `records[]=${id}`).join('&')}` } }));
