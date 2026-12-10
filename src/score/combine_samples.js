// Combines the 5 independent Haiku judgments into one result (instead of trusting a single call).
//   Per requirement: p = (Met + 0.5 x Partial) / votes, and the majority level (a tie goes to Partial).
//   Per sample: the score (Must weighs 2, Nice to have 1; Met 1, Partial 0.5, Missing 0)
//   and its recommendation (Apply >= 70, Stretch >= 45, else Skip; 2+ Musts missing -> at most Stretch).
//   Score = the mean of the sample scores, with their lowest and highest as the range.
//   Recommendation = the majority of the samples; a split of 3/2 or closer is marked borderline.
// The output keeps the shape the old "Check analysis" had, so 04's later steps read it unchanged.
// Logistics (kind Other) were not judged: they come out apart, as "check yourself".
// Location: locationFit (location.js, added before this code) gives the distance from home and
// a factor that orders suggestions; priority = score x factor. The score itself stays pure fit.
const asked = $('Build judge requests').all().map((i) => i.json);
const meta = asked[0];
const requirements = meta.requirements;
const ids = new Set(requirements.map((r) => r.id));

const WEIGHT = { Must: 2, 'Nice to have': 1 };
const EARN = { Met: 1, Partial: 0.5, Missing: 0 };
const recommend = (score, mustMissing) => {
  const r = score >= 70 ? 'Apply' : score >= 45 ? 'Stretch' : 'Skip';
  return r === 'Apply' && mustMissing >= 2 ? 'Stretch' : r;
};

// ---------- read the samples; a failed or incomplete call is left out (at least 3 must be usable)
let judgeCost = 0;
const samples = [];
const problems = [];
for (const item of $input.all()) {
  const res = item.json;
  const usage = res.usage || {};
  judgeCost += ((usage.input_tokens || 0) * 0.1 + (usage.output_tokens || 0) * 0.5) / 1e6;
  if (res.error || res.stop_reason !== 'end_turn') {
    problems.push(res.error?.message || res.stop_reason || 'no answer');
    continue;
  }
  let out;
  try {
    out = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || 'null');
  } catch (e) {
    problems.push('unreadable JSON');
    continue;
  }
  const byId = {};
  for (const j of out?.judgments || []) if (ids.has(j.id) && !byId[j.id]) byId[j.id] = j;
  if (Object.keys(byId).length < ids.size) {
    problems.push(`judged ${Object.keys(byId).length} of ${ids.size} requirements`);
    continue;
  }
  let total = 0;
  let earned = 0;
  let mustMissing = 0;
  for (const r of requirements) {
    const level = byId[r.id].match_level;
    total += WEIGHT[r.importance];
    earned += WEIGHT[r.importance] * EARN[level];
    if (r.importance === 'Must' && level === 'Missing') mustMissing += 1;
  }
  const score = (100 * earned) / total;
  samples.push({ byId, score, recommendation: recommend(score, mustMissing), strengths: out.strengths || [], projects: [...new Set(out.best_projects || [])].slice(0, 2) });
}
if (samples.length < 3) throw new Error(`Only ${samples.length} of ${asked.length} judgments were usable: ${problems.join('; ')}`);

// ---------- per requirement: probability, majority level, and evidence from a sample that agrees
const combined = requirements.map((r) => {
  const votes = samples.map((s) => s.byId[r.id]);
  const n = (level) => votes.filter((v) => v.match_level === level).length;
  const counts = { Met: n('Met'), Partial: n('Partial'), Missing: n('Missing') };
  const top = Math.max(...Object.values(counts));
  const leaders = Object.keys(counts).filter((k) => counts[k] === top);
  const level = leaders.length === 1 ? leaders[0] : 'Partial';
  const agree = votes.find((v) => v.match_level === level) || votes[0];
  const { id, ...rest } = r;
  return {
    ...rest,
    match_level: level,
    match_probability: Math.round(((counts.Met + 0.5 * counts.Partial) / votes.length) * 100) / 100,
    votes: counts,
    evidence: agree.evidence,
    experience_ids: agree.experience_ids,
  };
});

// ---------- the score and the recommendation
const scores = samples.map((s) => s.score);
const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
const tally = {};
for (const s of samples) tally[s.recommendation] = (tally[s.recommendation] || 0) + 1;
const order = ['Apply', 'Stretch', 'Skip'];
const best = Math.max(...Object.values(tally));
// A tie between two recommendations goes to the one nearer the middle (Stretch), else the lower one
const tied = order.filter((r) => tally[r] === best);
const recommendation = tied.length === 1 ? tied[0] : tied.includes('Stretch') ? 'Stretch' : tied[tied.length - 1];
const closest = [...samples].sort((a, b) => Math.abs(a.score - mean) - Math.abs(b.score - mean))[0];

// The strongest matches, for the reply: requirements most judges found Met, Must first, each with
// its short proof (from the sample nearest the mean that gave one)
const idOf = Object.fromEntries(requirements.map((r) => [r.name, r.id]));
const strengths = combined
  .filter((r) => r.match_level === 'Met')
  .sort((x, y) => WEIGHT[y.importance] - WEIGHT[x.importance] || y.match_probability - x.match_probability)
  .slice(0, 4)
  .map((r) => ({
    name: r.name,
    proof: [closest, ...samples].flatMap((s) => s.strengths).find((s) => s.id === idOf[r.name])?.proof || '',
  }));

// How many judges chose each project for the CV; empty when the caller did not ask
const projectVotes = {};
for (const id of samples.flatMap((s) => s.projects)) projectVotes[id] = (projectVotes[id] || 0) + 1;

const settings = $('Settings').first().json;
const { posting } = settings;
// The place from the posting's text, or from the source's own data when the text does not give one
// that can be measured (WorkFinder keeps the city outside the text, 2026-12-10)
const work_mode = meta.work_mode && meta.work_mode !== 'Unknown' ? meta.work_mode : posting.work_mode || 'Unknown';
const places = [meta.location, posting.location].filter(Boolean);
const location = places.find((l) => locationFit(l, work_mode).km != null) || places[0] || '';
const place = locationFit(location, work_mode);
return [{
  json: {
    job_title: posting.title || meta.job_title || 'Untitled role',
    company: posting.company || meta.company || 'Unknown company',
    position_level: meta.position_level,
    role_field: meta.role_field || 'Other',
    location,
    work_mode,
    distance_km: place.km,
    location_factor: place.factor,
    location_relevant: place.relevant,
    location_note: place.note,
    priority: Math.round(mean * place.factor),
    requirements: combined,
    logistics: (meta.logistics || []).map((r) => ({ ...r, match_level: null, match_probability: null })),
    // Asked for, not scored (2026-12-09)
    soft_skills: (meta.soft_skills || []).map((r) => ({ ...r, match_level: null, match_probability: null })),
    strengths,
    project_votes: projectVotes,
    score: Math.round(mean),
    score_low: Math.round(Math.min(...scores)),
    score_high: Math.round(Math.max(...scores)),
    recommendation,
    agreement: `${best}/${samples.length}`,
    borderline: best / samples.length <= 0.6,
    must_missing: combined.filter((r) => r.importance === 'Must' && r.match_level === 'Missing').map((r) => r.name),
    requirements_cached: Boolean(meta.cached),
    text_hash: settings.text_hash,
    samples_used: samples.length,
    sample_problems: problems,
    cost_usd: meta.extract_cost + judgeCost,
  },
}];
