// Keeps this run polling until about 55 s after it started, also after a reply,
// so a message never waits for the next minute. Stopping at 55 s means the next run
// (every minute) never overlaps this one: Telegram rejects two polls at once.
const elapsed = (Date.now() - $('Settings').first().json.started_at) / 1000;
const left = Math.floor(55 - elapsed);
if (left < 2) return [];
return [{ json: { timeout: left } }];
