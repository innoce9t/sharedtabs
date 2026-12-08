// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
// macOS only. Sets up a bridge download in a throwaway home folder, as the Mac installer does, starts it the
// way Chrome would, sends a request through its socket, then checks and removes it. Nothing outside tmp is touched.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { EXTENSION_IDS, HOST_NAME } from '../host/shared.mjs';
import { bundleFiles } from '../scripts/bundle.mjs';

if (process.platform !== 'darwin') throw new Error('This test is for macOS.');
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sharedtabs-mac-')));
const dir = path.join(home, 'SharedTabs');
const state = path.join(home, '.hermes-chrome');
for (const [n, b] of bundleFiles({ version: '1.0.0' })) {
  fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true });
  fs.writeFileSync(path.join(dir, n), b);
}
const env = { ...process.env, HOME: home };
delete env.HERMES_CHROME_STATE;
delete env.SHAREDTABS_TEST_REGISTRY;
const run = (script, ...args) => {
  const r = spawnSync(process.execPath, [path.join('scripts', script), '--json', ...args], { cwd: dir, env, encoding: 'utf8' });
  try { return { code: r.status, out: JSON.parse(r.stdout) }; } catch { throw new Error(`${script}: ${r.stdout}\n${r.stderr}`); }
};
const mode = (p) => fs.lstatSync(p).mode & 0o777;
let failed = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 8).join('\n     ')}`); }
}

const chromeFile = path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts', `${HOST_NAME}.json`);
const launcher = path.join(state, 'hermes-chrome-host.sh');

await step('setup registers with Chrome and makes Finder launchers', () => {
  const r = run('install.mjs');
  assert.equal(r.code, 0, JSON.stringify(r.out));
  assert.equal(r.out.ok, true);
  const m = JSON.parse(fs.readFileSync(chromeFile, 'utf8'));
  assert.equal(m.path, launcher);
  assert.deepEqual(m.allowed_origins, EXTENSION_IDS.map((id) => `chrome-extension://${id}/`));
  assert.equal(mode(launcher), 0o755);
  assert.match(fs.readFileSync(launcher, 'utf8'), new RegExp(`^#!/bin/sh\nexec '${process.execPath}' '${path.join(dir, 'host', 'host.mjs')}' "\\$@"\n$`));
  for (const n of ['Set up', 'Check', 'Update', 'Remove']) {
    assert.equal(mode(path.join(dir, `${n} SharedTabs.command`)), 0o755, n);
    assert.equal(fs.existsSync(path.join(dir, `${n} SharedTabs.cmd`)), false, n);
  }
});

await step('the setup guide for AI agents is right about a Mac', () => {
  const r = run('install.mjs');
  assert.equal(r.out.server.command, process.execPath);
  assert.equal(r.out.server.args[0], path.join(dir, 'mcp', 'server.mjs'));
});

let host;
await step('Chrome can start it; it listens on a private socket and passes requests on', async () => {
  host = spawn(launcher, [`chrome-extension://${EXTENSION_IDS[0]}/`], { env: { HOME: home, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = Buffer.alloc(0);
  const frames = [];
  host.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      frames.push(JSON.parse(buf.subarray(4, 4 + buf.readUInt32LE(0))));
      buf = buf.subarray(4 + buf.readUInt32LE(0));
    }
  });
  const wait = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`Timed out: ${what}`); };
  const ready = await wait(() => frames.find((f) => f.type === 'ready' || f.type === 'fatal'), 'ready');
  assert.equal(ready.type, 'ready', JSON.stringify(ready));
  assert.equal(ready.bridge, '1.0.0');
  const files = fs.readdirSync(path.join(state, 'endpoints'));
  assert.equal(files.length, 1);
  const e = JSON.parse(fs.readFileSync(path.join(state, 'endpoints', files[0]), 'utf8'));
  assert.match(e.pipe, /^\/tmp\/sharedtabs-\w{6}\/bridge\.sock$/);
  assert.equal(mode(path.dirname(e.pipe)), 0o700);
  assert.equal(mode(e.pipe), 0o600);
  for (const d of [state, path.join(state, 'endpoints')]) assert.equal(mode(d), 0o700, d);
  const c = net.connect(e.pipe);
  await new Promise((r, j) => { c.once('connect', r); c.once('error', j); });
  c.write(`${JSON.stringify({ id: 7, method: 'status', params: {}, client: 'mac test' })}\n`);
  const req = await wait(() => frames.find((f) => f.type === 'req'), 'request');
  assert.equal(req.method, 'status');
  const answer = new Promise((r) => c.once('data', (d) => r(JSON.parse(d))));
  const body = Buffer.from(JSON.stringify({ type: 'res', id: req.id, ok: true, result: { hello: 'mac' } }));
  const head = Buffer.alloc(4); head.writeUInt32LE(body.length);
  host.stdin.write(Buffer.concat([head, body]));
  assert.deepEqual(await answer, { id: 7, ok: true, result: { hello: 'mac' } });
  c.destroy();
  host.stdin.end();
  await new Promise((r) => host.once('exit', r));
  assert.equal(fs.existsSync(path.dirname(e.pipe)), false, 'the socket folder is removed when Chrome closes the bridge');
});

await step('another extension is refused', async () => {
  const p = spawn(launcher, ['chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/'], { env: { HOME: home }, stdio: 'ignore' });
  assert.equal(await new Promise((r) => p.once('exit', r)), 1);
});

await step('check finds the registration and waits for Chrome', () => {
  const r = run('check.mjs');
  assert.equal(r.code, 2, JSON.stringify(r.out.checks));
  assert.ok(r.out.checks.every((c) => c.ok));
});

await step('remove takes away the registration', () => {
  const r = run('uninstall.mjs');
  assert.equal(r.out.removed, true);
  assert.equal(fs.existsSync(chromeFile), false);
  assert.equal(fs.existsSync(launcher), false);
});

host?.kill();
fs.rmSync(home, { recursive: true, force: true });
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
