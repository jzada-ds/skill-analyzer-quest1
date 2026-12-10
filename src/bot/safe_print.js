// Runs inside the container: prints chosen nodes' output (or errors) with any bot token masked.
const fs = require('fs');
const raw = fs.readFileSync(process.argv[2], 'utf8');
const mask = (s) => String(s).replace(/\d{6,12}:[A-Za-z0-9_-]{30,}/g, '[token]');
const start = raw.indexOf('{');
let depth = 0, end = -1, inStr = false, esc = false;
for (let i = start; i < raw.length; i++) {
  const c = raw[i];
  if (inStr) { if (esc) esc = false; else if (c === String.fromCharCode(92)) esc = true; else if (c === '"') inStr = false; continue; }
  if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i; break; } }
}
if (start < 0 || end < 0) { console.log(mask(raw.slice(0, 1500))); process.exit(0); }
const rd = JSON.parse(raw.slice(start, end + 1)).data.resultData;
console.log(rd.error ? mask(`WORKFLOW ERROR in "${rd.error.node?.name}": ${rd.error.message}`) : 'WORKFLOW OK');
const wanted = process.argv.slice(3);
for (const [name, runs] of Object.entries(rd.runData)) {
  const run = runs[0];
  const items = run.data?.main?.[0] || [];
  console.log(mask(`  ${name.padEnd(26)} ${run.error ? 'ERROR: ' + run.error.message : items.length + ' items'}`));
  if (wanted.includes(name) && !run.error) console.log(mask(JSON.stringify(items.map((i) => i.json), null, 1)));
}
