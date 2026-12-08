#!/bin/bash
# SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only.
# Installs the SharedTabs bridge on a Mac. In Terminal:
#   /bin/bash -c "$(curl -fsSL https://ahsan.live/sharedtabs/install.sh)"
# It downloads the newest bridge, checks that it is signed by the makers of SharedTabs, puts it in
# ~/SharedTabs (or $SHAREDTABS_DIR) and runs setup, which asks before connecting any agent.
# No administrator rights are used. Source: https://github.com/innoce9t/sharedtabs
set -euo pipefail

FROM='{{UPDATE_URL}}'
KEY='{{PUBLIC_KEY}}'
DIR="${SHAREDTABS_DIR:-$HOME/SharedTabs}"

stop() { printf '%s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || stop "This installer is for macOS. For Windows, download SharedTabs from https://ahsan.live/sharedtabs/"
NODE=$(command -v node || true)
[ -n "$NODE" ] || stop "Node.js 20 or newer is needed. Get it from https://nodejs.org (or run: brew install node), then run this again."
"$NODE" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' \
  || stop "Node.js 20 or newer is needed (this is $("$NODE" --version)). Get it from https://nodejs.org, then run this again."

# With a terminal, setup asks which agents to connect. Without one, as when an AI agent runs this,
# it prints one JSON object and connects nothing.
run() {
  if [ -t 1 ] && (exec </dev/tty) 2>/dev/null; then "$NODE" "$@" </dev/tty; else "$NODE" "$@" --json; fi
}

if [ -f "$DIR/scripts/update.mjs" ]; then
  echo "SharedTabs is already in $DIR, so this looks for an update instead."
  cd "$DIR"
  run scripts/update.mjs
  exit
fi
if [ -e "$DIR" ] && [ -n "$(ls -A "$DIR")" ]; then
  stop "$DIR already exists and is not a SharedTabs folder. Move it, or choose another folder: SHAREDTABS_DIR=/path/to/folder before the command."
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
echo "Downloading the SharedTabs bridge from ${FROM#https://} ..."
"$NODE" --input-type=module - "$FROM" "$KEY" "$TMP/bridge.zip" <<'VERIFY'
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
VERIFY

mkdir -p "$DIR"
unzip -q "$TMP/bridge.zip" -d "$DIR"
echo "Installed in $DIR"
cd "$DIR"
run scripts/install.mjs
