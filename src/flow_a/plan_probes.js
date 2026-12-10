// One request per (board, name) to check: Claude's guesses plus simple forms of the company name.
const res = $input.first().json;
if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason: ${res.stop_reason}`);
const out = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || 'null');
const known = new Set($('Build suggest request').first().json.known.map(companyKey));
const usage = res.usage || {};
const cost = ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6;

const companies = [];
const seen = new Set();
for (const c of out?.companies || []) {
  const key = companyKey(c.name);
  if (!key || known.has(key) || seen.has(key)) continue;
  seen.add(key);
  companies.push(c);
}

const clean = (s) => String(s || '').trim().toLowerCase()
  .replace(/^https?:\/\/[^/]+\//, '').replace(/[^a-z0-9-]/g, '');
const forms = (name) => {
  const base = String(name).toLowerCase().replace(/\.(com|io|ai|co)\b/g, '').replace(/[^a-z0-9 -]/g, '').trim();
  return [base.replace(/[\s-]+/g, ''), base.replace(/\s+/g, '-')];
};
const items = [];
companies.forEach((c, index) => {
  const g = c.board_guesses;
  for (const [board, list] of [['Greenhouse', g.greenhouse], ['Lever', g.lever], ['SmartRecruiters', g.smartrecruiters]]) {
    const slugs = [...new Set([...(list || []).map(clean), ...forms(c.name)].filter((s) => s.length >= 2))].slice(0, 3);
    for (const slug of slugs) items.push({ json: { index, board, slug, url: boardListUrl(board, slug) } });
  }
});
if (!items.length) throw new Error('No new companies to check');
return items.map((i, n) => (n === 0 ? { json: { ...i.json, companies, cost } } : i));
