// Puts the three sources and the names already in Airtable into one
// request for Claude, with a JSON schema that fixes the shape of the answer.
const settings = $('Settings').first().json;

// ---------- helpers
const clip = (text, max) => (text.length > max ? `${text.slice(0, max)}\n[...cut]` : text);
const htmlToText = (html) => String(html || '')
  .replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<li\b[^>]*>/gi, '\n- ')
  .replace(/<\/(p|div|li|ul|ol|h[1-6]|section|article|header|footer|tr|table)>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'")
  .replace(/[ \t]+/g, ' ')
  .replace(/ *\n\s*/g, '\n')
  .trim();
const records = (node) => {
  // Every page of the list (100 rows each): the node reads all pages, one item per page
  const pages = $(node).all().map((i) => i.json);
  if (pages[pages.length - 1]?.offset) throw new Error(`${node}: more than 50 pages, raise the page limit`);
  return pages.flatMap((p) => p.records || []);
};
// Short, stable hash of a text (cyrb53), the same one 05's settings.js uses
const hash = (str) => {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};
const list = (lines) => (lines.length ? lines.map((l) => `- ${l}`).join('\n') : '(none yet)');

// ---------- source 1: the CV (Google Doc exported as plain text)
const cv = String($('Read CV').first().json.data || '').trim();
if (!cv) throw new Error('The CV Google Doc came back empty');

// ---------- source 2: GitHub, one block per public repo (forks skipped)
const readmes = $('Read READMEs').all().map((i) => i.json.data);
// A repo without a README answers "Not Found". Any other error (a rate limit, GitHub down) stops
// the run: an automatic rebuild without the README would lose the facts it holds
for (const r of readmes) {
  const message = String(r || '').match(/^\{\s*"message"\s*:\s*"([^"]*)"/)?.[1];
  if (message && message !== 'Not Found') throw new Error(`GitHub did not return a README: ${message}`);
}
const github = $('List repos').all()
  .map((item, i) => ({ repo: item.json, readme: readmes[i] }))
  .filter(({ repo }) => repo.name && !repo.fork)
  .map(({ repo, readme }) => {
    const hasReadme = typeof readme === 'string' && !readme.startsWith('{"message"');
    return [
      `### ${repo.name}`,
      `URL: ${repo.html_url}`,
      `Description: ${repo.description || '-'}`,
      `Main language: ${repo.language || '-'}`,
      `Topics: ${(repo.topics || []).join(', ') || '-'}`,
      `Last push: ${String(repo.pushed_at || '').slice(0, 10)}`,
      '',
      hasReadme ? clip(readme.trim(), 15000) : '(no README)',
    ].join('\n');
  });

// ---------- source 3: the site, homepage + project pages, HTML stripped to text
const pageUrls = $('Find site pages').all().map((i) => i.json.url);
const site = $('Fetch site pages').all()
  .map((item, i) => `### ${pageUrls[i]}\n\n${clip(htmlToText(item.json.data), 15000)}`);

// ---------- what already exists, so Claude reuses the same names
const experienceRows = records('Get experience').filter((r) => r.fields.title);
const experienceTitles = experienceRows.map((r) => r.fields.title);
// The facts of the last build go along: an automatic rebuild must not reword or lose facts
// that did not change (a rebuild on 2026-12-10 dropped the Nginx fact of the Football project).
// Their [CV, GitHub] tags are cut off: Plan experience writes them again
const untagged = (text) => String(text || '').split('\n').map((l) => l.replace(/\s*\[[^\]]*\]\s*$/, '')).join('\n').trim();
const existingItems = experienceRows
  .map((r) => `### ${r.fields.title}\n${untagged(r.fields.achievements) || '(no achievements)'}`).join('\n\n');
// Names only: sending the stored aliases back would make Claude repeat them,
// mistakes included. Aliases are matched in code (Plan skills, Plan experience).
// Without the Gap skills: postings ask for them and I do not have them. With their names in the list,
// Claude gave a course project "Model deployment to production" (2026-12-10). A gap that a source
// really shows later is matched by its name in code (Plan skills).
const skillLines = records('Get skills').filter((r) => r.fields.profile_status !== 'Gap').map((r) => r.fields.skill_name).filter(Boolean);
// Projects that already have their CV text (a draft or one I approved): it is mine, not written again
const writtenTitles = records('Get experience').filter((r) => String(r.fields.cv_text || '').trim()).map((r) => r.fields.title);

// ---------- did anything change since the last build? The date of a push is left out:
// a push that leaves the README as it was changes nothing here
const sourcesHash = hash([cv, ...github.map((g) => g.replace(/^Last push: .*$/m, '')).sort(), ...[...site].sort()].join('\n\n'));

// ---------- the instructions
const system = `You are building a factual inventory of one person's experience and skills. A job-search tool will compare this inventory with job postings and use it to tailor the person's CV, so every fact in it must come from the sources you are given: an invented detail could end up in a CV sent to an employer.

The sources are the person's CV (a Google Doc), their public GitHub repositories, and their personal website. You also get the experience items, with their achievements, and the skill names that already exist in the database.

Experience items
- One item per real thing the person did: a project, a job, military service, a degree, a course, an activity. When the same thing appears in several sources (for example a project page on the website and its GitHub repository), merge it into one item.
- appears_in: every source that mentions the item. This matters because an item missing from the CV is a hidden strength the person may want to add to it.
- title: if the item is one of the existing items, return its title exactly. Otherwise write a short title the way it would appear on a CV.
- url: the best public link for the item (a website page or a repository), or an empty string.
- summary: one or two sentences.
- achievements: concrete things the person did or achieved in this item, each with the sources that state it. Keep numbers exactly as written. Do not add numbers, technologies, results or responsibilities that no source states; when a source is vague, stay vague. For an existing item, return every existing achievement that a source still states, word for word and one by one, not merged. Correct or leave out only what the sources no longer state, and add what they state and the list misses. The existing list is not a source: each achievement still needs one.
- skills: the skill_name of each skill this item shows in use.

CV text of a project (cv_heading, cv_bullets)
- Write it only for an item of type Project that is not on the CV, is not in titles_with_cv_text, and has at least three concrete facts. For every other item return an empty string and an empty list.
- It is a draft the person reads and approves before any use. Write it exactly in the style of the projects on their CV, whose lines are the model.
- cv_heading: "Name | three or four key technologies | grade, team size or similar", at most 90 characters, without a colon in the name. Leave the last part out when no source states it.
- cv_bullets: three bullets. Each is one complete sentence that starts with a past-tense verb (Analyzed, Built, Designed, Trained), without "I", at most 170 characters, ending with a period. Say what was done and its result or number, in words a recruiter understands: no p-values, no names of internal components. Nothing the sources do not state. For joint work give the team size in the heading.

Skills
- One entry per skill that the sources show the person using, at the level a job posting would name it: programming and query languages, frameworks and libraries, tools, databases, cloud services, methods (for example regression analysis), domains (for example econometrics), and soft skills.
- A narrow technique, statistical test, algorithm variant or helper library that a job posting would not name on its own (for example a Hausman test, a mocking library, a specific tree structure) is not a separate skill. Keep it in the achievement text and give the item the broader skill it belongs to (econometrics, software testing, data structures and algorithms). The inventory is compared with job postings, so a skill no posting would ask for only adds noise.
- skill_name: the common canonical name, such as "Python", "scikit-learn" or "SQL". If the skill is one of the existing skills, return the existing name exactly. The existing names are there so you reuse their spelling, not a list you must keep.
- aliases: other names for the same skill that appear in the sources, such as abbreviations and spellings ("EDA", "KNN", "Docker Compose"). An alias is a name a job posting might use, never a description of what the person did.
- category: Language means a programming or query language; Spoken language means a human language such as English.
- Each skill must appear in the skills list of at least one experience item. Coursework topics belong to the education item.
- A skill that the sources only list (for example in the skills section of the CV or the website) and that no other item shows in use goes on one item titled exactly "Listed skills", with type "Listed only". Its appears_in names the sources that list those skills, and its achievements stay empty. Spoken languages go there too. This keeps listed skills in the inventory while making clear that no project shows them.

Write everything in English, even where a source is in Hebrew.`;

const userContent = [
  '<cv>', cv, '</cv>', '',
  '<github>', github.join('\n\n') || '(no public repositories)', '</github>', '',
  '<website>', site.join('\n\n'), '</website>', '',
  '<existing_experience_items>', existingItems || '(none yet)', '</existing_experience_items>', '',
  '<titles_with_cv_text>', list(writtenTitles), '</titles_with_cv_text>', '',
  '<existing_skills>', list(skillLines), '</existing_skills>', '',
  'Build the inventory from these sources.',
].join('\n');

// ---------- the shape of the answer (the API guarantees Claude follows it)
const SOURCES = ['CV', 'GitHub', 'Website'];
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['experience', 'skills'],
  properties: {
    experience: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'type', 'appears_in', 'url', 'summary', 'achievements', 'skills', 'cv_heading', 'cv_bullets'],
        properties: {
          title: { type: 'string' },
          type: { type: 'string', enum: ['Project', 'Job', 'Military', 'Education', 'Activity', 'Listed only'] },
          appears_in: { type: 'array', items: { type: 'string', enum: SOURCES }, description: 'Every source that mentions this item' },
          url: { type: 'string', description: 'Best public link, or an empty string' },
          summary: { type: 'string' },
          achievements: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['text', 'sources'],
              properties: {
                text: { type: 'string' },
                sources: { type: 'array', items: { type: 'string', enum: SOURCES }, description: 'The sources that state this achievement' },
              },
            },
          },
          skills: { type: 'array', items: { type: 'string' }, description: 'skill_name of each skill this item shows in use' },
          cv_heading: { type: 'string', description: 'Only for a project that needs a CV text, otherwise an empty string' },
          cv_bullets: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    skills: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['skill_name', 'aliases', 'category'],
        properties: {
          skill_name: { type: 'string' },
          aliases: { type: 'array', items: { type: 'string' } },
          category: { type: 'string', enum: ['Language', 'Framework', 'Tool', 'Database', 'Cloud', 'Method', 'Domain', 'Soft skill', 'Spoken language'] },
        },
      },
    },
  },
};

const body = {
  model: settings.model,
  max_tokens: 24000,
  // If Claude declines, the API re-runs the request on a fallback model (beta header in Ask Claude)
  fallbacks: 'default',
  system,
  messages: [{ role: 'user', content: userContent }],
  output_config: { format: { type: 'json_schema', schema } },
};

return [{
  json: {
    body,
    sources_hash: sourcesHash,
    stats: {
      cv_chars: cv.length,
      repos: github.length,
      site_pages: site.length,
      existing_experience: experienceTitles.length,
      existing_skills: skillLines.length,
      approx_input_tokens: Math.round((system.length + userContent.length) / 4),
    },
  },
}];
