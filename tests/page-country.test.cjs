// Page country fallback (src/background.js pageCountry): cards that name only a
// city use the country most jobs on the page are in. Exits non-zero on failure.
const fs = require('fs'), path = require('path'), vm = require('vm'), { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

function boot(settings) {
  const ctx = {
    chrome: {
      runtime: { getURL: (p) => p, onMessage: { addListener: (fn) => { ctx.listener = fn; } }, onInstalled: { addListener() {} } },
      storage: { sync: { get: async (d) => ({ ...d, ...settings }) }, local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
      alarms: { onAlarm: { addListener() {} }, create() {} },
    },
    console: { ...console, warn() {} },
    fetch: async (p) => {
      if (/^https:/.test(p)) throw new TypeError('offline'); // bundled data only
      return { ok: true, json: async () => read(p) };
    },
  };
  ctx.globalThis = ctx;
  ctx.importScripts = (...x) => x.forEach((s) => vm.runInContext(fs.readFileSync(path.join(root, 'src', s), 'utf8'), ctx));
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/background.js'), 'utf8') + ';globalThis.lookup=lookup', ctx);
  return ctx;
}

let f = 0;
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) f++; };

const NL = ['Amsterdam, North Holland, Netherlands (Hybrid)', 'Utrecht, Netherlands', 'Eindhoven', 'Rotterdam, South Holland, Netherlands', 'Groningen, Netherlands (Hybrid)'];
const UK = ['London, England, United Kingdom', 'Manchester, England, United Kingdom', 'Belfast, Northern Ireland, United Kingdom'];
const IN = ['Bengaluru, Karnataka, India', 'Pune, Maharashtra, India', 'Hyderabad, Telangana, India', 'Chennai, Tamil Nadu, India'];

const base = { countries: ['nl', 'uk'], showPossible: true, autoDetect: true };
async function run(settings, name, location, pageLocations) {
  const r = await boot(settings).lookup([{ id: 1, name, location }], pageLocations);
  return { badges: r.results[0].matches.map((m) => `${m.country}:${m.status}`).join(','), page: r.pageCountry };
}

(async () => {
  // The real case: Envalior is on the IND list, and "Envalior UK Ltd" is on the UK list.
  let r = await run(base, 'Envalior', 'Geleen (Hybrid)', undefined);
  check(r.badges === 'nl:confirmed,uk:possible', `no page context: every selected country is checked (${r.badges})`);

  r = await run(base, 'Envalior', 'Geleen (Hybrid)', [...NL, 'Geleen (Hybrid)']);
  check(r.badges === 'nl:confirmed' && r.page === 'nl', `Dutch search page: city-only card treated as NL (${r.badges})`);

  r = await run(base, 'Envalior', 'London, England, United Kingdom', NL);
  check(r.badges === 'uk:possible', `the card's own location always wins over the page (${r.badges})`);

  r = await run(base, 'Envalior', 'Geleen (Hybrid)', [...NL.slice(0, 2), ...UK.slice(0, 2)]);
  check(r.page === null && r.badges === 'nl:confirmed,uk:possible', 'mixed page (2 NL, 2 UK): no guess');

  r = await run(base, 'Envalior', 'Geleen (Hybrid)', NL.slice(0, 2));
  check(r.page === null, 'fewer than 3 placeable cards: no guess');

  r = await run(base, 'Envalior', 'Geleen (Hybrid)', [...NL.slice(0, 3), 'Remote', 'Hybrid', 'EMEA']);
  check(r.page === 'nl', 'cards that say nothing don\'t count against the page country');

  r = await run(base, 'Envalior', 'Geleen (Hybrid)', [...IN, ...NL.slice(0, 3)]);
  check(r.page === null, 'excluded-country jobs count against the guess (4 India, 3 NL)');

  r = await run({ ...base, autoDetect: false }, 'Envalior', 'Geleen (Hybrid)', NL);
  check(r.page === null && r.badges === 'nl:confirmed,uk:possible', '"Match job location" off: page country not used');

  r = await run({ ...base, countries: ['nl', 'uk', 'de'], showInfo: true }, 'Some Startup', 'Bavaria (Hybrid)', ['Berlin, Germany', 'Munich, Bavaria, Germany', 'Hamburg, Germany']);
  check(r.badges === 'de:info', `German page: country info badge for a region-only card (${r.badges})`);

  await contentFlow();
  console.log(f ? `page-country: ${f} FAILED` : 'page-country: ALL PASSED');
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

// End to end in jsdom: badges on a city-only card update when more cards load in.
// Card markup follows tests/content-2026.test.cjs (LinkedIn's 2026 layout).
async function contentFlow() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const bg = boot(base);
  const chrome = {
    runtime: { sendMessage: (m) => new Promise((res) => bg.listener(m, {}, res)) },
    storage: { onChanged: { addListener() {} } },
  };
  const card = (title, company, loc) => `<div role="button"><div><div>
    <div><div><div><p><span aria-hidden="true">${title}</span></p></div>
    <div><p>${company}</p></div><p>${loc}</p></div></div></div></div></div>`;
  const dom = new JSDOM(`<!DOCTYPE html><body><main><div data-testid="lazy-column" componentkey="SearchResultsMainContent">
    ${card('Front End Developer', 'Envalior', 'Geleen (Hybrid)')}</div></main></body>`,
    { url: 'https://www.linkedin.com/jobs/search-results/', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.chrome = chrome;
  dom.window.eval(fs.readFileSync(path.join(root, 'src/content.js'), 'utf8'));
  const doc = dom.window.document;
  const badgesOf = (company) => {
    const el = [...doc.querySelectorAll('p')].find((p) => p.textContent === company);
    return [...(el?.nextElementSibling?.matches('.gvc-badges') ? el.nextElementSibling.children : [])].map((b) => b.className.replace('gvc-badge gvc-', '')).join(',');
  };

  await wait(900);
  check(badgesOf('Envalior') === 'confirmed,possible', `page: lone city-only card gets both badges first (${badgesOf('Envalior')})`);

  doc.querySelector('[data-testid="lazy-column"]').insertAdjacentHTML('beforeend',
    card('Engineer', 'Booking.com', 'Amsterdam, North Holland, Netherlands (Hybrid)') +
    card('Developer', 'Adyen', 'Utrecht, Netherlands') + card('Tester', 'ASML', 'Eindhoven, North Brabant, Netherlands'));
  await wait(1800);
  check(badgesOf('Envalior') === 'confirmed', `page: after Dutch cards load, the stray UK badge goes (${badgesOf('Envalior')})`);
  // No dom.window.close(): the content script may still have a pending observer
  // callback, which would then throw on the closed window. process.exit follows.
}
