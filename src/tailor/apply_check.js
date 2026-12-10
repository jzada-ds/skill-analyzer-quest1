// Applies the check to the tailored CV:
//   unsupported bullet or line -> removed
//   unsupported heading        -> replaced by the item's title from the inventory
//   unsupported summary        -> replaced by the summary of CV - master
// Every removal is listed for the Telegram reply. The checked CV (with sources and
// relevance) goes to Plan fit, which measures it against one page.
const res = $input.first().json;
if (res.stop_reason === 'refusal') throw new Error(`The check declined: ${JSON.stringify(res.stop_details || {})}`);
if (res.stop_reason === 'max_tokens') throw new Error('The check was cut off (max_tokens)');
if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason in the check: ${res.stop_reason}`);
const verdicts = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || '{"results":[]}').results;

const checkCv = $('Check CV').first().json;
const { tailored, claims } = checkCv;
const inv = $('Choose projects').first().json;
const analysis = $('Check analysis').first().json;
const master = $('Parse CV').first().json.cv;

const cost = checkCv.cost_usd + ((res.usage?.input_tokens || 0) * 0.1 + (res.usage?.output_tokens || 0) * 0.5) / 1e6;

const verdict = Object.fromEntries(verdicts.map((v) => [v.claim_id, v]));
for (const c of claims) if (c.supported_by_code) verdict[c.id] = { supported: true, problem: '' };
// A claim the check skipped is not proven: it is treated like an unsupported one
const ok = (part) => verdict[part.claim_id]?.supported === true;
const why = (part) => verdict[part.claim_id]?.problem || 'not checked';
const removed = [];
const exp = Object.fromEntries(inv.experience.map((e) => [e.id, e]));
const strip = ({ claim_id, ...part }) => part; // checked_cv: the line without the check's id

// ---------- summary
const masterSummary = master.sections.find((s) => s.title.toUpperCase() === 'SUMMARY')?.blocks.find((b) => b.type === 'paragraph')?.text || '';
let summary = strip(tailored.summary);
if (!ok(tailored.summary)) {
  removed.push({ what: 'Summary (replaced by the CV - master summary)', text: summary.text, problem: why(tailored.summary) });
  summary = { text: masterSummary, sources: inv.cv_lines.filter((l) => masterSummary.includes(l.text)).map((l) => l.id) };
}

// ---------- the heading of an item in CV - master (with its dates): the words of the title
// that appear in it decide, within the same section
const MASTER_SECTION = { education: 'EDUCATION', projects: 'PROJECTS', work_experience: 'WORK EXPERIENCE', military_service: 'MILITARY SERVICE' };
const words = (s) => new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
function masterHeading(item, title) {
  // A project: its own heading, from CV - master or from the text I approved
  const project = inv.projects.find((p) => p.id === item.experience_id);
  if (project) return { ...project.heading };
  const section = master.sections.find((s) => s.title.toUpperCase() === MASTER_SECTION[item.section]);
  const headings = (section?.blocks || []).filter((b) => b.type === 'item' && b.heading).map((b) => b.heading);
  const want = words(title);
  const scored = headings.map((h) => ({ h, score: [...words(h)].filter((w) => want.has(w)).length })).sort((a, b) => b.score - a.score);
  const text = scored[0]?.score > 0 ? scored[0].h : headings.length === 1 ? headings[0] : null;
  if (!text) return null;
  const line = inv.cv_lines.find((l) => l.text.trim() === text.trim());
  return { text, sources: line ? [line.id] : [item.experience_id] };
}

// A project that lost every bullet to the check shows two of its own CV lines instead
function withOwnLines(item, bullets) {
  const project = inv.projects.find((p) => p.id === item.experience_id);
  return bullets.length || !project ? bullets : project.bullets.slice(0, 2).map((b) => ({ ...b, relevance: 'nice' }));
}

// ---------- items: keep what the check supports
const items = tailored.items.map((item) => {
  const title = exp[item.experience_id]?.title || '';
  let heading = strip(item.heading);
  const fromMaster = masterHeading(item, title);
  if (fromMaster && ['education', 'military_service'].includes(item.section)) {
    // The degree and the army keep their CV - master heading, years included, as they are
    heading = fromMaster;
  } else if (heading.text && !ok(item.heading)) {
    removed.push({ what: `Heading of "${title}" (replaced by its ${fromMaster ? 'own CV heading' : 'title'})`, text: heading.text, problem: why(item.heading) });
    heading = fromMaster || { text: title, sources: [item.experience_id] };
  }
  const keep = (part, what) => {
    if (ok(part)) return true;
    removed.push({ what: `${what} in "${title}"`, text: part.text, problem: why(part) });
    return false;
  };
  return {
    section: item.section,
    experience_id: item.experience_id,
    heading,
    lines: item.lines.filter((l) => keep(l, 'Line')).map(strip),
    bullets: withOwnLines(item, item.bullets.filter((b) => keep(b, 'Bullet')).map(strip)),
  };
});

// Skills section: only names of skills I have evidence for (unknown names are dropped and reported)
const allowed = Object.fromEntries(inv.cv_skill_names.map((n) => [n.toLowerCase(), n]));
const skills = tailored.skills.map((g) => ({
  label: g.label,
  skills: g.skills.filter((s) => {
    if (allowed[s.name.trim().toLowerCase()]) return true;
    removed.push({ what: `Skill in "${g.label}"`, text: s.name, problem: 'not a skill in the inventory (or a spoken language, which has its own section)' });
    return false;
  }).map((s) => ({ name: allowed[s.name.trim().toLowerCase()], basic: s.basic })),
})).filter((g) => g.skills.length);

const checkedCv = { summary, items, skills, change_notes: tailored.change_notes };

const clean = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const title = clean(`CV - ${analysis.company} - ${analysis.job_title}`).slice(0, 120);

return [{
  json: {
    title,
    checked_cv: checkedCv,
    removed,
    cost,
    change_notes: tailored.change_notes,
    checked: claims.length,
  },
}];
