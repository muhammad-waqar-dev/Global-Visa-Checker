// Builds the Chrome Web Store upload: dist/global-visa-checker-<version>.zip
// containing only what the extension needs at runtime (no node_modules, scripts,
// tests or docs). Checks the manifest first, so a broken build fails here instead
// of in store review.  Usage: npm run package
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INCLUDE = ['manifest.json', 'src', 'popup', 'icons', 'data'];
const ALLOWED_EXT = new Set(['.json', '.js', '.css', '.html', '.png']);

const fail = (msg) => { console.error(`package: ${msg}`); process.exit(1); };
const rel = (p) => path.relative(root, p).split(path.sep).join('/');

function walk(p) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return [p];
  return fs.readdirSync(p).sort().flatMap((n) => walk(path.join(p, n)));
}

const files = INCLUDE.flatMap((p) => walk(path.join(root, p))).map(rel);
for (const f of files) {
  if (!ALLOWED_EXT.has(path.extname(f))) fail(`unexpected file type in the package: ${f}`);
  if (path.basename(f).startsWith('.')) fail(`hidden file in the package: ${f}`);
}

/* ---------- checks ---------- */

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (manifest.version !== pkg.version) fail(`manifest.json version ${manifest.version} != package.json version ${pkg.version}`);

const inPackage = new Set(files);
const referenced = [
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
  manifest.action?.default_popup,
  manifest.background?.service_worker,
  ...(manifest.content_scripts || []).flatMap((c) => [...(c.js || []), ...(c.css || [])]),
].filter(Boolean);
// importScripts() paths are relative to the service worker.
const sw = manifest.background.service_worker;
const swSrc = fs.readFileSync(path.join(root, sw), 'utf8');
for (const m of swSrc.matchAll(/importScripts\(([^)]*)\)/g)) {
  for (const s of m[1].matchAll(/['"]([^'"]+)['"]/g)) referenced.push(path.posix.join(path.posix.dirname(sw), s[1]));
}
for (const r of referenced) if (!inPackage.has(r)) fail(`manifest/background references a missing file: ${r}`);

for (const f of files.filter((x) => x.endsWith('.json'))) {
  try { JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch (e) { fail(`invalid JSON in ${f}: ${e.message}`); }
}

const world = JSON.parse(fs.readFileSync(path.join(root, 'data/countries.json'), 'utf8'));
for (const c of world.countries) if (!inPackage.has(`data/${c.id}.json`)) fail(`missing data/${c.id}.json`);

/* ---------- zip (stored + deflate, no dependencies) ---------- */

// Fixed timestamp (2026-01-01 00:00) so the same sources give the same zip.
const DOS_TIME = 0, DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const locals = [], centrals = [];
let offset = 0;
for (const f of files) {
  const data = fs.readFileSync(path.join(root, f));
  const deflated = zlib.deflateRawSync(data, { level: 9 });
  const useDeflate = deflated.length < data.length;
  const body = useDeflate ? deflated : data;
  const name = Buffer.from(f, 'utf8');
  const crc = zlib.crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);            // version needed
  local.writeUInt16LE(0x0800, 6);        // UTF-8 names
  local.writeUInt16LE(useDeflate ? 8 : 0, 8);
  local.writeUInt16LE(DOS_TIME, 10);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  locals.push(local, name, body);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);          // version made by
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(useDeflate ? 8 : 0, 10);
  central.writeUInt16LE(DOS_TIME, 12);
  central.writeUInt16LE(DOS_DATE, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(body.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  centrals.push(central, name);

  offset += local.length + name.length + body.length;
}
const centralSize = centrals.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);

const out = path.join(root, 'dist', `global-visa-checker-${manifest.version}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([...locals, ...centrals, end]));

const unpacked = files.reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0);
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
console.log(`package: ${rel(out)}  ${files.length} files, ${mb(unpacked)} unpacked, ${mb(fs.statSync(out).size)} zipped`);
