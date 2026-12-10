// ---------- Job alert emails: LinkedIn, AllJobs, Drushim and any other alert in the label
// readAlerts(messages) -> { messages, jobs, resolve }
//   jobs:    the job links found, as planInput plans (the same unique_key /tailor and the boards use)
//   resolve: tracking links that hide where they lead; 07 asks each one where it redirects
// Needs planInput, htmlToText and decode (posting_tools.js, added before this code).

// The sites whose job pages can be read (posting_tools.js), and the boards (boards.js)
const JOB_SOURCES = ['linkedin', 'alljobs', 'drushim', 'indeed', 'greenhouse', 'lever', 'comeet'];
// Links in an alert that are not jobs
const NOT_A_JOB = /unsubscribe|optout|opt-out|preferences|settings|privacy|terms|help|support|feedback|\/legal|\.(png|jpe?g|gif|svg)(\?|$)|mailto:|tel:|play\.google|apps\.apple|facebook\.com|twitter\.com|instagram\.com|youtube\.com|\/feed\b|\/mynetwork|\/messaging|\/notifications|\/in\/[\w-]+\/?$|\/company\/[\w-]+\/?$|\/search\/?$|הסר|הסרה/i;
// Links that only redirect (a mail service counts the click, then sends you on)
const TRACKER = /click|track|redirect|\/ls\/|\/r\/|\/l\/|\/c\/|engage\.indeed\.com|\/f\/a\/|ct\.sendgrid|mandrillapp|mailchi\.mp|list-manage|lnkd\.in|bit\.ly|email\.|links?\.|t\.co\//i;
// Anchor texts that say nothing about the job
// (no \b: in JavaScript it does not see the edge of a Hebrew word)
const GENERIC = /^(view|see|apply|show|open|more|details|click|job|jobs|here|לצפייה|צפה|צפייה|להגשה|הגש|הגשת|פרטים|למשרה|לפרטים|כאן|שלח|שליחת|send|submit)(?=[\s:!.>»›-]|$).{0,25}$/i;
const MAX_RESOLVE = 40;
// Hidden links whose text says they are not a job (Indeed hides every link, its footer too)
const NOT_A_JOB_TEXT = /^(privacy|terms|help|unsubscribe|manage|settings|download|let us know|מדיניות|תנאי|עזרה|הסר|להסרה|לשינוי|צור קשר)/i;

const siteOf = (from) => {
  const f = String(from || '').toLowerCase();
  if (f.includes('linkedin')) return 'LinkedIn';
  if (f.includes('alljobs')) return 'AllJobs';
  if (f.includes('drushim')) return 'Drushim';
  if (f.includes('indeed')) return 'Indeed';
  return f.split('@')[1]?.split('>')[0] || 'email';
};

// A tracking link often carries its target in a query value: use it when it is a real address
function unwrap(url, depth = 0) {
  const u = decode(String(url || '')).trim();
  if (depth > 2) return u;
  const query = u.split('?')[1] || '';
  for (const part of query.split('&')) {
    const [k, v = ''] = part.split('=');
    if (!/^(url|u|redirect|redirect_url|target|dest|destination|link|r|q|to|goto)$/i.test(k)) continue;
    let target = v;
    try { target = decodeURIComponent(v); } catch (e) { /* keep as is */ }
    if (/^https?:\/\//i.test(target)) return unwrap(target, depth + 1);
  }
  return u;
}

// One link -> a job plan, or null
function jobFromLink(url) {
  let plan;
  try { plan = planInput(url); } catch (e) { return null; }
  return plan.kind === 'link' && JOB_SOURCES.includes(plan.source) ? plan : null;
}

function readAlerts(messages) {
  const jobs = new Map();
  const resolve = new Map();
  let count = 0;
  for (const m of messages || []) {
    if (!m || (!m.html && !m.text && !m.textAsHtml)) continue;
    count += 1;
    const fromText = m.from?.value?.[0]?.address || m.from?.text || m.from || m.From || '';
    const site = siteOf(fromText);
    const date = m.date || m.internalDate || '';
    const html = String(m.html || m.textAsHtml || '');
    const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .map(([, href, inner]) => ({ href: decode(href), label: htmlToText(inner).replace(/\s+/g, ' ').trim() }));
    // A plain-text email: every address in it, with no label
    if (!links.length) for (const href of String(m.text || '').match(/https?:\/\/[^\s<>"')\]]+/g) || []) links.push({ href, label: '' });

    for (const { href, label } of links) {
      if (!/^https?:\/\//i.test(href)) continue;
      const url = unwrap(href);
      const plan = jobFromLink(url);
      // The link's text is the job title, unless it is generic or the address itself
      const title = label.length >= 4 && label.length <= 150 && !GENERIC.test(label) && !/^(https?:\/\/|www\.)/i.test(label) ? label : '';
      if (plan) {
        const have = jobs.get(plan.unique_key);
        if (!have) jobs.set(plan.unique_key, { plan, title, site, date, subject: m.subject || '' });
        else if (!have.title && title) have.title = title;
      } else if (!NOT_A_JOB.test(url) && !NOT_A_JOB_TEXT.test(label) && TRACKER.test(url) && !resolve.has(url) && resolve.size < MAX_RESOLVE) {
        resolve.set(url, { url, title, site, date });
      }
    }
  }
  return { messages: count, jobs: [...jobs.values()], resolve: [...resolve.values()] };
}

// The answers of 07's 'Resolve links': each hidden link with the address it redirects to.
// answers: [{url, title, site, date, location}] -> jobs, in the shape readAlerts gives
function jobsFromRedirects(answers) {
  const jobs = new Map();
  for (const a of answers || []) {
    const plan = jobFromLink(unwrap(a.location || ''));
    if (plan && !jobs.has(plan.unique_key)) jobs.set(plan.unique_key, { plan, title: a.title || '', site: a.site || '', date: a.date || '', subject: '' });
  }
  return [...jobs.values()];
}
// ---------- end of job alert emails
