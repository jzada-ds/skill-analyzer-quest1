// Applies the one-page fit and hands the final CV to Render HTML:
//   1. Claude's edits: of the versions the check supports that save a line, the one that
//      loses the fewest words
//      (when none does, the original line stays as it was)
//   2. measures again; if it is still too long, code removes the least relevant lines
//      (lines added to fill first, then activities, general, nice), tighter spacing last
const plan = $('Plan fit').first().json;
const master = $('Parse CV').first().json.cv;
const checked = copy(plan.checked_cv);
const fit = copy(plan.fit);

if ($('Check fit').isExecuted) {
  const res = $input.first().json; // the Haiku check of the edits
  if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason in the fit check: ${res.stop_reason}`);
  const verdicts = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || '{"results":[]}').results;
  const verdict = Object.fromEntries(verdicts.map((v) => [v.claim_id, v]));
  const cf = $('Check fit').first().json;
  for (const c of cf.claims) if (c.supported_by_code) verdict[c.id] = { supported: true, problem: '' };
  fit.cost += cf.cost_usd + ((res.usage?.input_tokens || 0) * 0.1 + (res.usage?.output_tokens || 0) * 0.5) / 1e6;
  const taskById = Object.fromEntries(plan.tasks.map((t) => [t.id, t]));

  const ok = (v) => verdict[v.claim_id]?.supported === true;
  const problems = (e) => [...new Set(e.versions.filter((v) => !ok(v)).map((v) => verdict[v.claim_id]?.problem || 'not checked'))].join('; ');
  // Of the supported versions that take fewer lines than "before": the one that drops the
  // fewest meaningful words of the original, then the longest
  const best = (e, kind, before, label, original) => e.versions
    .filter(ok)
    .map((v) => ({ text: v.text, lines: linesOf({ text: v.text, label }, kind), dropped: droppedWords(original, v.text) }))
    .filter((v) => v.lines < before)
    .sort((x, y) => x.dropped.length - y.dropped.length || y.text.length - x.text.length)[0];

  for (const e of cf.edits) {
    const task = taskById[e.task_id];
    const why = () => (e.versions.some(ok) ? 'no version saved a line' : `the check: ${problems(e)}`);
    if (task.kind === 'shorten') {
      const part = partAt(checked, task.refs[0]);
      const kind = task.refs[0].includes('.b') ? 'bullet' : 'line';
      const before = linesOf(part, kind);
      const v = best(e, kind, before, part.label, part.text);
      if (!v) {
        fit.actions.push({ kind: 'kept', where: task.where, before: part.text, problem: why() });
        continue;
      }
      fit.actions.push({ kind: 'shorten', where: task.where, before: part.text, after: v.text, lines_before: before, lines_after: v.lines, dropped: v.dropped });
      Object.assign(part, { text: v.text, sources: e.sources.length ? e.sources : part.sources });
    } else if (task.kind === 'merge') {
      const [a, b] = task.refs.map((r) => partAt(checked, r));
      const before = linesOf(a, 'bullet') + linesOf(b, 'bullet');
      const v = best(e, 'bullet', before, undefined, `${a.text} ${b.text}`);
      if (!v) {
        fit.actions.push({ kind: 'kept', where: task.where, before: `${a.text} / ${b.text}`, problem: why() });
        continue;
      }
      fit.actions.push({ kind: 'merge', where: task.where, before: `${a.text} / ${b.text}`, after: v.text, lines_before: before, lines_after: v.lines });
      a.relevance = RELEVANCE_RANK[b.relevance] > RELEVANCE_RANK[a.relevance] ? b.relevance : a.relevance;
      Object.assign(a, { text: v.text, sources: e.sources });
      b.removed = true;
    } else {
      const item = checked.items.find((i) => i.experience_id === e.experience_id);
      const v = e.versions[0];
      if (!ok(v)) {
        fit.actions.push({ kind: 'not_added', where: `"${itemName(item)}"`, after: v.text, problem: problems(e) });
        continue;
      }
      item.bullets.push({ text: v.text, sources: e.sources, relevance: e.relevance, added: true });
      fit.actions.push({ kind: 'fill', where: `"${itemName(item)}"`, after: v.text, lines_after: linesOf({ text: v.text }, 'bullet') });
    }
  }
}

// Whatever is still too long: code removes by relevance (and an added bullet that does not fit)
const m = removeToFit(checked, master, fit, fitTarget());
fit.end = { over_lines: Math.round((Math.max(0, m.end - fitTarget()) / m.pitch) * 10) / 10, free_lines: Math.round((Math.max(0, fitTarget() - m.end) / m.pitch) * 10) / 10 };
// An added bullet removed again is not news: drop the pair from the report
fit.actions = fit.actions.filter((a, i, all) => !(a.kind === 'fill' && all.some((r) => r.kind === 'remove' && r.relevance === 'added' && r.before === a.after)))
  .filter((a) => !(a.kind === 'remove' && a.relevance === 'added'));

return [{
  json: {
    cv: toRenderCv(checked, master),
    title: plan.title,
    fit,
    checked_cv: checked,
  },
}];
