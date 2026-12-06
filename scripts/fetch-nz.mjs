// New Zealand: employers accredited under the Accredited Employer Work Visa (AEWV) scheme.
// INZ has no public bulk list: its website only has a one-employer-at-a-time search
// (behind Incapsula bot protection). MBIE does release the full list as an XLSX under the
// Official Information Act; the latest release is hosted on FYI.org.nz. It is a dated
// snapshot, so update SOURCE when a newer OIA release appears (or set NZ_XLSX_URL).
import ExcelJS from 'exceljs';
import { fetchBuffer, writeDataset } from './lib/common.mjs';

const SOURCE = {
  url: 'https://fyi.org.nz/request/35092/response/150281/attach/3/Appendix%20AEWV%20employers%2025%20June%2026.xlsx',
  page: 'https://fyi.org.nz/request/35092-official-information-act-request-aewv-accredited-employer-list',
  asAt: '2026-06-25',
};

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') return v.richText ? v.richText.map((t) => t.text).join('') : String(v.text ?? v.result ?? '');
  return String(v);
}

export async function run() {
  const url = process.env.NZ_XLSX_URL || SOURCE.url;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await fetchBuffer(url));
  const names = [];
  let rows = 0;
  for (const ws of wb.worksheets) {
    let cols = null;
    ws.eachRow((row) => {
      const vals = Array.from(row.values, (v) => cellText(v).trim()); // row.values is sparse
      if (!cols) {
        const lc = vals.map((v) => v.toLowerCase());
        const org = lc.indexOf('organisation name');
        if (org >= 0) cols = { org, trading: lc.indexOf('trading name'), status: lc.indexOf('status') };
        return;
      }
      const status = cols.status >= 0 ? vals[cols.status] : '';
      if (status && !/^(active|interim)$/i.test(status)) return;
      rows++;
      if (vals[cols.org]) names.push(vals[cols.org]);
      if (cols.trading >= 0 && vals[cols.trading]) names.push(vals[cols.trading]);
    });
  }
  if (rows < 5000) throw new Error(`[nz] only ${rows} employer rows found: the OIA spreadsheet layout probably changed`);
  console.log(`[nz] ${rows} accredited employers (legal + trading names)`);
  const pinned = url === SOURCE.url;
  return writeDataset('nz', {
    country: 'New Zealand',
    source: `MBIE/INZ list of AEWV accredited employers, released under the OIA${pinned ? ` (as at ${SOURCE.asAt})` : ''}`,
    sourceUrl: pinned ? SOURCE.page : url,
    fileUrl: url,
    ...(pinned && { asAt: SOURCE.asAt }),
  }, names);
}

if (process.argv[1]?.endsWith('fetch-nz.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
