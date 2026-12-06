// Denmark: SIRI list of companies certified to hire foreign labour under the Fast-track scheme.
// Published as one HTML table (company name, CVR number) on nyidanmark.dk.
import { fetchText, decodeHtml, writeDataset } from './lib/common.mjs';

const URL = 'https://www.nyidanmark.dk/en-GB/Words-and-concepts/SIRI/Certified-companies';

const cellText = (html) => decodeHtml(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export async function run() {
  const html = await fetchText(URL);
  const table = html.match(/<table[\s\S]*?<\/table>/i)?.[0];
  if (!table) throw new Error('[dk] no table found: the SIRI page layout probably changed');
  const names = [];
  const rowRe = /<tr[\s\S]*?<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(table))) {
    const cells = Array.from(m[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi), (c) => cellText(c[1]));
    const [name, cvr = ''] = cells;
    if (!name || /^name of company$/i.test(name)) continue;
    if (cvr && !/^\d{8}$/.test(cvr.replace(/\s/g, ''))) continue; // header or stray rows
    names.push(name);
  }
  if (names.length < 300) throw new Error(`[dk] only ${names.length} rows found: the SIRI page layout probably changed`);
  const updated = html.match(/Last updated\s+(\d{2}-\d{2}-\d{4})/i)?.[1];
  return writeDataset('dk', {
    country: 'Denmark',
    source: 'SIRI list of companies certified under the Fast-track scheme',
    sourceUrl: URL,
    ...(updated && { sourceUpdated: updated }),
  }, names);
}

if (process.argv[1]?.endsWith('fetch-dk.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
