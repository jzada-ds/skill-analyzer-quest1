// Clean posting text, title, company and the duplicate key (cleanPosting above).
// The answer comes from Fetch posting (a link), Get saved posting (a suggestion), or nothing (pasted text).
const input = $('Read input').first().json;
const res = input.kind === 'link' ? $('Fetch posting').first().json
  : input.kind === 'saved' ? $('Get saved posting').first().json
    : null;
const posting = cleanPosting(input, res);

// A posting saved without its place (2026-12-10): its page was read again. Its facts count only
// when the page still holds the same posting (the saved text ends the same way).
if (input.kind === 'saved' && $('Fetch saved page').isExecuted) {
  const page = cleanPosting(planInput(posting.url), $('Fetch saved page').first().json);
  if (page.ok && page.text.includes(posting.text.slice(-150))) {
    for (const f of ['title', 'company', 'location', 'work_mode']) posting[f] = page[f] || posting[f];
  }
}
return [{ json: posting }];
