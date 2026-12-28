import { BRIDGE_URL } from './config.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const call = async (m) => {
  const r = await chrome.runtime.sendMessage(m);
  if (r?.error) throw new Error(r.error);
  return r.ok;
};
const run = async (m) => { try { $('note').textContent = ''; const r = await call(m); await render(); return r; } catch (e) { $('note').textContent = e.message; return null; } };
const PERM = { all: 'All sites allowed', specific: 'Listed sites only', session: 'All sites until Chrome closes', none: 'No sites allowed' };
const LINK = { connected: 'Connected', connecting: 'Connecting…', disconnected: 'Not connected', error: 'Not connected' };

let shown = '';
async function render() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const s = await call({ type: 'state', tabId: tab?.id });
  const a = await call({ type: 'activity' });
  $('link').replaceChildren(el('span', { className: `dot${s.link.state === 'connected' ? ' ok' : ''}` }), s.paused ? 'Stopped' : LINK[s.link.state]);
  $('perm').textContent = PERM[s.permission];
  $('old').hidden = !s.bridgeOld;
  const can = !!s.link.features?.includes('updater');
  $('oldbtn').hidden = !can;
  $('oldtext').hidden = can;
  $('oldbtn').onclick = () => run({ type: 'openUpdater' });
  $('oldlink').hidden = can || !BRIDGE_URL;
  $('oldlink').href = BRIDGE_URL;
  const t = s.tab;
  $('share').textContent = t?.shared ? 'Stop sharing this tab' : 'Share this tab';
  $('share').disabled = !s.consent || !t || (!t.usable && !t.shared);
  $('share').onclick = () => run({ type: t.shared ? 'unshare' : 'share', tabId: tab.id });
  $('control').hidden = !t?.shared;
  $('control').className = t?.held ? 'primary' : '';
  $('control').textContent = t?.held ? (t.agents.length > 1 ? 'Hand back to all agents' : 'Hand back control') : 'Take control of this tab';
  $('control').onclick = () => run({ type: t.held ? 'handBack' : 'takeControl', tabId: tab.id });
  $('agents').hidden = !t?.shared || !t.agents.length || (t.held && t.agents.length < 2);
  const who = JSON.stringify([t?.held, t?.agents]);
  if ($('agents').dataset.shown !== who) { // redrawn only on a change, so a button is never swapped while it is pressed
    $('agents').dataset.shown = who;
    $('agents').replaceChildren(...(t?.agents || []).map((a) => {
      const row = Object.assign(document.createElement('li'), { className: 'row small' });
      const btn = Object.assign(document.createElement('button'), { className: 'small', textContent: t.held ? 'Resume only this' : 'Resume', onclick: () => run({ type: 'resumeAgent', tabId: tab.id, name: a.name }) });
      btn.setAttribute('aria-label', `${btn.textContent}: ${a.name}`);
      row.append(Object.assign(document.createElement('span'), { textContent: t.held ? a.name : `${a.name} is paused`, title: a.name }), btn);
      return row;
    }));
  }
  $('stop').textContent = s.paused ? 'Resume' : 'Stop';
  $('stop').onclick = () => run({ type: s.paused ? 'resume' : 'stop' });

  const rec = t && a.recordings[tab.id];
  $('rec').textContent = rec?.on ? 'Stop recording' : 'Record this tab';
  $('rec').disabled = !t?.shared && !rec?.on;
  $('rec').onclick = () => run({ type: rec?.on ? 'recordStop' : 'recordStart', tabId: tab.id });
  $('save').disabled = !rec?.frames;
  $('save').onclick = async () => { const r = await run({ type: 'recordSave', tabId: tab.id }); if (r) $('note').textContent = `Saved ${r.path}`; };
  $('rec-state').textContent = rec ? `${rec.on ? 'Recording' : 'Recorded'}: ${rec.frames} steps` : 'Not recording';

  const key = JSON.stringify([s.tabs, a.log]);
  if (key === shown) return;
  shown = key;
  $('tabs').replaceChildren(...(s.tabs.length ? s.tabs.map((x) => el('li', { textContent: x.title || 'Untitled', title: x.title || '' })) : [el('li', { className: 'muted', textContent: 'None' })]));
  $('log').replaceChildren(...(a.log.length ? a.log.map((x) => el('li', { className: x.ok ? '' : 'bad' },
    el('span', { className: 'what', textContent: x.tool.replaceAll('_', ' ') }),
    el('span', { className: 'small muted', textContent: ` ${x.host || ''}` }),
    el('br'),
    el('span', { className: 'small muted', textContent: `${new Date(x.t).toLocaleTimeString()} · ` }),
    el('span', { className: 'agent small', textContent: x.client || 'unnamed agent', style: `--agent:${/^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#4f7cff'}` }),
    el('span', { className: 'small muted', textContent: x.error ? ` · ${x.error}` : '' }))) : [el('li', { className: 'muted', textContent: 'Nothing yet' })]));
}
await render();
setInterval(() => render().catch(() => {}), 1500);
