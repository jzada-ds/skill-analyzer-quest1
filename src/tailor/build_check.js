// Haiku: an independent check of every CV line against the facts it cites. A line the check
// does not support is removed before the document is made. The same code checks the
// one-page fit edits (Build fit check), whose unsupported edits are not used.
const settings = $('Settings').first().json;
// Claims that repeat a cited fact word for word were settled in code (supported_by_code)
const claims = $input.first().json.claims.filter((c) => !c.supported_by_code);

const system = `You check a tailored CV for fabrication. Each claim below is one line of the CV with the facts it cites. Decide for each claim whether the cited facts support everything it says.

- supported = true when every fact in the line (numbers, technologies, tools, results, scope, role, dates, grades) is stated by the cited facts. Rewording, shortening, combining cited facts and using a job posting's terminology for the same meaning are fine.
- supported = false when the line adds anything the cited facts do not state: a number, a technology, a result, a bigger scope or role, or a stronger claim ("led" when the facts say "took part", "production" when they describe a course project).
- A heading such as "Project name | technologies | date" is supported when the name, each technology and the date or grade appear in the cited facts.
- problem: when not supported, one short sentence naming exactly what is unsupported. Otherwise an empty string.
- "CV - master line" facts are lines of the person's own verified CV: they are facts like any other. A line that repeats what a cited CV - master line says is supported.
- Judge only from the cited facts, not from general knowledge. Return one result for every claim.`;

const userContent = claims.map((c) => [
  `<claim id="${c.id}" where="${c.where}">`,
  `Line: ${c.text}`,
  'Cited facts:',
  ...c.sources.map((s) => `- [${s.id}] ${s.text}`),
  '</claim>',
].join('\n')).join('\n\n');

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['results'],
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['claim_id', 'supported', 'problem'],
        properties: {
          // (an empty enum is not a valid schema: possible only when the fit returned no edits)
          claim_id: claims.length ? { type: 'string', enum: claims.map((c) => c.id) } : { type: 'string' },
          supported: { type: 'boolean' },
          problem: { type: 'string' },
        },
      },
    },
  },
};

// Haiku 5.5 has no server-side fallback, so no "fallbacks" field here
return [{
  json: {
    body: {
      model: settings.model_haiku,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content: `${userContent}\n\nCheck every claim.` }],
      output_config: { format: { type: 'json_schema', schema } },
    },
  },
}];
