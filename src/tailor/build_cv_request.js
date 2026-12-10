// Claude call 2 of 3 (Sonnet): write the CV for this posting from my verified facts only.
// Every line names its sources (fact ids), so the check (call 3) and I can verify it.
const settings = $('Settings').first().json;
const posting = $('Clean posting').first().json;
const inv = $('Choose projects').first().json;
const analysis = $('Check analysis').first().json;

// CV - master fills exactly one A4 page: its length is the rough target (Plan fit fits it exactly)
const masterLines = $('Build inventory').first().json.cv_lines;
const masterChars = masterLines.reduce((n, l) => n + l.text.length, 0);
const masterBullets = masterLines.filter((l) => /^[*•-]\s/.test(l.text)).length;
const master = $('Parse CV').first().json.cv;
const masterSkillLines = master.sections.find((s) => s.title.toUpperCase() === 'TECHNICAL SKILLS')?.blocks.length || 4;

// The two projects of this CV were chosen before this call (Choose projects)
const onMaster = inv.projects.filter((p) => p.on_master);
const approved = inv.projects.filter((p) => !p.on_master);
const list = (projects) => projects.map((p) => `${p.id} (${p.name})`).join(' and ');
// CV - master's two projects fill the page with this many bullets
const projectBullets = (master.sections.find((s) => s.title.toUpperCase() === 'PROJECTS')?.blocks || []).reduce((n, b) => n + (b.bullets || []).length, 0) || 5;
const projectRules = [
  `- projects: exactly these, in this order: ${list(inv.projects)}. They were chosen for this posting. Together they have at most ${projectBullets} bullets. Name no other project anywhere in the CV, even where requirements_check mentions one.`,
  ...(onMaster.length ? [`- ${list(onMaster)}: start from the project's own lines in CV - master. Keep a line that already serves this posting as it is, and change or replace only what this posting needs.`] : []),
  ...(approved.length ? [`- ${list(approved)}: the person approved this text. Copy the heading and two or three of the bullets word for word, the most relevant first, each citing its own id (such as ${approved[0].id}.B1). Do not rephrase, merge or add.`] : []),
].join('\n');

const system = `You tailor a person's CV to one job posting. The CV is sent to a real employer, so the hard rule is: no fabrication. Every fact in the CV must come from the person's verified facts below, and every line names the ids of the facts it uses.

The facts
- Experience items have ids like E3 (title, type, link, summary) and achievements like E3.A2. CV - master lines have ids like C14; they hold facts the items do not, such as dates, the degree name and coursework.
- A line may combine several facts and use several ids. Use the ids that actually state what the line says.
- Do not add numbers, technologies, tools, results, team sizes, responsibilities or seniority that the cited facts do not state. When a fact is vague, stay vague.
- Use the posting's terminology only where it means the same as the fact (for example "predictive models" for "regression and classification models" is fine; "production ML pipelines" for a course project is not).
- The item titled "Listed skills" only feeds the skills section. Never present it as a project or cite it for a bullet.

What to tailor
- summary: two or three sentences for this posting, from the facts. Cite every fact it uses: each technology, number and project it names needs an id that states it. Mention availability only if a fact states it.
${projectRules}
- The other items: education and military service stay. Choose and order the rest by what best proves the posting's requirements, and leave out what does not help this posting when space is short.
- heading of an item: the same form as in CV - master, "Name | key technologies | date or grade", built from cited facts. Dates come from CV - master lines. Education and military service keep their CV - master heading exactly as it is (code puts it back anyway); cite that line. A heading takes one line on the page: at most 90 characters in all. Name only the 3 or 4 technologies that matter most for this posting, in their short form ("GitHub", not "GitHub Actions").
- lines: plain text lines under a heading (coursework, a one-line description). Activities have no heading: put each one as a line with a label ("Moshal Program Member" + text).
- bullets: what the person did and achieved, strongest and most relevant first, at most 3 per item.
- Style: CV - master is the model, so the tailored CV reads as if the same person wrote it. Every bullet is one complete sentence that starts with a past-tense verb (Analyzed, Trained, Designed, Built, Wrote, Led), without "I". It says one thing that was done, with its result, number or technology, in at most two lines (170 characters), and ends with a period. No semicolons, no strings of fragments, no note-like shorthand, and nothing the heading already says (team size, grade).
- skills: groups with short labels ("Programming", "Data and ML", ...), the posting's skills first. Only skill names from the allowed list; basic = true only where CV - master says the level is basic.
- change_notes: two to four notes on the main changes compared with CV - master, the most important first. Each is one short phrase of at most 10 words, read on a phone (for example "REST API bullet moved up"). No explanations, nothing about which projects were chosen (code adds that), and nothing about what stayed the same or was not added.

Length: the CV must fit one A4 page. CV - master has about ${masterChars} characters, ${masterBullets} bullets and ${masterSkillLines} skill lines and fills the page, so aim for about the same length, with at most ${masterSkillLines} skill lines. Do not cut content just to be safe: code measures the page exactly afterwards and, only if needed, shortens or removes the least relevant lines (the relevance you give each line decides which).

Relevance: give every line and bullet a relevance for this posting: "must" when it proves a Must requirement, "nice" when it proves a Nice to have requirement, "general" when it proves neither (background, activities that the posting does not ask for).

Write in English.`;

const reqText = [
  ...analysis.requirements.map((r) => `- [${r.importance}] ${r.name}: ${r.match_level}. ${r.evidence}`),
  // Not scored (2026-12-09), but the CV can still show them through the bullets
  ...(analysis.soft_skills || []).map((r) => `- [${r.importance}] ${r.name}: soft skill, not checked`),
].join('\n');

const userContent = [
  '<posting>',
  `Title: ${analysis.job_title}`,
  `Company: ${analysis.company}`,
  posting.text,
  '</posting>', '',
  '<requirements_check>', reqText, '</requirements_check>', '',
  '<experience_facts>', inv.prompt_text.experience, '</experience_facts>', '',
  '<cv_master_lines>', inv.prompt_text.cv, '</cv_master_lines>', '',
  '<allowed_skills>', inv.cv_skill_names.join(', '), '</allowed_skills>', '',
  'Write the tailored CV.',
].join('\n');

// Fact ids and skill names are plain strings here: as lists of allowed values they make the
// schema too large for the API. Check CV and Apply check validate them instead (an unknown
// fact id leaves the line unsupported, so the check removes it; an unknown skill is dropped).
const RELEVANCE = { relevance: { type: 'string', enum: ['must', 'nice', 'general'] } };
const sourced = (extra = {}) => ({
  type: 'object',
  additionalProperties: false,
  required: ['text', 'sources', ...Object.keys(extra)],
  properties: {
    ...extra,
    text: { type: 'string' },
    sources: { type: 'array', items: { type: 'string' }, description: 'Fact ids such as E3.A2 or C14' },
  },
});
const SECTIONS = ['education', 'projects', 'work_experience', 'military_service', 'activities'];
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'items', 'skills', 'change_notes'],
  properties: {
    summary: sourced(),
    items: {
      type: 'array',
      description: 'The CV items in the order they appear within each section',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['section', 'experience_id', 'heading', 'lines', 'bullets'],
        properties: {
          section: { type: 'string', enum: SECTIONS },
          experience_id: { type: 'string', enum: inv.experience.map((e) => e.id) },
          heading: sourced(),
          lines: { type: 'array', items: sourced({ label: { type: 'string', description: 'Bold label before the text, or an empty string' }, ...RELEVANCE }) },
          bullets: { type: 'array', items: sourced(RELEVANCE) },
        },
      },
    },
    skills: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'skills'],
        properties: {
          label: { type: 'string' },
          skills: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'basic'],
              properties: { name: { type: 'string', description: 'A name from allowed_skills, exactly' }, basic: { type: 'boolean' } },
            },
          },
        },
      },
    },
    change_notes: { type: 'array', items: { type: 'string' } },
  },
};

return [{
  json: {
    master_chars: masterChars,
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
