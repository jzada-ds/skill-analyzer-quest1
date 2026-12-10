// Chooses the two projects of this CV, at no extra cost: each of the 5 judges of 05 - score posting
// also named the two projects that fit the posting best.
//   Start: the projects of CV - master.
//   Swap:  another approved project comes in when at least 4 of 5 judges chose it and it has at least
//          2 votes more than the project it replaces. Otherwise CV - master's projects stay.
// Output: the inventory in the shape of Build inventory, with the two chosen projects only, so every
// later step (write, check, fit, Airtable) reads its facts from here. A project that is not on
// CV - master carries its approved lines instead of the raw facts.
const COUNT = 2;
const inv = $('Build inventory').first().json;
const master = $('Parse CV').first().json.cv;
const analysis = $('Check analysis').first().json;

const candidates = projectCandidates(master, inv);
const voted = analysis.project_votes || {};
const judges = analysis.samples_used || 0;
const votes = (p) => voted[p.id] || 0;
// Tie-break: how much of the posting the judges proved with this project (Must counts twice)
const proof = (p) => analysis.requirements
  .filter((r) => r.match_level !== 'Missing' && (r.experience_ids || []).includes(p.id))
  .reduce((n, r) => n + (r.importance === 'Must' ? 2 : 1) * (r.match_level === 'Met' ? 1 : 0.5), 0);
const strongest = (a, b) => votes(b) - votes(a) || proof(b) - proof(a); // the sort is stable: then the CV's order

const chosen = candidates.filter((p) => p.on_master).sort(strongest).slice(0, COUNT);
const others = candidates.filter((p) => !chosen.includes(p)).sort(strongest);
// Fewer than two projects on CV - master: the strongest others complete them
while (chosen.length < COUNT && others.length) chosen.push(others.shift());

const enough = Math.ceil(judges * 0.8); // 4 of 5
const lead = Math.ceil(judges * 0.4); // 2 of 5
const swaps = [];
for (const p of others) {
  const weakest = chosen.filter((c) => !swaps.some((s) => s.in === c)).sort(strongest).pop();
  if (!weakest || !judges || votes(p) < enough || votes(p) - votes(weakest) < lead) break;
  chosen[chosen.indexOf(weakest)] = p;
  swaps.push({ in: p, out: weakest });
}
chosen.sort(strongest);

// ---------- the inventory of this CV
const byId = Object.fromEntries(chosen.map((p) => [p.id, p]));
const experience = inv.experience.filter((e) => e.type !== 'Project' || byId[e.id]).map((e) => {
  const p = byId[e.id];
  if (!p || p.on_master) return e;
  const achievements = p.bullets.map((b) => ({ id: b.sources[0], text: b.text, sources: 'approved CV text' }));
  return {
    ...e,
    summary: '',
    achievements,
    text: [
      `[${e.id}] ${e.title} (type: Project; approved CV text)`,
      `  [${p.heading.sources[0]}] Heading: ${p.heading.text}`,
      ...achievements.map((a) => `  [${a.id}] ${a.text}`),
    ].join('\n'),
  };
});
// The CV - master lines of a project that is not on this CV are left out too
const left = new Set(candidates.filter((p) => p.on_master && !byId[p.id]).flatMap((p) => [p.heading, ...p.bullets]).flatMap((l) => l.sources));
const cvLines = inv.cv_lines.filter((l) => !left.has(l.id));

return [{
  json: {
    ...inv,
    experience,
    // The approved headings are CV lines as well: the check looks them up here
    cv_lines: [...cvLines, ...chosen.filter((p) => !p.on_master).map((p) => ({ id: p.heading.sources[0], text: p.heading.text }))],
    prompt_text: {
      ...inv.prompt_text,
      experience: experience.map((e) => e.text).join('\n\n'),
      cv: cvLines.map((l) => `[${l.id}] ${l.text}`).join('\n'),
    },
    projects: chosen,
    swap_note: swaps.length
      ? `Projects: ${swaps.map((s) => s.in.name).join(' and ')} instead of ${swaps.map((s) => s.out.name).join(' and ')}`
      : '',
    project_votes: candidates.map((p) => ({ id: p.id, name: p.name, on_master: p.on_master, votes: votes(p), proof: proof(p), chosen: Boolean(byId[p.id]) })),
  },
}];
