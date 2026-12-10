// Faro — controles rápidos: conexiones, volumen, micro, brillo, no molestar, notificaciones,
// idioma, bandeja, claro/oscuro y mostrar escritorio. Estilos en control.css.
// Datos nativos: bloque «nativo» de preload.js. Si algo falla o no existe, el widget no se rompe.
(() => {
  // ───────── Iconos propios (24×24, mismo estilo que PATHS de core.js) ─────────
  const SPK = '<path d="M2.6 9.3h3L10 5.2v13.6l-4.4-4.1h-3z" fill="currentColor"/>';
  const MIC = '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6v3.6"/>';
  const MOON = 'M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a8.6 8.6 0 1 0 10.8 10.8z';
  Object.assign(PATHS, {
    'cx-wifi': '<path d="M2.6 9.2a13.6 13.6 0 0 1 18.8 0"/><path d="M5.9 12.6a8.9 8.9 0 0 1 12.2 0"/><path d="M9.2 16a4.3 4.3 0 0 1 5.6 0"/><circle cx="12" cy="19.4" r="1.4" fill="currentColor" stroke="none"/>',
    'cx-bt': '<path d="M6.6 7.6l10.8 8.8-5.4 4.4V3.2l5.4 4.4-10.8 8.8"/>',
    'cx-link': '<path d="M9.6 14.4l4.8-4.8"/><path d="M11 6.6l1.6-1.6a4.1 4.1 0 0 1 5.8 5.8L16.8 12.4"/><path d="M13 17.4l-1.6 1.6a4.1 4.1 0 0 1-5.8-5.8L7.2 11.6"/>',
    'cx-plane': '<path stroke-width="1.6" d="M21 12c0-.9-.8-1.6-1.7-1.6h-4.7L9.8 3.2H7.9l2.4 7.2H5.6L4 8.4H2.6l1 3.6-1 3.6H4l1.6-2h4.7l-2.4 7.2h1.9l4.8-7.2h4.7c.9 0 1.7-.7 1.7-1.6z"/>',
    'cx-chev': '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
    'cx-up': '<path d="M5.5 15l6.5-6.5 6.5 6.5"/>',
    'cx-spk0': SPK,
    'cx-spk1': SPK + '<path d="M13.6 9.4a3.6 3.6 0 0 1 0 5.2"/>',
    'cx-spk2': SPK + '<path d="M13.6 9.4a3.6 3.6 0 0 1 0 5.2M16.3 6.8a7.2 7.2 0 0 1 0 10.4"/>',
    'cx-spk3': SPK + '<path d="M13.6 9.4a3.6 3.6 0 0 1 0 5.2M16.3 6.8a7.2 7.2 0 0 1 0 10.4M19 4.3a10.8 10.8 0 0 1 0 15.4"/>',
    'cx-spkx': SPK + '<path d="M14.6 9.5l5 5M19.6 9.5l-5 5"/>',
    'cx-mic': MIC,
    'cx-micx': MIC + '<path d="M4 3.5l16 17"/>',
    'cx-sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2.6v1.8M12 19.6v1.8M2.6 12h1.8M19.6 12h1.8M5.4 5.4l1.3 1.3M17.3 17.3l1.3 1.3M5.4 18.6l1.3-1.3M17.3 6.7l1.3-1.3"/>',
    'cx-moon': `<path d="${MOON}"/>`,
    'cx-moonf': `<path d="${MOON}" fill="currentColor"/>`,
    'cx-bell': '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.8H4.4z"/><path d="M10 20.8a2.1 2.1 0 0 0 4 0"/>',
    'cx-half': '<circle cx="12" cy="12" r="8.6"/><path d="M12 3.4a8.6 8.6 0 0 1 0 17.2z" fill="currentColor" stroke="none"/>',
    'cx-desk': '<rect x="2.8" y="4" width="18.4" height="12.6" rx="2.2"/><path d="M8.5 20.6h7M12 16.6v4"/>',
    'cx-watch': '<rect x="6.4" y="6" width="11.2" height="12" rx="3.4"/><path d="M9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3M12 9.6V12l1.6 1.2"/>',
    'cx-plug': '<path d="M9 2.8v4.4M15 2.8v4.4M6.6 7.2h10.8v3.6a5.4 5.4 0 0 1-10.8 0zM12 16.2v5"/>',
    'cx-bolt': '<path d="M13.2 2.5L5.6 13.2h5.6l-.9 8.3 7.6-10.7h-5.6z" fill="currentColor" stroke-width="1.2"/>',
    'cx-down': '<path d="M12 4v15.5M6 13.5l6 6 6-6"/>',
    'cx-upa': '<path d="M12 20V4.5M6 10.5l6-6 6 6"/>',
  });

  // ───────── Utilidades ─────────
  // Llama a window.faro[name] sin romper nunca: si no existe, no hay manejador o falla → undefined
  const warned = new Set();
  const call = async (name, ...args) => {
    try { const f = api && api[name]; return typeof f === 'function' ? await f(...args) : undefined; }
    catch (e) { if (!warned.has(name)) { warned.add(name); console.warn('[control]', name, e && e.message); } return undefined; }
  };
  const fetchK = (key, ttl, name) => Data.get(key, ttl, async () => (await call(name)) || { ok: false });
  const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
  const stop = (fn) => (e) => { e.stopPropagation(); fn(e); };
  const setIco = (el, name) => { if (el.dataset.ico === name) return; el.dataset.ico = name; el.replaceChildren(icon(name)); };
  const settings = (page) => { Pop.close(); call('open', page); };
  const recent = (o, ms = 1600) => Date.now() - (o.userAt || 0) < ms;

  function throttle(fn, ms) {
    let last = 0, timer = null, pend;
    const flush = () => { clearTimeout(timer); timer = null; last = Date.now(); const v = pend; pend = undefined; if (v !== undefined) fn(v); };
    return (v, now) => { pend = v; if (now || Date.now() - last >= ms) flush(); else if (!timer) timer = setTimeout(flush, ms - (Date.now() - last)); };
  }

  // Deslizador propio: pista var(--soft2), relleno de color, bola blanca. onChange(pct, final)
  function slider(onChange) {
    const knob = h('b', { class: 'cx-knob' });
    const el = h('div', { class: 'cx-slider cx-stop' }, h('div', { class: 'cx-track' }, h('i', { class: 'cx-fill' })), knob);
    let drag = false;
    const at = (x) => {
      const r = el.getBoundingClientRect(), k = knob.getBoundingClientRect().width;
      return clamp(((x - r.left - k / 2) / Math.max(1, r.width - k)) * 100);
    };
    const end = (e, commit) => { if (!drag) return; drag = false; el.classList.remove('drag'); if (commit) onChange(at(e.clientX), true); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || el.classList.contains('off')) return;
      e.preventDefault(); e.stopPropagation();
      drag = true; el.classList.add('drag');
      try { el.setPointerCapture(e.pointerId); } catch {}
      onChange(at(e.clientX), false);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (e.buttons === 0) return end(e, true); // se soltó fuera de la ventana
      onChange(at(e.clientX), false);
    });
    el.addEventListener('pointerup', (e) => end(e, true));
    el.addEventListener('pointercancel', (e) => end(e, false));
    el.addEventListener('click', (e) => e.stopPropagation());
    el.set = (p) => el.style.setProperty('--p', (clamp(p) / 100).toFixed(4));
    el.dragging = () => drag;
    return el;
  }

  // Rueda del ratón: ±step por «muesca» (acumula los pasos pequeños de los touchpads)
  function wheel(el, fn, step = 2) {
    let acc = 0;
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      acc += e.deltaY;
      if (Math.abs(acc) < 50) return;
      fn(acc < 0 ? step : -step);
      acc = 0;
    }, { passive: false });
  }

  const switchEl = (on, disabled, onClick) => h('button', { class: 'cx-sw' + (on ? ' on' : ''), disabled: !!disabled, onClick: stop(onClick) }, h('i'));
  const linkBtn = (label, page, ic = 'gear') => h('button', { class: 'btn', onClick: () => settings(page) }, icon(ic), label);

  // Tile pequeño de un solo botón redondo
  function miniTile(tile, cls, title, ico, onClick) {
    tile.classList.add('cx', 'cx-mini', 'clickable', cls);
    const b = h('span', { class: 'cx-rb' });
    setIco(b, ico);
    tile.title = title;
    tile.append(b);
    tile.addEventListener('click', onClick);
    return b;
  }

  // ════════════════════ Conexiones (Wi-Fi, Bluetooth, zona con cobertura, avión) ════════════════════
  const RADIOS = [
    { k: 'wifi', name: 'Wi-Fi', ico: 'cx-wifi', page: 'ms-settings:network-wifi', list: 'wifi' },
    { k: 'bluetooth', name: 'Bluetooth', ico: 'cx-bt', page: 'ms-settings:bluetooth', list: 'bluetooth' },
    { k: 'hotspot', name: 'Zona con cobertura', ico: 'cx-link', page: 'ms-settings:network-mobilehotspot' },
    { k: 'airplane', name: 'Modo avión', ico: 'cx-plane', page: 'ms-settings:network-airplanemode' },
  ];
  const RS = { loaded: false, wifi: null, bluetooth: null, hotspot: null, airplane: null, userAt: {} };
  const radioStatus = (v) => (v == null ? 'No disponible' : v ? 'Activado' : 'Desactivado');

  async function pollRadios(force) {
    const r = await fetchK('radios', force ? 0 : 1500, 'radios');
    const ok = !!(r && r.ok);
    for (const d of RADIOS) {
      if (Date.now() - (RS.userAt[d.k] || 0) < 2500) continue;
      RS[d.k] = ok && typeof r[d.k] === 'boolean' ? r[d.k] : null;
    }
    RS.loaded = true;
    bus.emit('cx:radios', RS);
  }
  async function toggleRadio(d) {
    const v = RS[d.k];
    if (v == null) { settings(d.page); return; }
    RS[d.k] = !v; RS.userAt[d.k] = Date.now();
    bus.emit('cx:radios', RS);
    const r = await call('radioSet', d.k, !v);
    if (!r || !r.ok) {
      RS[d.k] = v; RS.userAt[d.k] = 0; bus.emit('cx:radios', RS);
      toast((r && r.error) || `No se pudo cambiar ${d.name}`);
    }
    Data.drop('radios');
    setTimeout(() => pollRadios(true), 1200);
  }

  defineWidget('toggles', {
    name: 'Conexiones',
    width: 320,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-tg');
      const parts = {};
      for (const d of RADIOS) {
        const btn = h('button', { class: 'cx-rb cx-stop' });
        setIco(btn, d.ico);
        let el;
        if (d.list) {
          const open = stop(() => Pop.toggle(d.list, el));
          btn.addEventListener('click', open);
          el = h('div', { class: 'cx-cap' }, btn, h('button', { class: 'cx-chev cx-stop', title: d.k === 'wifi' ? 'Ver redes Wi-Fi' : 'Ver dispositivos Bluetooth', onClick: open }, icon('cx-chev')));
        } else {
          btn.addEventListener('click', stop(() => toggleRadio(d)));
          el = btn;
        }
        parts[d.k] = { el, btn };
        tile.append(el);
      }
      const draw = () => {
        for (const d of RADIOS) {
          const v = RS[d.k], p = parts[d.k];
          p.el.classList.toggle('on', v === true);
          p.el.classList.toggle('na', RS.loaded && v == null);
          p.btn.title = `${d.name}: ${radioStatus(v).toLowerCase()}${d.list ? (d.k === 'wifi' ? ' · clic para ver las redes' : ' · clic para ver los dispositivos') : v == null ? ' (clic para abrir Configuración)' : ''}`;
        }
      };
      ctx.on('cx:radios', draw);
      draw();
      ctx.every(2000, () => pollRadios());
    },
    popover(body) {
      const anchor = Pop.anchor;
      const list = h('div', { class: 'cx-plist' });
      body.append(
        h('div', { class: 'pop-title' }, h('h3', {}, 'Conexiones')),
        list,
        h('div', { class: 'footer' },
          linkBtn('Wi-Fi', 'ms-settings:network-wifi', 'cx-wifi'),
          linkBtn('Bluetooth', 'ms-settings:bluetooth', 'cx-bt'),
          linkBtn('Red', 'ms-settings:network')),
      );
      const draw = () => {
        list.replaceChildren(...RADIOS.map((d) => {
          const v = RS[d.k];
          const ic = h('span', { class: 'cx-pl-ico' });
          setIco(ic, d.ico);
          return h('div', { class: 'cx-pl-row' + (v ? ' on' : '') + (v == null ? ' na' : ''), onClick: () => toggleRadio(d) },
            ic,
            h('div', { class: 'stack grow' }, h('b', { style: { fontSize: '13px' } }, d.name), h('span', { class: 'lbl' }, radioStatus(v))),
            v == null
              ? h('button', { class: 'btn ghost', title: 'Abrir Configuración', onClick: stop(() => settings(d.page)) }, icon('cx-chev'))
              : switchEl(v, false, () => toggleRadio(d)),
            d.list ? h('button', { class: 'btn ghost cx-pl-more', title: d.k === 'wifi' ? 'Ver redes' : 'Ver dispositivos', onClick: stop(() => Pop.open(d.list, anchor)) }, icon('cx-chev')) : null);
        }));
      };
      draw();
      const off = bus.on('cx:radios', draw);
      pollRadios(true);
      return off;
    },
  });

  // ════════════════════ Listas de Wi-Fi y Bluetooth (como en el Mac) ════════════════════
  Object.assign(PATHS, {
    'cx-lock': '<rect x="5.4" y="10.4" width="13.2" height="10.2" rx="2.4" fill="currentColor" stroke="none"/><path d="M8.3 10.4V7.9a3.7 3.7 0 0 1 7.4 0v2.5"/>',
    'cx-phone': '<rect x="7" y="2.6" width="10" height="18.8" rx="2.6"/><path d="M10.8 18.2h2.4"/>',
    'cx-mouse': '<rect x="6.4" y="2.8" width="11.2" height="18.4" rx="5.6"/><path d="M12 6.8v3.4"/>',
    'cx-kbd': '<rect x="2.6" y="6.4" width="18.8" height="11.2" rx="2.2"/><path d="M6.4 10h.01M9.5 10h.01M12.5 10h.01M15.5 10h.01M17.8 10h.01M7.6 14h8.8"/>',
    'cx-hp': '<path d="M3.8 15.4V12a8.2 8.2 0 0 1 16.4 0v3.4"/><rect x="3.2" y="13.4" width="4.6" height="7.2" rx="1.8"/><rect x="16.2" y="13.4" width="4.6" height="7.2" rx="1.8"/>',
    'cx-eye': '<path d="M2.4 12s3.5-6.4 9.6-6.4 9.6 6.4 9.6 6.4-3.5 6.4-9.6 6.4S2.4 12 2.4 12z"/><circle cx="12" cy="12" r="2.8"/>',
    'cx-spkd': '<rect x="5.8" y="2.6" width="12.4" height="18.8" rx="3.2"/><circle cx="12" cy="14.4" r="3.4"/><path d="M12 7h.01"/>',
  });
  // Icono de Wi-Fi con los arcos que corresponden a la señal (1-3)
  function wifiGlyph(level) {
    const s = h('span', { class: 'icon' });
    const o = (n) => (level >= n ? 1 : 0.28);
    s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2.6 9.2a13.6 13.6 0 0 1 18.8 0" opacity="${o(3)}"/><path d="M5.9 12.6a8.9 8.9 0 0 1 12.2 0" opacity="${o(2)}"/><path d="M9.2 16a4.3 4.3 0 0 1 5.6 0"/><circle cx="12" cy="19.4" r="1.4" fill="currentColor" stroke="none"/></svg>`;
    return s;
  }
  const spinner = () => h('span', { class: 'cx-spin' });
  // Cabecera (título + interruptor), cuerpo y pie «Ajustes de …» comunes a los dos paneles
  function macPanel(body, d, footLabel) {
    const sw = h('span', { class: 'cx-mac-sw' });
    const main = h('div', { class: 'cx-mac' });
    body.classList.add('cx-mac-body');
    body.append(
      h('div', { class: 'cx-mac-head' }, h('h3', {}, d.name), sw),
      main,
      h('div', { class: 'cx-mac-sep' }),
      h('button', { class: 'cx-mac-link', onClick: () => settings(d.page) }, footLabel),
    );
    const drawSwitch = () => sw.replaceChildren(RS[d.k] == null ? '' : switchEl(RS[d.k], false, () => toggleRadio(d)));
    return { main, drawSwitch };
  }
  const note = (txt, ...extra) => h('div', { class: 'cx-mac-note' }, txt, ...extra);

  // ───────── Wi-Fi ─────────
  const WF = { data: null, scanning: false, busy: null, ask: null, err: null };
  const emitWF = () => bus.emit('cx:wifi', WF);
  async function loadWifi(scan) {
    if (scan) { WF.scanning = true; emitWF(); }
    const r = await call('wifiList', !!scan);
    if (scan) WF.scanning = false;
    if (r) WF.data = r;
    emitWF();
  }
  const openWinNetworks = () => { Pop.close(); call('open', 'ms-availablenetworks:'); };
  async function connectWifi(ssid, password) {
    if (WF.busy) return;
    WF.busy = ssid; WF.ask = null; WF.err = null; emitWF();
    const r = (await call('wifiConnect', ssid, password || '')) || { ok: false };
    WF.busy = null;
    if (r.unsupported) { openWinNetworks(); return; }
    if (r.needPassword) WF.ask = ssid;
    else if (!r.ok) { WF.err = { ssid, msg: r.error || 'No se ha podido conectar' }; if (r.badPassword) WF.ask = ssid; }
    else toast(`Conectado a «${ssid}»`);
    Data.drop('radios');
    await loadWifi(false);
  }
  function pickWifi(n) {
    if (n.connected || WF.busy) return;
    if (n.enterprise && !n.known) { openWinNetworks(); return; } // usuario + contraseña de empresa: mejor la ventana de Windows
    if (n.secure && !n.known) { WF.ask = WF.ask === n.ssid ? null : n.ssid; WF.err = null; emitWF(); return; }
    connectWifi(n.ssid, '');
  }
  async function disconnectWifi() {
    const r = await call('wifiDisconnect');
    if (!r || !r.ok) toast('No se ha podido desconectar');
    setTimeout(() => loadWifi(false), 700);
  }
  function pwForm(n) {
    const inp = h('input', { class: 'input', type: 'password', placeholder: 'Contraseña', maxlength: '63', autocomplete: 'off', spellcheck: 'false' });
    const go = h('button', { class: 'btn primary', disabled: true }, 'Conectar');
    const eye = h('button', { class: 'btn ghost cx-eye', title: 'Ver la contraseña' }, icon('cx-eye'));
    const submit = () => { if (inp.value.length >= 8) connectWifi(n.ssid, inp.value); };
    inp.addEventListener('input', () => { go.disabled = inp.value.length < 8; });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); WF.ask = null; WF.err = null; emitWF(); }
    });
    go.addEventListener('click', stop(submit));
    eye.addEventListener('click', stop(() => { inp.type = inp.type === 'password' ? 'text' : 'password'; inp.focus(); }));
    setTimeout(() => inp.focus(), 40);
    return h('div', { class: 'cx-mac-pw' }, h('div', { class: 'cx-mac-pwin' }, inp, eye), go);
  }
  function wifiRow(n) {
    const level = n.signal >= 67 ? 3 : n.signal >= 34 ? 2 : 1;
    const busy = WF.busy === n.ssid;
    const err = WF.err && WF.err.ssid === n.ssid ? WF.err.msg : '';
    const sub = busy ? 'Conectando…' : err || (n.connected ? 'Conectado' : '');
    const row = h('div', {
      class: 'cx-pl-row cx-mac-row' + (n.connected ? ' on' : '') + (WF.ask === n.ssid ? ' sel' : ''),
      title: n.enterprise && !n.known ? 'Red de empresa: se conecta en la ventana de Windows' : '',
      onClick: () => pickWifi(n),
    },
      h('span', { class: 'cx-pl-ico' + (busy ? ' busy' : '') }, wifiGlyph(level)),
      h('div', { class: 'stack grow' }, h('span', { class: 'cx-mac-name' }, n.ssid), sub ? h('span', { class: 'lbl' + (err ? ' cx-err' : '') }, sub) : null),
      n.connected ? h('button', { class: 'cx-mac-mini', onClick: stop(disconnectWifi) }, 'Desconectar') : null,
      busy ? spinner() : n.secure ? h('span', { class: 'cx-lock', title: 'Protegida con contraseña' }, icon('cx-lock')) : null);
    return WF.ask === n.ssid ? [row, pwForm(n)] : row;
  }
  function wifiPanel(body) {
    const d = RADIOS[0];
    const { main, drawSwitch } = macPanel(body, d, 'Ajustes de Wi-Fi…');
    const typing = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('.cx-mac-pw')); };
    const draw = () => {
      drawSwitch();
      if (WF.ask && typing()) return; // no rehacer la lista mientras se escribe la contraseña
      const r = WF.data;
      if (RS[d.k] === false) { main.replaceChildren(note('El Wi-Fi está desactivado.')); return; }
      if (!r) { main.replaceChildren(h('div', { class: 'cx-mac-note row' }, spinner(), 'Buscando redes…')); return; }
      if (r.noAdapter) { main.replaceChildren(note('Este equipo no tiene Wi-Fi.')); return; }
      if (r.denied) {
        main.replaceChildren(note('Windows solo enseña las redes Wi-Fi a las apps con permiso de ubicación.',
          h('button', { class: 'btn', style: { marginTop: '10px' }, onClick: () => settings('ms-settings:privacy-location') }, 'Abrir permisos de ubicación')));
        return;
      }
      const nets = r.networks || [];
      const known = nets.filter((n) => n.known || n.connected);
      const other = nets.filter((n) => !(n.known || n.connected));
      const sec = (title, extra) => h('div', { class: 'cx-mac-sec' }, title, extra || null);
      main.replaceChildren(...[
        known.length ? [sec(known.length === 1 ? 'Red conocida' : 'Redes conocidas'), h('div', { class: 'cx-plist' }, known.map(wifiRow))] : null,
        sec('Otras redes', WF.scanning ? spinner() : null),
        other.length ? h('div', { class: 'cx-plist' }, other.map(wifiRow)) : note(WF.scanning ? 'Buscando…' : 'No hay más redes cerca.'),
      ].flat().filter(Boolean));
    };
    let wasOn = RS.wifi;
    const offs = [
      bus.on('cx:wifi', draw),
      bus.on('cx:radios', () => { if (RS.wifi && wasOn === false) { WF.data = null; setTimeout(() => loadWifi(true), 1500); } wasOn = RS.wifi; draw(); }),
    ];
    draw();
    pollRadios(true);
    loadWifi(false).then(() => loadWifi(true));
    const t1 = setInterval(() => { if (!WF.busy) loadWifi(false); }, 4000);
    const t2 = setInterval(() => { if (!WF.busy && !WF.ask) loadWifi(true); }, 15000);
    return () => { offs.forEach((f) => f()); clearInterval(t1); clearInterval(t2); WF.ask = null; WF.err = null; };
  }

  // ───────── Bluetooth ─────────
  const BT = { data: null, busy: null, err: null };
  const emitBT = () => bus.emit('cx:bt', BT);
  async function loadBt() { const r = await call('btList'); if (r) BT.data = r; emitBT(); }
  // Tipo de dispositivo: por su clase Bluetooth y, si no la tiene (Bluetooth LE), por el nombre
  function btIcon(d) {
    const major = (d.cod >> 8) & 0x1f, minor = (d.cod >> 2) & 0x3f, n = d.name.toLowerCase();
    if (major === 4) return minor === 5 || minor === 7 ? 'cx-spkd' : 'cx-hp';
    if (major === 2 || /iphone|phone|galaxy|pixel|m[oó]vil|xiaomi|redmi|android/.test(n)) return 'cx-phone';
    if (major === 5) return ((minor >> 4) & 3) === 1 ? 'cx-kbd' : 'cx-mouse';
    if (major === 1) return 'cx-desk';
    if (major === 7 || /watch|reloj/.test(n)) return 'cx-watch';
    if (/mouse|rat[oó]n|trackpad|\bmx\b/.test(n)) return 'cx-mouse';
    if (/keyboard|teclado|keys\b/.test(n)) return 'cx-kbd';
    if (/airpods|buds|headphone|headset|auricular|beats|\bwh-|\bwf-/.test(n)) return 'cx-hp';
    if (/speaker|altavoz|jbl|flip|charge|boom|soundlink|sonos|bose/.test(n)) return 'cx-spkd';
    return 'cx-bt';
  }
  // Un mismo aparato puede salir varias veces (clásico + LE, emparejado dos veces…): uno por nombre
  function btDevices() {
    const out = [], seen = new Map();
    for (const d of (BT.data && BT.data.devices) || []) {
      const k = d.name.toLowerCase();
      const o = seen.get(k);
      if (o) { o.connected = o.connected || d.connected; if (!o.audio && d.audio) { o.audio = true; o.id = d.id; o.cod = d.cod; } continue; }
      const c = { ...d }; seen.set(k, c); out.push(c);
    }
    return out.sort((a, b) => b.connected - a.connected);
  }
  async function pickBt(dev) {
    if (BT.busy) return;
    if (!dev.audio) { settings('ms-settings:bluetooth'); return; } // ratones, teclados, móviles: se conectan solos o desde Windows
    BT.busy = dev.id; BT.err = null; emitBT();
    const r = (await call('btConnect', dev.id, !dev.connected)) || { ok: false };
    BT.busy = null;
    if (!r.ok) BT.err = { id: dev.id, msg: r.error || 'No se ha podido' };
    else toast(dev.connected ? `«${dev.name}» desconectado` : `«${dev.name}» conectado`);
    Data.drop('audio');
    await loadBt();
  }
  function btPanel(body) {
    const d = RADIOS[1];
    const { main, drawSwitch } = macPanel(body, d, 'Ajustes de Bluetooth…');
    const draw = () => {
      drawSwitch();
      if (RS[d.k] === false) { main.replaceChildren(note('El Bluetooth está desactivado.')); return; }
      if (!BT.data) { main.replaceChildren(h('div', { class: 'cx-mac-note row' }, spinner(), 'Cargando dispositivos…')); return; }
      const devs = btDevices();
      if (!devs.length) { main.replaceChildren(note('No hay dispositivos emparejados.')); return; }
      main.replaceChildren(h('div', { class: 'cx-mac-sec' }, 'Dispositivos'), h('div', { class: 'cx-plist' }, devs.map((dev) => {
        const busy = BT.busy === dev.id;
        const err = BT.err && BT.err.id === dev.id ? BT.err.msg : '';
        const sub = busy ? (dev.connected ? 'Desconectando…' : 'Conectando…') : err || (dev.connected ? 'Conectado' : '');
        const ic = h('span', { class: 'cx-pl-ico' + (busy ? ' busy' : '') });
        setIco(ic, btIcon(dev));
        return h('div', {
          class: 'cx-pl-row cx-mac-row' + (dev.connected ? ' on' : ''),
          title: dev.audio ? (dev.connected ? 'Clic para desconectar' : 'Clic para conectar') : 'Se conecta desde Configuración de Windows',
          onClick: () => pickBt(dev),
        },
          ic,
          h('div', { class: 'stack grow' }, h('span', { class: 'cx-mac-name' }, dev.name), sub ? h('span', { class: 'lbl' + (err ? ' cx-err' : '') }, sub) : null),
          busy ? spinner() : null);
      })));
    };
    let wasOn = RS.bluetooth;
    const offs = [
      bus.on('cx:bt', draw),
      bus.on('cx:radios', () => { if (RS.bluetooth && wasOn === false) setTimeout(loadBt, 1500); wasOn = RS.bluetooth; draw(); }),
    ];
    draw();
    pollRadios(true);
    loadBt();
    const t = setInterval(() => { if (!BT.busy) loadBt(); }, 3000);
    return () => { offs.forEach((f) => f()); clearInterval(t); BT.err = null; };
  }

  // Tiles sueltos (catálogo → Control): un botón redondo que abre su lista
  for (const [id, idx, panel] of [['wifi', 0, wifiPanel], ['bluetooth', 1, btPanel]]) {
    const d = RADIOS[idx];
    defineWidget(id, {
      name: d.name,
      width: 320,
      mount(tile, ctx) {
        tile.classList.add('cx', 'cx-mini', 'cx-radio1');
        const b = h('span', { class: 'cx-rb' });
        setIco(b, d.ico);
        tile.append(b);
        const draw = () => {
          b.classList.toggle('on', RS[d.k] === true);
          tile.classList.toggle('na', RS.loaded && RS[d.k] == null);
          tile.title = `${d.name}: ${radioStatus(RS[d.k]).toLowerCase()}`;
        };
        ctx.on('cx:radios', draw);
        draw();
        ctx.every(2000, () => pollRadios());
      },
      popover: panel,
    });
  }

  // ════════════════════ Volumen ════════════════════
  const AU = { ok: false, loaded: false, volume: 0, muted: false, device: '', userAt: 0 };
  const emitAU = () => bus.emit('cx:audio', AU);
  async function pollAudio(force) {
    const r = await fetchK('audio', force ? 0 : 900, 'audio');
    if (recent(AU)) return;
    AU.loaded = true;
    AU.ok = !!(r && r.ok);
    if (AU.ok) { AU.volume = Math.round(clamp(Number(r.volume) || 0)); AU.muted = !!r.muted; AU.device = String(r.device || ''); }
    emitAU();
  }
  const pushVol = throttle((v) => call('audioSet', v), 60);
  function setVolume(v, final) {
    if (!AU.ok) return;
    v = Math.round(clamp(v));
    AU.userAt = Date.now();
    if (AU.muted && v > 0 && v !== AU.volume) { AU.muted = false; call('audioMute', false); }
    AU.volume = v;
    emitAU();
    pushVol(v, final);
    if (final) Data.drop('audio');
  }
  function toggleMute() {
    if (!AU.ok) return;
    AU.muted = !AU.muted; AU.userAt = Date.now(); emitAU();
    call('audioMute', AU.muted).then(() => Data.drop('audio'));
  }
  const spkIcon = () => (!AU.ok ? 'cx-spk2' : AU.muted ? 'cx-spkx' : AU.volume === 0 ? 'cx-spk0' : AU.volume < 34 ? 'cx-spk1' : AU.volume < 67 ? 'cx-spk2' : 'cx-spk3');
  const shortDev = (s) => { const i = s.indexOf(' ('); return i >= 3 ? s.slice(0, i) : s; };

  defineWidget('audio', {
    name: 'Volumen',
    width: 320,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-au');
      const icoB = h('button', { class: 'cx-au-ico cx-stop', onClick: stop(toggleMute) });
      const name = h('div', { class: 'cx-au-name' });
      const val = h('div', { class: 'cx-au-val' });
      const sl = slider(setVolume);
      tile.append(h('div', { class: 'cx-au-top' }, icoB, name, val), sl);
      wheel(tile, (d) => setVolume(AU.volume + d, false));
      const draw = () => {
        const ok = AU.ok;
        tile.classList.toggle('na', AU.loaded && !ok);
        tile.classList.toggle('muted', ok && AU.muted);
        setIco(icoB, spkIcon());
        icoB.title = !ok ? 'Audio no disponible' : AU.muted ? 'Activar sonido' : 'Silenciar';
        name.textContent = ok ? shortDev(AU.device) || 'Altavoces' : AU.loaded ? 'Sin audio' : '–';
        name.title = ok ? AU.device : '';
        val.textContent = !ok ? '–' : AU.muted ? 'Silenciado' : AU.volume + '%';
        sl.classList.toggle('off', !ok);
        sl.classList.toggle('muted', ok && AU.muted);
        sl.set(ok ? AU.volume : 0);
      };
      ctx.on('cx:audio', draw);
      draw();
      ctx.every(2000, () => pollAudio());
    },
    popover(body) {
      const dev = h('div', { class: 'muted ellipsis', style: { fontSize: '12px', maxWidth: '190px' } });
      const muteB = h('button', { class: 'cx-pbtn', onClick: toggleMute });
      const sl = slider(setVolume);
      sl.classList.add('lg');
      const val = h('b', { class: 'cx-num cx-pval' });
      const row = h('div', { class: 'cx-prow' }, muteB, sl, val);
      wheel(row, (d) => setVolume(AU.volume + d, false));
      const micBox = h('div');
      body.append(
        h('div', { class: 'pop-title' }, h('h3', {}, 'Sonido'), dev),
        row, micBox,
        h('div', { class: 'footer' }, linkBtn('Ajustes de sonido', 'ms-settings:sound', 'cx-spk3'), linkBtn('Mezclador', 'ms-settings:apps-volume')),
      );
      const draw = () => {
        const ok = AU.ok;
        dev.textContent = ok ? AU.device || 'Altavoces' : 'Audio no disponible';
        dev.title = dev.textContent;
        setIco(muteB, spkIcon());
        muteB.classList.toggle('mute', ok && AU.muted);
        muteB.title = AU.muted ? 'Activar sonido' : 'Silenciar';
        val.textContent = !ok ? '–' : AU.muted ? 'Silenciado' : AU.volume + '%';
        sl.classList.toggle('off', !ok);
        sl.classList.toggle('muted', ok && AU.muted);
        sl.set(ok ? AU.volume : 0);
      };
      const drawMic = () => {
        if (!MI.ok) { micBox.replaceChildren(); return; }
        const ic = h('span', { class: 'cx-pl-ico' + (MI.muted ? ' mute' : '') });
        setIco(ic, MI.muted ? 'cx-micx' : 'cx-mic');
        micBox.replaceChildren(h('div', { class: 'section card cx-pl-row', style: { padding: '10px 12px' } }, ic,
          h('div', { class: 'stack grow' }, h('b', { style: { fontSize: '13px' } }, 'Micrófono'), h('span', { class: 'lbl ellipsis', title: MI.device }, MI.muted ? 'Silenciado' : MI.device || 'Activado')),
          switchEl(!MI.muted, false, toggleMic)));
      };
      draw(); drawMic();
      const offs = [bus.on('cx:audio', draw), bus.on('cx:mic', drawMic)];
      pollAudio(true); pollMic(true);
      return () => offs.forEach((f) => f());
    },
  });

  // ════════════════════ Micrófono (+ silenciar altavoces) ════════════════════
  const MI = { ok: false, loaded: false, muted: false, device: '', userAt: 0 };
  async function pollMic(force) {
    const r = await fetchK('mic', force ? 0 : 1500, 'mic');
    if (recent(MI)) return;
    MI.loaded = true;
    MI.ok = !!(r && r.ok);
    if (MI.ok) { MI.muted = !!r.muted; MI.device = String(r.device || ''); }
    bus.emit('cx:mic', MI);
  }
  function toggleMic() {
    if (!MI.ok) { settings('ms-settings:sound'); return; }
    MI.muted = !MI.muted; MI.userAt = Date.now(); bus.emit('cx:mic', MI);
    call('micMute', MI.muted).then(() => Data.drop('mic'));
  }

  defineWidget('mic', {
    name: 'Micrófono',
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-mic');
      const micB = h('button', { class: 'cx-rb cx-stop', onClick: stop(toggleMic) });
      const spkB = h('button', { class: 'cx-rb cx-stop', onClick: stop(toggleMute) });
      tile.append(micB, spkB);
      const draw = () => {
        setIco(micB, MI.ok && MI.muted ? 'cx-micx' : 'cx-mic');
        micB.classList.toggle('mute', MI.ok && MI.muted);
        micB.classList.toggle('na', MI.loaded && !MI.ok);
        micB.title = !MI.ok ? 'Micrófono no disponible' : MI.muted ? `Activar micrófono (${MI.device || 'micrófono'})` : `Silenciar micrófono (${MI.device || 'micrófono'})`;
        setIco(spkB, AU.ok && AU.muted ? 'cx-spkx' : 'cx-spk2');
        spkB.classList.toggle('mute', AU.ok && AU.muted);
        spkB.classList.toggle('na', AU.loaded && !AU.ok);
        spkB.title = !AU.ok ? 'Audio no disponible' : AU.muted ? 'Activar sonido' : 'Silenciar sonido';
      };
      ctx.on('cx:mic', draw);
      ctx.on('cx:audio', draw);
      draw();
      ctx.every(2000, () => pollMic());
      ctx.every(2000, () => pollAudio());
    },
  });

  // ════════════════════ Brillo ════════════════════
  const BR = { ok: false, loaded: false, value: 0, userAt: 0 };
  async function pollBright(force) {
    const r = await fetchK('brightness', force ? 0 : 3000, 'brightness');
    if (recent(BR)) return;
    BR.loaded = true;
    BR.ok = !!(r && r.ok);
    if (BR.ok) BR.value = Math.round(clamp(Number(r.value) || 0));
    bus.emit('cx:bright', BR);
  }
  const pushBright = throttle((v) => call('brightnessSet', v), 80);
  function setBright(v, final) {
    if (!BR.ok) return;
    BR.value = Math.round(clamp(v)); BR.userAt = Date.now();
    bus.emit('cx:bright', BR);
    pushBright(BR.value, final);
    if (final) Data.drop('brightness');
  }

  defineWidget('brightness', {
    name: 'Brillo',
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-au', 'cx-br');
      const ic = h('span', { class: 'cx-au-ico' });
      setIco(ic, 'cx-sun');
      const val = h('div', { class: 'cx-au-val' });
      const sl = slider(setBright);
      tile.append(h('div', { class: 'cx-au-top' }, ic, h('div', { class: 'cx-au-name' }, 'Brillo'), val), sl);
      wheel(tile, (d) => setBright(BR.value + d, false));
      const draw = () => {
        const na = BR.loaded && !BR.ok;
        tile.classList.toggle('na', na);
        tile.title = na ? 'Solo en portátiles' : '';
        val.textContent = BR.ok ? BR.value + '%' : '–';
        sl.classList.toggle('off', !BR.ok);
        sl.set(BR.ok ? BR.value : 0);
      };
      ctx.on('cx:bright', draw);
      draw();
      ctx.every(4000, () => pollBright());
    },
  });

  // ════════════════════ No molestar ════════════════════
  const DN = { ok: false, loaded: false, on: false, userAt: 0 };
  defineWidget('dnd', {
    name: 'No molestar',
    mount(tile, ctx) {
      const b = miniTile(tile, 'cx-dnd', 'No molestar', 'cx-moon', async () => {
        if (!DN.ok) { settings('ms-settings:notifications'); return; }
        DN.on = !DN.on; DN.userAt = Date.now(); bus.emit('cx:dnd', DN);
        const r = await call('dndSet', DN.on);
        if (!r || r.ok === false) { DN.on = !DN.on; DN.userAt = 0; bus.emit('cx:dnd', DN); toast('No se pudo cambiar «No molestar»'); }
        Data.drop('dnd');
      });
      const draw = () => {
        b.classList.toggle('on', DN.ok && DN.on);
        setIco(b, DN.ok && DN.on ? 'cx-moonf' : 'cx-moon');
        tile.classList.toggle('na', DN.loaded && !DN.ok);
        tile.title = !DN.ok ? 'No molestar (abrir Configuración)' : DN.on ? 'No molestar: activado' : 'No molestar: desactivado';
      };
      ctx.on('cx:dnd', draw);
      draw();
      ctx.every(4000, async () => {
        const r = await fetchK('dnd', 3000, 'dnd');
        if (recent(DN, 3000)) return;
        DN.loaded = true; DN.ok = !!(r && r.ok); DN.on = DN.ok && !!r.on;
        bus.emit('cx:dnd', DN);
      });
    },
  });

  // ════════════════════ Centro de notificaciones ════════════════════
  defineWidget('notifications', {
    name: 'Notificaciones',
    mount(tile) { miniTile(tile, 'cx-notif', 'Centro de notificaciones', 'cx-bell', () => call('keys', 'win+n')); },
  });

  // ════════════════════ Idioma del teclado ════════════════════
  defineWidget('lang', {
    name: 'Idioma',
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-lang', 'clickable');
      const code = h('span', { class: 'cx-lang-code' }, '–');
      tile.append(code);
      const show = (r) => {
        const ok = r && r.ok && r.code;
        code.textContent = ok ? String(r.code).toUpperCase().slice(0, 4) : '–';
        tile.title = ok ? `${r.name || r.code} · clic para cambiar` : 'Idioma del teclado';
      };
      const poll = async (force) => show(await fetchK('lang', force ? 0 : 1200, 'lang'));
      tile.addEventListener('click', async () => {
        const r = await call('langNext');
        if (r && r.ok && r.code) show(r);
        Data.drop('lang');
        setTimeout(() => poll(true), 250);
      });
      ctx.every(1500, () => poll());
    },
  });

  // ════════════════════ Bandeja (muestra la barra de Windows un momento) ════════════════════
  const TRAY = { on: false, t: null };
  defineWidget('tray', {
    name: 'Bandeja',
    mount(tile, ctx) {
      const b = miniTile(tile, 'cx-tray', 'Iconos de la bandeja', 'cx-up', () => {
        TRAY.on = !TRAY.on;
        call('taskbarPeek', TRAY.on);
        clearTimeout(TRAY.t);
        if (TRAY.on) TRAY.t = setTimeout(() => { TRAY.on = false; bus.emit('cx:tray'); }, 20000);
        bus.emit('cx:tray');
      });
      const draw = () => {
        tile.classList.toggle('on', TRAY.on);
        b.classList.toggle('on', TRAY.on);
        tile.title = TRAY.on ? 'Ocultar la barra de Windows' : 'Iconos de la bandeja (muestra la barra de Windows)';
      };
      ctx.on('cx:tray', draw);
      draw();
    },
  });

  // ════════════════════ Claro / oscuro ════════════════════
  const TH = { ok: false, loaded: false, light: false, userAt: 0 };
  defineWidget('themetoggle', {
    name: 'Claro / oscuro',
    mount(tile, ctx) {
      const b = miniTile(tile, 'cx-theme', 'Claro / oscuro', 'cx-half', async () => {
        if (!TH.ok) { settings('ms-settings:colors'); return; }
        TH.light = !TH.light; TH.userAt = Date.now(); bus.emit('cx:theme', TH);
        const r = await call('themeSet', TH.light);
        if (!r || r.ok === false) { TH.light = !TH.light; TH.userAt = 0; bus.emit('cx:theme', TH); toast('No se pudo cambiar el tema'); }
        Data.drop('themeMode');
      });
      const draw = () => {
        setIco(b, TH.ok && TH.light ? 'cx-sun' : 'cx-half');
        tile.classList.toggle('na', TH.loaded && !TH.ok);
        tile.title = !TH.ok ? 'Claro / oscuro (abrir Configuración)' : TH.light ? 'Modo claro · clic para oscuro' : 'Modo oscuro · clic para claro';
      };
      ctx.on('cx:theme', draw);
      draw();
      ctx.every(5000, async () => {
        const r = await fetchK('themeMode', 4000, 'themeMode');
        if (recent(TH, 4000)) return;
        TH.loaded = true; TH.ok = !!(r && r.ok); TH.light = TH.ok && !!r.light;
        bus.emit('cx:theme', TH);
      });
    },
  });

  // ════════════════════ Mostrar escritorio ════════════════════
  defineWidget('desktop', {
    name: 'Mostrar escritorio',
    mount(tile) { miniTile(tile, 'cx-desk', 'Mostrar escritorio', 'cx-desk', () => call('keys', 'win+d')); },
  });
})();
