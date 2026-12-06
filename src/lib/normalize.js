/*
 * Company-name normalisation shared by the build scripts (Node), the
 * background service worker and the content script. Both sides of a match
 * must go through the same function, so keep this file dependency-free.
 */
(function (root) {
  // Legal-form tokens removed from the end of a name (after punctuation is stripped).
  const LEGAL_SUFFIXES = new Set([
    'bv', 'nv', 'vof', 'cv', 'ua', 'ltd', 'limited', 'plc', 'llp', 'lp', 'llc', 'inc',
    'incorporated', 'corp', 'corporation', 'co', 'company', 'gmbh', 'ag', 'kg',
    'sa', 'sas', 'sarl', 'srl', 'spa', 'ab', 'as', 'asa', 'oy', 'oyj', 'aps', 'ps', 'is', 'ks', 'amba', 'pty',
    'pvt', 'private', 'ulc', 'ltee', 'lte', 'cic', 'se', 'bvba'
  ]);

  // Extra words dropped only for the "loose" key, used for possible matches.
  const LOOSE_SUFFIXES = new Set([
    'holding', 'holdings', 'group', 'netherlands', 'nederland', 'nl', 'uk', 'gb',
    'england', 'britain', 'europe', 'emea', 'international', 'canada', 'global',
    'benelux', 'worldwide'
  ]);

  function normalize(name) {
    if (!name) return '';
    let s = String(name)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')          // "(UK)", "(Netherlands)"
      .replace(/\b([a-z])\/([a-z])\b/g, '$1$2') // Danish/Nordic "A/S", "P/S", "I/S", "K/S" -> "as", "ps"...
      .replace(/&/g, ' and ')
      .replace(/[.'’`"“”]/g, '')           // B.V. -> bv, booking.com -> bookingcom
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    let tokens = s.split(' ').filter(Boolean);
    if (tokens[0] === 'the' && tokens.length > 1) tokens.shift();
    while (tokens.length > 1 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
    return tokens.join(' ');
  }

  // Takes an already-normalised key.
  function looseKey(key) {
    const tokens = key.split(' ');
    while (tokens.length > 1 && (LOOSE_SUFFIXES.has(tokens[tokens.length - 1]) ||
                                 LEGAL_SUFFIXES.has(tokens[tokens.length - 1]))) {
      tokens.pop();
    }
    return tokens.join(' ');
  }

  const api = { normalize, looseKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GVC = Object.assign(root.GVC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
