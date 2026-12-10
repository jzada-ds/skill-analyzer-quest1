// Reads the gap analysis (checked against the map), and builds the resources request:
// Sonnet with web search finds 2-3 real, current resources per gap skill. Web search
// answers come with citations, which structured output does not allow, so this call answers
// in plain lines and the code keeps only links that came from the search results.
const settings = $('Settings').first().json;
const map = $('Build market map').first().json;
const res = $input.first().json;
if (res.stop_reason === 'refusal') throw new Error(`Claude declined the gap analysis: ${JSON.stringify(res.stop_details || {})}`);
if (res.stop_reason === 'max_tokens') throw new Error('The gap analysis was cut off (max_tokens)');
if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason: ${res.stop_reason}`);
const out = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || 'null');
const usage = res.usage || {};
const cost = ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6;

const byName = Object.fromEntries(map.market.map((m) => [m.name, m]));
const seen = new Set();
const gaps = (out.gaps || []).filter((g) => byName[g.skill]?.status === 'Gap' && !seen.has(g.skill) && seen.add(g.skill)).slice(0, 3)
  .map((g) => ({ ...g, learning_topics: g.learning_topics.slice(0, 5) }));
const strengths = (out.hidden_strengths || []).filter((h) => byName[h.skill]?.status === 'Hidden strength').slice(0, 3);
if (!gaps.length) throw new Error('The gap analysis named no gap skill from the map');

const system = `You find learning resources for a student, using web search. For each skill below, find 2 or 3 resources that are current (still maintained or published in the last few years), free or cheap, and good for a beginner who learns part time. The first one should come from the official source of the tool or library (its documentation or official tutorials, e.g. scikit-learn.org, pytorch.org, docs.docker.com); the others from well-known sources (a university or a known learning platform such as Coursera, edX, Kaggle Learn, freeCodeCamp, DataCamp, Real Python, or the official docs again). Do not use content-farm or SEO blogs, personal blogs or unknown sites. Prefer the topics listed for each skill. Use one search per skill (the suggested search, or a better one, e.g. adding the official site's name). Then answer with one line per resource and nothing else:
RES | <skill exactly as given> | <resource title> | <url> | <kind: docs, course, tutorial, video, book or practice>
Use only URLs that appeared in your search results.`;
const userContent = gaps.map((g) => `Skill: ${g.skill}\nTopics: ${g.learning_topics.join('; ')}\nSuggested search: ${g.search_query}`).join('\n\n');

return [{
  json: {
    analysis: { summary: out.summary || '', gaps, hidden_strengths: strengths, weekly_task: out.weekly_task },
    cost_usd: map.cost_usd + cost,
    body: {
      model: settings.model_sonnet,
      max_tokens: 16000,
      system,
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: Math.min(settings.max_searches, gaps.length + 1) }],
      messages: [{ role: 'user', content: userContent }],
    },
  },
}];
