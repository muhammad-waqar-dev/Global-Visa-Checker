/*
 * LinkedIn content script: finds company names on job pages, asks the
 * background worker whether they are on a selected register, and adds badges.
 *
 * LinkedIn changes its markup often. When badges stop appearing, update the
 * selectors below first: everything DOM-specific lives here.
 */
(() => {
  const SELECTORS = {
    // Element holding the company name (badge is inserted right after it).
    company: [
      '.job-details-jobs-unified-top-card__company-name',   // job detail pane (logged in)
      '.jobs-unified-top-card__company-name',
      '.job-card-container__primary-description',           // search result card (older)
      '.job-card-container__company-name',
      '.artdeco-entity-lockup__subtitle',                    // search result card (current)
      '.base-search-card__subtitle',                         // public / logged-out search
      '.topcard__org-name-link',                             // public job page
    ],
    // Container that holds one job (card or detail top card).
    container: [
      'li[data-occludable-job-id]',
      '.job-card-container',
      '.job-details-jobs-unified-top-card__container--two-pane',
      '.job-details-jobs-unified-top-card',
      '.jobs-unified-top-card',
      '.base-search-card',
      '.top-card-layout',
    ],
    // Location text inside the container.
    location: [
      '.job-details-jobs-unified-top-card__primary-description-container',
      '.job-details-jobs-unified-top-card__tertiary-description-container',
      '.job-card-container__metadata-item',
      '.artdeco-entity-lockup__caption',
      '.job-search-card__location',
      '.topcard__flavor--bullet',
    ],
  };

  const COMPANY_SEL = SELECTORS.company.join(',');
  const CONTAINER_SEL = SELECTORS.container.join(',');
  const LOCATION_SEL = SELECTORS.location.join(',');

  let seq = 0;
  let settingsVersion = 0;
  let timer = null;
  let alive = true;

  const isJobsPage = () => /^\/(jobs|comm\/jobs)\b/.test(location.pathname);

  function firstLine(el) {
    return (el?.innerText || el?.textContent || '').split('\n').map((s) => s.trim()).find(Boolean) || '';
  }

  function locationFor(companyEl, container) {
    const el = container?.querySelector(LOCATION_SEL);
    if (!el) return '';
    // "The Randstad, Netherlands · Reposted 1 week ago · Over 100 people clicked apply" -> first part
    return firstLine(el).split('·')[0].trim();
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

    const pending = [];
    for (const el of document.querySelectorAll(COMPANY_SEL)) {
      if (el.closest('.gvc-badges')) continue;
      // Selectors can nest (a subtitle inside a primary-description): badge the outermost only.
      if (el.parentElement?.closest(COMPANY_SEL)) continue;
      const container = el.closest(CONTAINER_SEL);
      // Generic lockup subtitles also appear outside job cards; only handle those inside one.
      if (el.matches('.artdeco-entity-lockup__subtitle') && !container) continue;
      const name = firstLine(el);
      if (!name) continue;
      const loc = locationFor(el, container);
      const stamp = `${settingsVersion}|${name}|${loc}`;
      if (el.dataset.gvcStamp === stamp) continue; // LinkedIn reuses nodes, so compare content
      el.dataset.gvcStamp = stamp;
      el.dataset.gvcId ||= String(++seq);
      pending.push({ el, container, stamp, item: { id: el.dataset.gvcId, name, location: loc } });
    }
    if (!pending.length) return;

    let resp;
    try {
      resp = await chrome.runtime.sendMessage({ type: 'lookup', items: pending.map((p) => p.item) });
    } catch (e) {
      // Extension was reloaded or updated: this old script can no longer talk to it.
      alive = false;
      observer.disconnect();
      return;
    }
    if (!resp || resp.error) { console.warn('[GVC]', resp?.error); return; }
    const byId = new Map(resp.results.map((r) => [r.id, r]));
    for (const p of pending) {
      const r = byId.get(p.item.id);
      // Skip if the node was reused for another job while we waited.
      if (r && p.el.isConnected && p.el.dataset.gvcStamp === p.stamp) {
        render(p.el, p.container, { ...r, dim: resp.settings.dimOthers });
      }
    }
  }

  const schedule = () => { if (!timer) timer = setTimeout(scan, 400); };

  // Our own badge insertions/removals must not trigger another scan (that would loop).
  const isOwn = (m) => {
    if (m.type !== 'childList') return m.target.parentElement?.closest('.gvc-badges') != null;
    const nodes = [...m.addedNodes, ...m.removedNodes];
    return nodes.length > 0 && nodes.every((n) => n.classList?.contains('gvc-badges'));
  };

  const observer = new MutationObserver((mutations) => {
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
