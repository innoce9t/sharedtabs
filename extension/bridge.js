// The Bridge card in the popup and settings: which bridge app Chrome started, from where, and since when.
import { older } from './policy.js';

const STATE = { connected: 'Connected', connecting: 'Connecting…', disconnected: 'Not connected', error: 'Not connected' };

function ago(at) {
  if (!at) return '';
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/** Rows of [label, value, full value for a tooltip]. Values are always text, never HTML. */
export function bridgeRows(s, { folder = true } = {}) {
  const l = s.link;
  if (!folder) return bridgeRows(s).map((r) => (r[0] === 'Folder' && l.folder ? ['Folder', 'left out'] : r));
  const on = l.state === 'connected';
  const unknown = on ? 'Not reported by this bridge' : '—';
  const version = on ? (l.bridge || 'before 0.6.0') : '—';
  const started = on && l.startedAt ? `${new Date(l.startedAt).toLocaleString()} (${ago(l.startedAt)})` : unknown;
  return [
    ['Status', STATE[l.state] || l.state],
    ['Version', on && older(l.bridge, s.wantBridge) ? `${version} (update to ${s.wantBridge} or newer)` : version],
    ['Folder', on ? (l.folder || unknown) : '—', l.folder],
    ['Agents connected', on ? String(l.clients ?? 0) : '—'],
    ['Started', started],
    ['Process ID', on && l.pid ? String(l.pid) : unknown],
    ['Node.js', on && l.node ? l.node : unknown],
    ['Extension', s.version],
  ];
}

export function bridgeText(s, options) {
  return ['SharedTabs bridge', ...bridgeRows(s, options).map(([k, v, full]) => `${k}: ${full || v}`), ...(s.link.detail ? [`Detail: ${s.link.detail}`] : [])].join('\n');
}

/** Fills a <dl>. Keeps the DOM when nothing changed, so text stays selectable while the popup refreshes. */
export function renderBridge(dl, s) {
  const rows = bridgeRows(s);
  const key = JSON.stringify(rows);
  if (dl.dataset.key === key) return;
  dl.dataset.key = key;
  dl.replaceChildren(...rows.flatMap(([k, v, full]) => [
    Object.assign(document.createElement('dt'), { textContent: k }),
    Object.assign(document.createElement('dd'), { textContent: v, title: full || v }),
  ]));
}

export async function copyBridge(button, s) {
  const was = button.textContent;
  try {
    await navigator.clipboard.writeText(bridgeText(s));
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Could not copy';
  }
  setTimeout(() => { button.textContent = was; }, 1500);
}
