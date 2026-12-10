// Monthly cleanup (2026-12-09): keeps Airtable small without scoring anything twice.
//   - A posting first seen more than requirements_days ago loses its Job Requirements rows: 08's
//     market map reads only the last 30 days, and its weekly snapshots keep the trend.
//     The posting row stays, so 07 still knows it and does not score it again.
//   - A posting first seen more than posting_days ago is deleted with its requirements. If it is
//     still open and comes back, it is scored again (about $0.02).
//   - A posting with a tailored CV (/tailor) is never touched, nor one without a first_seen date.
// Output: one DELETE request per 10 rows (Airtable's limit), each item also carries the report.
const settings = $('Settings').first().json;
const postings = $('Get postings').all().flatMap((i) => i.json.records || []);
const today = settings.today || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const day = (s) => Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`) / 86400000;

const requirementIds = [];
const postingIds = [];
let trimmed = 0;
let kept = 0;
for (const p of postings) {
  const f = p.fields;
  const seen = f.first_seen || f.analyzed_at;
  if (!seen) continue;
  if ((f.tailored_cvs || []).length) { kept += 1; continue; }
  const age = day(today) - day(seen);
  const reqs = f.requirements || [];
  if (age > settings.posting_days) {
    requirementIds.push(...reqs);
    postingIds.push(p.id);
  } else if (age > settings.requirements_days && reqs.length) {
    requirementIds.push(...reqs);
    trimmed += 1;
  }
}
const total = requirementIds.length + postingIds.length;
// More than this in one month means something is wrong (a date field, a filter): stop, delete nothing
if (total > settings.max_rows) throw new Error(`Cleanup would delete ${total} rows (limit ${settings.max_rows}): nothing was deleted`);

const tens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
const url = (table, ids) => `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent(table)}?${ids.map((id) => `records[]=${id}`).join('&')}`;
// Requirements first, then the postings they belong to
const requests = [
  ...tens(requirementIds).map((ids) => url('Job Requirements', ids)),
  ...tens(postingIds).map((ids) => url('Job Postings', ids)),
];

const verb = settings.dry_run ? 'Would delete' : 'Deleted';
const report = [
  `<b>Monthly cleanup${settings.dry_run ? ' (dry run, nothing deleted)' : ''}</b>`,
  `${postings.length} postings in Airtable.`,
  total
    ? [
      trimmed ? `${verb} the requirements of ${trimmed} posting(s) first seen over ${settings.requirements_days} days ago (the postings stay, so they are not scored again).` : '',
      postingIds.length ? `${verb} ${postingIds.length} posting(s) first seen over ${settings.posting_days} days ago, with their requirements.` : '',
      `${verb} ${total} row(s) in all.`,
    ].filter(Boolean).join('\n')
    : 'Nothing old enough to delete.',
  kept ? `${kept} posting(s) with a tailored CV are kept whole.` : '',
].filter(Boolean).join('\n');

const summary = { report, dry_run: Boolean(settings.dry_run), rows: total };
return requests.length ? requests.map((u) => ({ json: { url: u, ...summary } })) : [{ json: summary }];
