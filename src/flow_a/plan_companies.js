// New Target Companies rows: active, added by the suggestion, with the reason
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const { kept } = $input.first().json;
const today = $now.toFormat('yyyy-MM-dd');
const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Target Companies')}`;
const rows = kept.map((c) => ({
  fields: {
    company_name: c.name,
    job_board: c.board,
    board_slug: c.slug,
    active: true,
    added_by: 'Suggested',
    reason: `${c.reason}\n${c.israel} open jobs in Israel when checked, ${c.students} for students.`,
    last_checked: today,
    user: [user.record_id],
  },
}));
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
return inTens(rows).map((records) => ({ json: { url: table, body: { records, typecast: true } } }));
