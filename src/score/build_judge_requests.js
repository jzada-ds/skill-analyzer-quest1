// Claude calls 2-6 (Haiku, in parallel): each one judges every requirement against my
// profile on its own. Their votes give each requirement a probability of being met, and the
// spread of the 5 scores shows how sure the score is. Each call sees the requirements in its
// own random order, so the order does not push every sample the same way.
const req = $('Settings').first().json;
const { posting, inventory } = req;
// From the saved list or from the extraction, whichever branch ran
const ex = $input.first().json;
// Logistics (kind Other: availability, location, clearance) are not judged or scored:
// a profile cannot show them, so they are returned as "check yourself"
const logistics = ex.requirements.filter((r) => r.kind === 'Other');
// Soft skills are not judged or scored either (2026-12-09): they are listed in the answer as asked
// for. Lists saved before that day call them Skill: a name from the list below counts as one too.
// The whole name must match ("Data communication" is not a soft skill, "Communication skills" is).
// My profile's Soft skill category is not used: it holds Troubleshooting, which a NOC job means technically.
const SOFT = /^(strong |good |excellent )?(team ?work|team player|(verbal |written |interpersonal )?communication|interpersonal|collaboration|leadership|independence|independent (work|learning|learner)|working independently|self[- ]?(learning|learner|motivated|motivation)|motivation|motivated|fast learner|quick learner|learning ability|ability to learn|problem[- ]solving|analytical (thinking|skills)|critical thinking|creativity|responsibility|ownership|proactive|proactivity|initiative|multi[- ]?tasking|time management|attention to detail|detail[- ]oriented|organi[sz]ational|organi[sz]ation|adaptability|flexibility|customer orientation|service orientation|presentation|curiosity|working under pressure|work ethic)( skills?| abilit(y|ies))?$/i;
const isSoft = (r) => r.kind === 'Soft skill' || (r.kind === 'Skill' && SOFT.test(String(r.name).trim()));
const softSkills = ex.requirements.filter(isSoft).map((r) => ({ ...r, kind: 'Soft skill' }));
const requirements = ex.requirements.filter((r) => r.kind !== 'Other' && !isSoft(r)).map((r, i) => ({ ...r, id: `R${i + 1}` }));
if (!requirements.length) throw new Error('The posting has no requirements to judge (only logistics and soft skills)');

// 04 - tailor also asks which two projects to show on the CV. Another caller sends no list, and
// with two projects or fewer there is nothing to choose
const cvProjects = inventory.cv_projects || [];
const askProjects = cvProjects.length > 2;

const system = `You check one candidate's verified profile against a list of requirements from one job posting, for a job-search tool. The candidate is a third-year Information Systems Engineering student looking for a student position. The result decides whether they apply, so be accurate and honest in both directions: do not inflate a match, and do not miss real evidence.

For every requirement give match_level:
- Met: the profile shows it in use.
- Partial: the profile shows something close but weaker (a related tool, fewer years, only coursework where real use is asked for, or a skill that only appears on the "Listed skills" item when the posting asks for depth).
- Missing: nothing in the profile shows it.

Rules
- A skill that only appears on the "Listed skills" item is listed, not demonstrated: Met for a plain requirement ("knowledge of SQL"), Partial when the posting asks for experience or depth.
- An alternative ("Python or R") is Met when the profile shows one of them.
- A spoken language in the profile skills (category Spoken language) is Met at any level the posting asks for, even when it only appears on the "Listed skills" item: the candidate is fluent in it.
- For years of professional experience, count only jobs and military service, and say so in the evidence. For student positions, a current degree counts as Met for "student in a relevant degree".
- evidence: one short sentence that names what in the profile shows it, or what is missing. experience_ids: the ids (E1, E2...) of the items that show it, empty when Missing.
- Use only the profile below. Do not assume the candidate has a skill because it often comes with another one.
- Judge every requirement id exactly once.

Also return strengths: the requirements you judged Met that help this application most, at most 5, strongest first. For each its id and proof: at most 8 words naming what in the profile shows it (for example "Flask backend of the Football project"), not a sentence and without repeating the requirement.${askProjects ? `

Also return best_projects: the CV has room for two projects from the list in cv_projects. Give the ids of the two that an employer hiring for this posting would most want to see, best first. Compare all of them with the skills the posting requires and with the work it describes: the tasks, the tools, the kind of data or system. A quality that every project shows (independence, accuracy, analytical thinking) is no reason to prefer one, and neither is a higher grade.` : ''}`;

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['judgments', 'strengths', ...(askProjects ? ['best_projects'] : [])],
  properties: {
    judgments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'match_level', 'evidence', 'experience_ids'],
        properties: {
          id: { type: 'string', enum: requirements.map((r) => r.id) },
          match_level: { type: 'string', enum: ['Met', 'Partial', 'Missing'] },
          evidence: { type: 'string' },
          experience_ids: { type: 'array', items: { type: 'string', enum: inventory.experience_ids } },
        },
      },
    },
    strengths: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'proof'],
        properties: { id: { type: 'string', enum: requirements.map((r) => r.id) }, proof: { type: 'string' } },
      },
    },
    ...(askProjects ? { best_projects: { type: 'array', items: { type: 'string', enum: cvProjects.map((p) => p.id) }, description: 'Two different ids, best first' } } : {}),
  },
};

const samples = Number(req.samples) || 5;
return Array.from({ length: samples }, () => {
  const listed = shuffle(requirements)
    .map((r) => `[${r.id}] (${r.importance}; ${r.kind}) ${r.name}: "${r.wording_in_posting}"`)
    .join('\n');
  const userContent = [
    '<posting>', posting.title ? `Title: ${posting.title}` : '', posting.text, '</posting>', '',
    '<requirements>', listed, '</requirements>', '',
    '<profile_experience>', inventory.prompt_text.experience, '</profile_experience>', '',
    '<profile_skills>', inventory.prompt_text.skills, '</profile_skills>', '',
    // In a random order too, so the first one gets no advantage
    ...(askProjects ? ['<cv_projects>', shuffle(cvProjects).map((p) => `[${p.id}] ${p.name}`).join('\n'), '</cv_projects>', ''] : []),
    `Judge every requirement against the profile${askProjects ? ', then choose the two projects' : ''}.`,
  ].filter((l) => l !== '').join('\n');
  return {
    json: {
      requirements,
      logistics,
      soft_skills: softSkills,
      job_title: ex.job_title,
      company: ex.company,
      position_level: ex.position_level,
      role_field: ex.role_field,
      location: ex.location,
      work_mode: ex.work_mode,
      cached: ex.cached,
      extract_cost: ex.cost_usd || 0,
      body: {
        model: req.model_haiku,
        max_tokens: 8000,
        system,
        messages: [{ role: 'user', content: userContent }],
        output_config: { format: { type: 'json_schema', schema } },
      },
    },
  };
});
