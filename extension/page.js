// Injected into the isolated world of pages agents are allowed to use. The page cannot see or change it.
globalThis.__hermes ??= (() => {
  const prefix = crypto.getRandomValues(new Uint32Array(1))[0].toString(36); // new per document, so stale refs never match
  const byRef = new Map();
  const refs = new WeakMap();
  const prints = new Map(); // ref -> what the element looked like, to find it again after a redraw
  let recovered = [];
  let n = 0;

  function refFor(el) {
    let r = refs.get(el);
    if (!r) {
      r = `${prefix}_${++n}`;
      refs.set(el, r);
      byRef.set(r, new WeakRef(el));
      prints.set(r, printOf(el));
    }
    return r;
  }
  // Frameworks often replace an element with an identical new one when they redraw. Only attributes
  // that say what the element is go in, never its position, so a match means the same control.
  function printOf(el) {
    const a = (k) => el.getAttribute(k) || '';
    return [el.tagName, roleOf(el), nameOf(el) || squash((el.textContent || '').slice(0, 400)).slice(0, 200),
      el.id, a('name'), a('type'), a('data-testid'), el.tagName === 'A' ? a('href') : ''].join('\u0001');
  }
  function* everything(root) {
    for (const el of root.querySelectorAll('*')) {
      yield el;
      if (el.shadowRoot) yield* everything(el.shadowRoot);
    }
  }
  /** The one element that matches a lost ref's fingerprint, or null when there is none or more than one. */
  function refind(ref) {
    const print = prints.get(ref);
    if (!print) return null;
    const tag = print.split('\u0001')[0];
    let hit = null;
    for (const el of everything(document)) {
      if (el.tagName !== tag || printOf(el) !== print || !visible(el)) continue;
      if (hit) return null; // ambiguous: never guess between two lookalikes
      hit = el;
    }
    return hit;
  }
  function find(ref) {
    let el = byRef.get(ref)?.deref();
    if (!el?.isConnected) {
      el = refind(ref);
      if (!el) throw new Error(`Element ${ref} is no longer on the page. Call read_page or find again.`);
      refs.set(el, ref);
      byRef.set(ref, new WeakRef(el));
      recovered.push(ref);
    }
    return el;
  }

  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'SVG', 'svg']);
  const ROLES = {
    A: 'link', BUTTON: 'button', SELECT: 'combobox', TEXTAREA: 'textbox', IMG: 'image', NAV: 'navigation', MAIN: 'main',
    HEADER: 'header', FOOTER: 'footer', FORM: 'form', UL: 'list', OL: 'list', LI: 'listitem', TABLE: 'table', TR: 'row',
    TD: 'cell', TH: 'columnheader', H1: 'heading1', H2: 'heading2', H3: 'heading3', H4: 'heading4', H5: 'heading5', H6: 'heading6',
    DIALOG: 'dialog', SUMMARY: 'button', IFRAME: 'iframe', LABEL: 'label', VIDEO: 'video', AUDIO: 'audio',
  };
  const INPUT = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', image: 'button', range: 'slider' };
  const INTERACTIVE = new Set(['link', 'button', 'combobox', 'textbox', 'checkbox', 'radio', 'slider', 'switch', 'tab', 'menuitem', 'option', 'searchbox', 'spinbutton', 'menuitemcheckbox', 'menuitemradio', 'treeitem']);

  function roleOf(el) {
    const r = el.getAttribute('role');
    if (r) return r.split(' ')[0];
    if (el.tagName === 'INPUT') return INPUT[el.type] || 'textbox';
    if (el.tagName === 'A' && !el.hasAttribute('href')) return '';
    return ROLES[el.tagName] || (el.isContentEditable && !el.parentElement?.isContentEditable ? 'textbox' : '');
  }
  function isInteractive(el, role) {
    return INTERACTIVE.has(role) || el.hasAttribute('onclick') || (el.hasAttribute('tabindex') && el.tabIndex >= 0);
  }
  function visible(el) {
    if (el.checkVisibility) return el.checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true });
    return true;
  }
  const squash = (s) => (s || '').replace(/\s+/g, ' ').trim();
  function nameOf(el) {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = squash(by.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.textContent || '').join(' '));
      if (t) return t;
    }
    return squash(el.getAttribute('aria-label') || (el.labels?.[0]?.textContent) || el.getAttribute('alt')
      || el.getAttribute('placeholder') || el.getAttribute('title')
      || (['submit', 'button', 'reset'].includes(el.type) && el.tagName === 'INPUT' ? el.value : '') || '');
  }

  /** Why agents must not read or fill this field, or null. */
  function sensitive(el) {
    if (!el || !('tagName' in el)) return null;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (el.type === 'password' || /(current|new)-password/.test(ac)) return 'password field';
    if (/one-time-code/.test(ac)) return 'one-time code field';
    if (/\bcc-/.test(ac)) return 'payment card field';
    const id = `${el.name || ''} ${el.id || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('placeholder') || ''}`.toLowerCase();
    if (/passw(or)?d|passcode/.test(id)) return 'password field';
    if (/card.?(number|num|no)\b|\bcvv2?\b|\bcvc\b|security.?code/.test(id)) return 'payment card field';
    if (/\bssn\b|social.?security/.test(id)) return 'government ID field';
    if (/\botp\b|verification.?code|one.?time.?(code|pass)/.test(id)) return 'one-time code field';
    return null;
  }

  const isFrame = (el) => !!el && ['IFRAME', 'FRAME', 'OBJECT', 'EMBED'].includes(el.tagName);
  function fileLine(el) {
    const bits = ['file input', JSON.stringify(nameOf(el) || el.name || el.id || ''), `[ref=${refFor(el)}]`];
    if (el.accept) bits.push(`accept=${JSON.stringify(el.accept.slice(0, 120))}`);
    if (el.multiple) bits.push('multiple');
    if (el.files.length) bits.push(`files=${JSON.stringify([...el.files].map((f) => f.name))}`);
    if (el.disabled) bits.push('disabled');
    return bits.join(' ');
  }

  function children(el) {
    if (el.tagName === 'SLOT') { const a = el.assignedNodes(); if (a.length) return a; }
    return (el.shadowRoot || el).childNodes;
  }

  function read({ filter = 'all', ref, maxChars = 20000 }) {
    const only = filter === 'interactive';
    const lines = [];
    let size = 0;
    let truncated = false;
    const seen = new Set();
    const push = (depth, s) => {
      if (truncated) return;
      const line = '  '.repeat(Math.min(depth, 12)) + s;
      size += line.length + 1;
      if (size > maxChars) { truncated = true; return; }
      lines.push(line);
    };
    const walk = (node, depth) => {
      if (truncated) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const t = squash(node.data);
        if (t && !only) push(depth, t.slice(0, 1000));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.tagName) || node.getAttribute('aria-hidden') === 'true') return;
      if (node.tagName === 'INPUT' && node.type === 'file') { seen.add(node); push(depth, fileLine(node)); return; }
      if (!visible(node) && getComputedStyle(node).display !== 'contents') return;
      const role = roleOf(node);
      const act = isInteractive(node, role);
      let inner = depth;
      if ((role || act) && (!only || act)) {
        const bits = [role || 'clickable'];
        let name = nameOf(node);
        let whole = false; // the name already says everything inside this element
        if (!name && act && !['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName)) {
          name = squash(node.innerText);
          whole = name.length <= 200 && !node.shadowRoot && !node.querySelector('a,button,input,select,textarea,img,iframe,[role],[tabindex],[onclick]');
        }
        if (name) bits.push(JSON.stringify(name.slice(0, 200)));
        if (act || role === 'form' || role === 'dialog') bits.push(`[ref=${refFor(node)}]`);
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName)) {
          const why = sensitive(node);
          if (node.type === 'checkbox' || node.type === 'radio') bits.push(node.checked ? 'checked' : 'unchecked');
          else if (why) bits.push(`(${why}, hidden)`);
          else if (node.type === 'hidden') return;
          else if (node.tagName === 'SELECT') {
            bits.push(`selected=${JSON.stringify([...node.selectedOptions].map((o) => squash(o.label)).join(', '))}`);
            bits.push(`options=${JSON.stringify([...node.options].slice(0, 40).map((o) => squash(o.label)))}`);
          } else if (node.value && !['submit', 'button', 'reset'].includes(node.type)) bits.push(`value=${JSON.stringify(node.value.slice(0, 300))}`);
          if (node.disabled) bits.push('disabled');
        }
        for (const a of ['aria-expanded', 'aria-checked', 'aria-selected', 'aria-disabled']) {
          if (node.hasAttribute(a)) bits.push(`${a.slice(5)}=${node.getAttribute(a)}`);
        }
        if (node.tagName === 'A' && node.href) bits.push(`-> ${node.href.slice(0, 200)}`);
        push(depth, bits.join(' '));
        if (whole) return;
        inner = depth + 1;
      }
      if (['SELECT', 'TEXTAREA', 'IFRAME'].includes(node.tagName)) return;
      for (const c of children(node)) walk(c, inner);
    };
    const root = ref ? find(ref) : document.body;
    if (root) walk(root, 0);
    // Upload fields are often hidden behind a styled button.
    for (const el of root?.querySelectorAll?.('input[type=file]') || []) if (!seen.has(el)) push(0, `${fileLine(el)} (hidden)`);
    return {
      prefix,
      title: document.title,
      url: location.href,
      outline: lines.join('\n') + (truncated ? '\n… (truncated; pass a ref, filter "interactive", or a larger maxChars)' : ''),
    };
  }

  function text({ maxChars = 20000 }) {
    const t = (document.body?.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    return { title: document.title, url: location.href, text: t.length > maxChars ? t.slice(0, maxChars) + '\n… (truncated)' : t };
  }

  function deepPoint(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }
  function contains(a, b) {
    for (let p = b; p; p = p.parentNode || p.host) if (p === a) return true;
    return false;
  }

  function locate(ref, scroll = true) {
    const el = find(ref);
    if (scroll) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = [...el.getClientRects()].find((q) => q.width > 0 && q.height > 0);
    if (!r) throw new Error(`Element ${ref} has no visible area.`);
    if (!scroll && (r.bottom < 1 || r.right < 1 || r.top > innerHeight - 2 || r.left > innerWidth - 2)) throw new Error('Both ends of the drag must be visible together.');
    const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 2);
    const y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 2);
    const hit = deepPoint(x, y);
    const label = el.labels && [...el.labels].some((l) => contains(l, hit));
    if (hit && !contains(el, hit) && !contains(hit, el) && !label) {
      throw new Error(`Element ${ref} is covered by <${hit.tagName.toLowerCase()}> ${JSON.stringify(squash(hit.textContent).slice(0, 60))}.`);
    }
    return { x, y, sensitive: sensitive(el) };
  }

  function active() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }
  /** What typing would reach right now. */
  function focusInfo(ref, at) {
    const el = active();
    if (!el || el === document.body) return { none: true };
    if (isFrame(el)) return { frame: true };
    let matches = !ref;
    if (ref) {
      const target = byRef.get(ref)?.deref();
      if (target?.isConnected) matches = contains(target, el) || contains(el, target);
      if (!matches && at) { // some pages swap a field for a new one when it is clicked
        const r = el.getBoundingClientRect();
        matches = !target?.isConnected && at.x >= r.left && at.x <= r.right && at.y >= r.top && at.y <= r.bottom;
      }
    }
    const editable = el.isContentEditable || el.tagName === 'TEXTAREA'
      || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type));
    return { matches, editable, sensitive: sensitive(el), id: refFor(el) };
  }
  function selectAll() {
    const el = active();
    if (el.select) el.select();
    else getSelection().selectAllChildren(el);
  }

  function setValue(ref, value) {
    const el = find(ref);
    const why = sensitive(el);
    if (why) throw new Error(`That is a ${why}. Ask the user to fill it in.`);
    if (el.disabled) throw new Error('That control is disabled.');
    if (el.tagName === 'SELECT') {
      const o = [...el.options].find((q) => q.value === value) || [...el.options].find((q) => squash(q.label).toLowerCase() === squash(value).toLowerCase());
      if (!o) throw new Error(`No such option. Options: ${[...el.options].slice(0, 40).map((q) => squash(q.label)).join(', ')}`);
      el.value = o.value;
    } else if (el.tagName === 'INPUT' && ['date', 'time', 'datetime-local', 'month', 'week', 'range', 'color'].includes(el.type)) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
      if (el.value !== value && el.type !== 'range') throw new Error(`The ${el.type} input rejected that value.`);
    } else throw new Error('set_value is for selects and date, time, range or colour inputs. Use click or type_text.');
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return `Set to ${el.value}`;
  }

  // Finding which frame element holds a child document: the child posts a nonce, and the event's source
  // identifies its window without trusting URLs or names.
  const expected = new Map();
  addEventListener('message', (e) => {
    const n2 = e.data?.hermesFrame;
    if (!expected.has(n2)) return;
    e.stopImmediatePropagation();
    expected.get(n2)(e.source);
  }, true);
  function expectChild(nonce) {
    let got;
    const p = new Promise((r) => { got = r; });
    expected.set(nonce, got);
    expected.set(`p${nonce}`, p);
  }
  const callParent = (nonce) => { parent.postMessage({ hermesFrame: nonce }, '*'); };
  function allFrames(root, out = []) {
    for (const el of root.querySelectorAll('*')) {
      if (isFrame(el)) out.push(el);
      if (el.shadowRoot) allFrames(el.shadowRoot, out);
    }
    return out;
  }
  async function childElement(nonce) {
    const source = await Promise.race([expected.get(`p${nonce}`), new Promise((r) => { setTimeout(r, 2000); })]);
    expected.delete(nonce);
    expected.delete(`p${nonce}`);
    const el = source && allFrames(document).find((f) => f.contentWindow === source);
    if (!el) throw new Error('The embedded frame could not be found on the page. Call read_page again.');
    return el;
  }
  function frameOrigin(el) {
    const r = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    if (c.transform !== 'none') throw new Error('The embedded frame is transformed, so it cannot be clicked reliably.');
    return { x: r.left + el.clientLeft + parseFloat(c.paddingLeft), y: r.top + el.clientTop + parseFloat(c.paddingTop), w: el.clientWidth, h: el.clientHeight };
  }
  /** Converts a point in the child to a point in this document, scrolling it into view. */
  async function childPoint(nonce, x, y) {
    const el = await childElement(nonce);
    let o = frameOrigin(el);
    const out = () => o.x + x < 1 || o.y + y < 1 || o.x + x > innerWidth - 2 || o.y + y > innerHeight - 2;
    if (out()) { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); o = frameOrigin(el); }
    if (out()) { scrollBy({ left: o.x + x - innerWidth / 2, top: o.y + y - innerHeight / 2, behavior: 'instant' }); o = frameOrigin(el); }
    if (out()) throw new Error('That part of the embedded frame could not be scrolled into view.');
    const hit = deepPoint(o.x + x, o.y + y);
    if (hit !== el) throw new Error(`The embedded frame is covered by <${hit?.tagName.toLowerCase()}> there.`);
    return { x: o.x + x, y: o.y + y };
  }
  /** The child's own coordinates for a point in this document, or null when the point is elsewhere. */
  async function pointInChild(nonce, x, y) {
    const el = await childElement(nonce);
    if (deepPoint(x, y) !== el) return null;
    const o = frameOrigin(el);
    return { x: x - o.x, y: y - o.y };
  }
  const childFocused = async (nonce) => (await childElement(nonce)) === active();

  function fileInput(ref) {
    const el = find(ref);
    if (el.tagName !== 'INPUT' || el.type !== 'file') return { file: false };
    if (el.disabled) throw new Error('That file input is disabled.');
    return { file: true, multiple: el.multiple };
  }
  function setFiles(ref, list) {
    const el = find(ref);
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    el.files = dt.files;
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.files.length;
  }

  function dropFiles(x, y, list) {
    const el = deepPoint(x, y);
    if (!el) throw new Error('There is nothing at that point.');
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    const fire = (type) => !el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt }));
    fire('dragenter');
    fire('dragover');
    return fire('drop'); // true when the page handled it
  }

  // ---- find: matches the words of a description against what elements are called
  const STOP = new Set(['the', 'a', 'an', 'to', 'for', 'of', 'in', 'on', 'that', 'this', 'with', 'and', 'or', 'my', 'me', 'page', 'element']);
  const SAME = [['search', 'find', 'query'], ['login', 'signin', 'sign', 'log'], ['logout', 'signout'], ['register', 'signup', 'join'], ['cart', 'basket', 'bag'],
    ['submit', 'send', 'apply', 'continue', 'save', 'confirm'], ['close', 'dismiss', 'cancel'], ['email', 'mail', 'e-mail'], ['phone', 'telephone', 'mobile', 'tel'],
    ['upload', 'attach', 'file', 'browse'], ['menu', 'navigation', 'hamburger'], ['next', 'forward'], ['previous', 'back', 'prev'], ['delete', 'remove', 'trash'], ['settings', 'preferences', 'options'], ['cv', 'resume']];
  const KIND = { button: ['button'], link: ['link'], box: ['textbox', 'searchbox', 'combobox'], field: ['textbox', 'searchbox', 'combobox', 'spinbutton'], input: ['textbox', 'searchbox', 'file input'], bar: ['textbox', 'searchbox'], dropdown: ['combobox'], select: ['combobox'], checkbox: ['checkbox'], radio: ['radio'], tab: ['tab'], heading: ['heading1', 'heading2', 'heading3', 'heading4'], image: ['image'] };
  const words = (s) => (s || '').toLowerCase().replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  function search(query) {
    const q = words(query).filter((w) => !STOP.has(w));
    if (!q.length) throw new Error('Describe what to look for.');
    const results = [];
    const visit = (root) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) visit(el.shadowRoot);
        if (SKIP.has(el.tagName)) continue;
        const file = el.tagName === 'INPUT' && el.type === 'file';
        const role = file ? 'file input' : roleOf(el);
        if (!file && !isInteractive(el, role) && !/^heading/.test(role)) continue;
        if (!file && !visible(el)) continue;
        const field = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
        const name = squash(nameOf(el) || (field ? '' : el.innerText)).slice(0, 160);
        const named = new Set(words(name));
        const attrs = new Set(words([el.id, el.getAttribute('name'), el.tagName === 'BUTTON' ? '' : el.type, el.getAttribute('placeholder'), el.title, el.getAttribute('data-testid'), typeof el.className === 'string' ? el.className : ''].join(' ')));
        let score = name.toLowerCase().includes(query.trim().toLowerCase()) ? 6 : 0;
        let content = score > 0;
        for (const w of q) {
          if (KIND[w]?.includes(role)) { score += 2; if (q.length === 1) content = true; } else if (named.has(w)) { score += 4; content = true; } else if (attrs.has(w)) { score += 2; content = true; } else {
            const alike = SAME.find((g) => g.includes(w));
            if (alike?.some((v) => named.has(v))) { score += 2; content = true; } else if (alike?.some((v) => attrs.has(v))) { score += 1; content = true; } else if (w.length > 3 && [...named].some((v) => v.startsWith(w) || (v.length > 3 && w.startsWith(v)))) { score += 2; content = true; }
          }
        }
        if (!content) continue;
        score -= Math.min(named.size, 20) * 0.1; // prefer short, specific names
        results.push({ score, line: file ? fileLine(el) : `${role || 'clickable'} ${JSON.stringify(name)} [ref=${refFor(el)}]` });
      }
    };
    visit(document);
    results.sort((a, b) => b.score - a.score);
    return { prefix, results: results.slice(0, 12) };
  }

  // ---- on-page indicator. Lives in a closed shadow root, ignores the mouse, and hides for screenshots.
  // Each agent has its own pointer, in its own colour, with its name on a tag. A bar at the bottom says who is
  // working. While it shows, a click by the user takes control: see "the user taking control" below.
  let mark = null;
  let control = null; // the bar shown while the user has control
  const LINGER = 10000; // long enough to stay up while an agent thinks between steps
  const FONT = 'system-ui,sans-serif';
  const make = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; };
  const draw = (tag, attrs, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
  const colorOf = (who) => (/^#[0-9a-f]{6}$/i.test(who?.color || '') ? who.color : '#4f7cff');
  const BAR = `position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;box-sizing:border-box;max-width:calc(100vw - 24px);height:34px;background:#141416;color:#fff;font:600 12.5px/1.2 ${FONT};direction:ltr;border-radius:999px;border:1px solid #ffffff2e;box-shadow:0 4px 18px #0005;white-space:nowrap`;
  const CUT = 'overflow:hidden;text-overflow:ellipsis';
  /** The SharedTabs character in an agent's colour. It blinks now and then. */
  function face(color) {
    const eyes = draw('g', { fill: '#fff' }, draw('rect', { x: 9, y: 11, width: 3.4, height: 8, rx: 1.7 }), draw('rect', { x: 16.6, y: 11, width: 3.4, height: 8, rx: 1.7 }));
    eyes.style.cssText = 'transform-origin:14.5px 15px';
    const svg = draw('svg', { viewBox: '0 0 28 28', 'aria-hidden': 'true' }, draw('rect', { x: 1, y: 1, width: 27, height: 27, rx: 9, fill: color }), eyes);
    svg.style.cssText = 'flex:none;width:20px;height:20px';
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) eyes.animate?.([{ transform: 'scaleY(1)' }, { transform: 'scaleY(1)', offset: 0.94 }, { transform: 'scaleY(.1)', offset: 0.97 }, { transform: 'scaleY(1)' }], { duration: 3600, iterations: Infinity });
    return svg;
  }
  function newHost() {
    const host = make('div', 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647');
    const root = host.attachShadow({ mode: 'closed' });
    document.documentElement.append(host);
    return { host, root };
  }
  function newMark() {
    const { host, root } = newHost();
    host.setAttribute('aria-hidden', 'true');
    const hint = make('div', `position:fixed;left:0;top:0;display:none;background:#141416;color:#fff;font:600 12px/1 ${FONT};direction:ltr;padding:8px 12px;border-radius:999px;border:1px solid #ffffff2e;box-shadow:0 4px 18px #0006;white-space:nowrap`, 'Click to take control');
    root.append(hint);
    mark = { host, root, hint, bar: null, agents: new Map(), timer: 0 };
  }
  function removeMark() {
    if (!mark) return;
    clearTimeout(mark.timer);
    for (const a of mark.agents.values()) clearTimeout(a.timer);
    mark.host.remove();
    mark = null;
  }
  /** One or two agents are named in the bar. More, or a narrow page, and it shows their faces, a count and the latest action. */
  function arrange(latest) {
    const list = [...mark.agents.values()];
    const crowd = list.length > 2 || (list.length > 1 && innerWidth < 640);
    list.forEach((a, i) => {
      a.label.style.display = a.doing.style.display = crowd ? 'none' : '';
      a.chip.style.display = crowd && i > 4 ? 'none' : 'flex';
      a.chip.style.marginLeft = crowd && i ? '-11px' : '';
      a.chip.style.borderRadius = '7px';
      a.chip.style.boxShadow = crowd ? '0 0 0 2px #141416' : '';
    });
    mark.sum.style.display = crowd ? 'flex' : 'none';
    mark.count.textContent = `${list.length} agents`;
    if (latest) mark.last.textContent = `${latest.name}: ${latest.doing.textContent}`;
    else if (![...mark.agents.keys()].some((n) => mark.last.textContent.startsWith(`${n}: `))) mark.last.textContent = 'Working';
  }
  /** An agent's pointer and its place in the bar, made on first use. */
  function agentIn(name, color) {
    let a = mark.agents.get(name);
    if (!a) {
      const move = 'left .32s cubic-bezier(.2,.8,.2,1),top .32s cubic-bezier(.2,.8,.2,1)';
      const el = make('div', `position:fixed;left:0;top:0;width:0;height:0;display:none;transition:${move}`);
      const arrow = draw('path', { d: 'M3 2 L10.5 21 L13.1 12.9 L21 10.3 Z', fill: color, stroke: '#fff', 'stroke-width': 1.6, 'stroke-linejoin': 'round' });
      const svg = draw('svg', { viewBox: '0 0 24 24' }, arrow);
      svg.style.cssText = 'position:absolute;left:-3px;top:-2px;width:24px;height:24px;overflow:visible;filter:drop-shadow(0 2px 4px #0006)';
      const ring = make('div', `position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;border:2px solid ${color};box-sizing:border-box;opacity:0`);
      const tag = make('div', `position:absolute;left:16px;top:20px;background:${color};color:#fff;font:600 12px/1 ${FONT};padding:5px 9px;border-radius:999px;border:1.5px solid #fff;box-shadow:0 4px 14px #0005;white-space:nowrap;max-width:220px;${CUT}`, name);
      el.append(ring, svg, tag);
      const doing = make('span', `color:#b9b9c3;font-weight:400;${CUT}`);
      const chip = make('div', 'display:flex;align-items:center;gap:7px;min-width:0');
      const label = make('span', `flex:none;max-width:200px;${CUT}`, name);
      chip.append(face(color), label, doing);
      mark.root.append(el);
      mark.bar.insertBefore(chip, mark.sum);
      a = { name, color, el, ring, move, label, doing, chip, timer: 0 };
      mark.agents.set(name, a);
    }
    return a;
  }
  function linger(a) {
    clearTimeout(a.timer);
    const m = mark;
    a.timer = setTimeout(() => {
      a.el.remove();
      a.chip.remove();
      if (mark !== m) return;
      mark.agents.delete(a.name);
      if (mark.agents.size) arrange(); else removeMark();
    }, LINGER);
  }
  function indicate(x, y, who) {
    release(); // the extension only sends this when an agent may work here
    const name = String(who?.name || 'An agent').slice(0, 40);
    const color = colorOf(who);
    if (!mark?.host.isConnected) { removeMark(); newMark(); }
    if (!mark.bar) {
      const glow = make('div', 'position:fixed;inset:0;box-shadow:inset 0 0 40px #4f7cff66');
      const frame = make('div', 'position:fixed;inset:0;padding:3px;background:linear-gradient(135deg,#4f7cff,#8b5cf6);-webkit-mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)');
      mark.bar = make('div', `${BAR};padding:0 14px 0 7px`);
      mark.count = make('span', 'flex:none');
      mark.last = make('span', `color:#b9b9c3;font-weight:400;${CUT}`);
      mark.sum = make('div', 'display:none;align-items:center;gap:7px;min-width:0');
      mark.sum.append(mark.count, mark.last);
      mark.bar.append(mark.sum);
      mark.root.prepend(glow, frame, mark.bar);
    }
    if (mark.host.style.display) mark.host.style.display = '';
    for (const p of Array.isArray(who?.paused) ? who.paused : []) {
      const other = agentIn(String(p.name).slice(0, 40), colorOf(p));
      other.doing.textContent = 'Paused';
      other.chip.style.opacity = '.5';
      other.el.style.display = 'none';
      linger(other);
    }
    const a = agentIn(name, color);
    a.chip.style.opacity = '';
    a.doing.textContent = String(who?.doing || 'Working').slice(0, 60);
    arrange(a);
    if (typeof x === 'number') {
      const first = a.el.style.display === 'none';
      if (first) a.el.style.transition = 'none';
      a.el.style.left = `${x}px`;
      a.el.style.top = `${y}px`;
      a.el.style.display = '';
      if (first) { a.el.getBoundingClientRect(); a.el.style.transition = a.move; } // appear in place, then glide
      a.ring.animate?.([{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 650, delay: first ? 0 : 320, easing: 'ease-out' });
    }
    linger(a);
  }
  const hideIndicator = () => { if (mark) mark.host.style.display = 'none'; };

  // ---- the user taking control. The agent's presses arrive as real input too, so the one it is about to make
  // is known by where it will land; any other press is the user's. The press that takes control is kept from the page.
  let agentAt = null; // { x, y, until }: where the agent's pointer is
  const agents = (e) => !!agentAt && performance.now() < agentAt.until && Math.abs(e.clientX - agentAt.x) < 3 && Math.abs(e.clientY - agentAt.y) < 3;
  const connected = () => !!globalThis.chrome?.runtime?.id; // false once the extension was updated or removed
  const watching = () => !!mark?.host.isConnected && !control && connected();
  /** For embedded frames, which have no bar of their own. */
  function watchUser() {
    if (!mark?.host.isConnected) { removeMark(); newMark(); }
    clearTimeout(mark.timer);
    if (!mark.bar) mark.timer = setTimeout(removeMark, LINGER);
  }
  const tell = (type, only) => chrome.runtime.sendMessage({ type, only }).then((r) => { if (r?.error) throw new Error(r.error); });
  let keeping = false; // the rest of the press that took control
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    addEventListener(t, (e) => {
      if (!e.isTrusted) return;
      if (t === 'pointerdown') {
        const bar = e.clientX >= document.documentElement.clientWidth && e.clientX < innerWidth; // scrolling is fine without control
        keeping = e.button === 0 && e.pointerType !== 'touch' && !bar && watching() && !agents(e);
        if (keeping) {
          const all = [...mark.agents.values()].map(({ name, color }) => ({ name, color }));
          removeMark();
          if (window === top) showControl(all); // at once; the extension confirms it
          tell('takeControl').catch(() => release());
        }
      }
      if (!keeping) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (t === 'click') keeping = false;
    }, { capture: true, passive: false });
  }
  addEventListener('mousemove', (e) => {
    if (!mark || !e.isTrusted || (!e.movementX && !e.movementY)) return;
    if (!watching() || e.buttons || agents(e)) { mark.hint.style.display = 'none'; return; }
    const h = mark.hint;
    h.style.display = '';
    h.style.transform = `translate(${Math.max(4, Math.min(e.clientX + 14, innerWidth - h.offsetWidth - 4))}px,${Math.max(4, Math.min(e.clientY + 18, innerHeight - h.offsetHeight - 4))}px)`;
  }, { capture: true, passive: true });
  document.addEventListener('mouseout', (e) => { if (mark && !e.relatedTarget) mark.hint.style.display = 'none'; }, { capture: true, passive: true });
  /** "You're in control", with Done. With several agents, a list to choose who resumes; the others stay paused. */
  function showControl(who) {
    const list = (Array.isArray(who) ? who : []).map((a) => ({ name: String(a.name).slice(0, 40), color: colorOf(a), on: true }));
    const key = JSON.stringify(list);
    removeMark();
    if (control?.key === key && control.host.isConnected) return; // keeps what the user has chosen so far
    control?.host.remove();
    const { host, root } = newHost();
    const bar = make('div', `${BAR};pointer-events:auto;cursor:default;padding:0 5px 0 7px`);
    bar.setAttribute('role', 'status');
    const done = make('button', `all:unset;box-sizing:border-box;flex:none;display:flex;align-items:center;gap:5px;height:24px;margin-left:3px;padding:0 11px 0 9px;border-radius:999px;background:linear-gradient(135deg,#4f7cff,#8b5cf6);color:#fff;font:600 12.5px/1 ${FONT};cursor:pointer`);
    const tick = draw('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, draw('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }));
    tick.style.cssText = 'width:12px;height:12px';
    const word = make('span', '');
    done.append(tick, word);
    const ring = (b) => {
      b.onfocus = () => { if (b.matches(':focus-visible')) b.style.outline = '2px solid #fff'; };
      b.onblur = () => { b.style.outline = ''; };
    };
    ring(done);
    const label = () => {
      const on = list.filter((a) => a.on);
      word.textContent = on.length === list.length ? 'Done' : on.length === 1 ? `Resume ${on[0].name}` : on.length ? `Resume ${on.length}` : 'Choose an agent';
      done.setAttribute('aria-label', on.length === list.length ? 'Done, hand control back' : `${word.textContent}${on.length ? ', keep the others paused' : ''}`);
      done.disabled = !on.length && !!list.length;
      done.style.opacity = done.disabled ? '.5' : '';
    };
    label();
    done.onclick = (e) => {
      if (!e.isTrusted) return;
      done.style.opacity = '.6';
      if (!connected()) { release(); return; }
      tell('handBack', list.every((a) => a.on) ? undefined : list.filter((a) => a.on).map((a) => a.name)).then(release, () => { done.style.opacity = ''; });
    };
    const title = make('span', 'flex:none', "You're in control");
    if (list.length < 2) {
      bar.append(face(list[0]?.color || '#4f7cff'), title, make('span', `color:#b9b9c3;font-weight:400;${CUT}`, `${list[0]?.name || 'Your agent'} is paused`), done);
    } else {
      const menu = make('div', `position:fixed;left:50%;bottom:56px;transform:translateX(-50%);display:none;box-sizing:border-box;width:250px;max-width:calc(100vw - 24px);max-height:calc(100vh - 80px);overflow:auto;padding:6px;background:#141416;color:#fff;font:600 12.5px/1.2 ${FONT};direction:ltr;border-radius:14px;border:1px solid #ffffff2e;box-shadow:0 8px 28px #0006;pointer-events:auto`);
      menu.setAttribute('role', 'group');
      menu.setAttribute('aria-label', 'Agents to resume');
      menu.append(make('div', 'padding:6px 8px 8px;color:#b9b9c3;font-weight:400', 'Who can continue in this tab?'));
      for (const a of list) {
        const row = make('button', 'all:unset;box-sizing:border-box;display:flex;align-items:center;gap:9px;width:100%;height:34px;padding:0 8px;border-radius:9px;cursor:pointer');
        const box = draw('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, draw('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }));
        const show = () => {
          row.setAttribute('aria-checked', String(a.on));
          box.style.cssText = `flex:none;width:17px;height:17px;padding:2px;box-sizing:border-box;border-radius:5px;border:1.5px solid ${a.on ? '#6f6bff' : '#ffffff66'};background:${a.on ? '#6f6bff' : 'transparent'}`;
          box.firstChild.style.opacity = a.on ? '1' : '0';
        };
        row.setAttribute('role', 'checkbox');
        row.setAttribute('aria-label', `Resume ${a.name}`);
        row.append(face(a.color), make('span', `flex:1;min-width:0;white-space:nowrap;${CUT}`, a.name), box);
        row.onmouseenter = () => { row.style.background = '#ffffff14'; };
        row.onmouseleave = () => { row.style.background = ''; };
        ring(row);
        row.onclick = (e) => { if (e.isTrusted) { a.on = !a.on; show(); label(); } };
        show();
        menu.append(row);
      }
      const pick = make('button', 'all:unset;box-sizing:border-box;display:flex;align-items:center;gap:5px;min-width:0;height:24px;padding:0 8px;border-radius:999px;background:#ffffff1a;color:#d6d6de;font-weight:400;cursor:pointer');
      const arrow = draw('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, draw('path', { d: 'M6 15l6-6 6 6' }));
      arrow.style.cssText = 'flex:none;width:11px;height:11px';
      pick.append(make('span', CUT, `${list.length} agents paused`), arrow);
      pick.setAttribute('aria-label', 'Choose which agents to resume');
      pick.setAttribute('aria-expanded', 'false');
      ring(pick);
      const open = (on) => { menu.style.display = on ? 'block' : 'none'; pick.setAttribute('aria-expanded', String(on)); };
      pick.onclick = (e) => { if (e.isTrusted) open(menu.style.display === 'none'); };
      root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.style.display !== 'none') { e.stopPropagation(); open(false); pick.focus(); } });
      bar.append(face(list.at(-1).color), title, pick, done);
      root.append(menu);
    }
    root.append(bar);
    control = { host, key };
  }
  function release() { control?.host.remove(); control = null; }
  addEventListener('pageshow', (e) => { if (e.persisted) { release(); removeMark(); } }); // an old page from history; the extension says what is true now

  // Whether a real press has reached this document since the last arm().
  let pressed = null; // null until armed, so a page reached by the click itself never warns
  let aimed = null; // the element the press is meant for
  let astray = false;
  for (const t of ['pointerdown', 'mousedown']) {
    addEventListener(t, (e) => {
      if (!e.isTrusted || pressed !== false) return;
      pressed = true;
      const hit = e.composedPath()[0];
      const el = aimed?.deref();
      astray = !!el?.isConnected && !contains(el, hit) && !contains(hit, el) && !(el.labels && [...el.labels].some((l) => contains(l, hit)));
    }, { capture: true, passive: true });
  }
  // Where the pointer was last seen. A frame that was just loaded or scrolled may not be receiving input yet.
  let pointer = null;
  for (const t of ['pointermove', 'mousemove']) addEventListener(t, (e) => { if (e.isTrusted) pointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });

  // ---- waiting on the page itself, so a change is seen when it happens rather than at the next poll
  let lastChange = performance.now();
  new MutationObserver(() => { lastChange = performance.now(); })
    .observe(document, { subtree: true, childList: true, characterData: true, attributes: true });

  /**
   * Resolves with check()'s first truthy value, or null after ms. Checks on every DOM change (at most
   * every 40 ms), plus a slow timer for what mutations miss: shadow roots and typed-in values.
   */
  function watch(check, ms) {
    const first = check();
    if (first || ms <= 0) return Promise.resolve(first || null);
    return new Promise((resolve) => {
      let done = false;
      let due = 0;
      let last = performance.now();
      const finish = (v) => { if (done) return; done = true; mo.disconnect(); clearTimeout(due); clearInterval(slow); clearTimeout(end); resolve(v); };
      const test = () => { due = 0; last = performance.now(); try { const v = check(); if (v) finish(v); } catch (e) { finish({ error: e.message }); } };
      const mo = new MutationObserver(() => {
        if (done || due) return;
        const gap = performance.now() - last;
        if (gap >= 40) test(); else due = setTimeout(test, 40 - gap);
      });
      mo.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
      const slow = setInterval(test, 250);
      const end = setTimeout(() => finish(null), ms);
    });
  }

  /** Visible interactive element whose name contains the words, as a find-style line. */
  function namedElement(words) {
    const want = squash(words).toLowerCase();
    for (const el of everything(document)) {
      if (SKIP.has(el.tagName)) continue;
      const role = roleOf(el);
      if (!isInteractive(el, role) && !/^heading|dialog|alert|status/.test(role)) continue;
      const field = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
      const name = squash(nameOf(el) || (field ? '' : el.innerText));
      if (!name.toLowerCase().includes(want) || !visible(el)) continue;
      return `${role || 'clickable'} ${JSON.stringify(name.slice(0, 160))} [ref=${refFor(el)}]`;
    }
    return null;
  }
  const valueOf = (el) => (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ? (sensitive(el) ? '(hidden)' : el.value) : squash(el.innerText)).slice(0, 2000);

  /** One wait, at most ms long. The extension repeats it until the agent's deadline, checking Stop in between. */
  async function waitFor({ text, gone, element, ref, stable, quiet = 500, since }, ms) {
    const bodyText = () => document.body?.innerText || '';
    if (stable) return (await quietFor(quiet, ms)) ? { stable: true } : null;
    if (text !== undefined) return watch(() => (bodyText().includes(text) !== !!gone ? { text: true } : null), ms);
    if (element !== undefined) return watch(() => { const line = namedElement(element); return line ? { line } : null; }, ms);
    if (ref !== undefined) {
      if (gone) return watch(() => { const el = byRef.get(ref)?.deref(); return !el?.isConnected || !visible(el) ? { gone: true } : null; }, ms);
      const start = since ?? valueOf(find(ref));
      const r = await watch(() => { const v = valueOf(find(ref)); return v !== start ? { value: v } : null; }, ms);
      if (r?.error) throw new Error(r.error);
      return r || { unchanged: start };
    }
    throw new Error('Nothing to wait for.');
  }

  /**
   * True once the DOM has not changed for quiet ms, counting from now too (a page often starts redrawing
   * a moment after an action), or false after max ms.
   */
  function quietFor(quiet, max) {
    const start = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        const now = performance.now();
        const idle = now - Math.max(lastChange, start);
        if (idle >= quiet) return resolve(true);
        if (now - start >= max) return resolve(false);
        setTimeout(tick, Math.min(quiet - idle, max - (now - start)) + 1);
      };
      tick();
    });
  }
  const settle = quietFor;

  return {
    takeRecovered: () => { const r = recovered; recovered = []; return r; },
    waitFor, settle,
    present: (ref) => !!byRef.get(ref)?.deref()?.isConnected,
    arm: (ref) => { pressed = false; astray = false; aimed = ref ? byRef.get(ref) : null; },
    wasPressed: () => ({ pressed, astray }),
    forgetPointer: (x, y) => { pointer = null; agentAt = { x, y, until: performance.now() + 30000 }; },
    pointerAt: () => pointer,
    expectChild, callParent, childPoint, pointInChild, childFocused, fileInput, setFiles,
    dropFiles, search, indicate, hideIndicator, watchUser, control: showControl, release,
    read, text, locate, focusInfo, selectAll, setValue,
    hasText: (t) => (document.body?.innerText || '').includes(t),
    pointInfo: (x, y) => { const el = deepPoint(x, y); return { frame: isFrame(el) }; },
    viewport: () => ({ w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY }),
  };
})();
