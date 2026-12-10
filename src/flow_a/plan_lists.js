// What to scan this run: the job list of every active Target Company, and every search page
// of every active Job Site. One request each.
const records = (node) => {
  const body = $(node).first().json;
  if (body.offset) throw new Error(`${node}: more than 100 rows, this node needs paging`);
  return body.records || [];
};
const items = [];
for (const r of records('Get companies')) {
  const f = r.fields;
  if (!f.active || !f.job_board || !f.board_slug || !BOARD_KINDS.includes(f.job_board)) continue;
  items.push({ json: { kind: 'board', name: f.company_name, board: f.job_board, slug: f.board_slug,
    url: boardListUrl(f.job_board, f.board_slug) } });
}
for (const r of records('Get sites now')) {
  const f = r.fields;
  if (!f.active) continue;
  for (const url of String(f.search_urls || '').split('\n').map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u))) {
    items.push({ json: { kind: 'site', name: f.site_name, site_type: f.site_type || 'Page', url } });
  }
}
if (!items.length) throw new Error('Nothing to scan: no active Target Companies or Job Sites');
return items;
