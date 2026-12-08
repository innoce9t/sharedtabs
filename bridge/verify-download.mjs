// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only.
// The one-line installers (install.sh, install.ps1) run this with Node: it downloads the newest bridge and keeps it
// only if its description is signed with the SharedTabs release key. build:site puts it inside both installers.
// Usage: node verify-download.mjs <release folder URL> <public key, base64 SPKI> <where to save the zip>
import crypto from 'node:crypto';
import fs from 'node:fs';
const [from, key, out] = process.argv.slice(2);
async function get(url, max) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'SharedTabs-installer' } });
  if (!r.url.startsWith('https://')) throw new Error('The download was redirected to an insecure address.');
  if (!r.ok) throw new Error(`The download failed (${r.status}).`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > max) throw new Error('The download is larger than expected.');
  return b;
}
try {
  const bytes = await get(`${from}/latest/download/release.json`, 20000);
  const sig = (await get(`${from}/latest/download/release.json.sig`, 1000)).toString('utf8').trim();
  const pub = crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
  if (!crypto.verify(null, bytes, pub, Buffer.from(sig, 'base64'))) throw new Error('The download is not signed by the makers of SharedTabs.');
  const r = JSON.parse(bytes.toString('utf8'));
  if (r.product !== 'sharedtabs-bridge' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(r.version) || r.file !== `sharedtabs-bridge-${r.version}.zip`
    || !/^[0-9a-f]{64}$/.test(r.sha256) || !Number.isInteger(r.size) || r.size < 1 || r.size > 10000000) {
    throw new Error('The release description is not valid.');
  }
  const zip = await get(`${from}/download/v${r.version}/${r.file}`, r.size);
  if (zip.length !== r.size || crypto.createHash('sha256').update(zip).digest('hex') !== r.sha256) throw new Error('The download does not match its signed description.');
  fs.writeFileSync(out, zip);
  console.log(`Version ${r.version}. The signature is valid.`);
} catch (e) {
  console.error(`${e.message} Nothing was installed.`);
  process.exit(1);
}
