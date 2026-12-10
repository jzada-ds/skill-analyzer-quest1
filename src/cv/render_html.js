// Draws the CV model as HTML in the style of the Canva CV: one column, name on the
// left and contact on the right, capital headings with a line under them, small bullets.
// Google Drive converts this HTML into a Google Doc, so only inline styles are used.
// The import gets the content right but not exact sizes; Polish layout fixes those after.
const { cv, title } = $input.first().json;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const FONT = 'font-family:Arial,Helvetica,sans-serif;';
const BODY = `${FONT}font-size:10.5pt;line-height:1.15;color:#000000;`;
const p = (style, html) => `<p style="${BODY}margin:0;${style}">${html}</p>`;
const sep = '&nbsp;&nbsp;|&nbsp;&nbsp;';
// Contact parts become links: an email opens the mail app, a web address (site, LinkedIn)
// opens in the browser. Black and not underlined, like the rest of the header.
const LINK = 'color:#000000;text-decoration:none;';
const contactPart = (part) => {
  const t = part.trim();
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(t)) return `<a href="mailto:${esc(t)}" style="${LINK}">${esc(t)}</a>`;
  if (/^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t)) {
    return `<a href="${esc(/^https?:/i.test(t) ? t : `https://${t}`)}" style="${LINK}">${esc(t)}</a>`;
  }
  return esc(t);
};

const header = `
<table style="width:100%;border-collapse:collapse;border:none;">
  <tr>
    <td style="border:none;padding:0;vertical-align:top;width:45%;">${p('font-size:24pt;font-weight:bold;line-height:1.1;', esc(cv.name))}</td>
    <td style="border:none;padding:0;vertical-align:top;width:55%;">${cv.contact.map((l) => p('text-align:right;', l.split(' | ').map(contactPart).join(sep))).join('')}</td>
  </tr>
</table>`;

const block = (b) => {
  if (b.type === 'paragraph') return p('margin-top:4pt;', esc(b.text));
  if (b.type === 'labeled') {
    return p('margin-top:2pt;', b.pairs.map((x) => `<b>${esc(x.label)}:</b> ${esc(x.text)}`).join(' | '));
  }
  // item: bold heading line, plain lines, then bullets
  const out = [];
  if (b.heading) out.push(p('margin-top:5pt;font-weight:bold;', esc(b.heading)));
  for (const line of b.lines) out.push(p('margin-top:2pt;', esc(line)));
  // Plain "•" lines, not a list: Google's list import uses big dots at the margin.
  // Polish layout gives them the hanging indent.
  for (const t of b.bullets) out.push(p('margin-top:1pt;', `•&nbsp;&nbsp;${esc(t)}`));
  return out.join('\n');
};

const sections = cv.sections.map((s) => [
  p('margin-top:9pt;font-size:11pt;font-weight:bold;', esc(s.title.toUpperCase())),
  ...s.blocks.map(block),
].join('\n')).join('\n');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${header}\n${sections}</body></html>`;
// The title comes with the CV (/tailor) or from Settings (the design preview).
// Everything else that came in (fit, checked_cv of /tailor) passes through unchanged.
return [{ json: { ...$input.first().json, html, title: title || $('Settings').first().json.doc_title } }];
