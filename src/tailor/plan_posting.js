// One Job Postings row per posting. The same posting sent again (same unique_key)
// updates its row instead of adding a duplicate.
const settings = $('Settings').first().json;
const user = $('Check user').first().json;
const posting = $('Clean posting').first().json;
const analysis = $('Check analysis').first().json;
const found = ($input.first().json.records || [])[0];
const today = $now.toFormat('yyyy-MM-dd');

const fields = {
  posting_name: `${analysis.company} - ${analysis.job_title}`,
  job_title: analysis.job_title,
  company: analysis.company,
  full_text: posting.text,
  analyzed_at: today,
  match_score: analysis.score,
  recommendation: analysis.recommendation,
  // The range of the 5 sample scores, how many agree, and the text the requirements belong to
  score_low: analysis.score_low,
  score_high: analysis.score_high,
  agreement: analysis.agreement,
  text_hash: analysis.text_hash,
  ...(analysis.position_level ? { position_level: analysis.position_level } : {}),
  // Field, place and distance; priority = score x distance factor (0 when too far)
  ...(analysis.role_field ? { role_field: analysis.role_field } : {}),
  location: analysis.location || '',
  ...(analysis.work_mode ? { work_mode: analysis.work_mode } : {}),
  distance_km: analysis.distance_km ?? null,
  ...(analysis.priority != null ? { priority: analysis.priority } : {}),
  sources: [...new Set([...(found?.fields.sources || []), 'Telegram'])],
};
if (posting.url) fields.url = posting.url;

const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Job Postings')}`;
if (found) {
  return [{ json: { method: 'PATCH', url: `${table}/${found.id}`, body: { fields, typecast: true } } }];
}
return [{
  json: {
    method: 'POST',
    url: table,
    body: { fields: { ...fields, unique_key: posting.unique_key, first_seen: today, user: [user.record_id] }, typecast: true },
  },
}];
