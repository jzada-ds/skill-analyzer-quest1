// ===== fit_tools.js: shared by Plan fit, Apply fit, Page check and Plan tailored CV =====
// (needs layout_model.js above it)
// The checked CV: { summary, items: [{ section, experience_id, heading, lines, bullets }], skills }.
// Every line has text, sources and relevance (must / nice / general). Lines are never
// deleted from it: a removed one gets "removed: true", so references to it stay valid.
// A reference names one line: S (summary), I2.h (heading of item 2), I2.l0 (line 0),
// I2.b1 (bullet 1), G3 (skill group 3).
const RELEVANCE_RANK = { general: 0, nice: 1, must: 2 };
const SECTION_ORDER = [
  ['education', 'EDUCATION'], ['skills', 'TECHNICAL SKILLS'], ['projects', 'PROJECTS'],
  ['work_experience', 'WORK EXPERIENCE'], ['military_service', 'MILITARY SERVICE'], ['activities', 'ACTIVITIES'],
];

// The model is within about 1.5 pt of the real page: aim 3 pt above the bottom margin
const FIT_SAFETY = 3;
const fitTarget = () => LAYOUT.page.height - LAYOUT.page.bottom - FIT_SAFETY;

const copy = (x) => JSON.parse(JSON.stringify(x));
const alive = (list) => list.filter((p) => !p.removed);
// An item's name: its heading up to the first "|"; an activity has no heading, its label names it
const itemName = (item) => (item.heading?.text || '').split(' | ')[0]
  || item.lines.find((l) => l.label)?.label || item.experience_id;

function partAt(checked, ref) {
  if (ref === 'S') return checked.summary;
  if (ref[0] === 'G') return checked.skills[+ref.slice(1)];
  const m = ref.match(/^I(\d+)\.(h|l|b)(\d*)$/);
  const item = checked.items[+m[1]];
  if (m[2] === 'h') return item.heading;
  return (m[2] === 'l' ? item.lines : item.bullets)[+m[3]];
}
const itemOf = (checked, ref) => checked.items[+ref.match(/^I(\d+)/)[1]];
function where(checked, ref) {
  if (ref === 'S') return 'Summary';
  if (ref[0] === 'G') return 'Skills';
  const item = itemOf(checked, ref);
  // A labeled line (an activity) names itself: say which section it is in
  if (partAt(checked, ref).label) return item.section.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return `"${itemName(item)}"`;
}

// The checked CV in the shape Render HTML draws (and measureCv measures), with refs
function toRenderCv(checked, master) {
  const itemBlocks = (section) => checked.items.flatMap((item, i) => {
    if (item.section !== section) return [];
    const lines = item.lines.map((l, j) => ({ ...l, ref: `I${i}.l${j}` })).filter((l) => !l.removed);
    const bullets = item.bullets.map((b, j) => ({ ...b, ref: `I${i}.b${j}` })).filter((b) => !b.removed);
    const plain = lines.filter((l) => !l.label);
    const labeled = lines.filter((l) => l.label);
    const blocks = [];
    if (item.heading.text || plain.length || bullets.length) {
      blocks.push({
        type: 'item', heading: item.heading.text, lines: plain.map((l) => l.text), bullets: bullets.map((b) => b.text),
        refs: { heading: `I${i}.h`, lines: plain.map((l) => l.ref), bullets: bullets.map((b) => b.ref) },
      });
    }
    for (const l of labeled) blocks.push({ type: 'labeled', pairs: [{ label: l.label, text: l.text }], refs: { text: l.ref } });
    return blocks;
  });
  const skillBlocks = checked.skills.map((g, i) => ({
    type: 'labeled',
    pairs: [{ label: g.label, text: g.skills.map((s) => (s.basic ? `basic ${s.name}` : s.name)).join(', ') }],
    refs: { text: `G${i}` },
  }));
  const languages = master.sections.find((s) => s.title.toUpperCase() === 'LANGUAGES')?.blocks || [];
  const sections = [
    { title: 'SUMMARY', blocks: checked.summary.text ? [{ type: 'paragraph', text: checked.summary.text, refs: { text: 'S' } }] : [] },
    ...SECTION_ORDER.map(([key, title]) => ({ title, blocks: key === 'skills' ? skillBlocks : itemBlocks(key) })),
    { title: 'LANGUAGES', blocks: languages },
  ].filter((s) => s.blocks.length);
  return { name: master.name, contact: master.contact, sections };
}

const measureChecked = (checked, master, compact) => measureCv(toRenderCv(checked, master), compact);

// A project or job heading takes one line (2026-12-10): "Name | technologies | date or grade".
// Code only says less, so the check stays valid: long tool names in their short form, then the
// technologies the posting does not ask for, from the last one; at least two stay.
// Education and military service keep their CV - master heading.
const SHORT_NAMES = [[/\bGitHub Actions\b/g, 'GitHub'], [/\bGoogle Cloud Platform\b/g, 'GCP'], [/\bAmazon Web Services\b/g, 'AWS'],
  [/\bMicrosoft Azure\b/g, 'Azure'], [/\bMicrosoft SQL Server\b/g, 'SQL Server']];
const headingFits = (text) => textWidth(text, LAYOUT.font, true) <= (LAYOUT.page.width - 2 * LAYOUT.page.side) * 0.99;
function oneLineHeading(text, wanted) {
  if (headingFits(text)) return text;
  const parts = text.split(' | ');
  if (parts.length < 2) return text;
  const tech = parts.findIndex((p, i) => i > 0 && p.includes(', '));
  if (tech < 0) return text;
  let list = parts[tech].split(', ');
  const build = () => parts.map((p, i) => (i === tech ? list.join(', ') : p)).join(' | ');
  list = [...new Set(list.map((t) => SHORT_NAMES.reduce((s, [re, to]) => s.replace(re, to), t)))];
  const asked = String(wanted || '').toLowerCase();
  while (!headingFits(build()) && list.length > 2) {
    const spare = list.map((t) => !asked.includes(t.toLowerCase())).lastIndexOf(true);
    list.splice(spare >= 0 ? spare : list.length - 1, 1);
  }
  return build();
}
function fitHeadings(checked, wanted, fit) {
  for (const item of checked.items) {
    if (['education', 'military_service'].includes(item.section) || !item.heading?.text) continue;
    const after = oneLineHeading(item.heading.text, wanted);
    if (after === item.heading.text) continue;
    fit.actions.push({ kind: 'heading', where: `"${itemName(item)}"`, before: item.heading.text, after });
    item.heading.text = after;
  }
}

// Lines one CV line takes on the page (bullet or plain line, with its bold label if any)
function linesOf(part, kind) {
  const full = LAYOUT.page.width - 2 * LAYOUT.page.side;
  const runs = part.label ? [{ text: `${part.label}:`, bold: true }, { text: ` ${part.text}`, bold: false }] : [{ text: part.text, bold: false }];
  if (kind === 'bullet') {
    const prefix = textWidth('•  ', LAYOUT.font, false);
    return wrap(runs, full - LAYOUT.bulletIndent.first - prefix, full - LAYOUT.bulletIndent.start, LAYOUT.font).length;
  }
  return wrap(runs, full, full, LAYOUT.font).length;
}

// The most characters a text may have to take "lines" lines (with a small safety margin)
function maxCharsFor(text, lines, kind, label) {
  const full = LAYOUT.page.width - 2 * LAYOUT.page.side;
  const prefix = textWidth('•  ', LAYOUT.font, false);
  const first = kind === 'bullet' ? full - LAYOUT.bulletIndent.first - prefix : full;
  const rest = kind === 'bullet' ? full - LAYOUT.bulletIndent.start : full;
  const capacity = first + Math.max(0, lines - 1) * rest - (label ? textWidth(`${label}: `, LAYOUT.font, true) : 0);
  const perChar = textWidth(text, LAYOUT.font, false) / Math.max(1, text.length);
  // Word wrap wastes about half a word per line
  return Math.floor((capacity - lines * 15) / perChar);
}

// Code removals, least relevant first: lines added to fill the page, then activities,
// then general, then nice. Never a heading, the summary, skills or education, and never the
// last bullet of a project: the CV always shows two.
// "must" lines are the very last resort, after tighter spacing.
function removalCandidates(checked) {
  const list = [];
  checked.items.forEach((item, i) => {
    if (item.section === 'education') return;
    const add = (part, ref, kind) => {
      if (part.removed) return;
      if (kind === 'bullet' && item.section === 'projects' && alive(item.bullets).length === 1) return;
      const rank = RELEVANCE_RANK[part.relevance] ?? 0;
      let tier = rank + 1; // general 1, nice 2, must 3
      if (part.added) tier = -1;
      else if (item.section === 'activities' && part.relevance !== 'must') tier = 0;
      list.push({ ref, kind, tier, i, j: +ref.match(/\d+$/)[0] });
    };
    item.lines.forEach((l, j) => add(l, `I${i}.l${j}`, 'line'));
    item.bullets.forEach((b, j) => add(b, `I${i}.b${j}`, 'bullet'));
  });
  // Least relevant first; within a tier, from the bottom of the page up and the last bullet first
  return list.sort((a, b) => a.tier - b.tier || b.i - a.i || b.j - a.j);
}

// Removes lines until the model says the CV ends by "target" (pt from the top of the page).
// Takes the least relevant tier first, from the bottom of the page up; but when one line of
// that tier alone is enough, the smallest such line, so no more is cut than needed.
// Records each step in fit.actions.
function removeToFit(checked, master, fit, target) {
  const removeOne = (c, relevance) => {
    const part = partAt(checked, c.ref);
    part.removed = true;
    fit.actions.push({
      kind: 'remove', where: where(checked, c.ref), relevance,
      before: part.label ? `${part.label}: ${part.text}` : part.text, lines: linesOf(part, c.kind),
    });
  };
  const pick = (list, need, pitch) => {
    const tier = list.filter((c) => c.tier === list[0].tier)
      .map((c) => ({ ...c, saves: linesOf(partAt(checked, c.ref), c.kind) * pitch + 1 }));
    const enough = tier.filter((c) => c.saves >= need).sort((a, b) => a.saves - b.saves);
    return enough[0] || tier[0];
  };
  for (;;) {
    const m = measureChecked(checked, master, fit.compact);
    if (m.end <= target) return m;
    const need = m.end - target;
    const soft = removalCandidates(checked).filter((c) => c.tier < 3);
    if (soft.length) {
      const c = pick(soft, need, m.pitch);
      const part = partAt(checked, c.ref);
      removeOne(c, part.added ? 'added' : part.relevance || 'general');
      continue;
    }
    if (!fit.compact) {
      fit.compact = true;
      fit.actions.push({ kind: 'compact' });
      continue;
    }
    const hard = removalCandidates(checked).filter((c) => c.tier === 3);
    if (!hard.length) return m; // nothing left to remove
    removeOne(pick(hard, need, m.pitch), 'must');
  }
}

// The facts by id, for the check and for Airtable's bullet_sources
function factMap(inv) {
  const fact = {};
  for (const e of inv.experience) {
    fact[e.id] = `${e.title} (${e.type}${e.url ? `, ${e.url}` : ''}): ${e.summary}`;
    for (const a of e.achievements) fact[a.id] = a.text;
  }
  for (const l of inv.cv_lines) fact[l.id] = `CV - master line: ${l.text}`;
  return fact;
}

// True when a CV line says the same words as one of its cited facts (ignoring case,
// punctuation, a bullet mark and the "CV - master line:" prefix): supported without the check
function repeatsFact(text, factTexts) {
  const norm = (s) => String(s || '').replace(/^CV - master line:\s*/, '').toLowerCase()
    .replace(/[^a-z0-9%²+#]+/g, ' ').trim();
  const line = norm(text);
  return line.length > 0 && factTexts.some((f) => f && norm(f) === line);
}

// The words of "before" that carry meaning and are missing from "after" (articles and other
// filler do not count; "incl." counts as "including", "&" as "and"; a word counts as kept
// when its first 4 letters are there, so "sites" keeps "site" and "readiness" keeps "ready")
const FILLER = new Set('a an the and or of to in on for with via by at as from into its their this that these was were is are be been being which who also'.split(' '));
function droppedWords(before, after) {
  const words = (s) => String(s).toLowerCase().replace(/\bincl\./g, 'including').replace(/&/g, ' and ')
    .split(/[^a-z0-9%²+#]+/).filter((w) => w && !FILLER.has(w));
  const stem = (w) => w.slice(0, 4);
  const kept = new Set(words(after).map(stem));
  return [...new Set(words(before).filter((w) => !kept.has(stem(w))))];
}

// Every line in the final CV with its sources (Tailored CVs.bullet_sources)
function bulletSources(checked, inv) {
  const fact = factMap(inv);
  const out = [];
  const add = (label, part) => {
    if (!part || part.removed || !part.text) return;
    out.push([`${label}: ${part.label ? `${part.label}: ` : ''}${part.text}`,
      ...(part.sources || []).map((s) => `    <- [${s}] ${fact[s] || '(no such fact)'}`)].join('\n'));
  };
  add('Summary', checked.summary);
  checked.items.forEach((item) => {
    const w = `${item.section} > ${itemName(item)}`;
    add(`${w} > heading`, item.heading);
    alive(item.lines).forEach((l, j) => add(`${w} > line ${j + 1}`, l));
    alive(item.bullets).forEach((b, j) => add(`${w} > bullet ${j + 1}`, b));
  });
  return out.join('\n\n');
}
// What the one-page fit did, as plain lines (Telegram escapes them, Airtable keeps them)
function describeFit(fit) {
  const L = (n) => `${n} line${n === 1 ? '' : 's'}`;
  const s = fit.start;
  const out = [];
  if (s.over_lines > 0) out.push(`Measured ${L(s.over_lines)} too long for one page, so:`);
  else if (fit.actions.some((a) => a.kind === 'fill' || a.kind === 'not_added')) out.push(`Measured ${L(s.free_lines)} free at the bottom of the page, so:`);
  else out.push(`Measured: fits one page as written (${L(s.free_lines)} free)${fit.actions.length ? '.' : ', nothing changed.'}`);
  for (const a of fit.actions) {
    if (a.kind === 'shorten') {
      out.push(`- Shortened in ${a.where} (${a.lines_before} → ${a.lines_after} lines), ${a.dropped?.length ? `dropped: ${a.dropped.join(', ')}` : 'no word lost'}: "${a.after}"`);
    }
    else if (a.kind === 'heading') out.push(`- Heading of ${a.where} cut to one line: "${a.after}"`);
    else if (a.kind === 'merge') out.push(`- Merged two bullets in ${a.where} into one (${a.lines_before} → ${a.lines_after} lines): "${a.after}"`);
    else if (a.kind === 'fill') out.push(`- Added to ${a.where}: "${a.after}"`);
    else if (a.kind === 'remove') out.push(`- Removed from ${a.where} (${a.relevance}): "${a.before}"`);
    else if (a.kind === 'compact') out.push('- Tighter spacing (the last resort)');
    else if (a.kind === 'kept') out.push(`- Left as it was in ${a.where} (${a.problem})`);
    else if (a.kind === 'not_added') out.push(`- Not added to ${a.where}, the check: ${a.problem}`);
    else if (a.kind === 'pdf') out.push(`- The PDF still spilled ${L(a.lines)} onto page 2, so code removed more:`);
  }
  return out;
}
// The same in a few words, for Telegram (Airtable keeps describeFit's full list): what was
// shortened and merged by item, and what was removed
function describeFitShort(fit) {
  const of = (...kinds) => fit.actions.filter((a) => kinds.includes(a.kind));
  const items = (list) => [...new Set(list.map((a) => a.where.replace(/"/g, '')))].join(', ');
  const out = [];
  if (of('shorten', 'heading').length) out.push(`Shortened: ${items(of('shorten', 'heading'))}`);
  if (of('merge').length) out.push(`Merged bullets: ${items(of('merge'))}`);
  if (of('fill').length) out.push(`Added bullets: ${items(of('fill'))}`);
  // Nothing is cut with "…": it looked like a message that stopped in the middle (2026-12-10).
  // A labeled line (an activity) is named by its label, a bullet is given in full
  for (const a of of('remove')) out.push(`Removed: ${a.where.startsWith('"') ? a.before : a.before.split(': ')[0]}`);
  if (of('compact').length) out.push('Tighter spacing');
  return out;
}
// ===== end of fit_tools.js =====
