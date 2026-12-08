import { createRequire } from 'node:module';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
export const { normalize, looseKey } = require('../../src/lib/normalize.js');

// [looseKey, entryIndex] for names whose loose key differs from the key ("monzo bank" ->
// "monzo"), first one wins. Precomputed so the extension doesn't run looseKey over every
// name each time it starts. `entries` must be sorted and unique (see writeDataset).
export function looseEntries(entries) {
  const seen = new Set();
  const out = [];
  entries.forEach(([key], i) => {
    const l = looseKey(key);
    if (l && l !== key && !seen.has(l)) { seen.add(l); out.push([l, i]); }
  });
  return out;
}

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA_DIR = path.join(ROOT, 'data');

const UA = 'GlobalVisaChecker-data-builder/0.1';

export async function fetchOk(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

export const fetchText = async (url) => (await fetchOk(url)).text();
export const fetchJson = async (url) => (await fetchOk(url)).json();
export const fetchBuffer = async (url) => Buffer.from(await (await fetchOk(url)).arrayBuffer());

// "X LTD T/A Y", "X Inc. o/a Y", "X dba Y" -> ["X LTD", "Y"]
const TRADING_SPLIT = /\s+(?:t\/a|trading as|o\/a|operating as|d\/b\/a|dba)\s+/i;

export function splitTradingNames(name) {
  return name.split(TRADING_SPLIT).map((s) => s.trim()).filter(Boolean);
}

export function decodeHtml(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Minimal RFC 4180 CSV parser (handles quotes, commas and newlines in fields). */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/**
 * Normalises, de-duplicates and writes data/<id>.json.
 * @param {string} id
 * @param {object} meta
 * @param {string[]} names raw organisation names as published
 */
export async function writeDataset(id, meta, names) {
  const map = new Map();
  for (const raw of names) {
    for (const part of splitTradingNames(String(raw).replace(/\s+/g, ' ').trim())) {
      const key = normalize(part);
      if (key && !map.has(key)) map.set(key, part);
    }
  }
  const entries = Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const out = { meta: { id, ...meta, generatedAt: new Date().toISOString(), count: entries.length }, entries, loose: looseEntries(entries) };
  await mkdir(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, `${id}.json`);
  await writeFile(file, JSON.stringify(out));
  console.log(`[${id}] ${names.length} source rows -> ${entries.length} unique names -> ${path.relative(ROOT, file)}`);
  return out;
}
