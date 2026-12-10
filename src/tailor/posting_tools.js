// ---------- Posting tools (shared by 04 - tailor and 07 - collect postings)
// planInput: what was sent (a link, pasted text, or a saved posting) and how to fetch it.
// cleanPosting: what was fetched or pasted -> clean text, title, company and the duplicate key.
// The same link always gives the same unique_key, in /tailor and in the collection runs.

const MIN_CHARS = 400;
const MIN_CHARS_DATA = 150;

const decode = (s) => String(s || '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&amp;/g, '&');
const htmlToText = (html) => decode(String(html || '')
  .replace(/<(script|style|noscript|svg|head|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<li\b[^>]*>/gi, '\n- ')
  .replace(/<\/(p|div|li|ul|ol|h[1-6]|section|article|header|tr|table)>/gi, '\n')
  .replace(/<[^>]+>/g, ' '))
  .replace(/[ \t ]+/g, ' ')
  .replace(/ *\n\s*/g, '\n')
  .trim();
// Short, stable hash of a text (cyrb53), for the duplicate key of pasted postings
const hash = (str) => {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

// The job's text fields in a Next.js page's data (self.__next_f), for pages whose text is drawn
// by JavaScript: description, responsibilities, requirements... each once, in page order
const nextData = (html) => [...String(html).matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)]
  .map((m) => { try { return JSON.parse(`"${m[1]}"`); } catch (e) { return ''; } }).join('');
function nextDataText(html) {
  const flight = nextData(html);
  const parts = [];
  for (const [, , value] of flight.matchAll(/"(description|responsibilities|requirements|qualifications|benefits)":"((?:[^"\\]|\\.){40,}?)"/g)) {
    let v;
    try { v = htmlToText(JSON.parse(`"${value}"`)); } catch (e) { continue; }
    if (v && !parts.includes(v)) parts.push(v);
  }
  return parts.join('\n\n');
}
// The place, work mode and company in the same data: they are not part of the job's text (2026-12-10).
// Only from a job's record (a location with a job type or work mode next to it), not from any page's data.
function nextDataFacts(html) {
  const flight = nextData(html);
  const value = (re) => { try { return JSON.parse(`"${flight.match(re)?.[1] || ''}"`); } catch (e) { return ''; } };
  const location = value(/"location":"((?:[^"\\]|\\.){2,80})",[^{}]{0,200}?"(?:job_type|work_mode)":/);
  if (!location) return { location: '', work_mode: '', company: '' };
  return {
    location,
    work_mode: value(/"work_mode":"((?:[^"\\]|\\.){2,30})"/),
    company: value(/"company":\{(?:"id":[^,{}]*,)?"name":"((?:[^"\\]|\\.){2,100})"/),
  };
}

// A source's own word for the work mode ("Onsite", "on-site", "TELECOMMUTE") in the form 05 uses
const workModeOf = (s) => (/hybrid|היבריד/i.test(s || '') ? 'Hybrid' : /remote|telecommute|מרחוק/i.test(s || '') ? 'Remote'
  : /on-?\s?site|office/i.test(s || '') ? 'On-site' : '');
// The cities of a JobPosting (schema.org): jobLocation is one place or a list, its address a text or an object
const jobPostingPlace = (posting) => [...new Set([posting.jobLocation].flat().filter(Boolean).map((l) => {
  const a = l.address ?? l.name ?? l;
  return decode(typeof a === 'string' ? a : a?.addressLocality || a?.addressRegion || '').trim();
}).filter(Boolean))].join(' / ');

// What did I send after /tailor: a link, the posting's text, or "saved:<record id>" (a posting
// that 07 suggested, read from Job Postings so its saved requirements are reused)?
// Greenhouse and Lever links are read through their public APIs, which return the whole posting
// as clean data. A Comeet job page carries its posting as data in the page. Any other link is
// fetched as a web page.
function planInput(raw) {
  const input = String(raw || '').trim();
  if (!input) throw new Error('No posting: send /tailor followed by a link or the posting text');

  const saved = input.match(/^saved:(rec\w{14})$/);
  if (saved) return { kind: 'saved', record_id: saved[1], source: 'saved', page_url: '', fetch_url: '', text: '' };

  const urlMatch = input.match(/https?:\/\/[^\s<>"']+/);
  // A short message that is mostly a link = a link. A long text that contains a link = pasted text.
  const isLink = urlMatch && input.length - urlMatch[0].length < 40;
  if (!isLink) return { kind: 'text', text: input, page_url: urlMatch ? urlMatch[0] : '', fetch_url: '' };

  const pageUrl = urlMatch[0].replace(/[).,]+$/, '');
  let fetchUrl = pageUrl;
  let source = 'page';
  let uniqueKey = '';

  // Greenhouse boards on job-boards.eu.greenhouse.io are served by the same API
  const gh = pageUrl.match(/(\.eu)?\.greenhouse\.io\/([\w-]+)\/jobs\/(\d+)/);
  const lever = pageUrl.match(/jobs\.(eu\.)?lever\.co\/([\w.-]+)\/([0-9a-f-]{36})/i);
  const comeet = pageUrl.match(/comeet\.com\/jobs\/([\w.-]+)\/([0-9A-F]{2}\.[0-9A-F]{3})\/[^/?#]*\/([0-9A-F]{2}\.[0-9A-F]{3})/i);
  // The job sites behind the email alerts: the job's number is the key, whatever the link's
  // form (LinkedIn's alert links are /comm/jobs/view/<id>/?trackingId=..., AllJobs keeps it in JobID=)
  const linkedin = pageUrl.match(/linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[^/?#]*?-)?(\d{6,})/i)
    || pageUrl.match(/linkedin\.com\/(?:comm\/)?jobs\/[^#]*[?&]currentJobId=(\d{6,})/i);
  const alljobs = pageUrl.match(/alljobs\.co\.il\/[^#]*[?&]JobID=(\d+)/i);
  // Drushim needs the code after the number: without it the site answers with its home page
  const drushim = pageUrl.match(/drushim\.co\.il\/job\/(\d+)\/([0-9a-f]+)/i);
  // Indeed (links from its alert emails): the job is the jk value, whatever page the link opens
  const indeed = pageUrl.match(/^https?:\/\/((?:[a-z]{2,3}\.)?indeed\.com)\/[^#]*[?&](?:jk|vjk)=([0-9a-f]{8,})/i);
  if (gh) {
    source = 'greenhouse';
    fetchUrl = `https://boards-api.greenhouse.io/v1/boards/${gh[2]}/jobs/${gh[3]}`;
    uniqueKey = `greenhouse:${gh[2]}:${gh[3]}`.toLowerCase();
  } else if (lever) {
    source = 'lever';
    fetchUrl = `https://api.${lever[1] || ''}lever.co/v0/postings/${lever[2]}/${lever[3]}`;
    uniqueKey = `lever:${lever[2]}:${lever[3]}`.toLowerCase();
  } else if (comeet) {
    source = 'comeet';
    uniqueKey = `comeet:${comeet[1]}:${comeet[3]}`.toLowerCase();
  } else if (linkedin) {
    source = 'linkedin';
    fetchUrl = `https://www.linkedin.com/jobs/view/${linkedin[1]}/`;
    uniqueKey = `linkedin:${linkedin[1]}`;
  } else if (alljobs) {
    source = 'alljobs';
    fetchUrl = `https://www.alljobs.co.il/Search/UploadSingle.aspx?JobID=${alljobs[1]}`;
    uniqueKey = `alljobs:${alljobs[1]}`;
  } else if (drushim) {
    source = 'drushim';
    fetchUrl = `https://www.drushim.co.il/job/${drushim[1]}/${drushim[2]}/`;
    uniqueKey = `drushim:${drushim[1]}`;
  } else if (indeed) {
    source = 'indeed';
    fetchUrl = `https://${indeed[1]}/viewjob?jk=${indeed[2]}`;
    uniqueKey = `indeed:${indeed[2].toLowerCase()}`;
  } else {
    // Same page, same key: no query string (tracking), no #fragment, no trailing slash.
    // Greenhouse's gh_jid is the one query value that names the job, so it stays.
    const [base, query = ''] = pageUrl.split('#')[0].split('?');
    const jid = query.match(/(?:^|&)gh_jid=(\d+)/);
    uniqueKey = `url:${base.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase()}${jid ? `?gh_jid=${jid[1]}` : ''}`;
  }
  return { kind: 'link', source, page_url: pageUrl, fetch_url: fetchUrl, unique_key: uniqueKey, text: '' };
}

// Turns what was fetched (or pasted, or saved) into clean posting text, with title and company
// when the source gives them. Too little text (a login wall, a page drawn by JavaScript)
// is marked not ok, and the bot asks me to paste the text instead.
// res: the HTTP answer for a link, the Airtable record for a saved posting, nothing for text.
function cleanPosting(input, res) {
  let title = '';
  let company = '';
  let text = '';
  let problem = '';
  // Where the job is, when the source says it outside the posting's text (05 uses it when the text does not say)
  let location = '';
  let workMode = '';
  let url = input.page_url || '';
  let uniqueKey = input.unique_key || '';
  // Text read from a posting's own data (an API, JobPosting data, LinkedIn's description) is a
  // posting even when short; a plain page needs more text to tell it from a login wall
  let structured = ['greenhouse', 'lever', 'comeet'].includes(input.source);

  if (input.kind === 'text') {
    text = input.text;
  } else if (input.kind === 'saved') {
    const f = res?.fields || {};
    if (!f.full_text) problem = 'the saved posting was not found';
    title = f.job_title || '';
    company = f.company || '';
    location = f.location || '';
    workMode = f.work_mode === 'Unknown' ? '' : f.work_mode || '';
    text = f.full_text || '';
    url = f.url || '';
    uniqueKey = f.unique_key || '';
  } else {
    // n8n gives the page as "data" (text) or "body" (full response); an error answer keeps its status code
    const raw = res?.body ?? res?.data ?? '';
    const body = typeof raw === 'string' ? raw : JSON.stringify(raw);
    const status = Number(res?.statusCode || (/^\{"status":\s*4\d\d/.test(body) ? 404 : 200));
    if (status >= 400 || !body) {
      problem = `the page answered with status ${status || 'none'}`;
    } else if (input.source === 'greenhouse') {
      const job = JSON.parse(body);
      title = job.title || '';
      company = job.company_name || '';
      location = job.location?.name || '';
      // Greenhouse sends the description as HTML that is itself HTML-escaped
      text = [job.title, job.location?.name, htmlToText(decode(job.content))].filter(Boolean).join('\n');
    } else if (input.source === 'lever') {
      const job = JSON.parse(body);
      title = job.text || '';
      location = job.categories?.location || '';
      workMode = job.workplaceType || '';
      const lists = (job.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`);
      text = [job.text, job.categories?.location, job.descriptionPlain, ...lists, job.additionalPlain]
        .filter(Boolean).join('\n\n');
    } else if (input.source === 'comeet') {
      // The page's own data: POSITION_DATA (the job) and COMPANY_DATA (the company)
      const data = (name) => {
        const m = body.match(new RegExp(`${name}\\s*=\\s*(\\{[\\s\\S]*?\\});\\s*\\n`));
        try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; }
      };
      const job = data('POSITION_DATA');
      title = job?.name || '';
      company = job?.company_name || data('COMPANY_DATA')?.name || '';
      location = job?.location?.name || '';
      workMode = job?.workplace_type || '';
      const details = (job?.custom_fields?.details || []).map((d) => `${d.name}\n${htmlToText(d.value)}`);
      text = [job?.name, job?.location?.name, ...details].filter(Boolean).join('\n\n');
    } else if (input.source === 'linkedin') {
      // LinkedIn's public job page: the top card (title, company, place), the description, the criteria
      const grab = (re) => htmlToText(body.match(re)?.[1] || '');
      title = grab(/<h1[^>]*top-card-layout__title[^>]*>([\s\S]*?)<\/h1>/i);
      company = grab(/topcard__org-name-link[^>]*>([\s\S]*?)<\/a>/i);
      const place = grab(/topcard__flavor--bullet[^>]*>([\s\S]*?)<\/span>/i);
      location = place;
      const start = body.indexOf('show-more-less-html__markup');
      const end = body.indexOf('show-more-less-html__button', start);
      const description = start < 0 ? '' : htmlToText(`<div ${body.slice(start, end > start ? end : start + 20000)}`.replace(/^<div [^>]*>/, ''));
      const criteria = [...body.matchAll(/description__job-criteria-subheader[^>]*>\s*([^<]*?)\s*<\/h3>\s*<span[^>]*description__job-criteria-text[^>]*>\s*([^<]*?)\s*<\/span>/gi)]
        .map((m) => `${decode(m[1])}: ${decode(m[2])}`);
      text = description ? [title, company, place, description, ...criteria].filter(Boolean).join('\n') : '';
      structured = Boolean(description);
    } else {
      // A regular page: the JobPosting data that job sites embed for Google comes first
      const blocks = [...body.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
      const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x && x['@graph'] ? flat(x['@graph']) : [x]);
      let posting = null;
      for (const [, json] of blocks) {
        try {
          posting = flat(JSON.parse(json.trim())).find((x) => x && String(x['@type']).includes('JobPosting'));
        } catch (e) { /* a broken block: skip it */ }
        if (posting) break;
      }
      if (posting) {
        title = posting.title || '';
        company = posting.hiringOrganization?.name || '';
        location = jobPostingPlace(posting);
        workMode = posting.jobLocationType || '';
        // Drushim keeps the requirements apart from this data: its page sections are added
        const sections = input.source === 'drushim'
          ? [...body.matchAll(/<section[^>]*job-content-section[^>]*>([\s\S]*?)<\/section>/gi)].map((m) => htmlToText(m[1]))
          : [];
        text = [posting.title, htmlToText(posting.description), htmlToText(posting.qualifications), htmlToText(posting.skills), ...sections]
          .filter(Boolean).join('\n\n');
        structured = true;
      } else {
        const main = body.match(/<main\b[\s\S]*?<\/main>/i)?.[0] || body.match(/<body\b[\s\S]*<\/body>/i)?.[0] || body;
        text = htmlToText(main);
        // The page title without the site's name after it ("Data Analyst Student | WorkFinder")
        title = htmlToText(body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+\|\s+[^|]{2,40}$/, '');
        // A page drawn by JavaScript (Workfinder) still carries the job in its page data
        if (text.length < MIN_CHARS) text = [title, nextDataText(body)].filter(Boolean).join('\n\n') || text;
        ({ location, work_mode: workMode, company } = nextDataFacts(body));
      }
    }
  }

  text = String(text).trim();
  if (!problem && text.length < (structured ? MIN_CHARS_DATA : MIN_CHARS)) {
    problem = input.kind === 'text'
      ? `the text is only ${text.length} characters`
      : `only ${text.length} characters of text came back (a login page or a page built by JavaScript)`;
  }
  uniqueKey = uniqueKey || `text:${hash(text.toLowerCase().replace(/\s+/g, ' ').slice(0, 5000))}`;
  return {
    ok: !problem,
    problem,
    url,
    source: input.source || 'text',
    title: decode(title).trim(),
    company: decode(company).trim(),
    location: decode(location).trim(),
    work_mode: workModeOf(workMode),
    // Airtable long text holds up to 100,000 characters; Claude needs far less
    text: text.slice(0, 30000),
    // No quotes, so the key can go straight into an Airtable formula
    unique_key: uniqueKey.replace(/['"\\]/g, ''),
  };
}
// ---------- end of posting tools
