// Google's HTML import gets the content right but not the exact look: it rounds 10.5 pt
// to 10, drops the line under headings, adds its own gaps, and sizes the header table
// for a Letter page. So after the import, every paragraph gets its exact style here,
// measured from the Canva CV. Output = one Docs API batchUpdate request.
const doc = $input.first().json;
const { cv, fit } = $('Render HTML').first().json;
// The spacing comes from layout_model.js (above), which Plan fit measures with, so the
// measurement and the page never differ. Compact = the last resort of the one-page fit.
const C = fit?.compact ? LAYOUT.spacing.compact : LAYOUT.spacing.normal;

const PT = (n) => ({ magnitude: n, unit: 'PT' });
const BLACK = { color: { rgbColor: { red: 0, green: 0, blue: 0 } } };
const PAGE = LAYOUT.page;
const CONTENT_WIDTH = PAGE.width - 2 * PAGE.side;

const headings = new Set(cv.sections.map((s) => s.title.toUpperCase()));
const itemHeadings = new Set(cv.sections.flatMap((s) => s.blocks.filter((b) => b.type === 'item' && b.heading).map((b) => b.heading)));

const requests = [{
  updateDocumentStyle: {
    documentStyle: {
      pageSize: { width: PT(PAGE.width), height: PT(PAGE.height) },
      marginTop: PT(PAGE.top), marginBottom: PT(PAGE.bottom), marginLeft: PT(PAGE.side), marginRight: PT(PAGE.side),
    },
    fields: 'pageSize,marginTop,marginBottom,marginLeft,marginRight',
  },
}];
const paragraph = (el, style) => requests.push({
  updateParagraphStyle: { range: { startIndex: el.startIndex, endIndex: el.endIndex }, paragraphStyle: style, fields: Object.keys(style).join(',') },
});
const textStyle = (el, style, includeNewline = false) => {
  const end = includeNewline ? el.endIndex : el.endIndex - 1;
  if (end > el.startIndex) {
    requests.push({ updateTextStyle: { range: { startIndex: el.startIndex, endIndex: end }, textStyle: style, fields: Object.keys(style).join(',') } });
  }
};
const textOf = (el) => (el.paragraph.elements || []).map((e) => e.textRun?.content || '').join('').trim();
const BASE = { lineSpacing: C.line, spaceAbove: PT(0), spaceBelow: PT(0), indentStart: PT(0), indentFirstLine: PT(0) };

let previous = 'top';
for (const el of doc.body.content) {
  if (el.table) {
    // Header: name | contact, stretched to the full width of the A4 page
    const widths = [CONTENT_WIDTH * 0.43, CONTENT_WIDTH * 0.57];
    widths.forEach((w, i) => requests.push({
      updateTableColumnProperties: {
        tableStartLocation: { index: el.startIndex }, columnIndices: [i],
        tableColumnProperties: { widthType: 'FIXED_WIDTH', width: PT(w) }, fields: 'widthType,width',
      },
    }));
    // Left cell: the name, 22 pt. Right cell: the contact lines, a little apart.
    el.table.tableRows[0].tableCells.forEach((cell, i) => {
      for (const c of cell.content) {
        if (!c.paragraph) continue;
        paragraph(c, { lineSpacing: i === 0 ? 100 : 130, spaceAbove: PT(0), spaceBelow: PT(0) });
        if (i === 0) textStyle(c, { fontSize: PT(22), bold: true });
        // The contact links (email, site, LinkedIn) keep working but look like the other text
        else textStyle(c, { foregroundColor: BLACK, underline: false });
      }
    });
    previous = 'header';
    continue;
  }
  if (!el.paragraph) continue;
  const text = textOf(el);

  if (previous === 'top') {
    // The empty paragraph Google puts before a table at the top: make it as small as possible
    paragraph(el, { lineSpacing: 100, spaceAbove: PT(0), spaceBelow: PT(0) });
    textStyle(el, { fontSize: PT(1) }, true);
    continue;
  }
  if (headings.has(text)) {
    paragraph(el, {
      ...BASE, lineSpacing: 100, spaceAbove: PT(previous === 'header' ? C.headTop - 1 : C.headTop), spaceBelow: PT(C.headBelow), keepWithNext: true,
      borderBottom: { color: BLACK, width: PT(LAYOUT.border.width), padding: PT(LAYOUT.border.padding), dashStyle: 'SOLID' },
    });
    textStyle(el, { fontSize: PT(LAYOUT.headingFont), bold: true });
    previous = 'heading';
  } else if (itemHeadings.has(text)) {
    paragraph(el, { ...BASE, spaceAbove: PT(previous === 'heading' ? 0 : C.itemTop), keepWithNext: true });
    textStyle(el, { fontSize: PT(LAYOUT.font), bold: true });
    previous = 'item';
  } else if (text.startsWith('•')) {
    // Hanging indent: the dot sits a little in, wrapped lines line up with the text
    paragraph(el, { ...BASE, spaceAbove: PT(C.bulletTop), indentStart: PT(LAYOUT.bulletIndent.start), indentFirstLine: PT(LAYOUT.bulletIndent.first) });
    textStyle(el, { fontSize: PT(LAYOUT.font) });
    previous = 'bullet';
  } else if (text) {
    paragraph(el, { ...BASE, spaceAbove: PT(previous === 'heading' ? 0 : C.lineTop) });
    textStyle(el, { fontSize: PT(LAYOUT.font) });
    previous = 'line';
  }
}

return [{ json: { document_id: doc.documentId, body: { requests } } }];
