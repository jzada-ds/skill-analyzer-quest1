// Finds my row in Users, checks the fields this workflow needs,
// and cleans them up (a full link works as well as a bare ID or username).
const { user_id } = $('Settings').first().json;
const rows = $input.first().json.records || [];
const matches = rows.filter((r) => r.fields.user_id === user_id);
if (matches.length !== 1) {
  const found = rows.map((r) => r.fields.user_id);
  throw new Error(`Expected one Users row with user_id "${user_id}", found ${matches.length}. user_id values in the table: ${JSON.stringify(found)}`);
}

const { id, fields } = matches[0];
const missing = ['cv_doc_id', 'github_username', 'website_url', 'telegram_chat_id'].filter((f) => !fields[f]);
if (missing.length) {
  throw new Error(`The Users row "${user_id}" has empty fields: ${missing.join(', ')}`);
}

const docLink = String(fields.cv_doc_id).match(/\/d\/([\w-]+)/);
const githubLink = String(fields.github_username).match(/github\.com\/([\w-]+)/);
const site = String(fields.website_url).trim().replace(/\/+$/, '');

return [{
  json: {
    record_id: id,
    user_id,
    cv_doc_id: docLink ? docLink[1] : String(fields.cv_doc_id).trim(),
    github_username: githubLink ? githubLink[1] : String(fields.github_username).trim(),
    website_url: /^https?:\/\//.test(site) ? site : `https://${site}`,
    chat_id: String(fields.telegram_chat_id).trim(),
    // What the sources looked like at the last build; empty before the first one
    sources_hash: fields.sources_hash || '',
    // Airtable formula that keeps only rows linked to this user (used by the Get nodes)
    user_filter: `FIND(",${user_id},", "," & ARRAYJOIN({user}, ",") & ",")`,
  },
}];
