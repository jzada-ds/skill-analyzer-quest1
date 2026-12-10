// A /tailor link that points to a company's own job board (Greenhouse, Lever, SmartRecruiters,
// Comeet) teaches us that board: it becomes a Target Companies row, scanned by 07 from its
// next run. Nothing is written for pasted text, other sites, or a board that is already listed.
// boardFromUrl comes from flow_a/boards.js, added before this code.
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const posting = $('Clean posting').first().json;
const analysis = $('Check analysis').first().json;
const board = boardFromUrl(posting.url || posting.page_url);
if (!board) return [];

const known = ($input.first().json.records || [])
  .some((r) => r.fields.job_board === board.board && String(r.fields.board_slug || '').toLowerCase() === board.slug.toLowerCase());
if (known) return [];

return [{
  json: {
    url: `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Target Companies')}`,
    body: {
      records: [{ fields: {
        company_name: analysis.company || board.slug,
        job_board: board.board,
        board_slug: board.slug,
        active: true,
        added_by: 'From a link',
        reason: `Learned from a /tailor link: ${analysis.job_title || 'a posting'}.`,
        last_checked: $now.toFormat('yyyy-MM-dd'),
        user: [user.record_id],
      } }],
      typecast: true,
    },
  },
}];
