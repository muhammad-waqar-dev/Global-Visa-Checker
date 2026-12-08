/*
 * Service worker: loads country datasets, caches them and answers lookups
 * from the content script and popup. All matching happens locally; nothing
 * read from LinkedIn ever leaves the browser.
 *
 * Two kinds of country (data/countries.json, generated from scripts/world.mjs):
 *   register  The government publishes an employer list: company-level badge.
 *   info      No public list: a country badge naming the main work-visa route,
 *             shown on jobs located in that country.
 */
importScripts('lib/normalize.js', 'lib/matcher.js');

// The repo's data folder, so sponsor lists, aliases and community reports
// refresh without a store release (the weekly GitHub Action updates them).
// Only JSON data is downloaded, never code. Set to '' to use only the data
// bundled in the extension.
const REMOTE_DATA_BASE_URL = 'https://raw.githubusercontent.com/muhammad-waqar-dev/Global-Visa-Checker/main/data/';
const REMOTE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Default is green badges only: confirmed sponsors in the selected countries.
// Amber (possible matches) and blue (country visa info) are opt-in.
const DEFAULT_SETTINGS = {
  countries: ['nl'],
  autoDetect: true,
  showPossible: false,
  showInfo: false,
  showCommunity: false,
  dimOthers: false,
};

// Community reports older than this are ignored (see data/community.json).
const COMMUNITY_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

let worldPromise = null;
let aliasesPromise = null;
const indexes = new Map(); // id -> Promise<index>
const loadedInfo = new Map(); // id -> {count, generatedAt, source} of the list behind a built index

const bundled = (file) => fetch(chrome.runtime.getURL(`data/${file}`)).then((r) => r.json());

function getWorld() {
  worldPromise ??= bundled('countries.json').then((w) => ({
    ...w,
    byId: Object.fromEntries(w.countries.map((c) => [c.id, c])),
  }));
  return worldPromise;
}

const isObject = (d) => !!d && typeof d === 'object' && !Array.isArray(d);

function getAliases(force = false) {
  if (force) aliasesPromise = null;
  aliasesPromise ??= (async () => {
    const local = await bundled('aliases.json').catch(() => ({}));
    if (!REMOTE_DATA_BASE_URL) return local;
    return (await remoteJson('aliases.json', isObject, force)) ?? local;
  })();
  return aliasesPromise;
}

async function communityFile(force) {
  const local = await bundled('community.json');
  if (!REMOTE_DATA_BASE_URL) return local;
  return (await remoteJson('community.json', (d) => Array.isArray(d?.entries), force)) ?? local;
}

// country id -> Map(normalised name -> entry). Exact names only: no fuzzy matching for reports.
let communityPromise = null;
function getCommunity(force = false) {
  if (force) communityPromise = null;
  communityPromise ??= communityFile(force).then((file) => {
    const byCountry = new Map();
    const now = Date.now();
    for (const e of file.entries || []) {
      const t = Date.parse(e.lastChecked || e.reported);
      if (!t || now - t > COMMUNITY_MAX_AGE_MS) continue; // missing date or expired
      if (!/^https:\/\//.test(e.evidence || '')) continue;
      const key = GVC.normalize(e.name);
      if (!key || !e.country) continue;
      if (!byCountry.has(e.country)) byCountry.set(e.country, new Map());
      byCountry.get(e.country).set(key, e);
    }
    return byCountry;
  }).catch(() => new Map());
  return communityPromise;
}

function communityNote(e) {
  const lines = [
    'Not on an official government list.',
    `Reported by the community on ${e.reported}${e.lastChecked && e.lastChecked !== e.reported ? `, last checked ${e.lastChecked}` : ''}.`,
  ];
  if (e.note) lines.push(e.note);
  lines.push(`Evidence: ${e.evidence}`, 'Always confirm sponsorship with the employer.');
  return lines.join('\n');
}

async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...s };
}

async function selectedRegisters(settings) {
  const { byId } = await getWorld();
  return settings.countries.filter((id) => byId[id]?.type === 'register');
}

/* ---------- datasets ---------- */

// A JSON file from REMOTE_DATA_BASE_URL, downloaded at most once a day and kept
// in chrome.storage.local. Returns the cached copy if the download fails, or
// null if there is none, so callers fall back to the bundled file.
async function remoteJson(file, isValid, force = false) {
  const cacheKey = `remote:${file}`;
  const cached = (await chrome.storage.local.get(cacheKey))[cacheKey];
  if (cached && !force && Date.now() - cached.fetchedAt < REMOTE_MAX_AGE_MS) return cached.data;
  try {
    const res = await fetch(REMOTE_DATA_BASE_URL + file, { cache: 'no-cache', credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!isValid(data)) throw new Error('unexpected format');
    await chrome.storage.local.set({ [cacheKey]: { fetchedAt: Date.now(), data } });
    return data;
  } catch (e) {
    console.warn(`[GVC] remote ${file} failed, using ${cached ? 'cached' : 'bundled'} copy`, e);
    return cached?.data ?? null;
  }
}

// Sponsor lists are large (the UK one is 6 MB), so only ONE copy is ever read: the
// downloaded one if it's newer than the bundled one, else the bundled one. The bundled
// date comes from countries.json and the downloaded one's from a small separate
// record, so deciding doesn't load either list.
const bundledAt = async (id) => String((await getWorld()).byId[id]?.data?.generatedAt || '');
const newerThan = (info, at) => !!info && String(info.generatedAt || '') > at;

// Downloads data/<id>.json at most once a day (or when forced). Returns the stored
// copy when it's newer than the bundled list, otherwise null.
async function remoteDataset(id, force = false) {
  const file = `${id}.json`, infoKey = `remote-info:${file}`, dataKey = `remote:${file}`;
  const at = await bundledAt(id);
  const info = (await chrome.storage.local.get(infoKey))[infoKey];
  const stored = async () => (newerThan(info, at) ? (await chrome.storage.local.get(dataKey))[dataKey] ?? null : null);
  if (info && !force && Date.now() - info.fetchedAt < REMOTE_MAX_AGE_MS) return stored();
  try {
    const res = await fetch(REMOTE_DATA_BASE_URL + file, { cache: 'no-cache', credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ds = await res.json();
    if (!Array.isArray(ds?.entries) || ds.meta?.id !== id) throw new Error('unexpected format');
    const fresh = { fetchedAt: Date.now(), generatedAt: ds.meta.generatedAt, count: ds.entries.length, source: ds.meta.source };
    if (newerThan(fresh, at)) {
      await chrome.storage.local.set({ [infoKey]: fresh, [dataKey]: ds });
      return ds;
    }
    await chrome.storage.local.set({ [infoKey]: fresh }); // bundled list is current: don't keep a copy
    await chrome.storage.local.remove(dataKey);
    return null;
  } catch (e) {
    console.warn(`[GVC] remote ${file} failed, using the ${newerThan(info, at) ? 'stored' : 'bundled'} copy`, e);
    return stored();
  }
}

async function loadDataset(id, force = false) {
  const remote = REMOTE_DATA_BASE_URL ? await remoteDataset(id, force) : null;
  return remote ?? bundled(`${id}.json`);
}

// Count, date and source of the list a lookup would use, without loading it.
async function datasetInfo(id) {
  if (loadedInfo.has(id)) return loadedInfo.get(id);
  const { byId } = await getWorld();
  if (REMOTE_DATA_BASE_URL) {
    const key = `remote-info:${id}.json`;
    const info = (await chrome.storage.local.get(key))[key];
    if (newerThan(info, await bundledAt(id))) return { count: info.count, generatedAt: info.generatedAt, source: info.source };
  }
  return byId[id]?.data || { count: 0 };
}

// Built on first use only: a country's list is loaded when a job could be in it.
function getIndex(id, force = false) {
  if (force || !indexes.has(id)) {
    const p = Promise.all([loadDataset(id, force), getAliases()])
      .then(([ds, aliases]) => {
        const idx = GVC.buildIndex(ds, aliases[id]);
        loadedInfo.set(id, { count: idx.keys.length, generatedAt: ds.meta?.generatedAt, source: ds.meta?.source });
        return idx;
      });
    p.catch(() => indexes.delete(id));
    indexes.set(id, p);
  }
  return indexes.get(id);
}

/* ---------- location detection ---------- */

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘`]/g, "'").toLowerCase();

// "Austin, TX", "Birmingham, AL", "London, KY"
const US_STATE = new RegExp(`,\\s*(?:${[
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS',
  'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC',
  'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
].join('|')})\\b`);

// Longest names first, so "papua new guinea" wins over "guinea" at the same position.
function phraseRegex(phrases) {
  const sorted = [...phrases].sort((a, b) => b.length - a.length).map(escapeRe);
  return new RegExp(`(?<![a-z0-9])(?:${sorted.join('|')})(?![a-z0-9])`, 'g');
}

let detector = null;
async function getDetector() {
  if (detector) return detector;
  const world = await getWorld();
  const names = new Map();  // country name/alias -> id (null = excluded country)
  const cities = new Map(); // city -> Set of ids
  const regions = [];
  for (const c of world.countries) {
    for (const n of c.countryNames) names.set(n, c.id);
    for (const city of c.cities) {
      if (!cities.has(city)) cities.set(city, new Set());
      cities.get(city).add(c.id);
    }
    if (c.regionCodes.length) regions.push([c.id, new RegExp(`,\\s*(?:${c.regionCodes.join('|')})\\b`)]);
  }
  for (const n of world.excluded) names.set(n, null);
  detector = { names, nameRe: phraseRegex(names.keys()), cities, cityRe: phraseRegex(cities.keys()), regions };
  return detector;
}

/**
 * Which country a LinkedIn location string is in.
 * @returns {Promise<string[]|null>} [id] for a known country, [] for an excluded/unsupported one,
 *   null when the location doesn't say ("Remote", "EMEA").
 */
async function detectCountries(location) {
  if (!location) return null;
  const d = await getDetector();
  const text = fold(location);

  // LinkedIn writes "City, Region, Country", so the last country name wins:
  // "Atlanta, Georgia, United States" -> US, "Belfast, Northern Ireland, United Kingdom" -> UK.
  let last = null;
  for (const m of text.matchAll(d.nameRe)) last = m[0];
  if (last) {
    const id = d.names.get(last);
    return id ? [id] : [];
  }
  for (const [id, re] of d.regions) if (re.test(location)) return [id]; // "Toronto, ON"
  if (US_STATE.test(location)) return ['us'];

  // City names only count when they point at exactly one country.
  const ids = new Set();
  for (const m of text.matchAll(d.cityRe)) for (const id of d.cities.get(m[0])) ids.add(id);
  return ids.size === 1 ? [...ids] : null;
}

/* ---------- lookups ---------- */

function infoNote(c) {
  const lines = [];
  if (c.gulf) {
    lines.push(`Work visas in ${c.name} are normally sponsored by the employer, so sponsorship is the usual way to hire from abroad.`);
    lines.push(`${c.name} publishes no list of employers, so this company itself can't be checked.`);
  } else {
    lines.push(`${c.name} publishes no list of visa-sponsoring employers, so this company can't be checked.`);
    lines.push(c.visa === 'Work permit usually needed'
      ? 'Foreign workers usually need a work permit, normally applied for with the employer.'
      : `Main route for skilled workers: ${c.visa}.`);
    if (c.region === 'EU') lines.push("EU/EEA citizens don't need a permit.");
  }
  if (c.infoUrl) lines.push(`Official information: ${c.infoUrl}`);
  return lines.join('\n');
}

// Many cards give only a city or region ("Geleen (Hybrid)") that detectCountries
// can't place. On a search filtered to one country, nearly every card that IS
// placeable is in that country, so use it for the cards that say nothing.
const PAGE_MIN_KNOWN = 3;    // placeable cards needed before guessing
const PAGE_MIN_SHARE = 0.7;  // share of them that must agree
const PAGE_MAX_LOCATIONS = 100;

async function pageCountry(locations) {
  const counts = new Map();
  let known = 0;
  for (const loc of (locations || []).slice(0, PAGE_MAX_LOCATIONS)) {
    const d = await detectCountries(loc);
    if (!d) continue;           // says nothing: doesn't count either way
    known++;                    // [] (excluded country) and multi-country results count against
    if (d.length === 1) counts.set(d[0], (counts.get(d[0]) || 0) + 1);
  }
  if (known < PAGE_MIN_KNOWN) return null;
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] / known >= PAGE_MIN_SHARE ? top[0] : null;
}

async function lookup(items, pageLocations) {
  const [settings, world] = await Promise.all([getSettings(), getWorld()]);
  const { byId } = world;
  const registers = await selectedRegisters(settings);
  const page = settings.autoDetect ? await pageCountry(pageLocations) : null;

  const out = [];
  for (const item of items) {
    const detected = (await detectCountries(item.location)) ?? (page ? [page] : null);
    // Register countries to check this company against.
    const checked = settings.autoDetect && detected ? registers.filter((id) => detected.includes(id)) : registers;

    const matches = [];
    for (const id of checked) {
      const m = GVC.match(await getIndex(id), item.name);
      if (!m || (m.status === 'possible' && !settings.showPossible)) continue;
      const c = byId[id];
      matches.push({
        country: id,
        flag: c.flag,
        label: m.status === 'confirmed' ? c.badge : c.possibleBadge,
        status: m.status,
        note: (m.status === 'confirmed'
          ? `On the ${c.authority} list as "${m.registerName}".`
          : `Not an exact match. Closest entry on the ${c.authority} list: "${m.registerName}". Check before relying on this.`) +
          `\n${c.meaning}\nThis doesn't mean this particular job offers sponsorship.`,
      });
    }

    // Community reports: any selected country (register or not), never on top of an official badge.
    if (settings.showCommunity) {
      const community = await getCommunity();
      const key = GVC.normalize(item.name);
      const pool = settings.autoDetect && detected
        ? settings.countries.filter((id) => detected.includes(id))
        : settings.countries;
      for (const id of pool) {
        const e = community.get(id)?.get(key);
        if (!e || !byId[id] || matches.some((m) => m.country === id && m.status !== 'info')) continue;
        matches.push({ country: id, flag: byId[id].flag, label: 'Reported sponsor', status: 'community', note: communityNote(e) });
      }
    }

    // Country badge for selected countries without a register, when the job is located there.
    const here = detected?.length === 1 ? byId[detected[0]] : null;
    if (settings.showInfo && here?.type === 'info' && settings.countries.includes(here.id)) {
      matches.push({ country: here.id, flag: here.flag, label: here.visa, status: 'info', note: infoNote(here) });
    }

    out.push({ id: item.id, checked, matches });
  }
  return { settings, pageCountry: page, results: out };
}

async function status() {
  const [settings, world] = await Promise.all([getSettings(), getWorld()]);
  const datasets = {};
  for (const id of await selectedRegisters(settings)) datasets[id] = await datasetInfo(id); // no list is loaded
  return { settings, regions: world.regions, countries: world.countries, datasets, remote: !!REMOTE_DATA_BASE_URL };
}

async function refreshSelected() {
  const settings = await getSettings();
  await Promise.all([getAliases(true), getCommunity(true)]);
  // Download only; indexes are rebuilt the next time a page needs them.
  await Promise.all((await selectedRegisters(settings)).map(async (id) => {
    if (REMOTE_DATA_BASE_URL) await remoteDataset(id, true);
    indexes.delete(id);
    loadedInfo.delete(id);
  }));
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handlers = {
    lookup: () => lookup(msg.items || [], msg.pageLocations),
    status: () => status(),
    refresh: async () => { await refreshSelected(); return status(); },
  };
  const h = handlers[msg?.type];
  if (!h) return false;
  h().then(sendResponse, (e) => sendResponse({ error: String(e) }));
  return true; // async response
});

chrome.runtime.onInstalled.addListener(async () => {
  // Write defaults so the popup and content script agree from the start.
  await chrome.storage.sync.set(await getSettings());
  chrome.alarms.create('refresh-data', { periodInMinutes: 24 * 60 });
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'refresh-data' && REMOTE_DATA_BASE_URL) refreshSelected();
});
