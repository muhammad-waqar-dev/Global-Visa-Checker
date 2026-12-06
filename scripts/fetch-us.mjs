// United States: USCIS H-1B Employer Data Hub.
// Since FY2024 USCIS no longer posts yearly CSVs (the archive page stops at FY2023); the data lives in a
// public Tableau workbook whose "H1B Public" crosstab sheet can be exported as CSV via Tableau's
// "<view>.csv" endpoint, filtered by fiscal year with a URL parameter.
// The export is in long format: one row per employer line x measure ("New Employment Approval",
// "Continuation Approval", "Change of Employer Approval", ... and the matching "... Denial" rows).
// We keep employers with at least one approval of any kind in the most recent FISCAL_YEARS years.
import { fetchText, parseCsv, writeDataset } from './lib/common.mjs';

const HUB_PAGE = 'https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub';
const EXPORT = 'https://bigdataanalyticspub-sb.uscis.dhs.gov/views/H1BEmployerDataHub-Final/H1BPublic.csv';
// The workbook's fiscal-year field name really has three trailing spaces ("Fiscal Year   ").
const FY_PARAM = 'Fiscal%20Year%20%20%20';
const FISCAL_YEARS = 2;

// US federal fiscal year N runs 1 Oct N-1 .. 30 Sep N.
const currentFiscalYear = (d = new Date()) => d.getUTCFullYear() + (d.getUTCMonth() >= 9 ? 1 : 0);

async function readYear(fy) {
  const text = await fetchText(`${EXPORT}?${FY_PARAM}=${fy}`);
  const rows = parseCsv(text.replace(/^﻿/, ''));
  if (rows.length < 2) return null; // no data published for that year (Tableau returns an empty body)
  const header = rows.shift().map((h) => h.trim().toLowerCase());
  const nameCol = header.indexOf('employer (petitioner) name');
  const measureCol = header.indexOf('measure names');
  const valueCol = header.indexOf('measure values');
  const fyCol = header.indexOf('fiscal year');
  if (nameCol < 0 || measureCol < 0 || valueCol < 0) {
    throw new Error(`[us] unexpected export header: ${header.join(', ')}`);
  }
  const approved = new Set();
  let n = 0;
  for (const r of rows) {
    if (fyCol >= 0 && r[fyCol] && r[fyCol].trim() !== String(fy)) continue;
    n++;
    if (!/approval/i.test(r[measureCol] || '')) continue;
    if (Number(String(r[valueCol] || '0').replace(/,/g, '')) > 0) {
      const name = (r[nameCol] || '').trim();
      if (name) approved.add(name);
    }
  }
  return n ? { rows: n, names: approved } : null;
}

export async function run() {
  // Optional sanity hint only: the hub page says "data from fiscal year 2009 through fiscal year YYYY".
  let latest = currentFiscalYear();
  try {
    const m = (await fetchText(HUB_PAGE)).match(/through\s+fiscal\s+year\s+(20\d\d)/i);
    if (m) latest = Math.min(latest, Number(m[1]));
  } catch (e) {
    console.warn(`[us] could not read hub page (${e.message}); probing fiscal years from ${latest}`);
  }

  const names = [];
  const years = [];
  for (let fy = latest; fy > latest - 5 && years.length < FISCAL_YEARS; fy--) {
    const res = await readYear(fy);
    if (!res) { console.log(`[us] FY${fy}: no data`); continue; }
    console.log(`[us] FY${fy}: ${res.rows} measure rows, ${res.names.size} employers with an approval`);
    names.push(...res.names);
    years.push(fy);
  }
  if (!years.length) throw new Error('[us] no fiscal-year data returned by the USCIS Tableau export');

  return writeDataset('us', {
    country: 'United States',
    source: `USCIS H-1B Employer Data Hub, employers with at least one approved H-1B petition (FY${years.at(-1)} to FY${years[0]})`,
    sourceUrl: HUB_PAGE,
    exportUrl: EXPORT,
    fiscalYears: years,
  }, names);
}

if (process.argv[1]?.endsWith('fetch-us.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
