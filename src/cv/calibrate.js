// Compare the layout model with the real PDF lines.
// usage: node calibrate.js cv.json lines.json [verbose]
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'layout_model.js'), 'utf8')
  .replace('/*WIDTHS*/null', fs.readFileSync(path.join(__dirname, 'helvetica_widths.json'), 'utf8'));
const { measureCv, LAYOUT } = new Function(src + '\nreturn { measureCv, LAYOUT };')();

const cv = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const pdf = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const verbose = process.argv[4] === 'v';
const m = measureCv(cv, false);

// Body lines of the PDF (skip the header: name and contact, above the first heading)
const firstHeading = pdf.find((l) => l.text === cv.sections[0].title);
const lines = pdf.slice(pdf.indexOf(firstHeading));
// Page 2 lines continue below page 1 for comparison
const pageOffset = LAYOUT.page.height - LAYOUT.page.top - LAYOUT.page.bottom; // not exact; only used to order
const norm = (s) => s.replace(/\s+/g, ' ').replace(/ /g, ' ').trim();

let li = 0;
let worstDy = 0;
let lineDiff = 0;
for (const p of m.paragraphs) {
  const want = norm(p.text).replace(/^[^A-Za-z0-9(]+/, '').slice(0, 25);
  // find the first PDF line of this paragraph
  let k = li;
  while (k < lines.length && !norm(lines[k].text).replace(/^[^A-Za-z0-9(]+/, '').startsWith(want.slice(0, 15))) k++;
  if (k >= lines.length) { console.log('NOT FOUND', p.kind, want); continue; }
  // count its lines: following lines until the next paragraph start
  const idx = m.paragraphs.indexOf(p);
  const next = m.paragraphs[idx + 1];
  const nextWant = next ? norm(next.text).replace(/^[^A-Za-z0-9(]+/, '').slice(0, 15) : null;
  let e = k + 1;
  while (e < lines.length && !(nextWant && norm(lines[e].text).replace(/^[^A-Za-z0-9(]+/, '').startsWith(nextWant))) e++;
  const real = e - k;
  const L = lines[k];
  const dy = L.page === 1 ? +(p.top - L.y).toFixed(2) : null;
  if (dy !== null) worstDy = Math.max(worstDy, Math.abs(dy));
  if (real !== p.lines) lineDiff++;
  if (verbose || real !== p.lines || (dy !== null && Math.abs(dy) > 3)) {
    console.log(`${p.kind.padEnd(9)} model ${p.lines} real ${real}  top ${p.top.toFixed(1)} pdf p${L.page} ${L.y}  dy ${dy}  last ${p.lastLine?.toFixed(0)}/${p.width?.toFixed(0)}  ${want}`);
  }
  li = e;
}
console.log(`paragraphs ${m.paragraphs.length}, line count mismatches ${lineDiff}, worst dy on page 1 ${worstDy.toFixed(2)}`);
console.log(`model end ${m.end.toFixed(2)} limit ${m.limit.toFixed(2)} overflow ${m.overflow.toFixed(1)}pt (${(m.overflow / m.pitch).toFixed(2)} lines) free ${m.free.toFixed(1)}pt (${(m.free / m.pitch).toFixed(2)} lines)`);
const pages = Math.max(...pdf.map((l) => l.page));
const last1 = pdf.filter((l) => l.page === 1).pop();
console.log(`pdf pages ${pages}, last line on page 1 at ${last1.y} (${last1.text.slice(0, 40)})`);
