// Performance guarantees: what the extension must NOT do. Counts list loads, downloads,
// layout-forcing reads and scans rather than timing anything, so it isn't flaky.
// Exits non-zero on failure.
const fs = require('fs'), path = require('path'), vm = require('vm'), { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LIST = /^data\/(nl|uk|ca|us|ie|dk|nz)\.json$/;

let f = 0;
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) f++; };

// Background with counters. remote: file -> JSON served from REMOTE_DATA_BASE_URL.
function boot(settings, remote = {}, store = {}) {
  const log = { bundled: [], downloads: [] };
  const ctx = {
    chrome: {
      runtime: { getURL: (p) => p, onMessage: { addListener: (fn) => { ctx.listener = fn; } }, onInstalled: { addListener() {} } },
      storage: {
        sync: { get: async (d) => ({ ...d, ...settings }) },
        local: {
          get: async (k) => (k in store ? { [k]: store[k] } : {}),
          set: async (o) => Object.assign(store, o),
          remove: async (k) => { delete store[k]; },
        },
      },
      alarms: { onAlarm: { addListener() {} }, create() {} },
    },
    console: { ...console, warn() {} },
    fetch: async (p) => {
      if (/^https:/.test(p)) {
        const file = p.split('/').pop();
        log.downloads.push(file);
        if (!(file in remote)) throw new TypeError('offline');
        return { ok: true, json: async () => remote[file] };
      }
      if (LIST.test(p)) log.bundled.push(p.slice(5, 7));
      return { ok: true, json: async () => read(p) };
    },
  };
  ctx.globalThis = ctx;
  ctx.importScripts = (...x) => x.forEach((s) => vm.runInContext(fs.readFileSync(path.join(root, 'src', s), 'utf8'), ctx));
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/background.js'), 'utf8') +
    ';globalThis.api={lookup,status,refreshSelected}', ctx);
  return { ...ctx.api, log, store, ctx };
}

const ALL7 = { countries: ['nl', 'uk', 'ca', 'us', 'ie', 'dk', 'nz'], showPossible: true };
const NL_PAGE = ['Amsterdam, North Holland, Netherlands', 'Utrecht, Netherlands', 'Eindhoven', 'Geleen (Hybrid)'];

async function background() {
  // Opening the popup must not load any sponsor list.
  let b = boot(ALL7);
  const s = await b.status();
  check(b.log.bundled.length === 0, `popup status loads no sponsor list (loaded: ${b.log.bundled.join(',') || 'none'})`);
  check(s.datasets.uk?.count === read('data/uk.json').entries.length, 'popup still shows the UK list size (from countries.json)');

  // A Dutch search page loads only the Dutch list, even with all 7 selected.
  b = boot(ALL7);
  await b.lookup(NL_PAGE.map((loc, i) => ({ id: i, name: 'Booking.com', location: loc })), NL_PAGE);
  check(b.log.bundled.join() === 'nl', `Dutch page loads only the NL list (loaded: ${b.log.bundled.join(',')})`);

  // The daily refresh downloads, but builds nothing.
  b = boot(ALL7);
  await b.refreshSelected();
  check(b.log.bundled.length === 0, `daily refresh loads no list into memory (loaded: ${b.log.bundled.join(',') || 'none'})`);
  check(['nl', 'uk', 'us'].every((id) => b.log.downloads.includes(`${id}.json`)), 'daily refresh downloads the selected lists');

  // A downloaded list that isn't newer than the bundled one isn't stored (no 6 MB duplicate).
  const nl = read('data/nl.json');
  b = boot({ countries: ['nl'] }, { 'nl.json': nl });
  await b.refreshSelected();
  check(!('remote:nl.json' in b.store) && 'remote-info:nl.json' in b.store, 'same-age download: only its small info record is kept');

  // A newer download is stored once, then used without reading the bundled list.
  const newer = { ...nl, meta: { ...nl.meta, generatedAt: '2999-01-01T00:00:00Z' } };
  b = boot({ countries: ['nl'] }, { 'nl.json': newer });
  await b.refreshSelected();
  const store = b.store;
  check('remote:nl.json' in store, 'newer download is stored');
  b = boot({ countries: ['nl'] }, {}, store);
  await b.lookup([{ id: 1, name: 'Booking.com', location: 'Amsterdam, Netherlands' }], []);
  check(b.log.bundled.length === 0 && !b.log.downloads.includes('nl.json'),
    `next start uses the stored newer list: no bundled read, no new download (read: ${b.log.bundled.join(',') || 'none'})`);
  const st = await b.status();
  check(st.datasets.nl.generatedAt === '2999-01-01T00:00:00Z', 'popup shows the downloaded list\'s date');
}

// Content script on a mock page. visual: whether the tab is visible.
function page(url, html, { visual = true } = {}) {
  const b = boot({ countries: ['nl', 'uk'] });
  let lookups = 0;
  const chrome = {
    runtime: { sendMessage: (m) => { lookups++; return new Promise((res) => b.ctx.listener(m, {}, res)); } },
    storage: { onChanged: { addListener() {} } },
  };
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: visual });
  // Count layout-forcing reads.
  let innerTextReads = 0;
  Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', { get() { innerTextReads++; return this.textContent; }, configurable: true });
  dom.window.chrome = chrome;
  dom.window.eval(fs.readFileSync(path.join(root, 'src/content.js'), 'utf8'));
  return { dom, doc: dom.window.document, lookups: () => lookups, innerTextReads: () => innerTextReads };
}

const card = (title, company, loc) => `<div role="button"><div><div>
  <div><div><div><p><span aria-hidden="true">${title}</span></p></div>
  <div><p>${company}</p></div><p>${loc}</p></div></div></div></div></div>`;
const results = (n) => `<div data-testid="lazy-column" componentkey="SearchResultsMainContent">${
  Array.from({ length: n }, (_, i) => card(`Engineer ${i}`, i % 2 ? 'Booking.com' : `Unknown Co ${i}`, 'Amsterdam, Netherlands')).join('')}</div>`;
// A detail pane with lots of unrelated markup around the location line, and no whitespace between blocks.
const noise = (n) => Array.from({ length: n }, (_, i) => `<div><span>Skill ${i}</span><p>Detail ${i}</p></div>`).join('');
const detail = `<div class="pane"><div><a href="https://www.linkedin.com/company/booking.com/">Booking.com</a></div>` +
  `<div><p><span>Amsterdam, North Holland, Netherlands</span><span> · </span><span>2 days ago</span></p></div>${noise(3000)}</div>`;

async function content() {
  const html = `<!DOCTYPE html><body><main>${results(40)}${detail}</main></body>`;

  let p = page('https://www.linkedin.com/jobs/search-results/', html);
  await wait(900);
  const badged = p.doc.querySelectorAll('.gvc-badges').length;
  check(badged === 21, `40 cards + detail pane: 20 cards and the detail pane badged (${badged})`);
  check(p.innerTextReads() === 0, `no layout-forcing innerText reads (${p.innerTextReads()})`);
  const pane = p.doc.querySelector('.pane a').nextElementSibling?.textContent || '';
  check(/NL|🇳🇱/.test(pane), `detail pane location found among 6,000 unrelated elements (${pane})`);

  // Cards loading in one by one (infinite scroll): 30 new cards over ~150 ms give one lookup, not 30.
  const before = p.lookups();
  const column = p.doc.querySelector('[data-testid="lazy-column"]');
  for (let i = 0; i < 30; i++) { column.insertAdjacentHTML('beforeend', card(`Late ${i}`, 'Booking.com', 'Utrecht, Netherlands')); await wait(5); }
  await wait(1200);
  const late = p.doc.querySelectorAll('.gvc-badges').length - badged;
  check(late === 30, `all 30 late cards badged (${late})`);
  check(p.lookups() - before === 1, `30 cards loading in a burst cause 1 lookup (${p.lookups() - before})`);

  // Hidden tab: nothing until it becomes visible.
  p = page('https://www.linkedin.com/jobs/search-results/', html, { visual: false });
  await wait(900);
  check(p.lookups() === 0, `hidden tab: no scanning (${p.lookups()} lookups)`);
  Object.defineProperty(p.doc, 'hidden', { value: false, configurable: true });
  p.doc.dispatchEvent(new p.dom.window.Event('visibilitychange'));
  await wait(900);
  check(p.lookups() === 1, `tab shown: scans once (${p.lookups()} lookups)`);

  // Feed and other non-job pages: never scanned, even while they change.
  p = page('https://www.linkedin.com/feed/', html);
  for (let i = 0; i < 20; i++) p.doc.querySelector('main').insertAdjacentHTML('beforeend', `<span>post ${i}</span>`);
  await wait(900);
  check(p.lookups() === 0, `feed page: no scanning (${p.lookups()} lookups)`);
}

(async () => {
  await background();
  await content();
  console.log(f ? `performance: ${f} FAILED` : 'performance: ALL PASSED');
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
