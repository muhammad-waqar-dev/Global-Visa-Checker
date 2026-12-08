// Community reports (data/community.json): validates the file, then checks how
// background.js turns entries into purple badges. Exits non-zero on failure.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

let f = 0;
const check = (ok, msg) => { if (!ok) { f++; console.log('FAIL', msg); } };
const warn = (msg) => console.log('WARN', msg);

/* ---------- 1. the real file ---------- */

const world = read('data/countries.json');
const ids = new Set(world.countries.map((c) => c.id));
const file = read('data/community.json');
const { normalize } = require(path.join(root, 'src/lib/normalize.js'));
const today = new Date().toISOString().slice(0, 10);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = ['job-ad', 'careers-page', 'company-statement', 'government', 'other'];

check(Array.isArray(file.entries), 'entries must be an array');
const seen = new Set();
const registerKeys = new Map(); // country -> Set of normalised register names, loaded on demand
(file.entries || []).forEach((e, i) => {
  const at = `entries[${i}] (${e.name || 'no name'})`;
  check(typeof e.name === 'string' && e.name.trim().length > 1, `${at}: name is required`);
  check(ids.has(e.country), `${at}: unknown or excluded country "${e.country}"`);
  check(/^https:\/\/\S+$/.test(e.evidence || ''), `${at}: evidence must be one https:// link`);
  check(!/linkedin\.com\/in\//i.test(e.evidence || ''), `${at}: evidence must not link to a personal LinkedIn profile`);
  check(TYPES.includes(e.evidenceType), `${at}: evidenceType must be one of ${TYPES.join(', ')}`);
  for (const k of ['reported', 'lastChecked']) {
    if (k === 'lastChecked' && e[k] === undefined) continue;
    check(DATE.test(e[k] || '') && !Number.isNaN(Date.parse(e[k])), `${at}: ${k} must be YYYY-MM-DD`);
    check(!(e[k] > today), `${at}: ${k} is in the future`);
  }
  check(e.note === undefined || (typeof e.note === 'string' && e.note.length <= 200), `${at}: note must be 200 characters or fewer`);

  const key = `${e.country}|${normalize(e.name || '')}`;
  check(!seen.has(key), `${at}: duplicate of an earlier entry`);
  seen.add(key);

  const age = Date.now() - Date.parse(e.lastChecked || e.reported);
  if (age > 365 * 24 * 60 * 60 * 1000) warn(`${at}: older than 12 months, the extension ignores it. Re-check or remove it.`);

  const c = world.countries.find((x) => x.id === e.country);
  if (c?.type === 'register') {
    if (!registerKeys.has(c.id)) registerKeys.set(c.id, new Set(read(`data/${c.id}.json`).entries.map((x) => x[0])));
    if (registerKeys.get(c.id).has(normalize(e.name))) warn(`${at}: already on the official ${c.id} list, the community entry is not needed.`);
  }
});

/* ---------- 2. runtime behaviour with a fixture ---------- */

const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const nlName = read('data/nl.json').entries[0][1]; // a company that IS on the IND list
const fixture = {
  entries: [
    { country: 'de', name: 'Acme Robotics GmbH', evidence: 'https://acme.example/jobs/1', evidenceType: 'job-ad', reported: day(-10), note: 'Ad says visa support offered' },
    { country: 'de', name: 'Old Corp', evidence: 'https://old.example/', evidenceType: 'job-ad', reported: day(-400) },
    { country: 'de', name: 'Insecure Ltd', evidence: 'http://insecure.example/', evidenceType: 'job-ad', reported: day(-1) },
    { country: 'de', name: 'Rechecked AG', evidence: 'https://re.example/', evidenceType: 'job-ad', reported: day(-500), lastChecked: day(-5) },
    { country: 'nl', name: nlName, evidence: 'https://dup.example/', evidenceType: 'job-ad', reported: day(-1) },
    { country: 'nl', name: 'Tiny Startup BV', evidence: 'https://tiny.example/', evidenceType: 'careers-page', reported: day(-1) },
  ],
};

// remote: file -> JSON served from REMOTE_DATA_BASE_URL; anything else there fails like being offline.
function boot(settings, remote = {}) {
  const store = {};
  const ctx = {
    chrome: {
      runtime: { getURL: (p) => p, onMessage: { addListener() {} }, onInstalled: { addListener() {} } },
      storage: {
        sync: { get: async (d) => ({ ...d, ...settings }) },
        local: { get: async (k) => (k in store ? { [k]: store[k] } : {}), set: async (o) => Object.assign(store, o), remove: async (k) => { delete store[k]; } },
      },
      alarms: { onAlarm: { addListener() {} }, create() {} },
    },
    console: { ...console, warn() {} }, // remote failures are expected here
    fetch: async (p) => {
      if (/^https:/.test(p)) {
        const file = p.split('/').pop();
        if (!(file in remote)) throw new TypeError('Failed to fetch');
        return { ok: true, json: async () => remote[file] };
      }
      return { ok: true, json: async () => (p === 'data/community.json' ? fixture : read(p)) };
    },
  };
  ctx.globalThis = ctx;
  ctx.importScripts = (...x) => x.forEach((s) => vm.runInContext(fs.readFileSync(path.join(root, 'src', s), 'utf8'), ctx));
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/background.js'), 'utf8') + ';globalThis.lookup=lookup', ctx);
  return ctx;
}

const badges = async (settings, name, location, remote) => {
  const { results } = await boot(settings, remote).lookup([{ id: 1, name, location }]);
  return results[0].matches.map((m) => `${m.country}:${m.status}`).join(',');
};

(async () => {
  const on = { countries: ['de', 'nl'], showCommunity: true };
  check(await badges(on, 'Acme Robotics', 'Berlin, Germany') === 'de:community', 'fresh report gives a purple badge (legal suffix ignored)');
  check(await badges({ ...on, showCommunity: false }, 'Acme Robotics', 'Berlin, Germany') === '', 'off by default / when the option is off');
  check(await badges({ ...on, countries: ['nl'] }, 'Acme Robotics', 'Berlin, Germany') === '', 'only for selected countries');
  check(await badges(on, 'Acme Robotics', 'Amsterdam, Netherlands') === '', 'auto-detect: not shown for a job in another country');
  check(await badges({ ...on, autoDetect: false }, 'Acme Robotics', 'Amsterdam, Netherlands') === 'de:community', 'auto-detect off: shown wherever the job is');
  check(await badges(on, 'Acme Robot', 'Berlin, Germany') === '', 'exact names only, no fuzzy matching');
  check(await badges(on, 'Old Corp', 'Berlin, Germany') === '', 'entries older than 12 months are ignored');
  check(await badges(on, 'Rechecked AG', 'Berlin, Germany') === 'de:community', 'a recent lastChecked keeps an old report alive');
  check(await badges(on, 'Insecure Ltd', 'Berlin, Germany') === '', 'non-https evidence is ignored');
  check(await badges(on, nlName, 'Amsterdam, Netherlands') === 'nl:confirmed', 'official badge wins, no duplicate community badge');
  check(await badges(on, 'Tiny Startup', 'Utrecht, Netherlands') === 'nl:community', 'works in register countries for companies not on the list');
  check(await badges({ ...on, showInfo: true }, 'Acme Robotics', 'Berlin, Germany') === 'de:community,de:info', 'community badge sits alongside the country info badge');

  // Remote updates from the repo's data/ folder.
  const remoteReport = { entries: [{ country: 'de', name: 'New Remote GmbH', evidence: 'https://new.example/', evidenceType: 'job-ad', reported: day(-1) }] };
  check(await badges(on, 'New Remote', 'Berlin, Germany', { 'community.json': remoteReport }) === 'de:community', 'remote community.json is used');
  check(await badges(on, 'Acme Robotics', 'Berlin, Germany', { 'community.json': remoteReport }) === '', 'remote community.json replaces the bundled one');
  check(await badges(on, 'Acme Robotics', 'Berlin, Germany', { 'community.json': { nope: 1 } }) === 'de:community', 'malformed remote file is ignored (bundled copy used)');
  check(await badges(on, 'Acme Robotics', 'Berlin, Germany', {}) === 'de:community', 'offline: bundled copy used');
  const tinyList = (id, generatedAt) => ({ 'nl.json': { meta: { id, generatedAt }, entries: [['tiny startup', 'Tiny Startup B.V.']] } });
  check(await badges(on, 'Tiny Startup', 'Utrecht, Netherlands', tinyList('nl', '2999-01-01')) === 'nl:confirmed', 'newer remote sponsor list is used');
  check(await badges(on, 'Tiny Startup', 'Utrecht, Netherlands', tinyList('nl', '2000-01-01')) === 'nl:community', 'older remote list loses to the bundled one');
  check(await badges(on, 'Tiny Startup', 'Utrecht, Netherlands', tinyList('uk', '2999-01-01')) === 'nl:community', 'remote list for the wrong country is rejected');

  const { results } = await boot(on).lookup([{ id: 1, name: 'Acme Robotics', location: 'Berlin, Germany' }]);
  const m = results[0].matches[0];
  check(m.label === 'Reported sponsor' && /Not on an official government list/.test(m.note) && m.note.includes('https://acme.example/jobs/1'),
    'badge note says it is unofficial and links the evidence');

  console.log(f ? `community: ${f} FAILED` : `community: all checks PASSED (${(file.entries || []).length} entries in data/community.json)`);
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
