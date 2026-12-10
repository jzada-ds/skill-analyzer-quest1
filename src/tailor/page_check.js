// The real PDF, page by page (Count pages = Extract From File): the safety net of the one-page rule.
// Plan fit measures before the Doc is made, so the PDF is normally one page. If it is not
// (the measurement was off), code removes by relevance as many lines as spilled onto page 2,
// and the CV is made again (at most 2 times).
const pdf = $input.first().json;
const pages = pdf.numpages || (Array.isArray(pdf.text) ? pdf.text.length : null);
const prev = $('Render HTML').first().json;
const fit = copy(prev.fit);
if (!pages || pages <= 1) return [{ json: { route: 'fits', pages, fit } }];
if (fit.pdf_rounds >= 2) return [{ json: { route: 'give_up', pages, fit } }];

fit.pdf_rounds += 1;
const spilled = (Array.isArray(pdf.text) ? pdf.text.slice(1) : []).join('\n').split('\n').filter((l) => l.trim()).length || 1;
const master = $('Parse CV').first().json.cv;
const checked = copy(prev.checked_cv);
const m = measureChecked(checked, master, fit.compact);
fit.actions.push({ kind: 'pdf', lines: spilled });
// The page ends where the model thought "end" is plus what spilled: aim that much higher
removeToFit(checked, master, fit, Math.min(m.end, fitTarget()) - spilled * m.pitch - FIT_SAFETY);
return [{
  json: {
    route: 'trim', pages, fit,
    trimmed: { cv: toRenderCv(checked, master), title: prev.title, fit, checked_cv: checked },
  },
}];
