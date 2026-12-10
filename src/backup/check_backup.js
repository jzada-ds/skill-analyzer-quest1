// The new file as Drive returns it must be exactly what was sent. Only then may the old backups go.
const sent = $('Build backup').first().json;
const back = $input.first().json.data;
if (back !== sent.content) {
  throw new Error(`The new backup "${sent.name}" is not complete on Drive (${String(back ?? '').length} of ${sent.content.length} characters): the old backups are kept`);
}
return [{ json: { id: $('Upload backup').first().json.id, name: sent.name, rows: sent.rows } }];
