// /add <careers page link>: which job board the company uses (Greenhouse, Lever, SmartRecruiters,
// Comeet): from the link itself, else from the addresses on its page. Many careers pages draw their
// jobs with JavaScript, so the board is not on the page: then the company's name (page title and
// domain) is tried on Greenhouse, Lever and SmartRecruiters, like 06 does.
// One item per list to read; the last one is the page itself, used when no board answers.
// boardFromUrl, boardListUrl (flow_a/boards.js) and htmlToText (tailor/posting_tools.js) are added before this code.
const link = $('Input').first().json.link;
const page = $input.first().json;
const html = String(page.body ?? page.data ?? '');
const page_status = Number(page.statusCode || 0);

let board = boardFromUrl(link);
if (!board) {
  // Every address on the page (links, frames, scripts, text): the board seen most often wins
  const counts = new Map();
  for (const [url] of html.replace(/\\\//g, '/').matchAll(/https?:\/\/[^\s"'<>()\\]+/g)) {
    const b = boardFromUrl(url);
    if (!b) continue;
    const key = `${b.board}|${b.slug}`;
    counts.set(key, { ...b, n: (counts.get(key)?.n || 0) + 1 });
  }
  board = [...counts.values()].sort((a, b) => b.n - a.n)[0] || null;
}

// Comments and scripts are left out: a comment can mention "<title>" (HireMeTech, 2026-12-09)
const head = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
const meta = (name) => head.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)`, 'i'))?.[1];
const title = (meta('og:site_name') || htmlToText(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''))
  .split(/\s+[|\-–—:]\s+/)[0].replace(/\b(careers?|jobs|join us|קריירה|משרות)\b/gi, '').replace(/\s+/g, ' ').trim();
const host = (link.match(/^https?:\/\/(?:www\.|careers?\.|jobs\.)?([^/?#]+)/i)?.[1] || '').split('.')[0];
let name = title || (board ? board.slug.split('/')[0] : '') || host;
name = name.charAt(0).toUpperCase() + name.slice(1);

const base = { link, name, page_status };
if (board) return [{ json: { ...base, board: board.board, slug: board.slug, guessed: false, list_url: boardListUrl(board.board, board.slug) } }];

const forms = [...new Set([title, host].flatMap((s) => {
  const b = String(s || '').toLowerCase().replace(/\.(com|io|ai|co)\b/g, '').replace(/[^a-z0-9 -]/g, '').trim();
  return [b.replace(/[\s-]+/g, ''), b.replace(/\s+/g, '-')];
}).filter((s) => s.length >= 3))].slice(0, 3);
const probes = forms.flatMap((slug) => ['Greenhouse', 'Lever', 'SmartRecruiters']
  .map((b) => ({ json: { ...base, board: b, slug, guessed: true, list_url: boardListUrl(b, slug) } })));
return [...probes, { json: { ...base, board: '', slug: '', guessed: false, list_url: link } }];
