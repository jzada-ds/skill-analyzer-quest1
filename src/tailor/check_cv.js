// Reads the tailored CV and lists every sourced line in it as a "claim" for the check:
// the line, where it sits, and the full text of each fact it cites.
const res = $input.first().json;
if (res.stop_reason === 'refusal') throw new Error(`Claude declined to write the CV: ${JSON.stringify(res.stop_details || {})}`);
if (res.stop_reason === 'max_tokens') throw new Error('The CV answer was cut off (max_tokens)');
if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason: ${res.stop_reason}`);
const tailored = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || 'null');
if (!tailored) throw new Error('The CV answer has no text');

const inv = $('Choose projects').first().json;
const fact = factMap(inv);
const titleOf = Object.fromEntries(inv.experience.map((e) => [e.id, e.title]));

// The projects section holds exactly the chosen projects, in their order. One that the answer
// left out, or left without bullets, is put back with its own lines
const isProject = new Set(inv.experience.filter((e) => e.type === 'Project').map((e) => e.id));
tailored.items = [
  ...tailored.items.filter((item) => item.section !== 'projects' && !isProject.has(item.experience_id)),
  ...inv.projects.map((p) => {
    const written = tailored.items.find((item) => item.experience_id === p.id && item.bullets.length);
    return written ? { ...written, section: 'projects' } : {
      section: 'projects', experience_id: p.id, lines: [], heading: copy(p.heading),
      bullets: copy(p.bullets).slice(0, 3).map((b) => ({ ...b, relevance: 'nice' })),
    };
  }),
];
if (inv.swap_note) tailored.change_notes = [inv.swap_note, ...tailored.change_notes];

// A project's heading is settled in code: its own name, and after it only parts of its own heading or
// technologies that its heading, its facts or its skills name. (The check refused a right heading that
// cited the CV line with the same technologies, 2026-12-10.) Anything else goes to the check.
function headingIsMine(item) {
  const project = inv.projects.find((p) => p.id === item.experience_id);
  if (!project) return false;
  const e = inv.experience.find((x) => x.id === item.experience_id);
  const norm = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim()} `;
  const own = project.heading.text.split(' | ').map(norm);
  const known = [project.heading.text, ...e.skills, ...e.achievements.map((a) => a.text)].map(norm);
  const [name, ...parts] = item.heading.text.split(' | ');
  return norm(name) === own[0] && parts.every((part) => own.includes(norm(part))
    || part.split(', ').every((tech) => norm(tech).trim() && known.some((k) => k.includes(norm(tech)))));
}

const claims = [];
const add = (path, part, kind, settled = false) => {
  const id = `K${claims.length + 1}`;
  part.claim_id = id; // so the check's verdict can be applied back to this exact line
  const text = part.label ? `${part.label}: ${part.text}` : part.text;
  claims.push({
    id,
    kind,
    where: path,
    text,
    // An id that does not exist cites nothing, so the check will not support the line
    sources: part.sources.map((s) => ({ id: s, text: fact[s] || '(no such fact)' })),
    // The same words as a fact it cites: supported without asking the check
    supported_by_code: settled || repeatsFact(text, part.sources.map((s) => fact[s])),
  });
};

add('Summary', tailored.summary, 'summary');
for (const item of tailored.items) {
  const where = `${item.section} > ${titleOf[item.experience_id] || item.experience_id}`;
  if (item.heading.text) add(`${where} > heading`, item.heading, 'heading', headingIsMine(item));
  item.lines.forEach((l, i) => add(`${where} > line ${i + 1}`, l, 'line'));
  item.bullets.forEach((b, i) => add(`${where} > bullet ${i + 1}`, b, 'bullet'));
}

const usage = res.usage || {};
return [{
  json: {
    tailored,
    claims,
    cost_usd: ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6,
  },
}];
