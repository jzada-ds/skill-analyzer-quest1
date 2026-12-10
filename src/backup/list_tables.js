// One item per table of the base
const tables = $input.first().json.tables || [];
if (!tables.some((t) => t.name === 'Users')) throw new Error('Airtable did not return the list of tables: no backup was made, the old one is kept');
return tables.map((t) => ({ json: { id: t.id, name: t.name, fields: t.fields.map((f) => ({ name: f.name, type: f.type })) } }));
