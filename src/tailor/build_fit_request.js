// The one-page fit, only when Plan fit found something for Claude: a targeted Sonnet
// call that edits just the planned lines, each with a measured character limit, or adds
// bullets from unused facts when there is room. Its edits are checked by Haiku next.
const settings = $('Settings').first().json;
const plan = $input.first().json;
const inv = $('Choose projects').first().json;
const analysis = $('Check analysis').first().json;
const fact = factMap(inv);
const checked = plan.checked_cv;

const facts = (ids) => ids.map((s) => `  [${s}] ${fact[s] || '(no such fact)'}`).join('\n');
const shown = (part) => (part.label ? `${part.label}: ${part.text}` : part.text);

// Five versions per edit, each a few percent shorter: Claude cannot count characters
// exactly, and the first versions are the ones that keep every word that carries meaning
const ladder = (max) => [1, 0.96, 0.92, 0.88, 0.84].map((f) => Math.floor(max * f));
const ladderText = (max) => `Give five versions, at most ${ladder(max).join(', ')} characters, in that order.`;

const taskText = plan.tasks.map((t) => {
  if (t.kind === 'shorten') {
    const part = partAt(checked, t.refs[0]);
    return [
      `<task id="${t.id}" kind="shorten" where=${JSON.stringify(t.where)} max_chars="${t.max_chars}">`,
      `Line now (${part.text.length} characters, ${t.lines_now} lines on the page): ${shown(part)}`,
      'Its facts:', facts(part.sources),
      `Say the same thing in at most ${t.max_chars} characters${part.label ? ' (the text after the label; the label stays)' : ''}, that is at least ${part.text.length - t.max_chars} characters shorter than now. ${ladderText(t.max_chars)}`,
      '</task>',
    ].join('\n');
  }
  if (t.kind === 'merge') {
    const [a, b] = t.refs.map((r) => partAt(checked, r));
    return [
      `<task id="${t.id}" kind="merge" where=${JSON.stringify(t.where)} max_chars="${t.max_chars}">`,
      `Bullet 1: ${a.text}`, `Bullet 2: ${b.text}`,
      'Their facts:', facts([...new Set([...a.sources, ...b.sources])]),
      `Combine them into one bullet of at most ${t.max_chars} characters (now ${a.text.length + b.text.length} together). Keep what matters most for this posting; you may drop the least relevant detail. ${ladderText(t.max_chars)}`,
      '</task>',
    ].join('\n');
  }
  // fill
  const expById = Object.fromEntries(inv.experience.map((e) => [e.id, e]));
  return [
    `<task id="F" kind="fill" budget_lines="${t.budget_lines}">`,
    `The page has room for ${t.budget_lines} more lines. Add new bullets, at most ${t.budget_lines} lines in total (a bullet of up to ${t.chars_per_line} characters takes one line, up to ${t.chars_per_line * 2} takes two). Add only what proves the posting's requirements; adding nothing is fine. Each bullet goes under one of these items (experience_id), from its unused facts:`,
    ...t.items.map((c) => {
      const item = checked.items.find((i) => i.experience_id === c.experience_id);
      return [
        `- ${c.experience_id} "${c.name}"`,
        `  Its bullets now: ${alive(item.bullets).map((b) => b.text).join(' / ') || '-'}`,
        '  Unused facts:', facts(c.unused).replace(/^/gm, '  '),
      ].join('\n');
    }),
    '</task>',
  ].join('\n');
}).join('\n\n');

const system = `You make small edits to a tailored CV that has already been written and checked, so that it fits one A4 page exactly. The CV goes to a real employer, so the hard rule stays: no fabrication. Every edited or new line must say only what its cited facts state, and names the ids of the facts it uses.

Do only the tasks below, nothing else.
- shorten: the line said more tightly. Every fact stays.
- merge: one bullet that replaces two.
- fill: new bullets (each with the experience_id of its item), within the line budget. A fact whose id has a B (such as E3.B2) is a CV line the person approved: use it word for word.

Keep the style of the CV: a bullet stays one complete sentence that starts with a past-tense verb and ends with a period. No semicolons, no strings of fragments, and "and" stays before the last item of a list.

How to shorten without losing anything: keep every verb, qualifier, name, number and technology ("trained and onboarded", "Gold honorable discharge", "diagnosed and repaired" all stay whole). Save characters only on wording that carries no fact: a shorter phrasing of the same idea ("to keep sites operationally ready" -> "for site readiness"), filler ("in order to" -> "to", "that were" -> nothing), digits for numbers. Abbreviations such as "incl." and "&" only in the shortest versions. Only when the shortest limits leave no other way may a version drop the least important word.

For shorten and merge give five versions with the character limits stated in the task, longest first. Count carefully: the first version must already be within its limit. Code measures every version on the page and uses the one that keeps the most and still fits, so every version must be complete and correct. For fill, give one version per new bullet.

For each edit give task_id, experience_id (for fill; an empty string otherwise), versions, sources (fact ids, the same for all versions) and relevance for the posting: "must" when it proves a Must requirement, "nice" for a Nice to have, "general" otherwise. Return exactly one edit for each shorten and merge task. Write in English.`;

const reqText = analysis.requirements.map((r) => `- [${r.importance}] ${r.name}: ${r.match_level}`).join('\n');
const userContent = [
  `<posting>${analysis.job_title} at ${analysis.company}</posting>`, '',
  '<requirements>', reqText, '</requirements>', '',
  taskText, '',
  'Do the tasks.',
].join('\n');

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['edits'],
  properties: {
    edits: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['task_id', 'experience_id', 'versions', 'sources', 'relevance'],
        properties: {
          task_id: { type: 'string', enum: plan.tasks.map((t) => t.id) },
          experience_id: { type: 'string' },
          versions: { type: 'array', items: { type: 'string' }, description: 'shorten and merge: five versions, longest first; fill: one' },
          sources: { type: 'array', items: { type: 'string' } },
          relevance: { type: 'string', enum: ['must', 'nice', 'general'] },
        },
      },
    },
  },
};

return [{
  json: {
    body: {
      model: settings.model_sonnet,
      max_tokens: 16000,
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: userContent }],
      // Low effort: counting characters for 25 versions made Sonnet 5.5 think past 16,000 tokens
      // (2026-12-09). The code measures every version anyway.
      output_config: { format: { type: 'json_schema', schema }, effort: 'low' },
    },
  },
}];
