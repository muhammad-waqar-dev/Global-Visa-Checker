// Generates data/countries.json from scripts/world.mjs. No network needed.
// A country becomes a "register" country only when it has a REGISTERS entry
// AND data/<id>.json has entries. Every other country gets an empty data/<id>.json.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ROOT } from './lib/common.mjs';
import { COUNTRIES, REGIONS, REGISTERS, REGION_CODES, EXCLUDED_NAMES } from './world.mjs';

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const list = (s) => (s ? s.split('|').map(fold).filter(Boolean) : []);
// Size, date and source of data/<id>.json. Stored in countries.json so the extension can
// show them (and pick between bundled and downloaded lists) without loading the list.
const datasetInfo = (id) => {
  const file = path.join(DATA_DIR, `${id}.json`);
  if (!existsSync(file)) return { count: 0 };
  const ds = JSON.parse(readFileSync(file, 'utf8'));
  return { count: ds.entries?.length || 0, generatedAt: ds.meta?.generatedAt || null, source: ds.meta?.source || null };
};
const flagOf = (iso) => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

// Every country gets data/<id>.json. Countries without a public sponsor list get an
// empty one, in the same format as the real datasets, ready for when a list appears.
// A file that already has entries (a real dataset) is never touched.
function writeEmptyDatasets(countries) {
  let written = 0;
  for (const c of countries) {
    if (c.type === 'register') continue;
    const file = path.join(DATA_DIR, `${c.id}.json`);
    if (existsSync(file)) {
      const cur = JSON.parse(readFileSync(file, 'utf8'));
      if (cur.entries?.length) continue;
    }
    const empty = {
      meta: {
        id: c.id,
        country: c.name,
        source: null,
        note: `${c.name} publishes no public list of visa-sponsoring employers.`,
        count: 0,
      },
      entries: [],
    };
    writeFileSync(file, JSON.stringify(empty, null, 1) + '\n');
    written++;
  }
  console.log(`[countries] ${written} empty country files written`);
}

export function build() {
  const seen = new Set();
  const countries = COUNTRIES.map(([id, name, region, visa, url, aliases, cities]) => {
    if (seen.has(id)) throw new Error(`duplicate country id ${id}`);
    seen.add(id);
    if (!REGIONS[region]) throw new Error(`${id}: unknown region ${region}`);
    if (EXCLUDED_NAMES.includes(fold(name))) throw new Error(`${id}: ${name} is excluded`);
    const iso = id === 'uk' ? 'gb' : id;
    const reg = REGISTERS[id];
    const data = datasetInfo(id);
    const hasData = data.count > 0; // an empty file (no public list yet) does not count
    const base = {
      id, iso, name, flag: flagOf(iso), region,
      countryNames: [fold(name), ...list(aliases)],
      cities: list(cities),
      regionCodes: REGION_CODES[id] || [],
      visa: visa || 'Work permit usually needed',
      infoUrl: url || '',
    };
    if (reg && hasData) return { ...base, type: 'register', ...reg, data };
    if (reg && !hasData) console.warn(`[countries] ${id}: register configured but data/${id}.json missing or empty -> info only`);
    return { ...base, type: 'info', gulf: region === 'GCC' };
  });
  writeEmptyDatasets(countries);
  countries.sort((a, b) => a.name.localeCompare(b.name));
  const out = { regions: REGIONS, excluded: EXCLUDED_NAMES, countries };
  writeFileSync(path.join(DATA_DIR, 'countries.json'), JSON.stringify(out, null, 1));
  const n = countries.filter((c) => c.type === 'register').length;
  console.log(`[countries] ${countries.length} countries (${n} with company register) -> ${path.relative(ROOT, path.join(DATA_DIR, 'countries.json'))}`);
  return out;
}

if (process.argv[1]?.endsWith('build-countries.mjs')) build();
