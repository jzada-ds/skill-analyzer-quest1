// Keeps the companies whose board answers with at least one job in Israel, and for each one
// the board with the most jobs in Israel. Records how many are student roles right now.
const asked = $('Plan probes').all().map((i) => i.json);
const { companies, cost } = asked[0];
const best = {};
$input.all().forEach((item, n) => {
  const { index, board, slug } = asked[n];
  const read = readBoard(board, item.json, slug);
  if (!read.ok) return;
  const israel = read.jobs.filter((j) => j.israel);
  if (!israel.length) return;
  const found = { board, slug, israel: israel.length, students: israel.filter((j) => j.student).length, total: read.jobs.length };
  const cur = best[index];
  if (!cur || found.israel > cur.israel) best[index] = found;
});
const kept = Object.entries(best).map(([i, b]) => ({ ...companies[Number(i)], ...b }));
return [{ json: { suggested: companies.length, kept, cost } }];
