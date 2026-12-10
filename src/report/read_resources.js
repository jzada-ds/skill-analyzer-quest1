// The resources Sonnet found with web search. A link is kept only when it appeared in the
// search results of this call, so no invented URL reaches the report. If the call failed, the
// report goes out without resources and says so.
const prev = $('Check gaps').first().json;
const res = $input.first().json;
const usage = res.usage || {};
const searches = usage.server_tool_use?.web_search_requests || 0;
const cost = ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6 + searches * 0.01;

// Every URL in the search results (any block that is not Claude's own text)
const norm = (u) => String(u).replace(/[#?].*$/, '').replace(/\/+$/, '').toLowerCase();
const found = new Set();
for (const b of res.content || []) {
  if (b.type === 'text') continue;
  for (const u of JSON.stringify(b).match(/https?:\/\/[^"\s\\]+/g) || []) found.add(norm(u));
}

const skills = new Set(prev.analysis.gaps.map((g) => g.skill));
const bySkill = {};
let dropped = 0;
const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
for (const line of text.split('\n')) {
  const m = line.match(/^\s*RES\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(https?:\/\/\S+?)\s*\|\s*(\w+)\s*$/);
  if (!m || !skills.has(m[1])) continue;
  if (!found.has(norm(m[3]))) { dropped += 1; continue; }
  (bySkill[m[1]] ??= []);
  if (bySkill[m[1]].length < 3 && !bySkill[m[1]].some((r) => norm(r.url) === norm(m[3]))) bySkill[m[1]].push({ title: m[2], url: m[3], kind: m[4].toLowerCase() });
}

let problem = '';
if (res.error) problem = `web search failed: ${res.error.message || 'error'}`;
else if (res.stop_reason === 'pause_turn') problem = 'web search stopped early';
else if (!Object.keys(bySkill).length) problem = 'no resources found';

return [{
  json: {
    ...prev,
    analysis: { ...prev.analysis, gaps: prev.analysis.gaps.map((g) => ({ ...g, resources: bySkill[g.skill] || [] })) },
    resources_problem: problem,
    resources_dropped: dropped,
    searches,
    cost_usd: prev.cost_usd + cost,
  },
}];
