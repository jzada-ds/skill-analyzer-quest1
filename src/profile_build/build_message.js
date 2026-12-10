// The Telegram message after a rebuild: what is new, and the CV texts that wait for my approval.
// Sent as HTML, so every text from outside is escaped.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const s = $('Summary').first().json;
const lines = ['<b>Profile rebuilt</b>',
  $('Every Sunday').isExecuted ? 'Your CV, GitHub or site changed since the last build.' : 'Run by hand.'];
if (s.new_items.length) lines.push('', '<b>New</b>', ...s.new_items.map((t) => `• ${esc(t)}`));
for (const d of s.cv_text_drafts) {
  const [heading, ...bullets] = d.cv_text.split('\n');
  lines.push('', `<b>CV text to approve: ${esc(d.title)}</b>`, esc(heading), ...bullets.map((b) => esc(b.replace(/^\* /, '• '))));
}
if (s.cv_text_drafts.length) {
  lines.push('', 'A project can appear on a tailored CV only after you approve its text: Airtable → Experience → edit cv_text if needed → tick cv_approved.');
}
if (s.in_airtable_but_not_in_sources.length) {
  lines.push('', '<b>In Airtable, no longer in the sources</b>', ...s.in_airtable_but_not_in_sources.map((t) => `• ${esc(t)}`));
}
lines.push('', `Cost of this run: $${s.cost_usd.toFixed(3)}`);

// Telegram allows 4096 characters per message: cut whole lines, never inside a tag
let text = '';
for (const line of lines) {
  if (text.length + line.length + 1 > 4000) { text += '\n[...]'; break; }
  text += (text ? '\n' : '') + line;
}
return [{ json: { text } }];
