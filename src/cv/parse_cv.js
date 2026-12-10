// Turns the plain text of "CV - master" into the CV model that Render HTML draws.
// The same model will later come from Claude for a tailored CV.
//   Line 1 = name, then contact lines until the first heading.
//   A heading is a line in capitals. "* " starts a bullet. "a | b | c" starts an item.
//   "Label: text" lines (skills, activities, languages) become bold-label lines.
const text = String($input.first().json.data || '').replace(/\r/g, '');
const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
const isHeading = (l) => /^[A-Z][A-Z &]+$/.test(l);
const labelOf = (part) => part.match(/^([^:|]{2,40}):\s+(.*)$/);

const [name, ...rest] = lines;
const contact = [];
let i = 0;
while (i < rest.length && !isHeading(rest[i])) contact.push(rest[i++]);

const sections = [];
let section = null;
let item = null;
for (; i < rest.length; i++) {
  const line = rest[i];
  if (isHeading(line)) {
    section = { title: line, blocks: [] };
    sections.push(section);
    item = null;
    continue;
  }
  const bullet = line.match(/^[*•-]\s+(.*)$/);
  if (bullet) {
    if (!item) { item = { type: 'item', heading: '', lines: [], bullets: [] }; section.blocks.push(item); }
    item.bullets.push(bullet[1]);
    continue;
  }
  if (line.includes(' | ') && !labelOf(line)) {
    item = { type: 'item', heading: line, lines: [], bullets: [] };
    section.blocks.push(item);
    continue;
  }
  if (item) { item.lines.push(line); continue; }
  const pairs = line.split(' | ').map(labelOf);
  if (pairs.every(Boolean)) {
    section.blocks.push({ type: 'labeled', pairs: pairs.map(([, label, value]) => ({ label, text: value })) });
    continue;
  }
  section.blocks.push({ type: 'paragraph', text: line });
}

return [{ json: { cv: { name, contact, sections } } }];
