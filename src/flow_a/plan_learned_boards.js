// Boards learned from job links become Target Companies rows, scanned from the next run
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const first = $('Pick new jobs').first().json;
const learned = first.summary?.learned || [];
const today = $now.toFormat('yyyy-MM-dd');
const rows = learned.map((b) => ({ fields: {
  company_name: b.name, job_board: b.board, board_slug: b.slug, active: true, added_by: 'From a link',
  reason: 'Learned from a job link on a job site.', last_checked: today, user: [user.record_id] } }));
const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Target Companies')}`;
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
return inTens(rows).map((records) => ({ json: { url: table, body: { records, typecast: true } } }));
