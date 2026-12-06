// Location -> country detection (src/background.js detectCountries). Exits non-zero on failure.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');

const ctx = {
  chrome: {
    runtime: { getURL: (p) => p, onMessage: { addListener() {} }, onInstalled: { addListener() {} } },
    storage: { sync: {}, local: {} }, alarms: { onAlarm: { addListener() {} } },
  },
  console,
  fetch: async (p) => ({ json: async () => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) }),
};
ctx.globalThis = ctx;
ctx.importScripts = (...f) => f.forEach((x) => vm.runInContext(fs.readFileSync(path.join(root, 'src', x), 'utf8'), ctx));
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'src/background.js'), 'utf8') + ';globalThis.detect=detectCountries', ctx);

// expected: country id, '[]' (excluded / no country), or 'null' (location doesn't say)
const cases = {
  // register countries
  'The Randstad, Netherlands': 'nl', 'Amsterdam, NL': 'nl', 'Amsterdam, North Holland, Netherlands (Hybrid)': 'nl', 'Eindhoven': 'nl',
  'London, England, United Kingdom': 'uk', 'Greater London': 'uk', 'Belfast, Northern Ireland, United Kingdom': 'uk',
  'London, ON': 'ca', 'Toronto, Ontario, Canada': 'ca', 'Greater Toronto Area': 'ca', 'Vancouver, BC': 'ca',
  'Copenhagen, Capital Region of Denmark, Denmark': 'dk', 'Auckland, New Zealand': 'nz',
  // US: state codes, cities, and "Georgia" the state
  'Birmingham, AL': 'us', 'London, KY': 'us', 'Seattle, WA': 'us', 'New York City Metropolitan Area': 'us',
  'Atlanta, Georgia, United States': 'us', 'Albany, New York, United States': 'us',
  // look-alike country names
  'Tbilisi, Georgia': 'ge', 'Conakry, Guinea': 'gn', 'Port Moresby, Papua New Guinea': 'pg', 'Malabo, Equatorial Guinea': 'gq',
  'Kinshasa, Democratic Republic of the Congo': 'cd', 'Brazzaville, Congo': 'cg', 'Juba, South Sudan': 'ss', 'Khartoum, Sudan': 'sd',
  'Niamey, Niger': 'ne', 'Lagos, Nigeria': 'ng', 'Santo Domingo, Dominican Republic': 'do', 'Roseau, Dominica': 'dm',
  'Arlon, Luxembourg, Belgium': 'be', 'Luxembourg, Luxembourg': 'lu', 'Seoul, South Korea': 'kr',
  // accents and curly apostrophes
  'Zürich, Switzerland': 'ch', 'München, Bayern': 'de', 'Abidjan, Côte d’Ivoire': 'ci', 'São Paulo, Brazil': 'br',
  // Gulf, Asia, Africa, Oceania, Europe
  'Dubai, United Arab Emirates': 'ae', 'Riyadh': 'sa', 'Doha, Qatar': 'qa', 'Singapore': 'sg', 'Hong Kong SAR': 'hk',
  'Kuala Lumpur, Federal Territory of Kuala Lumpur, Malaysia': 'my', 'Cape Town, Western Cape, South Africa': 'za',
  'Nairobi County, Kenya': 'ke', 'Sydney, New South Wales, Australia': 'au', 'Berlin, Germany': 'de',
  'Dublin, County Dublin, Ireland': 'ie', 'Istanbul, Türkiye': 'tr',
  // excluded countries: recognised, never badged
  'Karachi, Sindh, Pakistan': '[]', 'Bengaluru, Karnataka, India': '[]', 'Tel Aviv, Israel': '[]', 'Kabul, Afghanistan': '[]',
  'Indianapolis, Indiana, United States': 'us',
  // unknown
  'Remote': 'null', 'European Union': 'null', 'EMEA': 'null', '': 'null',
};

(async () => {
  let f = 0;
  for (const [loc, exp] of Object.entries(cases)) {
    const r = await ctx.detect(loc);
    const got = r === null ? 'null' : r.length ? r.join(',') : '[]';
    const ok = got === exp;
    if (!ok) f++;
    if (!ok || process.env.VERBOSE) console.log(ok ? 'PASS' : 'FAIL', JSON.stringify(loc).padEnd(58), got, ok ? '' : `(expected ${exp})`);
  }
  console.log(f ? `location: ${f} FAILED` : `location: all ${Object.keys(cases).length} PASSED`);
  process.exit(f ? 1 : 0);
})();
