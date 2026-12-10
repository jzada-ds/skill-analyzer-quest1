// ---------- Job boards (shared by 06 - suggest companies and 07 - collect postings)
// Public job lists, no key or token: Greenhouse, Lever and SmartRecruiters through their public
// APIs, Comeet through the company's public careers page (never Comeet's token).
// board_slug in Target Companies: the company's name on the board; for Comeet "slug/uid".

const ISRAEL = /israel|tel[\s-]?aviv|herzliy|haifa|jerusalem|ramat[\s-]?gan|petah[\s-]?tik|petach[\s-]?tik|netanya|be'?er[\s-]?sheva|beersheba|yokneam|ra'?anana|rehovot|hod[\s-]?hasharon|kfar[\s-]?saba|caesarea|or[\s-]?yehuda|bnei[\s-]?brak|holon|rishon|airport[\s-]?city|modi'?in|givatayim|ness[\s-]?ziona|rosh[\s-]?ha'?ayin|ישראל|תל[\s-]?אביב|חיפה|ירושלים|הרצליה|רמת[\s-]?גן|פתח[\s-]?תקווה|נתניה|באר[\s-]?שבע|יקנעם|רעננה|רחובות/i;
// "IL" and "ISR" alone also mean Israel, but not next to the US: "Chicago, IL / US" is Illinois
const inIsrael = (location) => ISRAEL.test(location) || (/\b(il|isr)\b/i.test(location) && !/\b(us|usa|united states)\b/i.test(location));
// Student and intern roles only
const STUDENT = /\bstudent|\bintern\b|\binterns\b|internship|סטודנט|סטודנטית|משרת\s*סטודנט|מתמח/i;

const BOARD_KINDS = ['Greenhouse', 'Lever', 'SmartRecruiters', 'Comeet'];

// The public list of a board's open jobs
function boardListUrl(board, slug, withText = false) {
  const s = encodeURIComponent(String(slug).trim());
  if (board === 'Greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${s}/jobs${withText ? '?content=true' : ''}`;
  if (board === 'Lever') return `https://api.lever.co/v0/postings/${s}?mode=json`;
  if (board === 'SmartRecruiters') return `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100`;
  if (board === 'Comeet') {
    const [name, uid] = String(slug).split('/');
    return `https://www.comeet.com/jobs/${encodeURIComponent(name)}/${encodeURIComponent(uid)}`;
  }
  throw new Error(`Unknown job board: ${board}`);
}

// A data block a Comeet page puts in a script: NAME = {...}; or NAME = [...];
function comeetData(html, name) {
  const m = String(html).match(new RegExp(`${name}\\s*=\\s*([\\[{][\\s\\S]*?[\\]}]);\\s*\\n`));
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

// Reads a board's answer (an HTTP node with full response, never failing) into one list of jobs:
// { ok, problem, jobs: [{ id, title, location, url, israel, student, updated }] }
// slug: the company's name on the board, for links that stay on the board (Greenhouse below)
function readBoard(board, response, slug = '') {
  const status = Number(response.statusCode || 0);
  const raw = response.body ?? response.data ?? '';
  if (status >= 400 || raw === '') return { ok: false, problem: `status ${status || 'none'}`, jobs: [] };
  let data = raw;
  if (typeof raw === 'string' && board !== 'Comeet') {
    try { data = JSON.parse(raw); } catch (e) { return { ok: false, problem: 'not JSON', jobs: [] }; }
  }
  const job = (id, title, location, url, updated) => ({
    id: String(id), title: String(title || '').trim(), location: String(location || ''), url,
    israel: inIsrael(String(location || '')), student: STUDENT.test(String(title || '')), updated: updated || '',
  });
  if (board === 'Greenhouse') {
    if (!Array.isArray(data.jobs)) return { ok: false, problem: 'no jobs list', jobs: [] };
    // A company that shows its Greenhouse jobs on its own site gives that page as absolute_url
    // (augury.com/careers/<id>?gh_jid=<id>): drawn by JavaScript, read as its general careers page.
    // The board's own link is read through the Greenhouse API instead.
    const link = (j) => (/greenhouse\.io\//i.test(j.absolute_url || '') || !slug
      ? j.absolute_url : `https://job-boards.greenhouse.io/${slug}/jobs/${j.id}`);
    return { ok: true, jobs: data.jobs.map((j) => job(j.id, j.title, j.location?.name, link(j), j.updated_at)) };
  }
  if (board === 'Lever') {
    if (!Array.isArray(data)) return { ok: false, problem: 'no jobs list', jobs: [] };
    return { ok: true, jobs: data.map((j) => job(j.id, j.text, [j.categories?.location, ...(j.categories?.allLocations || []), j.country].filter(Boolean).join(' / '), j.hostedUrl, j.createdAt ? new Date(j.createdAt).toISOString() : '')) };
  }
  if (board === 'SmartRecruiters') {
    // An unknown company answers 200 with nothing found: that is no board
    if (!Array.isArray(data.content) || !data.totalFound) return { ok: false, problem: 'no postings', jobs: [] };
    return { ok: true, jobs: data.content.map((j) => job(j.id, j.name,
      [j.location?.city, j.location?.country === 'il' ? 'Israel' : j.location?.country].filter(Boolean).join(', '),
      `https://jobs.smartrecruiters.com/${j.company?.identifier || ''}/${j.id}`, j.releasedDate)) };
  }
  if (board === 'Comeet') {
    const list = comeetData(data, 'COMPANY_POSITIONS_DATA');
    if (!Array.isArray(list)) return { ok: false, problem: 'no positions on the page', jobs: [] };
    return { ok: true, jobs: list.map((j) => job(j.uid, j.name,
      [j.location?.name, j.location?.country === 'IL' && !/israel/i.test(j.location?.name || '') ? 'Israel' : ''].filter(Boolean).join(', '),
      j.url_comeet_hosted_page || j.url_active_page, j.time_updated)) };
  }
  throw new Error(`Unknown job board: ${board}`);
}

// The board of a job link, to learn a company's board from any link I see
function boardFromUrl(url) {
  const u = String(url || '');
  let m = u.match(/comeet\.com\/jobs\/([\w.-]+)\/([0-9A-F]{2}\.[0-9A-F]{3})/i);
  if (m) return { board: 'Comeet', slug: `${m[1].toLowerCase()}/${m[2].toUpperCase()}` };
  m = u.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_app\?for=)?([\w-]+)/i);
  if (m && m[1] !== 'embed') return { board: 'Greenhouse', slug: m[1].toLowerCase() };
  m = u.match(/[?&]gh_jid=\d+.*?[?&]for=([\w-]+)|boards-api\.greenhouse\.io\/v1\/boards\/([\w-]+)/i);
  if (m) return { board: 'Greenhouse', slug: (m[1] || m[2]).toLowerCase() };
  m = u.match(/jobs\.(?:eu\.)?lever\.co\/([\w-]+)/i);
  if (m) return { board: 'Lever', slug: m[1].toLowerCase() };
  m = u.match(/(?:jobs|careers)\.smartrecruiters\.com\/([\w-]+)/i);
  if (m) return { board: 'SmartRecruiters', slug: m[1] };
  return null;
}

// ---------- Job sites (Job Sites table): pages that list jobs of many companies
// Getro: VC portfolio boards (careers.viola-group.com...). The page carries its jobs as data
// (__NEXT_DATA__), each with a link to the company's own board, which teaches us that board.
// JSON: a site's own job data (applytlv's /api/jobs, startupjobs' JSON Feed): every object with a
// title and a link is a job.
// Page: any other list page: JobPosting data for Google first, then an ItemList of job links
// (shukshuk), else links whose text names a student role and whose address carries a job number.
// Returns { ok, problem, jobs: [{ id, title, company, location, url, israel, student }] };
// israel is null when the site does not say where the job is.
function readSite(siteType, response, pageUrl) {
  const status = Number(response.statusCode || 0);
  const html = String(response.body ?? response.data ?? '');
  if (status >= 400 || !html) return { ok: false, problem: `status ${status || 'none'}`, jobs: [] };
  // A link on the page -> a full address. (n8n's Code nodes have no URL class, so no new URL())
  const abs = (href) => {
    // Hebrew in an address is sent encoded (%D7...), as a browser does
    const h = String(href || '').trim().replace(/&amp;/g, '&').replace(/[^\x00-\x7F]+/g, (s) => encodeURIComponent(s));
    if (/^https?:\/\//i.test(h)) return h;
    const origin = String(pageUrl).match(/^https?:\/\/[^/?#]+/i)?.[0];
    if (!origin || /^[a-z][a-z0-9+.-]*:/i.test(h)) return '';
    if (h.startsWith('//')) return `https:${h}`;
    if (h.startsWith('/')) return origin + h;
    return String(pageUrl).split(/[?#]/)[0].replace(/[^/]*$/, '') + h;
  };
  const plain = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const make = (title, company, location, url) => ({
    id: url, title: plain(title).trim(), company: String(company || '').trim(), location: String(location || ''), url,
    israel: location ? inIsrael(String(location)) : null, student: STUDENT.test(String(title || '')),
  });
  if (siteType === 'Getro') {
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) return { ok: false, problem: 'no page data', jobs: [] };
    let data;
    try { data = JSON.parse(m[1]); } catch (e) { return { ok: false, problem: 'unreadable page data', jobs: [] }; }
    const jobs = [];
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 14) return;
      if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
      if (typeof o.title === 'string' && typeof o.url === 'string' && o.organization) {
        const where = [...(o.locations || []), ...(o.searchableLocations || [])].join(' / ');
        jobs.push(make(o.title, o.organization?.name, where, o.url));
        return;
      }
      for (const v of Object.values(o)) walk(v, depth + 1);
    };
    walk(data, 0);
    return { ok: true, jobs };
  }
  if (siteType === 'JSON') {
    let data;
    try { data = JSON.parse(html); } catch (e) { return { ok: false, problem: 'not JSON', jobs: [] }; }
    const jobs = [];
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 8) return;
      if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
      if (typeof o.title === 'string' && /^https?:\/\//.test(String(o.url || ''))) {
        const company = o.company?.name || o._job?.company || o.organization?.name || (typeof o.company === 'string' ? o.company : '');
        const where = o.location?.name || o._job?.location || (typeof o.location === 'string' ? o.location : '') || o.city || '';
        jobs.push(make(o.title, company, where, o.url));
        return;
      }
      for (const v of Object.values(o)) walk(v, depth + 1);
    };
    walk(data, 0);
    return { ok: true, jobs };
  }
  // Page: JobPosting data first
  const jobs = [];
  const listed = [];
  for (const [, json] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x && x['@graph'] ? flat(x['@graph'])
        : x && x.itemListElement ? flat(x.itemListElement.map((e) => e.item || e)) : [x]);
      for (const p of flat(JSON.parse(json.trim()))) {
        if (!p || !String(p['@type']).includes('JobPosting') || !p.url) continue;
        const loc = [].concat(p.jobLocation || []).map((l) => [l.address?.addressLocality, l.address?.addressCountry].filter(Boolean).join(', ')).join(' / ');
        jobs.push(make(p.title, p.hiringOrganization?.name, loc, abs(p.url)));
      }
      // An ItemList of job links (not a BreadcrumbList): kept in case there is no JobPosting
      const lists = [].concat(JSON.parse(json.trim())).flatMap((x) => (x && x['@graph'] ? x['@graph'] : [x]));
      for (const l of lists) {
        if (!l || l['@type'] !== 'ItemList') continue;
        for (const e of l.itemListElement || []) {
          const url = e.url || e.item?.url || (typeof e.item === 'string' ? e.item : '');
          const name = e.name || e.item?.name || e.item?.title || '';
          if (url && name) listed.push(make(name, '', '', abs(url)));
        }
      }
    } catch (e) { /* a broken block: skip it */ }
  }
  if (!jobs.length) jobs.push(...listed);
  if (!jobs.length) {
    for (const [, href, inner] of html.matchAll(/<a\b[^>]*href="([^"#]+)"[^>]*>([\s\S]{3,300}?)<\/a>/gi)) {
      const title = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      // A job's address carries its number (workfinder.co.il/job/904508/...); a category page does not
      if (STUDENT.test(title) && title.length < 140 && /\d{3,}/.test(href.split(/[?#]/)[0])) jobs.push(make(title, '', '', abs(href)));
    }
  }
  const unique = [...new Map(jobs.filter((j) => j.url).map((j) => [j.url, j])).values()];
  return { ok: true, jobs: unique };
}

const companyKey = (name) => String(name || '').toLowerCase().replace(/\b(ltd|inc|technologies|technology|group|israel)\b/g, '').replace(/[^a-z0-9א-ת]/g, '');
// ---------- end of job boards
