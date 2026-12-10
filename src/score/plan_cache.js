// The requirements are saved with the posting (Job Requirements). They are reused when the
// posting was scored before with exactly this text, so the same posting is always split the same way.
// no_cache: true (tests) always extracts again. A row saved before role_field existed is extracted again once.
const req = $('Settings').first().json;
const row = ($input.first().json.records || [])[0];
const ids = row?.fields.requirements || [];
const cached = !req.no_cache && Boolean(row) && row.fields.text_hash === req.text_hash && ids.length > 0
  && Boolean(row.fields.role_field);
return [{
  json: {
    cached,
    ids,
    job_title: row?.fields.job_title || '',
    company: row?.fields.company || '',
    position_level: row?.fields.position_level || '',
    role_field: row?.fields.role_field || '',
    location: row?.fields.location || '',
    work_mode: row?.fields.work_mode || 'Unknown',
  },
}];
