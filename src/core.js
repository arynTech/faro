// Faro — utilidades compartidas por el dock y los widgets
const api = window.faro;
const Widgets = {};
function defineWidget(id, def) { Widgets[id] = def; }

const $ = (sel, root = document) => root.querySelector(sel);

// h('div', {class:'x', onClick: fn}, hijos...)
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

// ───────────── Iconos (trazos propios, 24×24) ─────────────
const PATHS = {
  spark: '<path d="M12 2.5c.6 4.6 2.6 7 8.5 9.5-5.9 2.5-7.9 4.9-8.5 9.5-.6-4.6-2.6-7-8.5-9.5 5.9-2.5 7.9-4.9 8.5-9.5z" fill="currentColor"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  power: '<path d="M12 3v9"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  activity: '<path d="M3 12h4l3 8 4-16 3 8h4"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
  next: '<path d="M5 5v14l10-7z" fill="currentColor" stroke="none"/><rect x="16.5" y="5" width="2.5" height="14" rx="1" fill="currentColor" stroke="none"/>',
  prev: '<path d="M19 5v14L9 12z" fill="currentColor" stroke="none"/><rect x="5" y="5" width="2.5" height="14" rx="1" fill="currentColor" stroke="none"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  volup: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  voldown: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
  mute: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  note: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  pin: '<path d="M12 17v5M5 17h14l-2-4V5a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v8z"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  sunrise: '<path d="M17 18a5 5 0 0 0-10 0M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/>',
  sunset: '<path d="M17 18a5 5 0 0 0-10 0M12 9V2M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M16 5l-4 4-4-4"/>',
  flag: '<path d="M4 22V4M4 4h12l-2 4 2 4H4"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  skip: '<path d="M5 4l10 8-10 8zM19 5v14"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5h4a2 2 0 0 1 0 4h-4h4.5a2 2 0 0 1 0 4h-4.5zM11 7v1.5M11 16.5V18"/>',
};
function icon(name, size) {
  const s = h('span', { class: 'icon' });
  if (size) { s.style.width = size + 'px'; s.style.height = size + 'px'; }
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || ''}</svg>`;
  return s;
}

// ───────────── Almacenamiento local + bus de eventos ─────────────
const bus = {
  map: {},
  on(ev, fn) { (this.map[ev] ||= new Set()).add(fn); return () => this.map[ev].delete(fn); },
  emit(ev, data) { (this.map[ev] || []).forEach((fn) => fn(data)); },
};
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('faro.' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('faro.' + k, JSON.stringify(v)); bus.emit('store:' + k, v); },
};

// caché de datos compartida entre el tile y su panel
const Data = {
  c: {},
  async get(key, ttl, fn) {
    const c = this.c[key] || (this.c[key] = {});
    if (c.v !== undefined && Date.now() - c.at < ttl) return c.v;
    if (!c.p) c.p = fn().then((v) => { c.v = v; c.at = Date.now(); bus.emit('data:' + key, v); return v; }).finally(() => { c.p = null; });
    try { return await c.p; } catch (e) { if (c.v !== undefined) return c.v; throw e; }
  },
  peek(key) { return this.c[key] && this.c[key].v; },
  drop(key) { if (this.c[key]) this.c[key].at = 0; },
};

// ───────────── Formato ─────────────
const LOCALE = 'es-ES';
const pad = (n) => String(n).padStart(2, '0');
// texto para buscar sin tildes ni mayúsculas («Música» → «musica»)
const normText = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = {
  time: (d) => new Date(d).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }),
  dayKey: (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; },
  weekday: (d, style = 'long') => new Date(d).toLocaleDateString(LOCALE, { weekday: style }),
  dateLong: (d) => new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }),
  mmss: (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`; },
  rel(ms) {
    const m = Math.round(ms / 60000);
    if (m < 1) return 'ahora';
    if (m < 60) return `en ${m} min`;
    const hrs = Math.floor(m / 60), r = m % 60;
    if (hrs < 24) return r ? `en ${hrs}h ${r}m` : `en ${hrs}h`;
    const d = Math.round(hrs / 24);
    return d === 1 ? 'mañana' : `en ${d} días`;
  },
  bytes(b) { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; } return `${b.toFixed(b < 10 && i > 2 ? 1 : 0)} ${u[i]}`; },
  money(v, cur) { return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: cur.toUpperCase(), maximumFractionDigits: v < 1 ? 4 : v < 100 ? 2 : 0 }).format(v); },
  pct: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  cap: (s) => s.charAt(0).toUpperCase() + s.slice(1),
};

function ring(pct, size = 40, stroke = 4, color = 'var(--accent)', label = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const wrap = h('div', { class: 'ring-wrap', style: { width: size + 'px', height: size + 'px' } });
  wrap.innerHTML = `<svg width="${size}" height="${size}" style="transform:rotate(-90deg)">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:var(--soft2)" stroke-width="${stroke}"/>
    <circle class="arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.max(0, Math.min(1, pct)))}" style="transition:stroke-dashoffset .5s"/></svg>`;
  wrap.append(h('span', {}, label));
  wrap.set = (p, l) => { wrap.querySelector('.arc').setAttribute('stroke-dashoffset', c * (1 - Math.max(0, Math.min(1, p)))); if (l != null) wrap.querySelector('span').textContent = l; };
  return wrap;
}

function barClass(p) { return p > 85 ? 'bar hot' : p > 65 ? 'bar warn' : 'bar'; }

function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

function beep(times = 3) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.type = 'sine';
      o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.35;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.start(t); o.stop(t + 0.32);
    }
  } catch {}
}
function notify(title, body) {
  try { new Notification(title, { body, silent: true }); } catch {}
  beep();
}

// ───────────── Cristal: fondo de pantalla desenfocado detrás del dock ─────────────
const Glass = {
  url: null, mtime: 0, iw: 0, ih: 0, scr: { sw: screen.width, sh: screen.height, wx: 0, wy: 0 },
  els: new Set(),
  attach(host) {
    let g = host.querySelector(':scope > .glass');
    if (!g) {
      g = h('div', { class: 'glass' }, h('div', { class: 'glass-img' }));
      host.prepend(g);
    }
    const img = g.firstChild;
    this.els.add(img);
    this.paint(img);
    return g;
  },
  async load() {
    const wp = await api.wallpaper();
    if (!wp || !wp.url) return;
    if (wp.mtime === this.mtime) return;
    // pasar el data: URL a un blob: URL corto (mucho más rápido de aplicar en CSS)
    const [head, b64] = wp.url.split(',');
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: head.slice(5, head.indexOf(';')) }));
    const im = new Image();
    im.src = blobUrl;
    await im.decode().catch(() => {});
    if (this.url) URL.revokeObjectURL(this.url);
    this.mtime = wp.mtime; this.url = blobUrl; this.iw = im.naturalWidth; this.ih = im.naturalHeight;
    this.update();
  },
  paint(img) {
    if (!img.isConnected) { this.els.delete(img); return; }
    if (!this.url || !this.iw) return;
    const { sw, sh, wx, wy } = this.scr;
    // el fondo de Windows en modo "rellenar": escalar para cubrir y centrar
    const k = Math.max(sw / this.iw, sh / this.ih);
    const dw = this.iw * k, dh = this.ih * k;
    const ox = (sw - dw) / 2, oy = (sh - dh) / 2;
    const r = img.getBoundingClientRect();
    if (img.style.backgroundImage.indexOf(this.url.slice(0, 64)) < 0) img.style.backgroundImage = `url("${this.url}")`;
    img.style.backgroundSize = `${dw}px ${dh}px`;
    img.style.backgroundPosition = `${ox - (wx + r.left)}px ${oy - (wy + r.top)}px`;
  },
  update() { for (const el of [...this.els]) this.paint(el); },
};

// ───────────── Panel emergente ─────────────
const Pop = {
  id: null, anchor: null, cleanup: null,
  toggle(id, anchor) { if (this.id === id) this.close(); else this.open(id, anchor); },
  open(id, anchor) {
    this.close();
    const w = Widgets[id];
    if (!w || !w.popover) return;
    const el = $('#popover');
    el.innerHTML = '';
    el.style.width = (w.width || 340) + 'px';
    el.classList.toggle('bare', !!w.bare);   // sin fondo ni marco (p. ej. el selector de ventanas)
    const body = h('div', { class: 'pop-body' });
    el.append(body);
    Glass.attach(el);
    this.id = id; this.anchor = anchor;
    anchor.classList.add('open');
    try { this.cleanup = w.popover(body, Dock.ctx) || null; } catch (e) { console.error(e); body.append(h('div', { class: 'empty' }, 'Error: ' + e.message)); }
    this.place();
    requestAnimationFrame(() => { el.classList.add('show'); Glass.update(); });
    bus.emit('pop', id);
  },
  place() {
    if (!this.anchor) return;
    const el = $('#popover');
    const r = this.anchor.getBoundingClientRect();
    const d = $('#dock').getBoundingClientRect();
    const w = el.offsetWidth;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(12, Math.min(window.innerWidth - w - 12, left));
    el.style.left = left + 'px';
    // por encima del icono aunque esté agrandado por la lupa
    if (document.body.dataset.pos === 'top') { el.style.top = (Math.max(d.bottom, r.bottom) + 12) + 'px'; el.style.bottom = 'auto'; }
    else { el.style.bottom = (window.innerHeight - Math.min(d.top, r.top) + 12) + 'px'; el.style.top = 'auto'; }
    Glass.update();
  },
  close() {
    if (!this.id) return;
    const el = $('#popover');
    el.classList.remove('show');
    if (this.anchor) this.anchor.classList.remove('open');
    if (typeof this.cleanup === 'function') { try { this.cleanup(); } catch {} }
    this.id = null; this.anchor = null; this.cleanup = null;
    bus.emit('pop', null);
  },
};
