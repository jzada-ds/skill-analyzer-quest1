// All the pages of all the tables -> one JSON text. A backup with a missing table or a list that was cut
// in the middle is worse than none (it would replace a good one), so either stops the run here.
const KEPT = 'no backup was made, the old one is kept';
const tables = $('List tables').all().map((i) => ({ ...i.json, records: [], complete: false }));

// The tables are read one after the other, page after page: a page with no offset is the last of its table
let at = 0;
for (const { json } of $input.all()) {
  const table = tables[at];
  if (!table || !Array.isArray(json.records)) throw new Error(`A page came back without its rows: ${KEPT}`);
  const names = new Set(table.fields.map((f) => f.name));
  const stranger = json.records.flatMap((r) => Object.keys(r.fields)).find((f) => !names.has(f));
  if (stranger) throw new Error(`Rows of another table ("${stranger}") came back for "${table.name}": ${KEPT}`);
  table.records.push(...json.records);
  if (!json.offset) {
    table.complete = true;
    at += 1;
  }
}

for (const t of tables) {
  if (!t.complete) throw new Error(`Table "${t.name}" was not read to its end (${t.records.length} rows): ${KEPT}`);
  if (new Set(t.records.map((r) => r.id)).size !== t.records.length) throw new Error(`Table "${t.name}" has the same row twice: ${KEPT}`);
}
if (!tables.find((t) => t.name === 'Users').records.length) throw new Error(`Users came back empty: ${KEPT}`);

const rows = Object.fromEntries(tables.map((t) => [t.name, t.records.length]));
const content = JSON.stringify({
  made_at: $now.toISO(),
  rows,
  tables: tables.map(({ id, name, fields, records }) => ({ id, name, fields, records })),
});
const name = `${$('Settings').first().json.file_prefix}${$now.toFormat('yyyy-MM-dd HH-mm')}.json`;
return [{ json: { name, rows, content } }];
