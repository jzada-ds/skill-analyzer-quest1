// The weekly run continues to Claude only when the CV, a README or the site changed since
// the last build. A run by hand always rebuilds.
const { sources_hash } = $input.first().json;
const same = sources_hash === $('Check user').first().json.sources_hash;
return $('Every Sunday').isExecuted && same ? [] : [$input.first()];
