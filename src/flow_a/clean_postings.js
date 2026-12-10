// Clean text of every fetched posting (the same cleanPosting as /tailor).
// A job from an alert email that had no title there is kept only if the title on its page is a student
// role (STUDENT, boards.js). At most max_new postings go on to be scored; the rest wait for the next run.
// skipped: left out on purpose, so it is not listed as "could not read".
const asked = $('Pick new jobs').all().map((i) => i.json);
const max = Number($('Settings').first().json.max_new) || 15;
let kept = 0;
return $input.all().map((item, n) => {
  const job = asked[n];
  const clean = cleanPosting(job.plan, item.json);
  const title = clean.title || job.title;
  let skipped = '';
  if (job.check_title && !clean.ok) skipped = 'alert job that could not be read';
  else if (job.check_title && !STUDENT.test(title || '')) skipped = 'not a student title';
  else if (clean.ok && kept >= max) skipped = 'next run';
  if (clean.ok && !skipped) kept += 1;
  return { json: { ...clean, ok: clean.ok && !skipped, skipped, title, company: clean.company || job.company,
    location: clean.location || job.location || '',
    found_on: job.found_on, source_label: job.source } };
});
