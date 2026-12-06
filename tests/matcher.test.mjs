// Sanity checks for normalisation and matching against the built datasets.
// Usage: npm test            (all checks)
//        npm test -- "ASN Bank" "Monzo"   (look up ad-hoc names in every country)
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT } from '../scripts/lib/common.mjs';

const require = createRequire(import.meta.url);
const { normalize } = require('../src/lib/normalize.js');
const { buildIndex, match } = require('../src/lib/matcher.js');

const load = (f) => JSON.parse(readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const aliases = load('aliases.json');
const indexes = {};
for (const id of ['nl', 'uk', 'ca', 'us', 'ie', 'dk', 'nz']) {
  if (existsSync(path.join(ROOT, 'data', `${id}.json`))) indexes[id] = buildIndex(load(`${id}.json`), aliases[id]);
}

const adhoc = process.argv.slice(2);
if (adhoc.length) {
  for (const name of adhoc) {
    for (const [id, idx] of Object.entries(indexes)) console.log(id, JSON.stringify(name), '->', match(idx, name));
  }
  process.exit(0);
}

// Normalisation
assert.equal(normalize('Booking.com B.V.'), 'bookingcom');
assert.equal(normalize('The Hut Group Ltd'), 'hut group');
assert.equal(normalize('Coöperatieve Rabobank U.A.'), 'cooperatieve rabobank');
assert.equal(normalize('McDonald’s Restaurants (UK) Limited'), 'mcdonalds restaurants');
assert.equal(normalize('Marks & Spencer PLC'), 'marks and spencer');
assert.equal(normalize('Ltd'), 'ltd', 'never strip a name to nothing');

// Aliases that point at names missing from the current data are reported (not fatal).
for (const [id, map] of Object.entries(aliases)) {
  if (!indexes[id]) continue;
  for (const [brand, legal] of Object.entries(map)) {
    if (!indexes[id].map.has(normalize(legal))) console.warn(`warn: alias ${id} "${brand}" -> "${legal}" not in register`);
  }
}

const expect = (id, name, status) => {
  const r = match(indexes[id], name);
  assert.equal(r?.status ?? null, status, `${id} "${name}" expected ${status}, got ${JSON.stringify(r)}`);
  console.log(`ok  ${id} ${name.padEnd(28)} ${status ?? 'no match'}${r ? `  (${r.via}: ${r.registerName})` : ''}`);
};

if (indexes.nl) {
  expect('nl', 'ASN Bank', 'confirmed');        // the example from the original post
  expect('nl', 'ING', 'confirmed');             // via alias
  expect('nl', 'Booking.com', 'confirmed');
  expect('nl', 'ASML', 'confirmed');
  expect('nl', 'Xyzzy Nonexistent Widgets', null);
  expect('nl', 'Data', null);                   // generic: no fuzzy match
  expect('nl', 'Shopify', 'possible');          // "Shopify Commerce Netherlands B.V."
}
if (indexes.uk) {
  expect('uk', 'Monzo', 'possible');
  expect('uk', 'Global', null);
  expect('uk', 'Tech Solutions', null);
  expect('uk', 'Deloitte', 'confirmed');
}
if (indexes.ca) {
  expect('ca', 'Amazon', 'confirmed');
}
if (indexes.us) {
  expect('us', 'Amazon', 'confirmed');          // via alias: USCIS writes "AMAZON COM SERVICES LLC"
  expect('us', 'Microsoft', 'confirmed');
  expect('us', 'Google', 'confirmed');
}
if (indexes.ie) {
  expect('ie', 'Meta', 'confirmed');
  expect('ie', 'Stripe', 'possible');
}
if (indexes.dk) {
  expect('dk', 'Novo Nordisk', 'confirmed');    // "Novo Nordisk A/S": A/S must be stripped
  expect('dk', 'LEGO', 'possible');             // "Lego System A/S"
}
if (indexes.nz) {
  expect('nz', 'Xero', 'confirmed');
  expect('nz', 'Fonterra', 'confirmed');
}
console.log('\nAll checks passed. Dataset sizes:', Object.fromEntries(Object.entries(indexes).map(([k, v]) => [k, v.keys.length])));
