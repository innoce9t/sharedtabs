import { BRIDGE_URL } from './config.js';
import { copyBridge, renderBridge } from './bridge.js';

const $ = (id) => document.getElementById(id);
const call = async (m) => {
  const r = await chrome.runtime.sendMessage(m);
  if (r?.error) throw new Error(r.error);
  return r.ok;
};
const [active] = await chrome.tabs.query({ active: true, currentWindow: true });

const PERM = { all: 'Allow all', specific: 'Allow specific', session: 'Allow until Chrome closes', none: 'Not allowed' };
const LINK = { connected: 'Connected', connecting: 'Connecting…', disconnected: 'Not connected', error: 'Not connected' };

async function render() {
  const s = await call({ type: 'state', tabId: active?.id });
  $('link').replaceChildren(Object.assign(document.createElement('span'), { className: `dot${s.link.state === 'connected' ? ' ok' : ''}` }),
    s.paused ? 'Stopped' : LINK[s.link.state]);
  const missing = /not found|forbidden/i.test(s.link.detail);
  $('detail').hidden = !s.link.detail;
  $('detail').textContent = missing ? `The bridge app is not installed on this computer.${BRIDGE_URL ? '' : ' Run "npm run setup" in the SharedTabs folder.'}` : s.link.detail;

  $('setup').hidden = s.consent;
  $('setup').onclick = () => { chrome.tabs.create({ url: 'welcome.html' }); window.close(); };
  $('bridge').hidden = !(missing && BRIDGE_URL);
  $('bridge').href = BRIDGE_URL;
  $('old').hidden = !s.bridgeOld;
  const can = !!s.link.features?.includes('updater');
  $('oldbtn').hidden = !can;
  $('oldtext').hidden = can;
  $('oldbtn').onclick = () => run({ type: 'openUpdater' });
  $('oldlink').hidden = can || !BRIDGE_URL;
  $('oldlink').href = BRIDGE_URL;
  const on = s.link.state === 'connected';
  $('bridgesum').textContent = on ? `${s.link.bridge || 'before 0.6.0'} · ${s.link.clients ?? 0} agent${s.link.clients === 1 ? '' : 's'}` : LINK[s.link.state];
  renderBridge($('bridgeinfo'), s);
  $('bridgecopy').onclick = () => copyBridge($('bridgecopy'), s);
  const t = s.tab;
  $('share').textContent = t?.shared ? 'Stop sharing this tab' : 'Share this tab';
  $('share').className = t?.shared ? '' : 'primary';
  $('share').disabled = !s.consent || !t || (!t.usable && !t.shared);
  $('share').onclick = () => run({ type: t.shared ? 'unshare' : 'share', tabId: active.id });
  $('control').hidden = !t?.shared;
  $('control').className = t?.held ? 'primary' : '';
  $('control').textContent = t?.held ? (t.agents.length > 1 ? 'Hand back to all agents' : 'Hand back control') : 'Take control of this tab';
  $('control').onclick = () => run({ type: t.held ? 'handBack' : 'takeControl', tabId: active.id });
  $('agents').hidden = !t?.shared || !t.agents.length || (t.held && t.agents.length < 2);
  const who = JSON.stringify([t?.held, t?.agents]);
  if ($('agents').dataset.shown !== who) { // redrawn only on a change, so a button is never swapped while it is pressed
    $('agents').dataset.shown = who;
    $('agents').replaceChildren(...(t?.agents || []).map((a) => {
      const row = Object.assign(document.createElement('li'), { className: 'row small' });
      const btn = Object.assign(document.createElement('button'), { className: 'small', textContent: t.held ? 'Resume only this' : 'Resume', onclick: () => run({ type: 'resumeAgent', tabId: active.id, name: a.name }) });
      btn.setAttribute('aria-label', `${btn.textContent}: ${a.name}`);
      row.append(Object.assign(document.createElement('span'), { textContent: t.held ? a.name : `${a.name} is paused`, title: a.name }), btn);
      return row;
    }));
  }
  $('stop').textContent = s.paused ? 'Resume agents' : 'Stop agents';
  $('stop').className = s.paused ? 'primary' : 'stop';
  $('stop').onclick = () => run({ type: s.paused ? 'resume' : 'stop' });
  $('note').textContent = t?.held ? `You're in control of this tab. Agents can't use or read it until you hand it back.`
    : t && !t.usable ? t.reason
    : t && !t.allowed && t.local && s.permission !== 'specific' ? `${t.host} is on this computer or your local network. ${PERM[s.permission]} doesn't cover these; allow it by name.`
      : t && !t.allowed ? `Site permission doesn't cover ${t.host}, so agents can't use this page.`
      : 'Agents only see tabs in the SharedTabs group.';
  $('perm').textContent = PERM[s.permission];
  $('allow').hidden = !(t?.usable && !t.allowed && (s.permission === 'specific' || (t.local && s.permission !== 'none')));
  $('allow').textContent = `Allow ${t?.host}`;
  $('allow').onclick = () => run({ type: 'allowSite', host: t.host });
  $('shared').hidden = !s.tabs.length;
  $('tabs').replaceChildren(...s.tabs.map((x) => Object.assign(document.createElement('li'), { textContent: x.title || 'Untitled', title: x.title })));
}
async function run(m) {
  try { await call(m); await render(); } catch (e) { $('note').textContent = e.message; }
}
$('panel').onclick = () => { chrome.sidePanel.open({ windowId: active.windowId }); window.close(); };
await render();
setInterval(render, 1500);
