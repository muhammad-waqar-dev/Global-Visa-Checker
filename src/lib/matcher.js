/*
 * Builds a lookup index from a country dataset and matches company names.
 * Used by the background service worker and by scripts/test-matcher.mjs.
 *
 * Dataset format (data/<id>.json):
 *   { meta: {...}, entries: [[normalisedKey, displayName], ...], loose: [[looseKey, entryIndex], ...] }
 * entries are sorted by key and unique; loose is optional (computed here when missing).
 */
(function (root) {
  const N = (typeof module !== 'undefined' && module.exports) ? require('./normalize.js') : root.GVC;

  const MIN_PREFIX_LEN = 4;
  const MAX_PREFIX_HITS = 15;

  // A name made only of these words ("Tech Solutions", "Global") is too generic for a
  // possible match. Exact and alias matches are still allowed.
  const GENERIC = new Set(('and of for global international data tech technology technologies solutions ' +
    'services service consulting consultancy consultants group digital software systems media health ' +
    'healthcare care energy capital partners management logistics engineering design marketing finance ' +
    'financial recruitment staffing it ai labs studio network networks trading business products ' +
    'industries security cloud analytics online web smart green new first one world europe uk nl canada')
    .split(' '));
  const isGeneric = (key) => key.split(' ').every((t) => GENERIC.has(t) || t.length < 3);

  // Data files are written sorted by key with no duplicates (scripts/lib/common.mjs),
  // so the index can be built without re-sorting. Anything else is sorted here first.
  function sortedEntries(entries) {
    for (let i = 1; i < entries.length; i++) {
      if (!(entries[i - 1][0] < entries[i][0])) {
        const seen = new Map();
        for (const e of entries) if (!seen.has(e[0])) seen.set(e[0], e);
        return { entries: [...seen.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1)), resorted: true };
      }
    }
    return { entries, resorted: false };
  }

  function buildIndex(dataset, aliases) {
    const { entries, resorted } = sortedEntries(dataset.entries);
    const keys = entries.map((e) => e[0]);
    const names = entries.map((e) => e[1]);
    // Exact lookup by binary search over the sorted keys: building a Map of 100k+
    // names costs more at start-up than all the lookups a page needs.
    const find = (k) => { const i = lowerBound(keys, k); return keys[i] === k ? i : -1; };
    const map = {
      has: (k) => find(k) >= 0,
      get: (k) => { const i = find(k); return i >= 0 ? names[i] : undefined; },
    };

    // Loose keys that differ from the key itself ("monzo bank" -> "monzo"). A key that is
    // its own loose key is found through `map`, and always wins: it sorts before any
    // "<key> <suffix>". Data files carry these precomputed as [looseKey, entryIndex];
    // older files (or a re-sorted one, whose indexes no longer line up) are computed here.
    const loose = new Map();
    if (Array.isArray(dataset.loose) && !resorted) {
      for (const [l, i] of dataset.loose) if (entries[i] && !loose.has(l)) loose.set(l, entries[i][1]);
    } else {
      for (const [key, display] of entries) {
        const l = N.looseKey(key);
        if (l && l !== key && !loose.has(l)) loose.set(l, display);
      }
    }
    const aliasMap = new Map();
    for (const [brand, legal] of Object.entries(aliases || {})) {
      const target = N.normalize(legal);
      if (map.has(target)) aliasMap.set(N.normalize(brand), target);
    }
    return { meta: dataset.meta, keys, map, loose, aliasMap };
  }

  function lowerBound(arr, x) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid] < x) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  // Number of register keys that start with `word + ' '`.
  function prefixCount(index, word) {
    const p = word + ' ';
    return lowerBound(index.keys, p + '￿') - lowerBound(index.keys, p);
  }

  /**
   * @returns {null | {status: 'confirmed'|'possible', registerName: string, via: string}}
   */
  function match(index, rawName) {
    const key = N.normalize(rawName);
    if (!key) return null;

    if (index.map.has(key)) return { status: 'confirmed', registerName: index.map.get(key), via: 'exact' };

    const alias = index.aliasMap.get(key);
    if (alias) return { status: 'confirmed', registerName: index.map.get(alias), via: 'alias' };

    if (isGeneric(key)) return null;

    const lk = N.looseKey(key);
    const looseName = index.map.get(lk) ?? index.loose.get(lk);
    if (looseName) return { status: 'possible', registerName: looseName, via: 'loose' };

    // Register name starts with the LinkedIn name: "asml" -> "asml netherlands".
    // Skipped when many names share the prefix: that means a generic word ("global", "data").
    if (key.length >= MIN_PREFIX_LEN) {
      const hits = prefixCount(index, key);
      if (hits > 0 && hits <= MAX_PREFIX_HITS) {
        const first = index.keys[lowerBound(index.keys, key + ' ')];
        return { status: 'possible', registerName: index.map.get(first), via: 'prefix' };
      }
    }

    // LinkedIn name starts with a register name: "philips healthcare" -> "philips".
    const tokens = key.split(' ');
    // A single-word head must be distinctive: not short, and not the first word of many names.
    for (let n = tokens.length - 1; n >= 1; n--) {
      const head = tokens.slice(0, n).join(' ');
      if (n === 1 && (head.length < 5 || prefixCount(index, head) > MAX_PREFIX_HITS)) break;
      if (index.map.has(head)) return { status: 'possible', registerName: index.map.get(head), via: 'head' };
    }
    return null;
  }

  const api = { buildIndex, match };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GVC = Object.assign(root.GVC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
