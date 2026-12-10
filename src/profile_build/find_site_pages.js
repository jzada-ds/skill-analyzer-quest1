// Lists the pages to read from my site: the homepage itself,
// plus every project page it links to (same site, path under /work/).
const home = $('Check user').first().json.website_url;
const origin = home.match(/^https?:\/\/[^/]+/)[0];
const html = String($input.first().json.data || '');

const urls = new Set([home]);
for (const [, raw] of html.matchAll(/href="([^"]+)"/g)) {
  const href = raw.split(/[?#]/)[0];
  const path = href.startsWith(origin) ? href.slice(origin.length) : href;
  if (path.startsWith('/work/')) urls.add(origin + path.replace(/\/+$/, ''));
}

return [...urls].map((url) => ({ json: { url } }));
