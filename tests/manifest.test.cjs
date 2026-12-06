// Guards the extension's security promises. If this fails because you changed a
// permission on purpose, update EXPECTED here in the same pull request and explain why.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

const EXPECTED = {
  permissions: ['alarms', 'storage', 'unlimitedStorage'],
  host_permissions: ['https://raw.githubusercontent.com/*'],
  content_matches: ['https://www.linkedin.com/*'],
};

let f = 0;
const check = (ok, msg) => { if (!ok) { f++; console.log('FAIL', msg); } };
const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...b].sort());

check(manifest.manifest_version === 3, 'must stay Manifest V3');
check(same(manifest.permissions, EXPECTED.permissions), `permissions changed: ${JSON.stringify(manifest.permissions)}`);
check(same(manifest.host_permissions, EXPECTED.host_permissions), `host_permissions changed: ${JSON.stringify(manifest.host_permissions)}`);
check(same(manifest.content_scripts.flatMap((c) => c.matches), EXPECTED.content_matches), 'content script sites changed');
check(!manifest.optional_permissions && !manifest.optional_host_permissions, 'optional permissions added');
check(!manifest.externally_connectable, 'externally_connectable added');
check(!manifest.content_security_policy, 'custom content_security_policy added');
check((manifest.description || '').length <= 132, 'description over Chrome Web Store limit (132)');

// No dynamic code, and no network calls outside the background data loader.
const files = ['src', 'popup'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true })
  .filter((x) => /\.(js|html)$/.test(x)).map((x) => path.join(d, x)));
for (const file of files) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  check(!/\beval\s*\(|new Function\s*\(|setTimeout\s*\(\s*['"`]/.test(src), `${file}: dynamic code`);
  check(!/<script[^>]+src=["']https?:/i.test(src), `${file}: remote script`);
  check(!/XMLHttpRequest|WebSocket|sendBeacon|navigator\.sendBeacon/.test(src), `${file}: unexpected network API`);
  if (!file.endsWith('background.js')) check(!/\bfetch\s*\(/.test(src), `${file}: fetch() outside background.js`);
}

console.log(f ? `manifest: ${f} FAILED` : `manifest: all checks PASSED (${files.length} files scanned)`);
process.exit(f ? 1 : 0);
