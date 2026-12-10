// Puts my verified facts into one numbered list that both Claude calls use, so every
// CV line can name its source and the check can look the source up:
//   E3      = experience item 3 (title, type, link, summary)
//   E3.A2   = achievement 2 of item 3
//   C14     = line 14 of CV - master (dates, degree, contact: facts the inventory does not keep)
const records = (node) => {
  // Every page of the list (100 rows each): the node reads all pages, one item per page
  const pages = $(node).all().map((i) => i.json);
  if (pages[pages.length - 1]?.offset) throw new Error(`${node}: more than 50 pages, raise the page limit`);
  return pages.flatMap((p) => p.records || []);
};

// Skills with evidence only. A Gap skill (added by an earlier /tailor) is a skill I do NOT have.
const skillRows = records('Get skills');
const skills = skillRows
  .filter((r) => r.fields.skill_name && r.fields.profile_status !== 'Gap')
  .map((r) => ({
    record_id: r.id,
    name: r.fields.skill_name.trim(),
    aliases: String(r.fields.aliases || '').split(',').map((a) => a.trim()).filter(Boolean),
    category: r.fields.category || '',
    status: r.fields.profile_status || '',
  }));
const skillName = Object.fromEntries(skillRows.map((r) => [r.id, r.fields.skill_name]));

const typeOrder = { Education: 0, Job: 1, Project: 2, Military: 3, Activity: 4, 'Listed only': 5 };
const experience = records('Get experience')
  .filter((r) => r.fields.title)
  .sort((a, b) => (typeOrder[a.fields.type] ?? 9) - (typeOrder[b.fields.type] ?? 9) || a.fields.title.localeCompare(b.fields.title))
  .map((r, i) => {
    const id = `E${i + 1}`;
    const achievements = String(r.fields.achievements || '').split('\n')
      .map((l) => l.trim()).filter((l) => l.startsWith('- '))
      .map((l, j) => {
        const m = l.slice(2).match(/^(.*?)\s*\[([^\]]*)\]$/);
        return { id: `${id}.A${j + 1}`, text: (m ? m[1] : l.slice(2)).trim(), sources: m ? m[2] : '' };
      });
    return {
      id,
      record_id: r.id,
      title: r.fields.title.trim(),
      type: r.fields.type || '',
      appears_in: (r.fields.appears_in || []).join(', '),
      url: r.fields.url || '',
      summary: String(r.fields.summary || '').trim(),
      achievements,
      skills: (r.fields.skills_used || []).map((sid) => skillName[sid]).filter(Boolean),
      // How I approved this project to be written on a tailored CV
      cv_text: String(r.fields.cv_text || '').trim(),
      cv_approved: Boolean(r.fields.cv_approved),
    };
  });

const cvText = String($('Read CV').first().json.data || '').replace(/\r/g, '');
const cvLines = cvText.split('\n').map((l) => l.trim()).filter(Boolean)
  .map((text, i) => ({ id: `C${i + 1}`, text }));

// ---------- the same facts as text for the prompts
for (const e of experience) e.text = [
  `[${e.id}] ${e.title} (type: ${e.type}; appears in: ${e.appears_in || '-'}${e.url ? `; link: ${e.url}` : ''})`,
  `  Summary: ${e.summary || '-'}`,
  ...e.achievements.map((a) => `  [${a.id}] ${a.text}${a.sources ? ` (source: ${a.sources})` : ''}`),
  `  Skills shown: ${e.skills.join(', ') || '-'}`,
].join('\n');
const expText = experience.map((e) => e.text).join('\n\n');
const skillText = skills.map((s) => `- ${s.name} (${s.category}; ${s.status}${s.aliases.length ? `; also called: ${s.aliases.join(', ')}` : ''})`).join('\n');
const cvLineText = cvLines.map((l) => `[${l.id}] ${l.text}`).join('\n');

return [{
  json: {
    experience,
    skills,
    // The CV's TECHNICAL SKILLS section: spoken languages have their own LANGUAGES section,
    // and soft skills (troubleshooting, leadership) are shown by the bullets, not listed
    cv_skill_names: skills.filter((s) => !['Spoken language', 'Soft skill'].includes(s.category)).map((s) => s.name),
    cv_lines: cvLines,
    prompt_text: {
      experience: expText,
      skills: skillText,
      cv: cvLineText,
    },
  },
}];
