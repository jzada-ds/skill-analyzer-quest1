// The request for 05 - score posting: the posting and my profile as the scorer needs them.
// 05 extracts the requirements once per posting (or reuses the saved ones), judges them 5 times
// with Haiku and combines the votes; its answer comes back as "Check analysis".
const posting = $('Clean posting').first().json;
const inv = $('Build inventory').first().json;
const user = $('Check user').first().json;
// The projects that may appear on the CV: the judges also choose two of them
const projects = projectCandidates($('Parse CV').first().json.cv, inv);
return [{
  json: {
    posting: {
      unique_key: posting.unique_key,
      title: posting.title || '',
      company: posting.company || '',
      text: posting.text,
      url: posting.url || '',
      location: posting.location || '',
      work_mode: posting.work_mode || '',
    },
    inventory: {
      prompt_text: { experience: inv.prompt_text.experience, skills: inv.prompt_text.skills },
      experience_ids: inv.experience.map((e) => e.id),
      skill_names: inv.skills.map((s) => s.name),
      cv_projects: projects.map((p) => ({ id: p.id, name: p.name })),
    },
    user_filter: user.user_filter,
  },
}];
