// Checks that Claude finished properly, reads the JSON answer, and computes the cost.
const res = $input.first().json;

if (res.stop_reason === 'refusal') {
  throw new Error(`Claude declined the request: ${JSON.stringify(res.stop_details || {})}`);
}
if (res.stop_reason === 'max_tokens') {
  throw new Error('The answer was cut off (max_tokens). Raise max_tokens in Build request.');
}
if (res.stop_reason !== 'end_turn') {
  throw new Error(`Unexpected stop_reason: ${res.stop_reason}`);
}

const text = (res.content || []).find((block) => block.type === 'text')?.text;
if (!text) throw new Error('The answer has no text block');
const inventory = JSON.parse(text);

// Sonnet 5.5: $2 per million input tokens, $10 per million output tokens (thinking counts as output)
const usage = res.usage || {};
const cost = ((usage.input_tokens || 0) * 2 + (usage.output_tokens || 0) * 10) / 1e6;
const fellBack = (res.content || []).some((block) => block.type === 'fallback');

return [{
  json: {
    model: res.model,
    fell_back: fellBack,
    usage,
    cost_usd: Math.round(cost * 10000) / 10000,
    inventory,
  },
}];
