// Report a problem: builds a report the user reads, then posts on GitHub or sends from their own email.
// Nothing is sent from here. The report holds versions, connection state and setting choices only.
import { REPORT_EMAIL, REPORT_REPO } from './config.js';
import { bridgeText } from './bridge.js';

const $ = (id) => document.getElementById(id);
const call = async (m) => {
  const r = await chrome.runtime.sendMessage(m);
  if (r?.error) throw new Error(r.error);
  return r.ok;
};

// Longer links get cut off by GitHub or by mail apps, so past these the report goes on the clipboard instead.
const MAX_GITHUB_URL = 7000;
const MAX_MAILTO = 1800;
const PERM = { all: 'Allow all', specific: 'Allow specific', session: 'Allow until Chrome closes', none: 'Not allowed' };

let state = null;

function details() {
  const s = state;
  const chrome_ = navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] || 'unknown';
  return [
    bridgeText(s, { folder: $('folder').checked }),
    '',
    'SharedTabs extension',
    `Version: ${s.version}`,
    `Chrome: ${chrome_}`,
    `Setup finished: ${s.consent ? 'yes' : 'no'}`,
    `Agents stopped: ${s.paused ? 'yes' : 'no'}`,
    `Site permission: ${PERM[s.permission] || s.permission}`,
    `File uploads: ${s.uploads}`,
    `JavaScript for agents: ${s.allowEvaluate ? 'on' : 'off'}`,
    `Shared tabs: ${s.tabs.length}`,
  ].join('\n');
}

const summary = () => $('title').value.trim();
const happened = () => $('happened').value.trim();

function report() {
  const expected = $('expected').value.trim();
  return [
    '### What happened', happened() || '(not filled in)', '',
    ...(expected ? ['### What I expected', expected, ''] : []),
    '### Details', '```', details(), '```',
  ].join('\n');
}

function render() {
  $('preview').textContent = report();
  const ready = !!happened();
  $('github').disabled = !ready;
  $('email').disabled = !ready;
  if (!ready) $('note').textContent = 'Describe the problem first.';
  else if ($('note').textContent === 'Describe the problem first.') $('note').textContent = '';
}

async function copy() {
  try { await navigator.clipboard.writeText(report()); return true; } catch { return false; }
}

$('github').onclick = async () => {
  const base = `https://github.com/${REPORT_REPO}/issues/new`;
  const title = summary() || 'Problem report';
  let url = `${base}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(report())}`;
  if (url.length > MAX_GITHUB_URL) {
    const copied = await copy();
    url = `${base}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(copied ? 'Paste the report from your clipboard here.' : '')}`;
    $('note').textContent = copied ? 'The report is long, so it is on your clipboard. Paste it into the issue.' : 'The report is long. Use Copy report, then paste it into the issue.';
  } else $('note').textContent = 'Opened GitHub. Check the issue, then choose Submit.';
  window.open(url, '_blank', 'noopener');
};

$('email').onclick = async () => {
  const subject = `SharedTabs: ${summary() || 'problem report'}`;
  let url = `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(report())}`;
  if (url.length > MAX_MAILTO) {
    const copied = await copy();
    url = `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(copied ? 'Paste the report from your clipboard here.\n' : '')}`;
    $('note').textContent = copied ? 'The report is long, so it is on your clipboard. Paste it into the email.' : 'The report is long. Use Copy report, then paste it into the email.';
  } else $('note').textContent = 'Opened your email app. Check the email, then send it.';
  location.href = url;
};

$('copy').onclick = async () => {
  $('note').textContent = (await copy()) ? 'Copied.' : 'Could not copy. Select the report and copy it.';
};

$('email').hidden = !REPORT_EMAIL;
for (const id of ['title', 'happened', 'expected', 'folder']) $(id).addEventListener('input', render);
state = await call({ type: 'state' });
render();
