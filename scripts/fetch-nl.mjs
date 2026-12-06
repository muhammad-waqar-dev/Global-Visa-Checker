// Netherlands: IND public register of recognised sponsors (regular labour and highly skilled migrants).
import { fetchText, decodeHtml, writeDataset } from './lib/common.mjs';

const URL = 'https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants';

export async function run() {
  const html = await fetchText(URL);
  // Each sponsor is a table row: <th scope="row">Name</th><td>KvK number</td>
  const names = [];
  const re = /<th[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/gi;
  let m;
  while ((m = re.exec(html))) {
    const name = decodeHtml(m[1].replace(/<[^>]+>/g, '')).trim();
    if (name) names.push(name);
  }
  if (names.length < 1000) throw new Error(`[nl] only ${names.length} rows found: the IND page layout probably changed`);
  return writeDataset('nl', {
    country: 'Netherlands',
    source: 'IND Public Register of Recognised Sponsors (regular labour and highly skilled migrants)',
    sourceUrl: URL,
  }, names);
}

if (process.argv[1]?.endsWith('fetch-nl.mjs')) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
