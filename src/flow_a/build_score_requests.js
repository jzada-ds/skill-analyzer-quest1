// One request for 05 - score posting per readable posting (the same shape 04 sends)
const inv = $('Build inventory').first().json;
const user = $('Check user').first().json;
return $input.all().filter((i) => i.json.ok).map((i) => ({
  json: {
    posting: { unique_key: i.json.unique_key, title: i.json.title, company: i.json.company, text: i.json.text, url: i.json.url,
      location: i.json.location || '', work_mode: i.json.work_mode || '' },
    inventory: {
      prompt_text: { experience: inv.prompt_text.experience, skills: inv.prompt_text.skills },
      experience_ids: inv.experience.map((e) => e.id),
      skill_names: inv.skills.map((s) => s.name),
    },
    user_filter: user.user_filter,
    found_on: i.json.found_on,
    source_label: i.json.source_label,
  },
}));
