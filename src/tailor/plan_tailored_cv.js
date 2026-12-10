// One Tailored CVs row per /tailor run. version counts the runs for the same posting.
const settings = $('Settings').first().json;
const analysis = $('Check analysis').first().json;
const cv = $('Apply check').first().json;
const doc = $('Upload as Doc').first().json;
const posting = $('Write posting').first().json;

// The final CV (after the one-page fit) is the one Render HTML drew last
const { fit, checked_cv: checked, title } = $('Render HTML').first().json;
const inv = $('Choose projects').first().json;
const notes = [
  ...cv.change_notes.map((n) => `- ${n}`),
  ...(fit.check_removed.length ? ['', 'Removed by the check:', ...fit.check_removed.map((r) => `- ${r.what}: "${r.text}" (${r.problem})`)] : []),
  '', 'One page:', ...describeFit(fit),
].join('\n');
const expById = Object.fromEntries(inv.experience.map((e) => [e.id, e]));
const used = checked.items.filter((i) => i.heading.text || alive(i.lines).length || alive(i.bullets).length);

return [{
  json: {
    url: `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Tailored CVs')}`,
    body: {
      fields: {
        cv_name: title,
        version: (posting.fields?.tailored_cvs || []).length + 1,
        match_score: analysis.score,
        doc_url: doc.webViewLink,
        pdf_url: `https://docs.google.com/document/d/${doc.id}/export?format=pdf`,
        change_notes: notes,
        bullet_sources: bulletSources(checked, inv).slice(0, 99000),
        sent_at: $now.toFormat('yyyy-MM-dd'),
        job_posting: [posting.id],
        highlighted_experience: [...new Set(used.map((i) => expById[i.experience_id]?.record_id).filter(Boolean))],
      },
      typecast: true,
    },
  },
}];
