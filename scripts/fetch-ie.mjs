// Ireland: DETE employment permit statistics, "permits issued to companies" XLSX, one per calendar year
// (the current year is updated monthly, year to date). We combine the most recent YEARS yearly files.
// File names changed between years (permits-issued-to-companies-2025.xlsx vs
// employment-permits-issued-to-companies-2026.xlsx), so the link is found on each year's publication page.
import ExcelJS from 'exceljs';
import { fetchBuffer, fetchText, writeDataset } from './lib/common.mjs';

const BASE = 'https://enterprise.gov.ie';
const STATS_PAGE = `${BASE}/en/what-we-do/workplace-and-skills/employment-permits/statistics/`;
const YEARS = 2;

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') return v.richText ? v.richText.map((t) => t.text).join('') : String(v.text ?? v.result ?? '');
  return String(v);
}
const isNumber = (v) => typeof v === 'number' || (v && typeof v === 'object' && typeof v.result === 'number');

// Layouts differ by year (2025: no header text over the name column, "Grand Total" row at the top;
// 2026: "Employer Name" header, "Total" row at the bottom). A company row is: a text cell (the name)
// followed by at least one numeric permit count.
async function readXlsx(url) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await fetchBuffer(url));
  const names = [];
  for (const ws of wb.worksheets) {
    ws.eachRow((row) => {
      const vals = Array.from(row.values);
      const i = vals.findIndex((v) => v != null && !isNumber(v) && cellText(v).trim());
      if (i < 0 || !vals.slice(i + 1).some(isNumber)) return;
      const name = cellText(vals[i]).replace(/\s+/g, ' ').trim();
      if (!name || /^(grand )?total$|^employer name$/i.test(name)) return;
      names.push(name);
    });
  }
  return names;
}

export async function run() {
  const stats = await fetchText(STATS_PAGE);
  const yearPages = [...stats.matchAll(/href="([^"]*employment-permit-statistics-(20\d\d)\.html)"/gi)]
    .map((m) => ({ url: new URL(m[1], BASE).href, year: Number(m[2]) }))
    .filter((p, i, a) => a.findIndex((q) => q.year === p.year) === i)
    .sort((a, b) => b.year - a.year);
  if (!yearPages.length) throw new Error('[ie] no yearly statistics pages linked: the layout probably changed');

  const names = [];
  const files = [];
  const years = [];
  for (const p of yearPages) {
    if (years.length >= YEARS) break;
    const page = await fetchText(p.url);
    const href = page.match(/href="([^"]*compan[^"]*\.xlsx)"/i)?.[1];
    if (!href) { console.warn(`[ie] ${p.year}: no companies XLSX on ${p.url}`); continue; }
    const url = new URL(href, BASE).href;
    const list = await readXlsx(url);
    console.log(`[ie] ${url.split('/').pop()}: ${list.length} rows`);
    if (!list.length) continue;
    names.push(...list);
    files.push(url.split('/').pop());
    years.push(p.year);
  }
  if (!years.length) throw new Error('[ie] no companies XLSX could be read');

  return writeDataset('ie', {
    country: 'Ireland',
    source: `DETE employment permits issued to companies (${years.at(-1)} to ${years[0]}, current year to date)`,
    sourceUrl: STATS_PAGE,
    files,
    years,
  }, names);
}

if (process.argv[1]?.endsWith('fetch-ie.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
