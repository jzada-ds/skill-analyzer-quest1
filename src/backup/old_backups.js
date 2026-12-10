// The backups to move to Drive's trash: files this workflow made (its mark, its name), older than the new one
const { file_prefix, mark } = $('Settings').first().json;
const fresh = $('Check backup').first().json;
const files = $input.first().json.files || [];
const now = files.find((f) => f.id === fresh.id);
if (!now) return []; // the new file is not in the list: delete nothing
return files
  .filter((f) => f.id !== fresh.id && f.createdTime < now.createdTime)
  .filter((f) => f.appProperties?.made_by === mark && f.name.startsWith(file_prefix) && f.name.endsWith('.json'))
  .map((f) => ({ json: { id: f.id, name: f.name } }));
