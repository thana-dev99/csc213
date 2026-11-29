// Checks that every external link in index.html still works.  Run: npm run links
// (Network-dependent, so it runs weekly in CI rather than on every push.)
import { html } from './helpers.mjs';

// Sites that block automated requests (403/429) even though they work in a browser.
const BOT_BLOCKED = ['www.pmi.org', 'doi.org', 'dl.acm.org'];

const urls = [...new Set([...html().matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&')))];
let bad = 0;
await Promise.all(urls.map(async url => {
  const host = new URL(url).host;
  let status = 0;
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0 (link checker for a course website)' } });
      status = r.status; if (status < 400) break;
    } catch (e) { status = 0; }
  }
  const ok = status > 0 && status < 400 || (BOT_BLOCKED.includes(host) && (status === 403 || status === 429));
  if (!ok) { bad++; console.log('BROKEN', status, url); }
}));
console.log(`${urls.length} links checked, ${bad} broken`);
process.exit(bad ? 1 : 0);
