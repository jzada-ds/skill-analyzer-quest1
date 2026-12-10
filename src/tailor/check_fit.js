// Reads the fit edits and lists every version of each as a claim for the Haiku check (same
// check as the CV lines): a version the check does not support is not used.
// Apply fit measures the supported versions and takes the one that keeps the most words and saves a line.
const res = $input.first().json;
if (res.stop_reason === 'refusal') throw new Error(`Claude declined the fit edits: ${JSON.stringify(res.stop_details || {})}`);
if (res.stop_reason === 'max_tokens') throw new Error('The fit answer was cut off (max_tokens)');
if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason in the fit: ${res.stop_reason}`);
const answer = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || '{"edits":[]}');

const plan = $('Plan fit').first().json;
const inv = $('Choose projects').first().json;
const fact = factMap(inv);
const taskById = Object.fromEntries(plan.tasks.map((t) => [t.id, t]));
const fillItems = new Set((taskById.F?.items || []).map((c) => c.experience_id));

const edits = [];
const seen = new Set();
let k = 0;
for (const e of answer.edits || []) {
  const task = taskById[e.task_id];
  const versions = [...new Set((e.versions || []).map((v) => v.trim()).filter(Boolean))].slice(0, task?.kind === 'fill' ? 1 : 5);
  if (!task || !versions.length) continue;
  if (task.kind !== 'fill') {
    if (seen.has(task.id)) continue; // one edit per shorten or merge task
    seen.add(task.id);
  } else if (!fillItems.has(e.experience_id)) {
    continue; // a bullet for an item that was not offered
  }
  edits.push({ ...e, versions: versions.map((text) => ({ text, claim_id: `K${++k}` })) });
}

const claims = edits.flatMap((e) => {
  const task = taskById[e.task_id];
  return e.versions.map((v) => ({
    id: v.claim_id,
    kind: task.kind === 'fill' ? 'bullet' : task.kind,
    where: task.kind === 'fill' ? `new bullet in ${e.experience_id}` : task.where,
    text: v.text,
    sources: e.sources.map((s) => ({ id: s, text: fact[s] || '(no such fact)' })),
    supported_by_code: repeatsFact(v.text, e.sources.map((s) => fact[s])),
  }));
});

const usage = res.usage || {};
return [{
  json: {
    edits,
    claims,
    cost_usd: ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6,
  },
}];
