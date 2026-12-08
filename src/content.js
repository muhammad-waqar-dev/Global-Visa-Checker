/*
 * LinkedIn content script: finds company names on job pages, asks the
 * background worker whether they are on a selected register, and adds badges.
 *
 * LinkedIn's current layout uses generated class names ("juqewa juqjq5...") that
 * change with every release, so jobs are found by page STRUCTURE instead:
 *
 *   cardJobs()    search result cards: title, then company, then location
 *   detailJobs()  job detail pane: the /company/ link, then "Country · 2 months ago · ..."
 *   legacyJobs()  older layout and logged-out pages, which still have readable classes
 *
 * When badges stop appearing, this file is the place to look.
 */
(() => {
  // ---------- current layout (structure-based) ----------

  // The search results column. A job card inside it is an element with role="button".
  const RESULTS = '[componentkey="SearchResultsMainContent"], [data-testid="lazy-column"]';
  const CARD = '[role="button"]';

  // ---------- older layout / logged-out pages (class-based) ----------

  const LEGACY = {
    company: [
      '.job-details-jobs-unified-top-card__company-name',
      '.jobs-unified-top-card__company-name',
      '.job-card-container__primary-description',
      '.job-card-container__company-name',
      '.artdeco-entity-lockup__subtitle',
      '.base-search-card__subtitle',
      '.topcard__org-name-link',
    ],
    container: [
      'li[data-occludable-job-id]',
      '.job-card-container',
      '.job-details-jobs-unified-top-card__container--two-pane',
      '.job-details-jobs-unified-top-card',
      '.jobs-unified-top-card',
      '.base-search-card',
      '.top-card-layout',
    ],
    location: [
      '.job-details-jobs-unified-top-card__primary-description-container',
      '.job-details-jobs-unified-top-card__tertiary-description-container',
      '.job-card-container__metadata-item',
      '.artdeco-entity-lockup__caption',
      '.job-search-card__location',
      '.topcard__flavor--bullet',
    ],
  };
  const COMPANY_SEL = LEGACY.company.join(',');
  const CONTAINER_SEL = LEGACY.container.join(',');
  const LOCATION_SEL = LEGACY.location.join(',');

  const MAX_TEXT = 2000;      // longer text is a container, not a name or a location line
  const LOCATION_WALK = 400;  // elements to look through after the detail pane's company link
  const SCAN_DELAY = 500;     // ms after the page stops changing before scanning

  let seq = 0;
  let settingsVersion = 0;
  let pageCountry;          // the page's country as the background last judged it
  let timer = null;
  let alive = true;

  const isJobsPage = () => /^\/(jobs|comm\/jobs)\b/.test(location.pathname);

  // The first visible line of `el`, from textContent rather than innerText: innerText makes
  // the browser lay out the page first, and a scan reads dozens of elements while LinkedIn
  // is busy changing the page. textContent has no line breaks between blocks
  // ("<p>Geleen</p><p>Be an early applicant</p>" reads "GeleenBe an..."), so step into
  // the first block child that has text, unless text comes before it.
  const BLOCK = /^(P|DIV|LI|UL|OL|SECTION|ARTICLE|HEADER|H[1-6])$/;
  function firstLine(el) {
    let node = el;
    for (let depth = 0; node && depth < 20; depth++) {
      let next = null;
      for (const c of node.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) { if (c.data.trim()) break; continue; }
        if (c.nodeType !== Node.ELEMENT_NODE || !c.textContent.trim()) continue;
        if (BLOCK.test(c.tagName)) next = c;
        break;
      }
      if (!next) break;
      node = next;
    }
    const text = node?.textContent || '';
    if (text.length > MAX_TEXT) return '';
    return text.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).find(Boolean) || '';
  }

  // "The Randstad, Netherlands · Reposted 1 week ago · Over 100 people clicked apply" -> "The Randstad, Netherlands"
  const beforeDot = (s) => s.split('·')[0].trim();

  /** @returns {{el: Element, container: Element|null, name: string, loc: string}[]} */
  function cardJobs() {
    const jobs = [];
    for (const card of document.querySelectorAll(`:is(${RESULTS}) ${CARD}`)) {
      // Title: the visible copy is a span with aria-hidden="true" inside a <p>.
      const title = card.querySelector('p span[aria-hidden="true"]')?.closest('p');
      if (!title) continue;
      // Climb to the title's block: the element that has a following sibling (the company block).
      let block = title;
      while (!block.nextElementSibling && block.parentElement && block.parentElement !== card) block = block.parentElement;
      const companyBlock = block.nextElementSibling;
      if (!companyBlock || companyBlock.matches('button')) continue;
      const el = companyBlock.matches('p') ? companyBlock : companyBlock.querySelector('p') || companyBlock;
      const locBlock = companyBlock.nextElementSibling;
      jobs.push({ el, container: card, name: firstLine(el), loc: locBlock ? beforeDot(firstLine(locBlock)) : '' });
    }
    return jobs;
  }

  // First short element after `link` that reads like "Croatia · 2 months ago · 33 people
  // clicked apply". One forward walk in document order (nearest first), limited to the
  // link's surroundings and to LOCATION_WALK elements, so the cost doesn't grow with the page.
  function locationAfter(link) {
    let scope = link;
    for (let depth = 0; depth < 8 && scope.parentElement && !scope.parentElement.matches('main, body'); depth++) {
      scope = scope.parentElement;
    }
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = link;
    let el = walker.nextNode();
    for (let n = 0; el && n < LOCATION_WALK; n++, el = walker.nextNode()) {
      if (link.contains(el) || !/^(P|SPAN|DIV)$/.test(el.tagName) || el.childElementCount > 8) continue;
      const text = el.textContent;
      if (text.length >= 200 || !text.includes('·')) continue;
      const line = firstLine(el);
      if (line.includes('·')) return beforeDot(line);
    }
    return '';
  }

  function detailJobs() {
    // The first named /company/ link outside the results list is the open job's employer.
    // (Later ones belong to "About the company", "People you can reach out to"...)
    const link = [...document.querySelectorAll('a[href*="/company/"]')].find((a) =>
      firstLine(a) && !a.closest(`${RESULTS}, header, nav, .gvc-badges`) && !a.closest(COMPANY_SEL));
    return link ? [{ el: link, container: null, name: firstLine(link), loc: locationAfter(link) }] : [];
  }

  function legacyJobs() {
    const jobs = [];
    for (const el of document.querySelectorAll(COMPANY_SEL)) {
      if (el.parentElement?.closest(COMPANY_SEL)) continue; // nested matches: outermost only
      const container = el.closest(CONTAINER_SEL);
      // Generic lockup subtitles also appear outside job cards; only handle those inside one.
      if (el.matches('.artdeco-entity-lockup__subtitle') && !container) continue;
      const locEl = container?.querySelector(LOCATION_SEL);
      jobs.push({ el, container, name: firstLine(el), loc: locEl ? beforeDot(firstLine(locEl)) : '' });
    }
    return jobs;
  }

  function collectJobs() {
    const seen = new Set();
    const jobs = [];
    for (const job of [...cardJobs(), ...detailJobs(), ...legacyJobs()]) {
      if (!job.name || job.el.closest('.gvc-badges') || seen.has(job.el)) continue;
      seen.add(job.el);
      jobs.push(job);
    }
    return jobs;
  }

  function clearBadges(el) {
    const id = el.dataset.gvcId;
    if (id) document.querySelectorAll(`.gvc-badges[data-gvc-for="${id}"]`).forEach((n) => n.remove());
  }

  function render(el, container, result) {
    clearBadges(el);
    container?.classList.remove('gvc-dim');
    // Dim when a register was checked and the company wasn't on it (country info badges don't count).
    const onRegister = result.matches.some((m) => m.status !== 'info');
    if (result.dim && result.checked.length && !onRegister && container && container !== el) {
      container.classList.add('gvc-dim');
    }
    if (!result.matches.length) return;
    const wrap = document.createElement('span');
    wrap.className = 'gvc-badges';
    wrap.dataset.gvcFor = el.dataset.gvcId;
    for (const m of result.matches) {
      const b = document.createElement('span');
      b.className = `gvc-badge gvc-${m.status}`;
      b.textContent = `${m.flag} ${m.label}`;
      b.title = m.note;
      wrap.appendChild(b);
    }
    el.insertAdjacentElement('afterend', wrap);
  }

  async function scan() {
    timer = null;
    if (!alive || !isJobsPage()) return;

    const jobs = collectJobs();
    const pending = [];
    for (const { el, container, name, loc } of jobs) {
      const stamp = `${settingsVersion}|${name}|${loc}`;
      if (el.dataset.gvcStamp === stamp) continue; // LinkedIn reuses nodes, so compare content
      el.dataset.gvcStamp = stamp;
      el.dataset.gvcId ||= String(++seq);
      pending.push({ el, container, stamp, item: { id: el.dataset.gvcId, name, location: loc } });
    }
    if (!pending.length) return;

    let resp;
    try {
      resp = await chrome.runtime.sendMessage({
        type: 'lookup',
        items: pending.map((p) => p.item),
        // Every card's location, so cards that give only a city can use the page's country.
        pageLocations: jobs.map((j) => j.loc).filter(Boolean),
      });
    } catch (e) {
      // Extension was reloaded or updated: this old script can no longer talk to it.
      alive = false;
      observer.disconnect();
      return;
    }
    if (!resp || resp.error) { console.warn('[GVC]', resp?.error); return; }
    // The page's country changed (more cards loaded, or a new search): re-check every card,
    // since cards that only name a city may now resolve differently.
    if (pageCountry !== undefined && resp.pageCountry !== pageCountry) { settingsVersion++; schedule(); }
    pageCountry = resp.pageCountry;
    const byId = new Map(resp.results.map((r) => [r.id, r]));
    for (const p of pending) {
      const r = byId.get(p.item.id);
      // Skip if the node was reused for another job while we waited.
      if (r && p.el.isConnected && p.el.dataset.gvcStamp === p.stamp) {
        render(p.el, p.container, { ...r, dim: resp.settings.dimOthers });
      }
    }
  }

  // Scan once the page has been quiet for a moment, in idle time, and never in a hidden tab.
  const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1000 }) : fn());
  const schedule = () => {
    if (timer || document.hidden || !isJobsPage()) return;
    timer = setTimeout(() => idle(scan), SCAN_DELAY);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });

  // Our own badge insertions/removals must not trigger another scan (that would loop).
  const isOwn = (m) => {
    if (m.type !== 'childList') return m.target.parentElement?.closest('.gvc-badges') != null;
    const nodes = [...m.addedNodes, ...m.removedNodes];
    return nodes.length > 0 && nodes.every((n) => n.classList?.contains('gvc-badges'));
  };

  const observer = new MutationObserver((mutations) => {
    if (timer || document.hidden || !isJobsPage()) return; // cheap checks first: this fires constantly
    if (mutations.every(isOwn)) return;
    schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area !== 'sync' || !alive) return;
    settingsVersion++;
    schedule();
  });

  schedule();
})();
