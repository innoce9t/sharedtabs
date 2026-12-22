// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
// Connecting AI agents on this computer to the bridge. Only the ones named by the user are touched.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SERVER = 'shared-tabs';

const WIN = process.platform === 'win32';
// Where agents installed with Homebrew or npm usually are on a Mac, when PATH comes from a bare environment.
const MAC_BINS = ['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.npm-global', 'bin')];

function onPath(name) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter((x) => path.isAbsolute(x));
  if (!WIN) {
    for (const d of [...dirs, ...MAC_BINS]) {
      const f = path.join(d, name);
      try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile()) return f; } catch { /* not here */ }
    }
    return null;
  }
  for (const d of dirs) {
    for (const ext of ['exe', 'cmd']) { const f = path.join(d, `${name}.${ext}`); if (fs.existsSync(f)) return f; }
  }
  return null;
}
function claudeDesktop() {
  if (!WIN) {
    const d = path.join(os.homedir(), 'Library', 'Application Support', 'Claude');
    return fs.existsSync(d) ? path.join(d, 'claude_desktop_config.json') : null;
  }
  const packages = path.join(process.env.LOCALAPPDATA || '', 'Packages');
  try {
    for (const p of fs.readdirSync(packages)) { // the packaged app keeps its settings in its own folder
      const d = path.join(packages, p, 'LocalCache', 'Roaming', 'Claude');
      if (p.startsWith('Claude_') && fs.existsSync(d)) return path.join(d, 'claude_desktop_config.json');
    }
  } catch { /* no packages */ }
  const d = path.join(process.env.APPDATA || '', 'Claude');
  return process.env.APPDATA && fs.existsSync(d) ? path.join(d, 'claude_desktop_config.json') : null;
}

// Where an app keeps its own settings: %APPDATA% on Windows, Application Support on a Mac.
const appData = (...p) => (WIN ? path.join(process.env.APPDATA || '', ...p) : path.join(os.homedir(), 'Library', 'Application Support', ...p));
const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };
function gooseConfig() {
  const d = WIN ? path.join(process.env.APPDATA || '', 'Block', 'goose', 'config') : path.join(os.homedir(), '.config', 'goose');
  return exists(d) || onPath('goose') ? path.join(d, 'config.yaml') : null;
}

/** Agents found on this computer: { id, name, how } */
export function found() {
  const out = [];
  const hermes = onPath('hermes');
  if (hermes) out.push({ id: 'hermes', name: 'Hermes Agent', how: 'hermes', exe: hermes });
  const cd = claudeDesktop();
  if (cd) out.push({ id: 'claude-desktop', name: 'Claude Desktop', how: 'json', file: cd });
  const cc = onPath('claude');
  if (cc) out.push({ id: 'claude-code', name: 'Claude Code', how: 'cli', exe: cc, add: ['mcp', 'add', '--scope', 'user'] });
  const cursor = path.join(os.homedir(), '.cursor');
  if (fs.existsSync(cursor)) out.push({ id: 'cursor', name: 'Cursor', how: 'json', file: path.join(cursor, 'mcp.json') });
  const codex = onPath('codex');
  if (codex) out.push({ id: 'codex', name: 'Codex', how: 'cli', exe: codex, add: ['mcp', 'add'] });
  const gemini = path.join(os.homedir(), '.gemini');
  if (exists(gemini) || onPath('gemini')) out.push({ id: 'gemini', name: 'Gemini CLI', how: 'json', file: path.join(gemini, 'settings.json') });
  const vscode = appData('Code', 'User');
  if (exists(vscode)) out.push({ id: 'vscode', name: 'VS Code', how: 'json', file: path.join(vscode, 'mcp.json'), key: 'servers', type: 'stdio' });
  const windsurf = path.join(os.homedir(), '.codeium', 'windsurf');
  if (exists(windsurf)) out.push({ id: 'windsurf', name: 'Windsurf', how: 'json', file: path.join(windsurf, 'mcp_config.json') });
  const lmstudio = path.join(os.homedir(), '.lmstudio');
  if (exists(lmstudio)) out.push({ id: 'lmstudio', name: 'LM Studio', how: 'json', file: path.join(lmstudio, 'mcp.json') });
  const goose = gooseConfig();
  if (goose) out.push({ id: 'goose', name: 'Goose', how: 'yaml', file: goose });
  return out;
}

function readSettings(file) {
  if (!fs.existsSync(file)) return { text: null, json: {} };
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return { text, json: {} };
  let json;
  try { json = JSON.parse(text.replace(/^﻿/, '')); } catch { /* reported below */ }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('its settings file has comments or errors, so it was left alone. Add the server by hand');
  return { text, json };
}
/** Writes the whole file at once, after a backup of what was there. */
function replaceFile(file, before, after) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (before !== null) fs.writeFileSync(`${file}.sharedtabs-backup`, before);
  fs.writeFileSync(`${file}.sharedtabs-new`, after);
  fs.renameSync(`${file}.sharedtabs-new`, file); // never half a settings file
}

/**
 * Adds our entry, keeps everything else, and leaves a backup beside the file. Most apps list servers under
 * "mcpServers"; VS Code uses "servers" and wants a type.
 */
export function addToSettings(file, server, { key = 'mcpServers', type } = {}) {
  const { text, json } = readSettings(file);
  json[key] ??= {};
  if (typeof json[key] !== 'object' || json[key] === null || Array.isArray(json[key])) throw new Error('its settings have an unexpected shape, so they were left alone. Add the server by hand');
  json[key][SERVER] = { ...(type ? { type } : {}), command: server.command, args: server.args };
  replaceFile(file, text, JSON.stringify(json, null, 2) + '\n');
}

/**
 * Goose keeps YAML. Only the simple shapes Goose writes itself are changed: no file, no extensions section,
 * or an "extensions:" block with entries indented under it. Anything else is left for the user.
 */
export function addToGoose(file, server) {
  const text = exists(file) ? fs.readFileSync(file, 'utf8') : null;
  const q = JSON.stringify; // a JSON string is a valid YAML string
  const entry = (pad) => [`${SERVER}:`, '  enabled: true', '  type: stdio', `  name: ${SERVER}`, '  display_name: SharedTabs',
    `  cmd: ${q(server.command)}`, `  args: [${server.args.map(q).join(', ')}]`, '  envs: {}', '  timeout: 300'].map((l) => pad + l).join('\n');
  const lines = (text ?? '').replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((l) => /^extensions:/.test(l));
  if (at < 0) {
    const base = (text ?? '').replace(/\s*$/, '');
    replaceFile(file, text, `${base ? `${base}\n` : ''}extensions:\n${entry('  ')}\n`);
    return;
  }
  if (!/^extensions:\s*(#.*)?$/.test(lines[at])) throw new Error('its settings have an unexpected shape, so they were left alone. Add the extension in goose configure');
  const block = [];
  for (let i = at + 1; i < lines.length && (/^\s/.test(lines[i]) || !lines[i].trim()); i++) block.push(lines[i]);
  if (block.some((l) => l.trim() === `${SERVER}:`)) return; // already there
  const pad = block.find((l) => l.trim())?.match(/^\s+/)?.[0] ?? '  ';
  if (/\t/.test(pad)) throw new Error('its settings have an unexpected shape, so they were left alone. Add the extension in goose configure');
  lines.splice(at + 1, 0, entry(pad));
  replaceFile(file, text, lines.join('\n').replace(/\n*$/, '\n'));
}

/** { id, status: connected | manual | failed, message, command? } */
export function connect(id, server, { interactive = false } = {}) {
  const a = found().find((x) => x.id === id);
  if (!a) return { id, status: 'failed', message: `${id} was not found on this computer.` };
  try {
    if (a.how === 'yaml') {
      addToGoose(a.file, server);
      return { id, status: 'connected', message: `${a.name}: connected. Start a new session.` };
    }
    if (a.how === 'json') {
      addToSettings(a.file, server, { key: a.key, type: a.type });
      return { id, status: 'connected', message: `${a.name}: connected. Quit and reopen it.` };
    }
    if (a.how === 'hermes') {
      const args = ['mcp', 'add', SERVER, '--command', server.command, '--args', ...server.args];
      if (!interactive) return { id, status: 'manual', message: 'Hermes asks which tools to turn on, so run this command and answer it, then use /reload-mcp or restart the gateway.', command: ['hermes', ...args] };
      const r = spawnSync(a.exe, args, { stdio: 'inherit' });
      return r.status === 0 ? { id, status: 'connected', message: 'Hermes Agent: connected. Use /reload-mcp or restart the gateway.' } : { id, status: 'failed', message: 'Hermes did not add the server.' };
    }
    const args = [...a.add, SERVER, '--', server.command, ...server.args];
    const cmd = a.exe.toLowerCase().endsWith('.cmd');
    const r = spawnSync(cmd ? 'cmd.exe' : a.exe, cmd ? ['/d', '/c', a.exe, ...args] : args, { encoding: 'utf8', windowsHide: true });
    const said = `${r.stdout || ''}${r.stderr || ''}`.trim();
    if (r.status === 0) return { id, status: 'connected', message: `${a.name}: connected. Start a new session.` };
    if (/already exists/.test(said)) return { id, status: 'connected', message: `${a.name}: already connected.` };
    return { id, status: 'manual', message: `${a.name} did not accept the command: ${said.slice(0, 160)}`, command: [id === 'codex' ? 'codex' : 'claude', ...args] };
  } catch (e) {
    return { id, status: 'failed', message: `${a.name}: ${e.message}.` };
  }
}
