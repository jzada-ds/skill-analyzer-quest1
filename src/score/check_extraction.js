// Reads Sonnet's list of requirements
const res = $input.first().json;
if (res.stop_reason === 'refusal') throw new Error(`Claude declined the extraction: ${JSON.stringify(res.stop_details || {})}`);
if (res.stop_reason === 'max_tokens') throw new Error('The extraction was cut off (max_tokens)');
if (res.stop_reason !== 'end_turn') throw new Error(`Unexpected stop_reason: ${res.stop_reason}`);
const out = JSON.parse((res.content || []).find((b) => b.type === 'text')?.text || 'null');
if (!out?.requirements?.length) throw new Error('Claude found no requirements in the posting');
const usage = res.usage || {};
return [{
  json: {
    cached: false,
    job_title: out.job_title,
    company: out.company,
    position_level: out.position_level,
    role_field: out.role_field,
    location: out.location,
    work_mode: out.work_mode,
    requirements: out.requirements,
    cost_usd: ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6,
  },
}];
