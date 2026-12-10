// The Telegram summary of the suggestion run
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const { suggested, kept, cost } = $('Pick boards').first().json;
const sorted = [...kept].sort((a, b) => b.students - a.students || b.israel - a.israel);
const lines = [
  `<b>Companies to scan: ${kept.length} added</b> (of ${suggested} suggested; the rest have no public board I can read)`,
  '',
  ...sorted.map((c) => `• ${esc(c.name)} (${c.board}): ${c.israel} jobs in Israel${c.students ? `, <b>${c.students} for students</b>` : ''}`),
  '',
  'Untick a company in Target Companies to stop scanning it; it will not be suggested again.',
  `Cost: $${cost.toFixed(3)}`,
];
return [{ json: { text: lines.join('\n').slice(0, 4000) } }];
