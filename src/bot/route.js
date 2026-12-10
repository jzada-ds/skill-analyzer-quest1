// Decides what to answer. Only my chat (Users.telegram_chat_id) gets an answer;
// a message from anyone else is dropped without a reply.
const { user_id } = $('Settings').first().json;
const rows = $input.first().json.records || [];
const me = rows.find((r) => r.fields.user_id === user_id);
const myChat = String(me?.fields.telegram_chat_id || '').trim();
if (!myChat) throw new Error(`The Users row "${user_id}" has no telegram_chat_id`);

const HELP = [
  '/tailor <link or posting text> - match score and a tailored CV for this job',
  '/add <careers page or job site link> - follow a company or a job site, checked twice a week',
  '/help - this message',
  '',
  'For LinkedIn postings, paste the full text.',
].join('\n');

const replies = [];
for (const m of $('New updates').first().json.messages) {
  if (String(m.chat_id) !== myChat) continue;

  // "/tailor_rec..." from a suggestion of 07: tailor the saved posting, so its saved
  // requirements are reused and the score matches the suggestion. The record id keeps its case.
  const saved = m.text.trim().match(/^\/tailor_(rec\w{14})(?:@\w+)?\s*$/);
  // "/tailor@my_bot some text" -> command "tailor", argument "some text"
  const match = m.text.trim().match(/^\/(\w+)(?:@\w+)?\s*([\s\S]*)$/);
  const command = saved ? 'tailor' : match ? match[1].toLowerCase() : '';
  const argument = saved ? `saved:${saved[1]}` : match ? match[2].trim() : m.text.trim();

  let reply;
  if (command === 'start' || command === 'help') {
    reply = `Joby\n\n${HELP}`;
  } else if (command === 'tailor') {
    reply = argument
      ? 'Working on it: match score and a tailored CV in about 2 minutes.'
      : 'Send /tailor followed by a link to the posting or its text.';
  } else if (command === 'add') {
    reply = /https?:\/\//.test(argument)
      ? 'Reading the page and looking for a job board: the answer comes in a few seconds.'
      : 'Send /add followed by a link to a company\'s careers page (or one of its jobs) or to a job site.';
  } else {
    reply = `Use the following commands:\n\n${HELP}`;
  }
  replies.push({ json: { chat_id: m.chat_id, command, argument, reply } });
}
return replies;
