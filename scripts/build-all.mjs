// Rebuilds every country dataset, then data/countries.json. One failing source
// doesn't stop the others, but the process exits non-zero so CI notices.
import { run as nl } from './fetch-nl.mjs';
import { run as uk } from './fetch-uk.mjs';
import { run as ca } from './fetch-ca.mjs';
import { run as us } from './fetch-us.mjs';
import { run as ie } from './fetch-ie.mjs';
import { run as dk } from './fetch-dk.mjs';
import { run as nz } from './fetch-nz.mjs';
import { build as buildCountries } from './build-countries.mjs';

const jobs = { nl, uk, ca, us, ie, dk, nz };
const only = process.argv.slice(2); // e.g. `npm run data -- uk dk`
let failed = 0;
for (const [id, run] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue;
  try { await run(); } catch (e) { failed++; console.error(`[${id}] FAILED:`, e.message); }
}
buildCountries();
process.exit(failed ? 1 : 0);
