// Recomputes the precomputed parts of every data/<id>.json (sort order, `loose`) from
// the names already in it. No network. Run after changing src/lib/normalize.js only if
// you can't rebuild the data with `npm run data`. Usage: npm run reindex
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR, looseEntries } from './lib/common.mjs';

const SKIP = new Set(['countries.json', 'aliases.json', 'community.json']);
let changed = 0;
for (const file of readdirSync(DATA_DIR).filter((f) => f.endsWith('.json') && !SKIP.has(f)).sort()) {
  const p = path.join(DATA_DIR, file);
  const before = readFileSync(p, 'utf8');
  const ds = JSON.parse(before);
  if (!Array.isArray(ds.entries) || !ds.entries.length) continue;
  const seen = new Map();
  for (const e of ds.entries) if (!seen.has(e[0])) seen.set(e[0], e);
  const entries = [...seen.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const after = JSON.stringify({ ...ds, entries, loose: looseEntries(entries) });
  if (after !== before) { writeFileSync(p, after); changed++; console.log(`[reindex] ${file}: ${entries.length} names, ${looseEntries(entries).length} loose keys`); }
}
console.log(`[reindex] ${changed} file(s) updated`);
