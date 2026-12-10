// ===== layout_model.js: shared by several Code nodes (the builder puts it at the top) =====
// The CV page in numbers: the spacing that Polish layout applies, and a model that measures
// how many lines every paragraph takes and whether the CV fits one A4 page, before any Doc
// is made. Arial has the same character widths as Helvetica, so lines can be computed.
// Calibrated on real PDFs (CV - master, Riskified, Elbit) on 2026-12-08.
const LAYOUT = {
  page: { width: 595.28, height: 841.89, side: 32, top: 30, bottom: 30 },
  font: 10.5,
  headingFont: 11,
  bulletIndent: { start: 19, first: 10 },
  border: { width: 1, padding: 3 },
  spacing: {
    normal: { line: 120, headTop: 13, headBelow: 5, itemTop: 9, bulletTop: 1.5, lineTop: 1 },
    // The last resort of fitting: a little less space everywhere
    compact: { line: 112, headTop: 9, headBelow: 4, itemTop: 5, bulletTop: 0.5, lineTop: 0.5 },
  },
  firstHeadingTop: 72.1, // top of the first section heading, under the name and contact lines
  pitchPerPt: 1.1905, // line pitch = font size x this x line spacing / 100 (15 pt for 10.5 pt at 120)
  headingPitch: 13.22, // a section heading line (11 pt bold, single spacing)
  widthScale: 1.006, // Docs draws Arial about 0.6% wider than the Helvetica metrics
};

const WIDTHS = /*WIDTHS*/null;

function textWidth(text, size, bold) {
  const table = bold ? WIDTHS.bold : WIDTHS.regular;
  let units = 0;
  for (const ch of text) units += table[ch] ?? 556;
  return (units / 1000) * size * LAYOUT.widthScale;
}

// Greedy word wrap of runs ([{ text, bold }]) the way Docs does it: lines break at spaces.
// Returns the width used on each line.
function wrap(runs, firstWidth, width, size) {
  const words = [];
  for (const run of runs) {
    const parts = run.text.split(' ');
    parts.forEach((w, i) => {
      if (i > 0) words.push({ space: textWidth(' ', size, run.bold) });
      if (w) words.push({ w: textWidth(w, size, run.bold) });
    });
  }
  const lines = [];
  let used = 0;
  let pendingSpace = 0;
  let limit = firstWidth;
  for (const t of words) {
    if (t.space !== undefined) { pendingSpace += t.space; continue; }
    if (used > 0 && used + pendingSpace + t.w > limit) {
      lines.push(used);
      used = t.w;
      limit = width;
    } else {
      used += (used > 0 ? pendingSpace : 0) + t.w;
    }
    pendingSpace = 0;
  }
  lines.push(used);
  return lines;
}

// The paragraphs of a CV (the shape Render HTML draws), in page order, with their size.
// Blocks may carry "refs" (where each paragraph came from), which pass through.
function measureCv(cv, compact) {
  const S = compact ? LAYOUT.spacing.compact : LAYOUT.spacing.normal;
  const full = LAYOUT.page.width - 2 * LAYOUT.page.side;
  const pitch = LAYOUT.font * LAYOUT.pitchPerPt * (S.line / 100);
  const bulletPrefix = textWidth('•  ', LAYOUT.font, false);
  const limit = LAYOUT.page.height - LAYOUT.page.bottom;
  const paragraphs = [];
  let bottom = null; // bottom of the previous paragraph
  let previous = 'header';

  const place = (p, spaceAbove) => {
    const top = bottom === null ? LAYOUT.firstHeadingTop - (compact ? 4 : 0) : bottom + spaceAbove;
    p.top = top;
    bottom = top + p.height;
    paragraphs.push(p);
  };
  const body = (ref, kind, runs, spaceAbove, firstWidth, width) => {
    const lines = wrap(runs, firstWidth, width, LAYOUT.font);
    place({
      ref, kind, text: runs.map((r) => r.text).join(''), lines: lines.length,
      lastLine: lines[lines.length - 1], width, height: lines.length * pitch,
    }, spaceAbove);
  };

  for (const section of cv.sections) {
    place({ ref: null, kind: 'section', text: section.title, lines: 1, height: LAYOUT.headingPitch }, previous === 'header' ? 0 : S.headTop);
    bottom += LAYOUT.border.padding + LAYOUT.border.width + S.headBelow;
    previous = 'heading';
    for (const b of section.blocks) {
      const refs = b.refs || {};
      if (b.type === 'paragraph') {
        body(refs.text ?? null, 'paragraph', [{ text: b.text, bold: false }], previous === 'heading' ? 0 : S.lineTop, full, full);
        previous = 'line';
      } else if (b.type === 'labeled') {
        const runs = [];
        b.pairs.forEach((pair, i) => {
          if (i > 0) runs.push({ text: ' | ', bold: false });
          runs.push({ text: `${pair.label}:`, bold: true }, { text: ` ${pair.text}`, bold: false });
        });
        body(refs.text ?? null, 'labeled', runs, previous === 'heading' ? 0 : S.lineTop, full, full);
        previous = 'line';
      } else {
        if (b.heading) {
          body(refs.heading ?? null, 'item', [{ text: b.heading, bold: true }], previous === 'heading' ? 0 : S.itemTop, full, full);
          previous = 'item';
        }
        b.lines.forEach((text, i) => {
          body(refs.lines?.[i] ?? null, 'line', [{ text, bold: false }], previous === 'heading' ? 0 : S.lineTop, full, full);
          previous = 'line';
        });
        b.bullets.forEach((text, i) => {
          const first = full - LAYOUT.bulletIndent.first - bulletPrefix;
          const rest = full - LAYOUT.bulletIndent.start;
          body(refs.bullets?.[i] ?? null, 'bullet', [{ text, bold: false }], S.bulletTop, first, rest);
          previous = 'bullet';
        });
      }
    }
  }
  const end = bottom ?? 0;
  return {
    paragraphs,
    end,
    limit,
    pitch,
    overflow: Math.max(0, end - limit), // pt that do not fit on page 1
    free: Math.max(0, limit - end), // pt left at the bottom
  };
}
// ===== end of layout_model.js =====
