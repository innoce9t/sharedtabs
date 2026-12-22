// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
// Draws the store images from store/screenshots.html, or the video from store/video.html.
//   node scripts/build-images.mjs            the icons, the five store images and the promo image
//   node scripts/build-images.mjs site       the website's icon and link preview, in site/img
//   node scripts/build-images.mjs video      dist/sharedtabs-video.mp4 (Chrome does the encoding)
//   node scripts/build-images.mjs video 3,9  only those seconds, as PNGs in dist/, to check the look
// Chrome is found in the usual place, or set CHROME.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeMp4 } from './mp4.mjs';
import { ROOT } from './register.mjs';

const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const [what, only] = process.argv.slice(2);
const FPS = 30;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sharedtabs-images-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--allow-file-access-from-files', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });

// Runs in the page: turns screenshots into H.264 with Chrome's encoder.
function startEncoder(fps) {
  const b64 = (bytes) => { let t = ''; for (let i = 0; i < bytes.length; i += 32768) t += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(t); };
  const out = { frames: [], avcC: '' };
  let failed = null;
  // BT.709 by hand, because Chrome's own conversion shifts the colours. The fixed noise hides bands in soft gradients.
  const W = 1920;
  const H = 1080;
  const ctx = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
  const noise = Float32Array.from({ length: W * H }, () => Math.random() + Math.random() - 0.5);
  const yuv = new Uint8Array(W * H * 1.5);
  const toYuv = (bitmap) => {
    ctx.drawImage(bitmap, 0, 0);
    const d = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0, j = 0; i < W * H; i++, j += 4) yuv[i] = 16 + 0.18259 * d[j] + 0.61423 * d[j + 1] + 0.06201 * d[j + 2] + noise[i];
    let u = W * H;
    let v = u * 1.25;
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        const k = (y * W + x) * 4;
        const l = k + W * 4;
        const r = (d[k] + d[k + 4] + d[l] + d[l + 4]) / 4;
        const g = (d[k + 1] + d[k + 5] + d[l + 1] + d[l + 5]) / 4;
        const c = (d[k + 2] + d[k + 6] + d[l + 2] + d[l + 6]) / 4;
        const n = noise[y * W + x];
        yuv[u++] = 128 - 0.10064 * r - 0.33857 * g + 0.43922 * c + n;
        yuv[v++] = 128 + 0.43922 * r - 0.39894 * g - 0.04027 * c + n;
      }
    }
    return yuv;
  };
  const enc = new VideoEncoder({
    error: (e) => { failed = e; },
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description && !out.avcC) { out.avcC = b64(new Uint8Array(meta.decoderConfig.description)); }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      out.frames.push({ key: chunk.type === 'key', data: b64(data) });
    },
  });
  enc.configure({ codec: 'avc1.640028', width: 1920, height: 1080, framerate: fps, bitrate: 20e6, latencyMode: 'quality', avc: { format: 'avc' } });
  window.encodeFrame = async (jpeg, i) => {
    if (failed) throw failed;
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob());
    const frame = new VideoFrame(toYuv(bitmap), { format: 'I420', codedWidth: W, codedHeight: H, timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
    enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    bitmap.close();
    while (enc.encodeQueueSize > 4) await new Promise((ok) => setTimeout(ok, 5));
  };
  window.finishVideo = async () => { await enc.flush(); if (failed) throw failed; return out; };
}

async function open(w, h) {
  const ws = await new Promise((ok, no) => {
    let s = '';
    chrome.on('error', no);
    chrome.stderr.on('data', (d) => { s += d; const m = /ws:\/\/[^/]+/.exec(s); if (m) ok(m[0].replace('ws:', 'http:')); });
    setTimeout(() => no(new Error('Chrome did not start')), 20000).unref();
  });
  const page = (await (await fetch(`${ws}/json/list`)).json()).find((t) => t.type === 'page');
  const sock = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { sock.onopen = ok; sock.onerror = no; });
  let id = 0;
  const waiting = new Map();
  let loaded = () => {};
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Page.loadEventFired') loaded();
    const w2 = waiting.get(m.id);
    if (w2) { waiting.delete(m.id); if (m.error) w2.no(new Error(m.error.message)); else w2.ok(m.result); }
  };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, { ok, no }); sock.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    run,
    send,
    go: async (url) => { const done = new Promise((ok) => { loaded = ok; }); await send('Page.navigate', { url }); await done; await run('document.fonts.ready.then(() => true)'); },
    shot: async (opts) => Buffer.from((await send('Page.captureScreenshot', opts)).data, 'base64'),
  };
}

try {
  const file = (name) => pathToFileURL(path.join(ROOT, 'store', name)).href;
  if (what === 'video') {
    const p = await open(1920, 1080);
    await p.go(file('video.html'));
    const length = await p.run('window.film.duration()');
    const at = (t) => p.run(`window.film.seek(${t}, false); new Promise((ok) => requestAnimationFrame(() => ok(true)))`);
    fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
    if (only) {
      for (const t of only.split(',')) { await at(Number(t)); fs.writeFileSync(path.join(ROOT, 'dist', `video-${t}.png`), await p.shot({ format: 'png' })); }
      console.log(`${length.toFixed(1)} s long`);
    } else {
      const out = path.join(ROOT, 'dist', 'sharedtabs-video.mp4');
      await p.run(`(${startEncoder})(${FPS})`);
      const frames = Math.round(length * FPS);
      for (let i = 0; i < frames; i++) {
        await at(i / FPS);
        const jpeg = (await p.shot({ format: 'jpeg', quality: 97 })).toString('base64');
        await p.run(`window.encodeFrame("${jpeg}", ${i})`);
      }
      const v = await p.run('window.finishVideo()');
      fs.writeFileSync(out, makeMp4({ frames: v.frames.map((f) => ({ key: f.key, data: Buffer.from(f.data, 'base64') })), avcC: Buffer.from(v.avcC, 'base64'), width: 1920, height: 1080, fps: FPS }));
      console.log(`${out}\n${frames} frames, ${length.toFixed(1)} s`);
    }
  } else if (what === 'site') {
    const p = await open(1200, 630);
    await p.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const svg = fs.readFileSync(path.join(ROOT, 'store', 'icon.svg'), 'utf8').replace('<svg ', '<svg width="256" height="256" style="position:absolute;left:0;top:0" ');
    await p.go(`data:text/html,${encodeURIComponent(svg)}`);
    fs.writeFileSync(path.join(ROOT, 'site', 'img', 'icon.png'), await p.shot({ format: 'png', clip: { x: 0, y: 0, width: 256, height: 256, scale: 1 } }));
    await p.send('Emulation.setDefaultBackgroundColorOverride');
    await p.go(`${file('screenshots.html')}?n=og`);
    fs.writeFileSync(path.join(ROOT, 'site', 'img', 'og.jpg'), await p.shot({ format: 'jpeg', quality: 90 }));
    console.log('site/img/icon.png and site/img/og.jpg');
  } else {
    const p = await open(1280, 800);
    const images = path.join(ROOT, 'store', 'images');
    const clip = (width, height) => ({ format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
    await p.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    for (const size of [16, 48, 128]) {
      const svg = fs.readFileSync(path.join(ROOT, 'store', size === 16 ? 'icon-16.svg' : 'icon.svg'), 'utf8').replace('<svg ', `<svg width="${size}" height="${size}" style="position:absolute;left:0;top:0" `);
      await p.go(`data:text/html,${encodeURIComponent(svg)}`);
      fs.writeFileSync(path.join(ROOT, 'extension', 'icons', `${size}.png`), await p.shot(clip(size, size)));
    }
    fs.copyFileSync(path.join(ROOT, 'extension', 'icons', '128.png'), path.join(images, 'icon-128.png'));
    await p.send('Emulation.setDefaultBackgroundColorOverride');
    for (let n = 1; n <= 5; n++) {
      await p.go(`${file('screenshots.html')}?n=${n}`);
      fs.writeFileSync(path.join(images, `screenshot-${n}.png`), await p.shot({ format: 'png' }));
    }
    await p.go(`${file('screenshots.html')}?n=promo`);
    fs.writeFileSync(path.join(images, 'promo-440x280.png'), await p.shot(clip(440, 280)));
    await p.go(`${file('screenshots.html')}?n=thumb`);
    fs.writeFileSync(path.join(images, 'youtube-1280x720.png'), await p.shot(clip(1280, 720)));
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 560, deviceScaleFactor: 1, mobile: false });
    await p.go(`${file('screenshots.html')}?n=marquee`);
    fs.writeFileSync(path.join(images, 'marquee-1400x560.png'), await p.shot({ format: 'png' }));
    console.log('Icons in extension/icons, images in store/images');
  }
} finally {
  const gone = new Promise((ok) => chrome.once('exit', ok));
  chrome.kill();
  await gone;
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Chrome still holds it; it is only a temp folder */ }
}
