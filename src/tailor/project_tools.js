// ===== project_tools.js: shared by Build score request and Choose projects =====
// A project can appear on a tailored CV when its CV text is mine: the projects of CV - master,
// and the projects whose cv_text I approved in Airtable (Experience.cv_approved).
const nameWords = (s) => [...new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2))];

// Each project of CV - master with its inventory item: the item whose title shares the most words
// with the heading's name (at least half of them: the CV says "Used Car Price Analysis", the
// inventory "Used Car Price Analysis & Prediction")
function masterProjects(master, inv) {
  const section = master.sections.find((s) => s.title.toUpperCase() === 'PROJECTS');
  const taken = new Set();
  return (section?.blocks || []).filter((b) => b.type === 'item' && b.heading).flatMap((block) => {
    const name = block.heading.split(' | ')[0].trim();
    const want = nameWords(name);
    const best = inv.experience
      .filter((e) => e.type === 'Project' && !taken.has(e.id))
      .map((e) => ({ id: e.id, shared: nameWords(e.title).filter((w) => want.includes(w)).length }))
      .sort((a, b) => b.shared - a.shared)[0];
    if (!best || best.shared < want.length / 2) return [];
    taken.add(best.id);
    const lineId = (text) => inv.cv_lines.find((l) => l.text.replace(/^[*•-]\s+/, '') === text)?.id;
    const line = (text) => ({ text, sources: [lineId(text) || best.id] });
    return [{ id: best.id, name, on_master: true, heading: line(block.heading), bullets: block.bullets.map(line) }];
  });
}

// The approved projects that are not on CV - master. Their lines get ids of their own:
// E3.H is the heading, E3.B1 the first bullet.
function approvedProjects(inv, masterIds) {
  return inv.experience
    .filter((e) => e.type === 'Project' && e.cv_approved && e.cv_text && !masterIds.includes(e.id))
    .flatMap((e) => {
      const [heading, ...rest] = e.cv_text.split('\n').map((l) => l.trim()).filter(Boolean);
      const bullets = rest.map((l) => l.replace(/^[*•-]\s+/, ''));
      if (!heading || !bullets.length) return [];
      return [{
        id: e.id, name: heading.split(' | ')[0].trim(), on_master: false,
        heading: { text: heading, sources: [`${e.id}.H`] },
        bullets: bullets.map((text, i) => ({ text, sources: [`${e.id}.B${i + 1}`] })),
      }];
    });
}

function projectCandidates(master, inv) {
  const onMaster = masterProjects(master, inv);
  return [...onMaster, ...approvedProjects(inv, onMaster.map((p) => p.id))];
}
// ===== end of project_tools.js =====
