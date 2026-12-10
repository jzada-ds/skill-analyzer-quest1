// Claude call 1 (Sonnet), once per posting: list the posting's requirements.
// It does not judge them against my profile: that is done 5 times by Haiku next.
// The list is saved with the posting, so the same posting always has the same requirements.
const req = $('Settings').first().json;
const ROLE_FIELDS = ['Data & analytics', 'Software development', 'QA & automation', 'Information systems & IT', 'Hardware & electronics', 'Business & operations', 'Other'];
const { posting, inventory } = req;

const system = `You read one job posting for a job-search tool and list its requirements. Another step compares them with a candidate's profile later, so do not judge any candidate here.

Requirements
- List every distinct requirement the posting states: the requirements or qualifications sections, and the skills the responsibilities clearly need. Merge duplicates. Skip benefits, company descriptions, equal-opportunity text and generic phrases with no content ("passionate", "team player"), unless the posting lists a soft skill as an explicit requirement.
- Granularity, so the same posting is always split the same way:
  - One requirement per distinct skill, tool, degree, experience demand or condition.
  - Alternatives are one requirement: "Python or R", "AWS/GCP", "a language such as Java or C#" (name it after the alternatives, e.g. "Python or R").
  - A list of tools that are each required ("Python, SQL and Spark") is one requirement per tool.
  - Do not split one skill into its parts ("SQL queries and SQL optimization" is "SQL").
- importance: "Must" unless the posting marks it as optional ("advantage", "a plus", "preferred", "nice to have", "bonus", "יתרון"), then "Nice to have".
- kind: Skill (a programming language, tool, framework, database, cloud service, method or domain), Soft skill (a personal or interpersonal quality: teamwork, communication, independence, learning ability, problem solving, leadership, attention to detail and the like), Experience (years or type of work experience), Education (degree, field, student status), Language (a human language), Other (logistics a profile cannot show: availability, hours, start date, location, commute, security clearance, driving license and the like).
- name: for a Skill or Language, the common canonical name at the level a job posting names it, in one to four words ("Apache Spark", "Tableau", "Deep learning"). When the same skill is in the skills list below under another spelling ("Postgres" and "PostgreSQL"), use the list's spelling. For other kinds, a short label such as "B.Sc. in a relevant field" or "2+ years in data analysis".
- wording_in_posting: the posting's own words for it, shortened if long.

position_level, from the title and the text:
- Student: a student position (part-time for current students, "student", "סטודנט", "משרת סטודנט").
- Intern: an internship.
- Junior: entry level or new graduates, up to about 2 years of experience.
- Mid+: anything that asks for more experience.

role_field, the main field of the work itself (not of the company):
- Data & analytics: data analysis, BI, data engineering, data science, machine learning.
- Software development: writing software (backend, frontend, full stack, mobile, embedded software).
- QA & automation: software testing, test automation, validation by writing tests or scripts.
- Information systems & IT: information systems, ERP/CRM, IT, system administration, networks, cyber operations.
- Hardware & electronics: hardware, electronics, chips, mechanical or other non-software engineering.
- Business & operations: office, administration, HR, finance, sales, marketing, customer support, operations.
- Other: anything else.

location: where the job is, in the posting's words ("Tel Aviv", "Haifa / Yokneam", "Israel"); an empty string when it does not say.
work_mode: Remote when the posting says the job is fully remote, Hybrid when it mixes office and home, On-site when it says the work is at the office, else Unknown.

Also return the job title and the company name as the posting gives them (an empty string when it does not).`;

const userContent = [
  '<posting>',
  posting.title ? `Title: ${posting.title}` : '',
  posting.company ? `Company: ${posting.company}` : '',
  posting.text,
  '</posting>', '',
  '<skill_names_for_spelling>', inventory.skill_names.join(', '), '</skill_names_for_spelling>', '',
  'List the requirements of the posting.',
].filter((l) => l !== '').join('\n');

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['job_title', 'company', 'position_level', 'role_field', 'location', 'work_mode', 'requirements'],
  properties: {
    job_title: { type: 'string' },
    company: { type: 'string' },
    position_level: { type: 'string', enum: ['Student', 'Intern', 'Junior', 'Mid+'] },
    role_field: { type: 'string', enum: ROLE_FIELDS },
    location: { type: 'string' },
    work_mode: { type: 'string', enum: ['On-site', 'Hybrid', 'Remote', 'Unknown'] },
    requirements: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'kind', 'importance', 'wording_in_posting'],
        properties: {
          name: { type: 'string' },
          kind: { type: 'string', enum: ['Skill', 'Soft skill', 'Experience', 'Education', 'Language', 'Other'] },
          importance: { type: 'string', enum: ['Must', 'Nice to have'] },
          wording_in_posting: { type: 'string' },
        },
      },
    },
  },
};

return [{
  json: {
    body: {
      model: req.model_sonnet,
      max_tokens: 8000,
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: userContent }],
      output_config: { format: { type: 'json_schema', schema } },
    },
  },
}];
