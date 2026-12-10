// The saved requirements, in the order they were written, in the extraction's shape
const plan = $('Plan cache').first().json;
const body = $input.first().json;
if (body.offset) throw new Error('More than 100 saved requirements, Get saved requirements needs paging');
const byId = Object.fromEntries((body.records || []).map((r) => [r.id, r.fields]));
const requirements = plan.ids.filter((id) => byId[id]).map((id) => ({
  name: byId[id].requirement_name,
  kind: byId[id].kind,
  importance: byId[id].importance,
  wording_in_posting: byId[id].wording_in_posting || '',
}));
if (requirements.some((r) => !r.name || !r.kind || !r.importance)) throw new Error('A saved requirement is missing its name, kind or importance');
return [{
  json: {
    cached: true,
    job_title: plan.job_title,
    company: plan.company,
    position_level: plan.position_level,
    role_field: plan.role_field,
    location: plan.location,
    work_mode: plan.work_mode,
    requirements,
    cost_usd: 0,
  },
}];
