// One readable summary of the run: cost, what changed, and what to review.
const answer = $('Check answer').first().json;
const inv = answer.inventory;
const key = (s) => String(s || '').trim().toLowerCase();

// A Plan node that produced no requests counts as zero
const planned = (node) => {
  try { return $(node).all().map((i) => i.json); } catch { return []; }
};
const tally = (requests) => ({
  created: requests.filter((r) => r.method === 'POST').reduce((n, r) => n + r.body.records.length, 0),
  updated: requests.filter((r) => r.method === 'PATCH').reduce((n, r) => n + r.body.records.length, 0),
});

const experienceRows = $('Get experience').first().json.records || [];
const returnedTitles = new Set(inv.experience.map((e) => key(e.title)));
const existingTitles = new Set(experienceRows.map((r) => key(r.fields.title)));
// The CV texts drafted in this run, with their titles (an update holds only the row's id)
const titleOf = Object.fromEntries(experienceRows.map((r) => [r.id, r.fields.title]));
const drafts = planned('Plan experience').flatMap((r) => r.body.records)
  .filter((r) => r.fields.cv_text)
  .map((r) => ({ title: r.fields.title || titleOf[r.id], cv_text: r.fields.cv_text }));

return [{
  json: {
    model: answer.model,
    fell_back: answer.fell_back,
    cost_usd: answer.cost_usd,
    tokens: { input: answer.usage.input_tokens, output: answer.usage.output_tokens },
    experience: tally(planned('Plan experience')),
    skills: { ...tally(planned('Plan skills')), deleted_unused: planned('Plan cleanup').flatMap((r) => r.names) },
    hidden_strengths: inv.experience.filter((e) => !e.appears_in.includes('CV')).map((e) => e.title),
    listed_only: inv.experience.filter((e) => e.type === 'Listed only').flatMap((e) => e.skills),
    new_items: inv.experience.map((e) => e.title).filter((t) => !existingTitles.has(key(t))),
    cv_text_drafts: drafts,
    in_airtable_but_not_in_sources: experienceRows.map((r) => r.fields.title).filter((t) => !returnedTitles.has(key(t))),
  },
}];
