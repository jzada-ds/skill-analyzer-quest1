// Job Postings rows for every scored posting. Every one is saved, so it is never scored again;
// suggested (suggested_at) only when it is a student or intern role, in one of my fields
// and not too far from home: the same rule as the Telegram message (build_suggestions.js).
const settings = $('Settings').first().json;
const suggestable = (a) => ['Student', 'Intern'].includes(a.position_level)
  && (settings.relevant_fields || []).includes(a.role_field) && a.location_relevant !== false;
const user = $('Check user').first().json;
const asked = $('Build score requests').all().map((i) => i.json);
const today = $now.toFormat('yyyy-MM-dd');
const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Job Postings')}`;
const rows = [];
$input.all().forEach((item, n) => {
  const a = item.json;
  const req = asked[n];
  if (a.error || a.score === undefined) return;
  const suggest = suggestable(a);
  rows.push({
    fields: {
      posting_name: [a.company, a.job_title].filter(Boolean).join(' - '),
      job_title: a.job_title,
      company: a.company,
      url: req.posting.url || undefined,
      unique_key: req.posting.unique_key,
      full_text: req.posting.text,
      sources: [req.source_label],
      first_seen: today,
      analyzed_at: today,
      match_score: a.score,
      score_low: a.score_low,
      score_high: a.score_high,
      agreement: a.agreement,
      recommendation: a.recommendation,
      position_level: a.position_level,
      text_hash: a.text_hash,
      role_field: a.role_field,
      location: a.location || '',
      work_mode: a.work_mode,
      distance_km: a.distance_km ?? null,
      priority: a.priority,
      ...(suggest ? { suggested_at: today } : {}),
      user: [user.record_id],
    },
  });
});
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
return inTens(rows).map((records) => ({ json: { url: table, body: { records, typecast: true } } }));
