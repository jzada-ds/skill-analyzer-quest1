// Claude call (Sonnet): Israeli tech companies that fit my profile and hire students.
// Claude also guesses each company's name on the public job boards; code checks every guess next,
// so a company Claude remembers wrongly (closed, renamed, another board) is simply not kept.
const settings = $('Settings').first().json;
const inv = $('Build inventory').first().json;
const body = $('Get companies').first().json;
if (body.offset) throw new Error('Target Companies has more than 100 rows, Get companies needs paging');
// Every company already listed, active or not: one I unticked is never suggested again
const known = (body.records || []).map((r) => r.fields.company_name).filter(Boolean);

const profile = inv.experience
  .filter((e) => e.type !== 'Listed only')
  .map((e) => `- ${e.title} (${e.type}): ${e.skills.join(', ') || '-'}`)
  .join('\n');
const skills = inv.skills.map((s) => s.name).join(', ');

const system = `You help a student find employers for a job-search tool. Suggest real technology companies that have offices or R&D in Israel and that hire students (student positions or internships) in roles that fit this person's projects and skills: for example data analysis, data science, BI, machine learning, software development, QA automation and information systems. Prefer companies that are known to hire students in Israel and that are still active. Mix sizes: large companies, growing scale-ups and smaller startups.

For each company:
- name: the company's common name.
- reason: one sentence that ties the company to this person's projects or skills (name them).
- board_guesses: the names the company is most likely to use on public job boards, as they appear in the board address (for example "similarweb" in job-boards.greenhouse.io/similarweb). Give up to 3 guesses for greenhouse, lever and smartrecruiters each; leave a list empty when you have no idea. Guesses are checked automatically, so a wrong guess costs nothing.

Do not suggest any company in the "already listed" list. Return exactly ${settings.how_many} companies.`;

const userContent = [
  '<projects_and_experience>', profile, '</projects_and_experience>', '',
  '<skills>', skills, '</skills>', '',
  '<already_listed>', known.join(', ') || '(none)', '</already_listed>', '',
  'Suggest the companies.',
].join('\n');

const guesses = { type: 'array', items: { type: 'string' } };
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['companies'],
  properties: {
    companies: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'reason', 'board_guesses'],
        properties: {
          name: { type: 'string' },
          reason: { type: 'string' },
          board_guesses: {
            type: 'object',
            additionalProperties: false,
            required: ['greenhouse', 'lever', 'smartrecruiters'],
            properties: { greenhouse: guesses, lever: guesses, smartrecruiters: guesses },
          },
        },
      },
    },
  },
};

return [{
  json: {
    known,
    body: {
      model: settings.model_sonnet,
      max_tokens: 16000,
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: userContent }],
      output_config: { format: { type: 'json_schema', schema } },
    },
  },
}];
