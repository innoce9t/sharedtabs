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
"$NODE" -e 'process.exit(parseInt(process.versions.node) >= 20 ? 0 : 1)' \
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
{{VERIFY}}
VERIFY

mkdir -p "$DIR"
unzip -q "$TMP/bridge.zip" -d "$DIR"
echo "Installed in $DIR"
cd "$DIR"
run scripts/install.mjs
