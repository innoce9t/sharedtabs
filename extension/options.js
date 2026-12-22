import { copyBridge, renderBridge } from './bridge.js';

const $ = (id) => document.getElementById(id);
const call = async (m) => {
  const r = await chrome.runtime.sendMessage(m);
  if (r?.error) throw new Error(r.error);
  return r.ok;
};
const lines = (id) => $(id).value.split('\n').map((l) => l.trim()).filter(Boolean);
let dirty = false;

async function load() {
  const s = await call({ type: 'state' });
  for (const r of document.querySelectorAll('input[name=mode]')) r.checked = r.value === s.permission;
  $('specific').hidden = s.permission === 'none';
  $('alloweddesc').textContent = s.permission === 'specific'
    ? 'One per line. example.com includes subdomains. The blocked list still wins.'
    : 'Only needed for addresses on this computer or your local network, such as localhost or 192.168.1.1, which the setting above leaves out. One per line.';
  $('warn').hidden = !['all', 'session'].includes(s.permission);
  for (const r of document.querySelectorAll('input[name=uploads]')) r.checked = r.value === s.uploads;
  $('uploadFolders').hidden = s.uploads !== 'folders';
  $('indicator').checked = s.indicator;
  if ($('evaluate')) $('evaluate').checked = s.allowEvaluate;
  bridge(s);
  if (dirty) return;
  $('folders').value = s.folders.join('\n');
  $('allowed').value = s.allowed.join('\n');
  $('blocked').value = s.blocked.join('\n');
}

// The choices apply at once. Lists wait for Save, so a half-typed entry never takes effect.
$('modes').onchange = async (e) => { await call({ type: 'setPermission', mode: e.target.value }); await load(); };
$('uploads').onchange = async (e) => { await call({ type: 'setUploads', mode: e.target.value }); await load(); };
$('indicator').onchange = (e) => call({ type: 'setIndicator', on: e.target.checked });
$('evaluate')?.addEventListener('change', (e) => call({ type: 'setEvaluate', on: e.target.checked }));
for (const id of ['allowed', 'blocked', 'folders']) $(id).addEventListener('input', () => { dirty = true; $('done').textContent = 'Not saved yet.'; });
$('save').onclick = async () => {
  await call({ type: 'saveSettings', allowed: lines('allowed'), blocked: lines('blocked'), folders: lines('folders').map((f) => f.replace(/^"|"$/g, '')) });
  dirty = false;
  $('done').textContent = 'Saved.';
};
$('reset').onclick = async () => {
  await call({ type: 'resetBlocked' });
  $('blocked').value = (await call({ type: 'state' })).blocked.join('\n');
  $('done').textContent = 'Default blocked sites restored.';
};
function bridge(s) {
  renderBridge($('bridgeinfo'), s);
  $('bridgecopy').onclick = () => copyBridge($('bridgecopy'), s);
  const l = s.link;
  $('bridgehint').hidden = l.state === 'connected' && !!l.folder;
  const setup = 'Run the SharedTabs setup, then turn this extension off and on in chrome://extensions.';
  $('bridgehint').textContent = l.state !== 'connected'
    ? (/not found|forbidden/i.test(l.detail) ? `Chrome can't find the bridge app on this computer. ${setup}` : l.detail || `Chrome has not started the bridge. ${setup}`)
    : 'This bridge is older than this card and does not report its folder or start time. Update it to see them.';
}
// The bridge can connect, restart or gain agents while this page is open.
setInterval(async () => { if (!document.hidden) bridge(await call({ type: 'state' })); }, 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
load();
