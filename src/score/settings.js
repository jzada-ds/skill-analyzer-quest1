// The request from the caller (04 - tailor or 07 - collect postings), or the test input,
// plus this workflow's settings and a hash of the posting text (a changed text is extracted again)
const input = $input.first().json;
const { posting, inventory } = input;
if (!posting?.text || !posting.unique_key) throw new Error('The request needs posting.text and posting.unique_key');
if (!inventory?.prompt_text || !inventory.experience_ids?.length) throw new Error('The request needs the inventory');
if (!input.user_filter) throw new Error('The request needs user_filter');

// Short, stable hash of a text (cyrb53), the same one clean_posting.js uses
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

return [{
  json: {
    ...input,
    base_id: 'YOUR_AIRTABLE_BASE_ID',
    model_sonnet: 'claude-sonnet-5-5',
    model_haiku: 'claude-haiku-5-5',
    samples: 5,
    text_hash: hash(posting.text.trim()),
  },
}];
