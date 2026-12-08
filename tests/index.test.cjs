// The fast index (src/lib/matcher.js buildIndex) must give exactly the same matches as
// the original straightforward one, with and without the precomputed `loose` keys.
// Exits non-zero on failure.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const N = require(path.join(root, 'src/lib/normalize.js'));
const { buildIndex, match } = require(path.join(root, 'src/lib/matcher.js'));

// Reference: the index as it was first written (no precomputation, no sort-order tricks).
function referenceIndex(dataset, aliases) {
  const map = new Map(), loose = new Map();
  for (const [key, display] of dataset.entries) {
    if (!map.has(key)) map.set(key, display);
    const l = N.looseKey(key);
    if (l && !loose.has(l)) loose.set(l, display);
  }
  const keys = Array.from(map.keys()).sort();
  const aliasMap = new Map();
  for (const [brand, legal] of Object.entries(aliases || {})) {
    const target = N.normalize(legal);
    if (map.has(target)) aliasMap.set(N.normalize(brand), target);
  }
  // The reference loose map includes keys that are their own loose key; the fast index
  // finds those through `map`. Wrap it so match() sees the original behaviour.
  return { meta: dataset.meta, keys, map, aliasMap, loose: { get: (k) => loose.get(k) } };
}

let f = 0;
const check = (ok, msg) => { if (!ok) { f++; console.log('FAIL', msg); } };

const aliases = JSON.parse(fs.readFileSync(path.join(root, 'data/aliases.json'), 'utf8'));
const world = JSON.parse(fs.readFileSync(path.join(root, 'data/countries.json'), 'utf8'));
let compared = 0;

for (const c of world.countries.filter((x) => x.type === 'register')) {
  const ds = JSON.parse(fs.readFileSync(path.join(root, `data/${c.id}.json`), 'utf8'));
  const ref = referenceIndex(ds, aliases[c.id]);
  const fast = buildIndex(ds, aliases[c.id]);
  const { loose: _drop, ...bare } = ds;
  const computed = buildIndex(bare, aliases[c.id]);                         // file without `loose`
  const shuffled = buildIndex({ ...bare, entries: [...ds.entries].reverse() }, aliases[c.id]); // unsorted input

  check(Array.isArray(ds.loose), `${c.id}: data file has no precomputed loose keys (run npm run reindex)`);
  check(fast.keys.length === ref.keys.length, `${c.id}: key count ${fast.keys.length} != ${ref.keys.length}`);

  // Names to try: real names, and the variants LinkedIn tends to show.
  const queries = [];
  ds.entries.forEach(([key, display], i) => {
    if (i % 5) return;
    const words = display.split(/\s+/);
    queries.push(display, `${display} Group`, `${display} Ltd`, words.slice(0, -1).join(' '), words[0], `${words[0]} Bank`, `${words[0]} Holding`);
  });
  queries.push(...Object.keys(aliases[c.id] || {}), 'Random Unknown Company', 'Global Tech Solutions', 'Data');

  for (const q of queries) {
    const want = JSON.stringify(match(ref, q));
    for (const [name, idx] of [['precomputed', fast], ['computed', computed], ['unsorted', shuffled]]) {
      const got = JSON.stringify(match(idx, q));
      if (got !== want) { check(false, `${c.id} ${name}: "${q}" -> ${got}, expected ${want}`); if (f > 20) process.exit(1); }
    }
    compared++;
  }
}

console.log(f ? `index: ${f} FAILED` : `index: all PASSED (${compared.toLocaleString()} names compared against the reference)`);
process.exit(f ? 1 : 0);
