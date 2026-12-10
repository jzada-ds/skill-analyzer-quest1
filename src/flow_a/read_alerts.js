// My job alert emails (label job-alerts) -> the job links in them, and the hidden
// (tracking) links whose target is unknown: one item per hidden link, so 'Resolve links' asks
// each where it redirects. No hidden links -> one 'none' item. The first item carries the jobs.
const items = $input.all().map((i) => i.json);
const failed = items.find((m) => m.error);
const read = readAlerts(items.filter((m) => !m.error));
const alerts = { messages: read.messages, jobs: read.jobs,
  error: failed ? String(failed.error?.message || failed.error).slice(0, 200) : '' };
if (!read.resolve.length) return [{ json: { none: true, alerts } }];
return read.resolve.map((link, n) => ({ json: { ...link, ...(n === 0 ? { alerts } : {}) } }));
