// Checks every official link in data/countries.json. Run after editing scripts/world.mjs.
// Some government sites refuse scripts (403) even though the page exists; those are flagged, not failed.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './lib/common.mjs';

const { countries } = JSON.parse(readFileSync(path.join(DATA_DIR, 'countries.json'), 'utf8'));
const urls = countries.flatMap((c) => [c.infoUrl, c.registerUrl].filter(Boolean).map((u) => [c.id, u]));

async function check(url) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': 'Mozilla/5.0 (GlobalVisaChecker link check)', Accept: 'text/html' },
    });
    return res.status;
  } catch (e) {
    return e.cause?.code || e.name;
  }
}

let bad = 0;
const results = await Promise.all(urls.map(async ([id, u]) => [id, u, await check(u)]));
for (const [id, u, s] of results) {
  const tag = s === 200 ? 'ok  ' : s === 403 || s === 401 ? 'BOT?' : 'FAIL';
  if (tag === 'FAIL') bad++;
  console.log(`${tag} ${String(s).padEnd(14)} ${id.padEnd(3)} ${u}`);
}
console.log(`\n${urls.length} links, ${bad} failing`);
process.exit(bad ? 1 : 0);
