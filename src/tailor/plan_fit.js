// One page is a hard rule. Before any Doc is made, code measures the checked CV
// line by line (layout_model.js, calibrated on real PDFs) and plans the smallest change:
//   it fits, with fewer than 3 lines free -> nothing to do
//   3 or more lines free                  -> Claude may add bullets from unused facts (fill)
//   too long                              -> lossless first: Claude shortens bullets whose last
//                                            line holds only a few words (saves a line, keeps
//                                            every fact), then merges two bullets into one;
//                                            whatever is still missing, Apply fit removes by
//                                            relevance in code (activities, general, nice)
const prev = $input.first().json;
const master = $('Parse CV').first().json.cv;
const inv = $('Choose projects').first().json;
const checked = copy(prev.checked_cv);
const actions = [];
// Headings first: each on one line, whatever the length of the page
const { requirements } = $('Check analysis').first().json;
fitHeadings(checked, requirements.map((r) => r.name).join(', '), { actions });
const m = measureChecked(checked, master, false);
const target = fitTarget();
const over = Math.max(0, m.end - target);
const free = Math.max(0, target - m.end);
const lines = (pt) => Math.round((pt / m.pitch) * 10) / 10;

const fit = {
  start: { over_lines: lines(over), free_lines: lines(free) },
  actions,
  compact: false,
  pdf_rounds: 0,
  cost: prev.cost,
  check_removed: prev.removed,
};
const tasks = [];
const rank = (part) => RELEVANCE_RANK[part.relevance] ?? 0;
const kindOf = (ref) => (ref.includes('.b') ? 'bullet' : 'line');

if (over > 0) {
  // ---------- 1. Lossless: a line whose last row holds a few words loses that row when
  // it is said a little tighter. Least relevant first, then the emptiest last row.
  const widows = m.paragraphs
    .filter((p) => p.ref && p.ref[0] !== 'G' && !p.ref.endsWith('.h') && p.lines >= 2 && p.lastLine <= 0.35 * p.width)
    .map((p) => ({ p, part: partAt(checked, p.ref) }))
    .sort((a, b) => (a.p.ref === 'S' ? 1 : rank(a.part)) - (b.p.ref === 'S' ? 1 : rank(b.part)) || a.p.lastLine - b.p.lastLine);
  let saved = 0;
  const used = new Set();
  for (const { p, part } of widows) {
    // Enough already, plus one spare: Claude may miss a target, and a lossless edit costs nothing
    if (saved >= over + m.pitch) break;
    tasks.push({
      id: `A${tasks.length + 1}`, kind: 'shorten', refs: [p.ref], where: where(checked, p.ref),
      lines_now: p.lines, max_chars: maxCharsFor(part.text, p.lines - 1, kindOf(p.ref), part.label),
    });
    used.add(p.ref);
    saved += m.pitch;
  }

  // ---------- 2. Merge: two bullets of one item become one sentence, one line shorter than both
  if (saved < over) {
    const pairs = [];
    checked.items.forEach((item, i) => {
      if (item.section === 'education') return;
      const live = item.bullets.map((b, j) => ({ b, ref: `I${i}.b${j}` })).filter((x) => !x.b.removed);
      for (let k = 0; k + 1 < live.length; k++) {
        const [x, y] = [live[k], live[k + 1]];
        if (used.has(x.ref) || used.has(y.ref)) continue;
        const total = linesOf(x.b, 'bullet') + linesOf(y.b, 'bullet');
        pairs.push({ refs: [x.ref, y.ref], i, total, rank: Math.max(rank(x.b), rank(y.b)) });
      }
    });
    pairs.sort((a, b) => a.rank - b.rank || b.i - a.i);
    for (const pair of pairs) {
      if (saved >= over) break;
      if (pair.refs.some((r) => used.has(r))) continue;
      const text = pair.refs.map((r) => partAt(checked, r).text).join(' ');
      tasks.push({
        id: `A${tasks.length + 1}`, kind: 'merge', refs: pair.refs, where: where(checked, pair.refs[0]),
        lines_now: pair.total, max_chars: maxCharsFor(text, pair.total - 1, 'bullet'),
      });
      pair.refs.forEach((r) => used.add(r));
      saved += m.pitch + LAYOUT.spacing.normal.bulletTop;
    }
  }
} else if (free >= 3 * m.pitch) {
  // ---------- Fill: facts of the items on the CV that no line uses yet
  const cited = new Set();
  const cite = (part) => (part?.sources || []).forEach((s) => cited.add(s));
  cite(checked.summary);
  checked.items.forEach((item) => [item.heading, ...item.lines, ...item.bullets].forEach(cite));
  const expById = Object.fromEntries(inv.experience.map((e) => [e.id, e]));
  const candidates = checked.items
    .filter((item) => ['projects', 'work_experience', 'military_service'].includes(item.section))
    .map((item) => ({ item, unused: (expById[item.experience_id]?.achievements || []).filter((a) => !cited.has(a.id)) }))
    .filter((c) => c.unused.length && alive(c.item.bullets).length < 4);
  if (candidates.length) {
    const sample = checked.items.flatMap((item) => item.bullets.map((b) => b.text)).join(' ') || 'x';
    tasks.push({
      id: 'F', kind: 'fill', where: 'free space',
      budget_lines: Math.floor(free / m.pitch) - 1,
      chars_per_line: maxCharsFor(sample, 1, 'bullet'),
      items: candidates.map((c) => ({ experience_id: c.item.experience_id, name: itemName(c.item), unused: c.unused.map((a) => a.id) })),
    });
  }
}
fit.tasks = tasks.map((t) => ({ id: t.id, kind: t.kind, where: t.where, lines_now: t.lines_now, max_chars: t.max_chars }));

return [{
  json: {
    title: prev.title,
    change_notes: prev.change_notes,
    checked: prev.checked,
    checked_cv: checked,
    tasks,
    fit,
    needs_claude: tasks.length > 0,
  },
}];
