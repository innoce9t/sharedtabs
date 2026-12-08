// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSION_IDS, HOST_NAME, STATE_DIR } from '../host/shared.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';
// On Windows Chrome finds the bridge through a registry key that names the manifest. On macOS a "key"
// is the manifest file itself, in Chrome's NativeMessagingHosts folder. Both are overridable so tests
// never touch the real registration.
const TEST = process.env.SHAREDTABS_TEST_REGISTRY;
const BASE = TEST ? `HKCU\\${TEST}` : 'HKCU';
const CHROME_DIR = TEST ? path.join(os.tmpdir(), `sharedtabs-test-${TEST.replace(/[^\w-]/g, '_')}`)
  : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome')
    : path.join(os.homedir(), '.config', 'google-chrome');
export const CHROME_KEY = WIN ? `${BASE}\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}` : path.join(CHROME_DIR, 'NativeMessagingHosts', `${HOST_NAME}.json`);
export const PROBE_KEY = `${BASE}\\Software\\SharedTabsProbe${process.pid}`;
const REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
export const LAUNCHER = WIN ? 'hermes-chrome-host.bat' : 'hermes-chrome-host.sh';

/** Writes the launcher and host manifest, and returns the manifest path. */
export function writeHostFiles(dir = STATE_DIR, env = {}) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const launcher = path.join(dir, LAUNCHER);
  const host = path.join(ROOT, 'host', 'host.mjs');
  for (const p of [process.execPath, host, ...Object.values(env)]) {
    if (WIN ? /["%\r\n]/.test(p) : /['\r\n]/.test(p)) throw new Error(`This path can't be used in a ${WIN ? 'batch file' : 'shell script'}: ${p}`);
  }
  if (WIN) {
    const sets = Object.entries(env).map(([k, v]) => `set "${k}=${v}"\r\n`).join('');
    fs.writeFileSync(launcher, `@echo off\r\nchcp 65001 >nul\r\n${sets}"${process.execPath}" "${host}" %*\r\n`);
  } else {
    // Chrome starts this with a bare environment, so Node is named by its full path.
    const sets = Object.entries(env).map(([k, v]) => `export ${k}='${v}'\n`).join('');
    fs.writeFileSync(launcher, `#!/bin/sh\n${sets}exec '${process.execPath}' '${host}' "$@"\n`, { mode: 0o755 });
    fs.chmodSync(launcher, 0o755);
  }
  const manifest = path.join(dir, `${HOST_NAME}.json`);
  fs.writeFileSync(manifest, JSON.stringify({
    name: HOST_NAME,
    description: 'SharedTabs bridge',
    path: launcher,
    type: 'stdio',
    allowed_origins: EXTENSION_IDS.map((id) => `chrome-extension://${id}/`),
  }, null, 2));
  return manifest;
}

export function register(key, manifest) {
  if (WIN) { execFileSync(REG, ['add', key, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'], { stdio: 'ignore' }); return; }
  fs.mkdirSync(path.dirname(key), { recursive: true });
  fs.writeFileSync(`${key}.new`, fs.readFileSync(manifest));
  fs.renameSync(`${key}.new`, key);
}
export function unregister(key) {
  if (!WIN) { const had = fs.existsSync(key); fs.rmSync(key, { force: true }); return had; }
  try { execFileSync(REG, ['delete', key, '/f'], { stdio: 'ignore' }); return true; } catch { return false; }
}

/** The manifest path Chrome has for the bridge, or null. */
export function registered(key) {
  if (!WIN) return fs.existsSync(key) ? key : null;
  try { return execFileSync(REG, ['query', key, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/REG_SZ\s+(.+)/)?.[1].trim() || null; } catch { return null; }
}

/** True when Chrome's registration points at this user's launcher, rather than someone else's. */
export function registeredToUs(key, dir = STATE_DIR) {
  const now = registered(key);
  if (!now) return false;
  const same = (a, b) => (WIN ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));
  if (WIN) return same(now, path.join(dir, `${HOST_NAME}.json`));
  try { return same(JSON.parse(fs.readFileSync(now, 'utf8')).path, path.join(dir, LAUNCHER)); } catch { return false; }
}

/**
 * True when processes outside this one's app package can see the key. Packaged (MSIX) apps, such as
 * the Claude desktop app, get a private registry, so an install run inside one would do nothing.
 */
export function visibleToOtherApps(key) {
  const result = path.join(os.homedir(), `.sharedtabs-visible-${process.pid}.txt`);
  fs.rmSync(result, { force: true });
  const command = `cmd.exe /c reg query "${key}" /ve >nul 2>&1 && (echo yes> "${result}") || (echo no> "${result}")`;
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = `Invoke-CimMethod Win32_Process -MethodName Create -Arguments @{CommandLine=$env:HERMES_CMD} | Out-Null
for ($i = 0; $i -lt 50 -and -not (Test-Path $env:HERMES_OUT); $i++) { Start-Sleep -Milliseconds 100 }
Start-Sleep -Milliseconds 200`;
  execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, HERMES_CMD: command, HERMES_OUT: result }, stdio: 'ignore' });
  try { return fs.readFileSync(result, 'utf8').trim() === 'yes'; } finally { fs.rmSync(result, { force: true }); }
}

// macOS: the download holds the Windows .cmd files, so setup swaps them for ones Finder can open.
// They are made here rather than shipped, because bridges already installed accept only the file names they know.
const FINDER = { 'Set up SharedTabs': 'install.mjs', 'Check SharedTabs': 'check.mjs', 'Update SharedTabs': 'update.mjs', 'Remove SharedTabs': 'uninstall.mjs' };
export function writeFinderLaunchers(root = ROOT) {
  if (/['\r\n]/.test(process.execPath)) return;
  for (const [name, script] of Object.entries(FINDER)) {
    // Written beside it and swapped in: the shell may be reading the old one, as when Update SharedTabs runs setup.
    const file = path.join(root, `${name}.command`);
    fs.writeFileSync(`${file}.new`, `#!/bin/sh
# Double-click to run. Made by SharedTabs setup.
cd "$(dirname "$0")" || exit 1
NODE='${process.execPath}'
[ -x "$NODE" ] || NODE=$(command -v node)
if [ -n "$NODE" ]; then "$NODE" scripts/${script}; else echo "Node.js 20 or newer is needed. Get it from https://nodejs.org, then run this again."; fi
echo
printf 'Press Return to close this window.'
read _
`, { mode: 0o755 });
    fs.chmodSync(`${file}.new`, 0o755);
    fs.renameSync(`${file}.new`, file);
    fs.rmSync(path.join(root, `${name}.cmd`), { force: true });
  }
}
