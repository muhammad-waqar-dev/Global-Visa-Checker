// United Kingdom: Home Office register of licensed sponsors (workers). A new dated CSV is linked daily.
import { fetchText, parseCsv, writeDataset } from './lib/common.mjs';

const PAGE = 'https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers';

export async function run() {
  const page = await fetchText(PAGE);
  const csvUrl = page.match(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"'\s]+\.csv/)?.[0];
  if (!csvUrl) throw new Error('[uk] no CSV link found on the gov.uk page: the layout probably changed');

  const rows = parseCsv(await fetchText(csvUrl));
  const header = rows.shift().map((h) => h.replace(/^﻿/, '').trim().toLowerCase());
  const col = header.indexOf('organisation name');
  if (col < 0) throw new Error(`[uk] "Organisation Name" column missing; header: ${header.join(', ')}`);

  const names = rows.map((r) => (r[col] || '').trim()).filter(Boolean);
  return writeDataset('uk', {
    country: 'United Kingdom',
    source: 'Home Office Register of licensed sponsors: workers',
    sourceUrl: PAGE,
    file: csvUrl.split('/').pop(),
  }, names);
}

if (process.argv[1]?.endsWith('fetch-uk.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
