// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
// Builds dist/site/sharedtabs: plain files to put in the website's public folder, served at /sharedtabs/.
// File names carry a hash of their contents, because the website caches CSS for a year.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { bundleFiles } from './bundle.mjs';
import { EXTENSION_IDS } from '../host/shared.mjs';
import { ROOT } from './register.mjs';
import { verifyRelease } from './updater.mjs';

const SRC = path.join(ROOT, 'site');
const OUT = path.join(ROOT, 'dist', 'site', 'sharedtabs');
const BASE = '/sharedtabs/';
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'store', 'config.json'), 'utf8'));
const release = path.join(ROOT, 'dist', 'release');
const manifest = JSON.parse(fs.readFileSync(path.join(release, 'release.json'), 'utf8'));
if (manifest.version !== version || !manifest.file.endsWith('.zip')) throw new Error('Run npm run release first, so the download is this version.');
const zip = fs.readFileSync(path.join(release, manifest.file));
if (crypto.createHash('sha256').update(zip).digest('hex') !== manifest.sha256) throw new Error('The download does not match its description.');

fs.rmSync(path.join(ROOT, 'dist', 'site'), { recursive: true, force: true });
const put = (name, data) => { const f = path.join(OUT, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const hashed = new Map();
// GSAP (its licence notice stays in it) is a classic script, because it can't run as a module. Nothing is loaded from other sites.
const join = (...names) => Buffer.from(names.map((f) => fs.readFileSync(path.join(SRC, f), 'utf8').trim()).join('\n;\n') + '\n');
const joined = { 'gsap.js': join('vendor/gsap.min.js', 'vendor/ScrollTrigger.min.js'), 'site.js': join('site.js', 'motion.js') };
for (const f of ['site.css', 'gsap.js', 'site.js', ...fs.readdirSync(path.join(SRC, 'img')).map((x) => `img/${x}`)]) {
  const data = joined[f] || fs.readFileSync(path.join(SRC, f));
  const name = f.replace(/\.(\w+)$/, `.${crypto.createHash('sha256').update(data).digest('hex').slice(0, 10)}.$1`);
  hashed.set(f, BASE + name);
  put(name, data);
}
// The address people give their AI never changes; the number in the link keeps old copies from being reused.
put('sharedtabs-bridge.zip', zip);
// Installed bridges look for updates here when updateUrl points into this site. The folder is laid out like
// GitHub's releases: releases/latest/download/release.json(.sig) and releases/download/v1.2.3/<zip>.
let signed = false;
const updatePath = config.updateUrl?.startsWith(`https://ahsan.live${BASE}`) ? config.updateUrl.slice(`https://ahsan.live${BASE}`.length).replace(/\/+$/, '') : '';
const sigFile = path.join(release, 'release.json.sig');
if (updatePath && fs.existsSync(sigFile)) {
  const bytes = fs.readFileSync(path.join(release, 'release.json'));
  const sig = fs.readFileSync(sigFile, 'utf8');
  verifyRelease(bytes, sig, fs.readFileSync(path.join(ROOT, 'store', 'update-key.pub'), 'utf8').trim()); // never publish what bridges would refuse
  put(`${updatePath}/latest/download/release.json`, bytes);
  put(`${updatePath}/latest/download/release.json.sig`, sig);
  put(`${updatePath}/download/v${version}/${manifest.file}`, zip);
  signed = true;
}
// The one-line installers check the same signature, so they are published only with a signed release.
const ASCII = /^[\x09\x0a\x20-\x7e]*$/;
if (signed) {
  const verify = fs.readFileSync(path.join(ROOT, 'bridge', 'verify-download.mjs'), 'utf8').replace(/\r\n/g, '\n').trim();
  const fill = { UPDATE_URL: config.updateUrl.replace(/\/+$/, ''), PUBLIC_KEY: fs.readFileSync(path.join(ROOT, 'store', 'update-key.pub'), 'utf8').trim(), VERIFY: verify };
  if (!/^https:\/\/[\w./-]+$/.test(fill.UPDATE_URL) || !/^[A-Za-z0-9+/=]+$/.test(fill.PUBLIC_KEY)) throw new Error('The update address or key can not go in the installers.');
  // It sits inside a bash here-document and a PowerShell here-string, which end at these lines.
  if (/^(VERIFY|'@)/m.test(verify) || !ASCII.test(verify)) throw new Error('verify-download.mjs can not go in the installers.');
  for (const f of ['install.sh', 'install.ps1']) {
    const text = fs.readFileSync(path.join(ROOT, 'bridge', f), 'utf8').replace(/\r\n/g, '\n').replace(/\{\{(\w+)\}\}/g, (m, k) => {
      if (!(k in fill)) throw new Error(`Unknown placeholder ${m} in ${f}`);
      return fill[k];
    });
    // PowerShell 5.1 reads a download with no charset as Latin-1, so both stay plain ASCII.
    if (!ASCII.test(text)) throw new Error(`${f} must be plain ASCII.`);
    put(f, f.endsWith('.ps1') ? text.replace(/\n/g, '\r\n') : text);
  }
}
// Their names stay the same, so caches must check for a newer one: an old copy would not match the SHA-256 on the page,
// and an old release.json would hide the update.
put('.htaccess', `<IfModule mod_headers.c>
  <Files "sharedtabs-bridge.zip">
    Header set Cache-Control "no-cache"
  </Files>
  <FilesMatch "^release\\.json(\\.sig)?$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
  <FilesMatch "^install\\.(sh|ps1)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
<IfModule mod_mime.c>
  <FilesMatch "^install\\.(sh|ps1)$">
    ForceType "text/plain; charset=utf-8"
  </FilesMatch>
</IfModule>
`);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const head = (title, description, url, motion) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0a0a0a">
<link rel="canonical" href="https://ahsan.live${url}">
<link rel="icon" type="image/png" href="${hashed.get('img/icon.png')}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="https://ahsan.live${url}">
<meta property="og:image" content="https://ahsan.live${hashed.get('img/og.jpg')}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="${hashed.get('site.css')}">
${motion ? '<script>document.documentElement.classList.add("js");try{if(/^(on|off)$/.test(localStorage.motion))document.documentElement.dataset.motion=localStorage.motion}catch{}</script>\n' : ''}</head>`;
const footer = `  <footer><div class="wrap">
    <p>SharedTabs is an independent project. It is not made or endorsed by Google or by the makers of any AI agent. Chrome is a trademark of Google LLC.</p>
    <nav aria-label="Footer"><a href="${BASE}">SharedTabs</a><a href="${BASE}privacy/">Privacy</a><a href="mailto:hello@ahsan.live">hello@ahsan.live</a><a href="https://github.com/innoce9t/sharedtabs">Source code</a><a href="/coffee">Buy me a coffee</a><a href="https://ahsan.live/">Built by Ahsan Nawazish</a></nav>
  </div></footer>`;

const id = /^[a-p]{32}$/.test(config.storeId || '') ? config.storeId : '';
// The link works only once Google has published the item.
const live = !!id && config.storeLive === true;
const store = `https://chromewebstore.google.com/detail/${id}`;
// A simple Chrome mark for the store button: three sectors around a blue centre, on a white disc so it stays clear when the button fills with colour.
const CHROME_LOGO = `<svg class="chrome-logo" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="#fff"/><path d="M24 24 6.68 14A20 20 0 0 1 41.32 14Z" fill="#EA4335"/><path d="M24 24 41.32 14A20 20 0 0 1 24 44Z" fill="#FBBC04"/><path d="M24 24 24 44A20 20 0 0 1 6.68 14Z" fill="#34A853"/><circle cx="24" cy="24" r="9.5" fill="#fff"/><circle cx="24" cy="24" r="7.5" fill="#4285F4"/></svg>`;
const values = {
  HEAD: head('SharedTabs: AI agents, only in the tabs you share', 'A Chrome extension that lets an AI agent on your computer work only in the tabs you share, on sites you allow. Works with local MCP agents. Windows and Mac, free.', BASE, true),
  FOOTER: footer,
  STORE_BUTTON: live ? `<a class="btn chrome" href="${store}">${CHROME_LOGO}<span>Add to Chrome</span></a>` : '<span class="soon">Coming to the Chrome Web Store</span>',
  STORE_STEP: live ? `From the <a href="${store}">Chrome Web Store</a>.` : 'Coming to the Chrome Web Store.',
  ZIP: `${BASE}sharedtabs-bridge.zip?v=${version}`,
  VERSION: version,
  SIZE: `${Math.round(zip.length / 1024)} KB`,
  SHA: manifest.sha256,
};
put('index.html', fs.readFileSync(path.join(SRC, 'index.html'), 'utf8').replace(/\{\{([\w./-]+)\}\}/g, (m, k) => {
  const v = values[k] ?? hashed.get(k);
  if (v === undefined) throw new Error(`Unknown placeholder ${m}`);
  return v;
}));

// The privacy policy, from the same text as the store listing. Understands only what that file uses.
const md = fs.readFileSync(path.join(ROOT, 'store', 'privacy-policy.md'), 'utf8');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\(((?:https:\/\/|mailto:)[^)\s]+)\)/g, '<a href="$2">$1</a>');
const draft = md.includes('[DATE]');
const body = md.replace('Effective: [DATE]', '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => {
  if (b.startsWith('# ')) return `<h1><span class="shimmer">${inline(b.slice(2))}</span></h1>${draft ? '\n<p class="draft">Draft. Not in effect yet.</p>' : ''}`;
  if (b.startsWith('## ')) return `<h2>${inline(b.slice(3))}</h2>`;
  if (b.startsWith('- ')) return `<ul>\n${b.split('\n').map((l) => `<li>${inline(l.replace(/^- /, ''))}</li>`).join('\n')}\n</ul>`;
  return `<p>${inline(b.replace(/\n/g, ' '))}</p>`;
}).join('\n');
put('privacy/index.html', `${head('SharedTabs privacy policy', 'What SharedTabs handles, where it goes, and your choices.', `${BASE}privacy/`)}
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="nav"><div class="wrap">
    <a class="brand" href="${BASE}"><img src="${hashed.get('img/icon.png')}" alt="" width="34" height="34"><span>Shared<i>Tabs</i></span></a>
    <nav aria-label="Main"><a href="${BASE}#how">How it works</a><a href="${BASE}#setup">Set up</a></nav>
  </div></header>
  <main id="main" class="doc">
${body}
  </main>
${footer}
</body>
</html>
`);

console.log(`dist/site/sharedtabs\nBridge ${version}, SHA-256 ${manifest.sha256}`);
const missing = [];
if (!live) missing.push(`${id ? 'storeLive' : 'storeId and storeLive'} in store/config.json, once published (the Add to Chrome button says "Coming to the Chrome Web Store")`);
if (!id || !EXTENSION_IDS.includes(id)) missing.push('the store ID in extension-id.txt, so the store version can connect; then npm run release again');
if (draft) missing.push('the date in store/privacy-policy.md (the page says it is a draft)');
const u = JSON.parse(bundleFiles({ version, repo: config.repo, updateUrl: config.updateUrl, publicKey: fs.existsSync(path.join(ROOT, 'store', 'update-key.pub')) ? 'x' : '' }).get('update.json'));
if (!(u.repo || u.updateUrl) || !u.publicKey) missing.push('an updateUrl and signing key, so the download can update itself');
if (updatePath && !signed) missing.push('a signature (npm run release:sign, then npm run build:site again), so installed bridges can update to this version');
if (missing.length) console.log(`Before going live, still missing:\n${missing.map((m) => `  - ${m}`).join('\n')}`);
