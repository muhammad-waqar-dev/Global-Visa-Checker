// Content script against LinkedIn's 2026 layout (generated class names, no readable selectors).
// The card markup is copied from a real /jobs/search-results/ page (Dec 2026), trimmed.
// The detail pane is reconstructed from its company link; update it with real markup when available.
const fs = require('fs'), path = require('path'), vm = require('vm'), { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- background worker with stubbed chrome ----
const store = { countries: ['nl', 'uk', 'hr'], autoDetect: true, showPossible: false, showInfo: true, dimOthers: false };
let listener;
const chrome = {
  runtime: { getURL: (p) => p, onMessage: { addListener: (f) => (listener = f) }, onInstalled: { addListener() {} },
    sendMessage: (m) => new Promise((res) => listener(m, {}, res)) },
  storage: { sync: { get: async (d) => ({ ...d, ...store }) }, local: { get: async () => ({}) }, onChanged: { addListener() {} } },
  alarms: { onAlarm: { addListener() {} } },
};
const bg = { chrome, console: { ...console, warn() {} }, fetch: async (p) => ({ json: async () => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) }) };
bg.globalThis = bg;
bg.importScripts = (...f) => f.forEach((x) => vm.runInContext(fs.readFileSync(path.join(root, 'src', x), 'utf8'), bg));
vm.createContext(bg);
vm.runInContext(fs.readFileSync(path.join(root, 'src/background.js'), 'utf8'), bg);

// ---- real 2026 card structure ----
const card = (title, company, loc, extra = '') => `
<div class="juqayq juqkdh" data-display-contents="true"><div class="juq5c juqa2a juqf1u juqgiy juqaeg juqkdh"><div class="juqayq juqkdh" data-display-contents="true">
<div role="button" class="juqgiy juqjdt juqjdo"><div class="juqkea juqg3i juqjj4"><div class="juqayy juqg2u juqh9k">
 <figure class="juqkg0 juqkg4" aria-hidden="true"></figure>
 <div class="juqkea juqg3i juqayy"><div class="juqayy juqg2u juqh9k"><div class="juqkea juqg3i juqayy"><div class="juqkea juqayy juqg2e">
  <div class="juqayq juqkdh" data-display-contents="true"><p class="juqjq5 juqjww"><span class="juqa2y juqkdh">${title} (Verified job)</span><span aria-hidden="true">${title}<span class="juqjq2 juqkdh"> </span><span class="juqiac" aria-hidden="true"></span></span></p></div>
  <div class="juqjj1 juqayy juqg2u"><p class="juqjq5 juqjwr juqewa">${company}</p></div>
  <p class="juqjq5 juqjwr juqjj1 juqexg">${loc}</p>
 </div></div>
 <div class="juqayy juqg2u"><button class="juqj5d juqj5c"><span class="juqj7j"></span></button></div></div>
 <div class="juqkea juqjj2 juqayy"><div class="juqayy juqg2u"><p class="juqjq5 juqjwq">Viewed</p>${extra}</div></div>
 </div></div></div></div></div></div></div>
<hr role="presentation" class="juqkdw juqkdv">`;

const html = `<!DOCTYPE html><body>
<header><nav><a href="https://www.linkedin.com/company/linkedin/">LinkedIn</a></nav></header>
<main>
 <div class="juqkea juq90" data-testid="lazy-column" data-component-type="LazyColumn" componentkey="SearchResultsMainContent">
  ${card('Senior AI-Native Engineer', 'EPAM Systems', 'Croatia (Remote)')}
  ${card('Software Engineer', 'Booking.com', 'Amsterdam, North Holland, Netherlands (Hybrid)')}
  ${card('Backend Engineer', 'Deloitte', 'London, England, United Kingdom', '<p> · </p><p>Easy Apply</p>')}
  ${card('Staff Engineer', 'Xyzzy Widgets', 'Utrecht (Remote)')}
 </div>
 <div class="juqdetail">
  <div class="juqx"><a class="juqx" href="https://www.linkedin.com/company/booking.com/life/"><span class="juqlogo"></span></a>
   <a class="juqewa juqewj juqewr juqkfo" href="https://www.linkedin.com/company/booking.com/life/">Booking.com</a></div>
  <div class="juqx"><p class="juqtitle">Software Engineer</p></div>
  <p class="juqx"><span>Amsterdam, North Holland, Netherlands</span><span> · </span><span>2 months ago</span><span> · </span><span>33 people clicked apply</span></p>
  <section><h2>About the company</h2><a href="https://www.linkedin.com/company/booking.com/">Booking.com</a></section>
 </div>
</main></body>`;

const dom = new JSDOM(html, { url: 'https://www.linkedin.com/jobs/search-results/?currentJobId=1', runScripts: 'outside-only', pretendToBeVisual: true });
dom.window.chrome = chrome;
dom.window.eval(fs.readFileSync(path.join(root, 'src/content.js'), 'utf8'));
const doc = dom.window.document;

let fails = 0;
const check = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  await wait(900);
  const cards = [...doc.querySelectorAll('[componentkey] [role="button"]')];
  const text = (el) => [...el.querySelectorAll('.gvc-badge')].map((b) => b.textContent).join(' | ');
  cards.forEach((c, i) => console.log(`  card ${i}:`, text(c) || '(none)'));

  check(text(cards[0]) === '🇭🇷 Work and stay permit', 'Croatia card -> country info badge (hr selected, info on)');
  check(text(cards[1]) === '🇳🇱 IND Recognised Sponsor', 'Booking.com Amsterdam card -> green NL');
  check(text(cards[2]) === '🇬🇧 UK Licensed Sponsor', 'Deloitte London card -> green UK');
  check(text(cards[3]) === '', 'unknown company -> no badge');
  const b = cards[1].querySelector('.gvc-badges');
  check(b && b.previousElementSibling?.textContent === 'Booking.com', 'badge sits right after the company name');
  check(!cards.some((c) => c.querySelector('p span[aria-hidden="true"] .gvc-badges')), 'no badge inside the title');

  const detail = doc.querySelector('.juqdetail');
  check(text(detail.querySelector('div')) === '🇳🇱 IND Recognised Sponsor', 'detail pane: badge after the company link');
  check(detail.querySelectorAll('.gvc-badge').length === 1, 'only the first company link is badged (not "About the company")');
  check(doc.querySelector('header .gvc-badge') === null, 'nav/header links ignored');
  check(doc.querySelectorAll('.gvc-badges').length === 4, `4 badge groups in total (${doc.querySelectorAll('.gvc-badges').length})`);

  // LinkedIn reuses a card for another job
  const p = cards[3].querySelectorAll('p');
  p[1].textContent = 'ASN Bank';
  p[2].textContent = 'The Randstad, Netherlands';
  await wait(900);
  check(text(cards[3]) === '🇳🇱 IND Recognised Sponsor', 'reused card re-checked -> ' + text(cards[3]));

  let n = 0; const orig = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m) => { n++; return orig(m); };
  await wait(1200);
  check(n === 0, `idle: no further lookups (${n})`);

  console.log(fails ? `content-2026: ${fails} FAILED` : 'content-2026: ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
