// Canada: TFWP positive LMIA employers list on open.canada.ca. One XLSX (older years: CSV) per quarter.
// We combine the most recent QUARTERS quarters so the list covers roughly the last year.
import ExcelJS from 'exceljs';
import { fetchJson, fetchBuffer, fetchText, parseCsv, writeDataset } from './lib/common.mjs';

const DATASET_ID = '90fed587-1364-4f33-a9ee-208181dc0b97';
const API = `https://open.canada.ca/data/api/action/package_show?id=${DATASET_ID}`;
const QUARTERS = 4;

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') return v.richText ? v.richText.map((t) => t.text).join('') : String(v.text ?? v.result ?? '');
  return String(v);
}

// "tfwp_2026q2_pos_en.xlsx" or name "2026Q2-Employers ..." -> "2026Q2"
function quarterOf(r) {
  const text = `${r.url} ${typeof r.name === 'object' ? r.name.en : r.name}`;
  const m = text.match(/(20\d\d)\s*q([1-4])/i);
  return m ? `${m[1]}Q${m[2]}` : null;
}

async function readXlsx(url) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await fetchBuffer(url));
  const names = [];
  for (const ws of wb.worksheets) {
    let col = -1;
    ws.eachRow((row) => {
      const vals = Array.from(row.values, cellText); // row.values is sparse
      if (col < 0) { col = vals.findIndex((v) => v.trim().toLowerCase() === 'employer'); return; }
      const name = (vals[col] || '').trim();
      if (name) names.push(name);
    });
  }
  return names;
}

async function readCsv(url) {
  const rows = parseCsv(await fetchText(url));
  const h = rows.findIndex((r) => r.some((c) => c.trim().toLowerCase() === 'employer'));
  if (h < 0) return [];
  const col = rows[h].findIndex((c) => c.trim().toLowerCase() === 'employer');
  return rows.slice(h + 1).map((r) => (r[col] || '').trim()).filter(Boolean);
}

export async function run() {
  const pkg = await fetchJson(API);
  const resources = pkg.result.resources
    .filter((r) => (r.language || []).includes('en') && /xlsx|csv/i.test(r.format) &&
                 /positive/i.test(`${r.url} ${typeof r.name === 'object' ? r.name.en : r.name}`))
    .map((r) => ({ ...r, quarter: quarterOf(r) }))
    .filter((r) => r.quarter)
    // Sort by the quarter in the file name: "created" changes when old files are re-uploaded.
    .sort((a, b) => b.quarter.localeCompare(a.quarter))
    .slice(0, QUARTERS);
  if (!resources.length) throw new Error('[ca] no English positive-LMIA resources found');

  const names = [];
  const files = [];
  for (const r of resources) {
    const list = /xlsx/i.test(r.format) ? await readXlsx(r.url) : await readCsv(r.url);
    console.log(`[ca] ${r.url.split('/').pop()}: ${list.length} rows`);
    names.push(...list);
    files.push(r.url.split('/').pop());
  }
  return writeDataset('ca', {
    country: 'Canada',
    source: `TFWP positive LMIA employers list (${resources.at(-1).quarter} to ${resources[0].quarter})`,
    sourceUrl: `https://open.canada.ca/data/en/dataset/${DATASET_ID}`,
    files,
  }, names);
}

if (process.argv[1]?.endsWith('fetch-ca.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
