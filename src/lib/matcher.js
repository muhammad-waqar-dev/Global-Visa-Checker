/*
 * Builds a lookup index from a country dataset and matches company names.
 * Used by the background service worker and by scripts/test-matcher.mjs.
 *
 * Dataset format (data/<id>.json):
 *   { meta: {...}, entries: [[normalisedKey, displayName], ...] }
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

  function buildIndex(dataset, aliases) {
    const map = new Map();
    const loose = new Map();
    for (const [key, display] of dataset.entries) {
      if (!map.has(key)) map.set(key, display);
      const l = N.looseKey(key);
      if (l && !loose.has(l)) loose.set(l, display);
    }
    const keys = Array.from(map.keys()).sort();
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
    if (index.loose.has(lk)) return { status: 'possible', registerName: index.loose.get(lk), via: 'loose' };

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
