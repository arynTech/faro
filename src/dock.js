// Faro — el dock: render, diseño (dock / barra), tamaño en vivo, efecto lupa, clic a través, auto-ocultar, menú
(() => {
  const dockEl = $('#dock'), wrap = $('#dock-wrap'), labelEl = $('#label'), popEl = $('#popover');
  let cfg = null, timers = [], offs = [], tileRO = null;
  let preview = null, previewTimer = null; // vista previa desde Ajustes (sin guardar)
  let drag = null;                          // arrastre del separador para cambiar el tamaño

  const THEMES = [
    { id: 'liquid', name: 'Liquid Glass' }, { id: 'ios', name: 'iOS Glass' },
    { id: 'black', name: 'Negro' }, { id: 'white', name: 'Blanco' }, { id: 'midnight', name: 'Medianoche' },
  ];
  const SIZES = [[44, 'Pequeño'], [54, 'Mediano'], [66, 'Grande']];
  // claves que solo cambian el aspecto: se aplican sin volver a pintar los widgets (sin parpadeo)
  const LOOK_KEYS = new Set(['theme', 'accent', 'iconSize', 'size', 'position', 'layout', 'magnify', 'autoHide',
    'hideTaskbar', 'autostart', 'taskbarOriginalState']);
  const MIN_SZ = 32, MAX_SZ = 96, FIT_MIN = 24;
  const HIDE_DELAY = 250;
  const EDGE_PX = 10;   // franja del borde de la pantalla que hace aparecer el dock

  const clampSz = (v) => Math.max(MIN_SZ, Math.min(MAX_SZ, Math.round(Number(v) || 54)));
  const look = () => {
    let L = preview ? { ...cfg, ...preview } : cfg;
    if (drag) L = { ...L, iconSize: drag.v };
    return L;
  };
  const wantSize = () => { const L = look(); return clampSz(L.iconSize || ({ S: 44, M: 54, L: 66 })[L.size] || 54); };
  const isTop = () => document.body.dataset.pos === 'top';
  const isBar = () => document.body.dataset.layout === 'bar';
  let effSz = 0; // tamaño real aplicado (puede ser menor que el pedido si no cabe)
  const sz = () => effSz || 54;
  const hidden = () => wrap.classList.contains('hidden');

  window.Dock = {
    ctx: null,
    THEMES,
    label(item) {
      if (!item || !item.dataset.name || drag || (Pop.anchor && Pop.anchor === item)) { labelEl.classList.remove('show'); return; }
      labelEl.textContent = item.dataset.name;
      const r = item.getBoundingClientRect();
      labelEl.style.left = (r.left + r.width / 2) + 'px';
      labelEl.style.top = isTop() ? (r.bottom + 12) + 'px' : (r.top - 38) + 'px';
      labelEl.classList.add('show');
    },
    relayout() {
      if (!magnifying) { fit(); measureBase(); }
      Glass.update();
      if (Pop.id) Pop.place();
    },
    show() { showDock(); },
    scheduleHide() { scheduleHide(); },
    get layout() { return isBar() ? 'bar' : 'dock'; },
    get size() { return sz(); },
  };

  function every(ms, fn) {
    const run = () => { try { const r = fn(); if (r && r.catch) r.catch((e) => console.warn(e)); } catch (e) { console.warn(e); } };
    run();
    timers.push(setInterval(run, ms));
  }

  // ───────── Aspecto: tema, acento, posición, diseño y tamaño ─────────
  function applyLook() {
    const L = look(), b = document.body;
    b.dataset.theme = L.theme || 'liquid';
    b.dataset.pos = L.position === 'top' ? 'top' : 'bottom';
    b.dataset.layout = L.layout === 'bar' ? 'bar' : 'dock';
    document.documentElement.style.setProperty('--accent', L.accent || '#ff5a36');
    if (isBar() || !L.magnify) unmagnify(true);
    fit();
    measureBase();
    Glass.update();
    if (Pop.id) Pop.place();
  }

  // Ajustar al ancho: como en el Mac, si no cabe todo, los iconos se hacen más pequeños
  function setSz(px) {
    if (px === effSz) return;
    effSz = px;
    document.body.style.setProperty('--sz', px + 'px');
  }
  function flexItems(el, out = []) {
    for (const c of el.children) {
      if (c.classList.contains('glass')) continue;
      const cs = getComputedStyle(c);
      if (cs.display === 'contents') flexItems(c, out);
      else if (cs.display !== 'none' && cs.position !== 'absolute') out.push(c);
    }
    return out;
  }
  function needWidth() {
    const items = flexItems(dockEl);
    const cs = getComputedStyle(dockEl);
    const gap = parseFloat(cs.columnGap) || 0;
    let w = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + gap * Math.max(0, items.length - 1);
    for (const el of items) {
      // los espacios flexibles guardan un hueco mínimo para que se sigan viendo los grupos
      if (el.classList.contains('spacer')) { w += sz() * 0.5; continue; }
      const m = getComputedStyle(el);
      w += el.offsetWidth + (parseFloat(m.marginLeft) || 0) + (parseFloat(m.marginRight) || 0);
    }
    return w;
  }
  function availWidth() {
    if (isBar()) return dockEl.clientWidth;
    // en modo dock dejamos sitio para que la lupa pueda crecer
    return window.innerWidth - 24 - (look().magnify ? sz() * 1.8 : 0);
  }
  let fitting = false;
  function fit() {
    if (fitting || magnifying || !cfg) return;
    fitting = true;
    dockEl.classList.add('no-anim');
    try {
      let s = wantSize();
      setSz(s);
      for (let i = 0; i < 4; i++) {
        const need = needWidth(), avail = availWidth();
        if (need <= avail + 0.5 || s <= FIT_MIN) break;
        s = Math.max(FIT_MIN, Math.min(s - 1, Math.floor((s * avail) / need)));
        setSz(s);
      }
      void dockEl.offsetWidth;
    } finally {
      dockEl.classList.remove('no-anim');
      fitting = false;
    }
  }
  let fitQueued = false;
  function queueFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; Dock.relayout(); });
  }

  // ───────── Pintar los widgets ─────────
  function render() {
    Pop.close();
    timers.forEach(clearInterval); timers = [];
    offs.forEach((f) => f()); offs = [];
    if (tileRO) tileRO.disconnect();
    dockEl.innerHTML = '';
    Glass.attach(dockEl);
    Dock.ctx = { cfg, every, on: (ev, fn) => offs.push(bus.on(ev, fn)) };
    for (const id of cfg.widgets || []) {
      const w = Widgets[id];
      if (!w || !w.mount) continue;
      const tile = h('div', { class: 'tile', 'data-widget': id });
      dockEl.append(tile);
      try { w.mount(tile, Dock.ctx); } catch (e) { console.error(id, e); tile.remove(); continue; }
      if (tile.isConnected && w.popover && tile.classList.contains('tile')) {
        tile.classList.add('clickable');
        tile.addEventListener('click', () => Pop.toggle(id, tile));
      }
    }
    // si un widget cambia de ancho (p. ej. empieza a sonar música), recalcular si cabe todo
    tileRO = new ResizeObserver(queueFit);
    for (const c of dockEl.children) if (!c.classList.contains('glass')) tileRO.observe(c);
    requestAnimationFrame(() => Dock.relayout());
  }

  // ───────── Efecto lupa (como el Dock del Mac) ─────────
  let base = [], magnifying = false;
  const canMagnify = () => !!(cfg && look().magnify) && !isBar() && !drag;
  function measureBase() {
    base = [...dockEl.querySelectorAll('.item')].map((el) => {
      const r = el.getBoundingClientRect();
      return { el, cx: r.left + r.width / 2 };
    });
  }
  function magnify(x) {
    const M = 1.7, R = sz() * 2.7;
    if (!magnifying) { measureBase(); magnifying = true; }
    for (const b of base) {
      const d = Math.abs(x - b.cx);
      const s = d < R ? 1 + (M - 1) * (Math.cos((Math.PI * d) / R) + 1) / 2 : 1;
      b.el.style.setProperty('--s', s.toFixed(3));
    }
  }
  function unmagnify(now) {
    if (!magnifying) return;
    for (const b of base) b.el.style.setProperty('--s', 1);
    magnifying = false;
    if (now) return;
    setTimeout(() => { if (!magnifying) Dock.relayout(); }, 200);
  }

  // ───────── Clic a través de la parte transparente ─────────
  let interactive = false;
  function setInteractive(on) {
    if (on === interactive) return;
    interactive = on;
    api.setIgnore(!on);
  }

  // ───────── Auto-ocultar (rápido: 250 ms, sale en 0,2 s, aparece al instante en el borde) ─────────
  let hideTimer = null;
  const inputFocused = () => {
    const a = document.activeElement;
    return !!(a && a !== document.body && dockEl.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && document.hasFocus());
  };
  const holding = () => !!(preview || drag || Pop.id || inputFocused());
  function showDock() { clearTimeout(hideTimer); hideTimer = null; wrap.classList.remove('hidden'); }
  function scheduleHide() {
    if (!cfg || !look().autoHide || holding() || hideTimer || hidden()) return;
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (holding() || !look().autoHide) return;
      wrap.classList.add('hidden'); unmagnify(); Dock.label(null);
    }, HIDE_DELAY);
  }

  window.addEventListener('mousemove', (e) => {
    if (drag) { onDrag(e); return; }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const inDock = !!(el && el.closest('.dock'));
    const inPop = !!(el && el.closest('.popover'));
    setInteractive(inDock || inPop);

    // banda de la lupa: a lo ancho del dock y un poco por encima (donde crecen los iconos)
    const dr = dockEl.getBoundingClientRect();
    const extra = isBar() ? 0 : sz() * 0.8;
    const inBand = e.clientX >= dr.left - 6 && e.clientX <= dr.right + 6 &&
      (isTop() ? e.clientY >= dr.top && e.clientY <= dr.bottom + extra : e.clientY >= dr.top - extra && e.clientY <= dr.bottom);
    // con el selector de ventanas abierto la lupa se queda quieta: así el icono no se mueve bajo el ratón
    if (Pop.id === '__winpick') { /* congelada */ }
    else if (canMagnify() && inBand && !hidden() && !Pop.id) magnify(e.clientX);
    else unmagnify();

    Dock.label(inDock && !Pop.id ? el.closest('.item') : null);

    if (cfg && look().autoHide) {
      const edge = isTop() ? e.clientY <= EDGE_PX : e.clientY >= window.innerHeight - EDGE_PX;
      if (inDock || inPop || edge || (inBand && !hidden())) showDock(); else scheduleHide();
    }
  });
  document.addEventListener('mouseleave', () => { if (drag) return; unmagnify(); Dock.label(null); scheduleHide(); });

  // ───────── Arrastrar el separador arriba/abajo cambia el tamaño (como en el Mac) ─────────
  dockEl.addEventListener('mousedown', (e) => {
    const sep = e.button === 0 && e.target.closest && e.target.closest('.sep');
    if (!sep || !dockEl.contains(sep)) return;
    e.preventDefault(); e.stopPropagation();
    unmagnify(true);
    Pop.close();
    // se parte del tamaño que se ve (puede ser menor que el pedido si el dock está lleno)
    const start = clampSz(Math.min(wantSize(), sz()));
    drag = { y: e.clientY, start, v: start };
    setInteractive(true);
    document.body.classList.add('resizing');
    Dock.label(null);
    showDock();
  });
  function onDrag(e) {
    const dy = isTop() ? e.clientY - drag.y : drag.y - e.clientY;
    const v = clampSz(drag.start + dy * 0.75);
    if (v !== drag.v) { drag.v = v; applyLook(); }
  }
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    // se guarda el tamaño que se ve (si el dock está lleno no crece más) · un clic sin mover no cambia nada
    const v = clampSz(Math.min(drag.v, sz())), changed = v !== drag.start;
    if (changed) {
      cfg = { ...cfg, iconSize: v }; // se aplica ya; la config guardada llega enseguida con el mismo valor
      if (Dock.ctx) Dock.ctx.cfg = cfg;
    }
    drag = null;
    document.body.classList.remove('resizing');
    applyLook();
    if (changed) api.setConfig({ iconSize: v });
  });

  // ───────── Menú del clic derecho en el dock ─────────
  dockEl.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    const host = e.target.closest('[data-widget]');
    const wid = host && host.dataset.widget;
    const size = clampSz(cfg.iconSize);
    const items = [
      { id: 'widgets', label: 'Widgets…' },
      { label: 'Diseño', submenu: [
        { id: 'layout:dock', label: 'Dock (estilo Mac)', checked: cfg.layout !== 'bar', radio: true },
        { id: 'layout:bar', label: 'Barra', checked: cfg.layout === 'bar', radio: true },
      ] },
      { label: 'Estilo', submenu: THEMES.map((t) => ({ id: 'theme:' + t.id, label: t.name, checked: cfg.theme === t.id, radio: true })) },
      { label: 'Tamaño', submenu: [
        ...SIZES.map(([px, n]) => ({ id: 'size:' + px, label: n, checked: size === px })),
        { type: 'separator' },
        { id: 'size:custom', label: `Personalizado (${size} px)…` },
      ] },
      { label: 'Posición', submenu: [{ id: 'pos:bottom', label: 'Abajo', checked: cfg.position !== 'top', radio: true }, { id: 'pos:top', label: 'Arriba', checked: cfg.position === 'top', radio: true }] },
      { type: 'separator' },
      { id: 'magnify', label: 'Ampliación', checked: !!cfg.magnify, enabled: cfg.layout !== 'bar' },
      { id: 'autohide', label: 'Ocultar automáticamente', checked: !!cfg.autoHide },
      { id: 'running', label: 'Mostrar apps abiertas', checked: !!cfg.showRunning },
      { id: 'taskbar', label: 'Ocultar la barra de tareas de Windows', checked: !!cfg.hideTaskbar },
      { type: 'separator' },
    ];
    if (wid && wid !== 'apps') {
      const meta = (window.FARO_WIDGET_META || {})[wid];
      const name = (meta && meta.name) || (Widgets[wid] || {}).name || wid;
      items.push({ id: 'remove', label: `Quitar «${name}» del Dock` }, { type: 'separator' });
    }
    items.push({ id: 'settings', label: 'Ajustes de Faro…' }, { id: 'quit', label: 'Salir de Faro' });
    const r = await api.menu(items);
    if (!r) return;
    if (r === 'widgets') api.openSettings('widgets');
    else if (r.startsWith('layout:')) api.setConfig({ layout: r.slice(7) });
    else if (r.startsWith('theme:')) api.setConfig({ theme: r.slice(6) });
    else if (r === 'size:custom') api.openSettings('dock');
    else if (r.startsWith('size:')) api.setConfig({ iconSize: Number(r.slice(5)) });
    else if (r.startsWith('pos:')) api.setConfig({ position: r.slice(4) });
    else if (r === 'magnify') api.setConfig({ magnify: !cfg.magnify });
    else if (r === 'autohide') api.setConfig({ autoHide: !cfg.autoHide });
    else if (r === 'running') api.setConfig({ showRunning: !cfg.showRunning });
    else if (r === 'taskbar') api.setConfig({ hideTaskbar: !cfg.hideTaskbar });
    else if (r === 'remove') {
      const list = [...cfg.widgets];
      const idx = [...dockEl.querySelectorAll(':scope > [data-widget]')].indexOf(host);
      const at = idx >= 0 && list[idx] === wid ? idx : list.indexOf(wid);
      if (at >= 0) list.splice(at, 1);
      api.setConfig({ widgets: list });
    } else if (r === 'settings') api.openSettings();
    else if (r === 'quit') api.quit();
  });

  // ───────── Eventos ─────────
  api.onBlur(() => Pop.close());
  // aviso del proceso principal: el ratón está en el borde (no depende de los eventos de la ventana)
  if (api.onEdge) api.onEdge(() => { if (cfg && look().autoHide && !wrap.classList.contains('full')) showDock(); });
  api.onFullscreen((full) => { wrap.classList.toggle('full', full); if (full) Pop.close(); });
  api.onScreen((s) => { Glass.scr = s; requestAnimationFrame(() => Dock.relayout()); });
  api.onConfig((c) => {
    const prev = cfg || {};
    cfg = c;
    if (Dock.ctx) Dock.ctx.cfg = cfg;
    const changed = Object.keys({ ...prev, ...c }).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(c[k]));
    if (!changed.length) return;
    applyLook();
    if (changed.some((k) => !LOOK_KEYS.has(k))) render();
    else { bus.emit('look', look()); queueFit(); }
    if (changed.includes('autoHide')) { if (cfg.autoHide) scheduleHide(); else showDock(); }
  });
  // Vista previa en vivo desde Ajustes (deslizador de tamaño, diseño…): null = terminar
  api.onPreview((patch) => {
    clearTimeout(previewTimer);
    preview = patch && typeof patch === 'object' ? { ...(preview || {}), ...patch } : null;
    if (preview) {
      showDock();
      // por si se cierra Ajustes a mitad: la vista previa caduca sola
      previewTimer = setTimeout(() => { preview = null; applyLook(); scheduleHide(); }, 15000);
    }
    applyLook();
    if (!preview) scheduleHide();
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') Pop.close(); });
  window.addEventListener('resize', () => queueFit());
  popEl.addEventListener('transitionend', () => Glass.update());
  wrap.addEventListener('transitionend', () => Glass.update());
  new ResizeObserver(() => { Glass.update(); if (Pop.id) Pop.place(); }).observe(dockEl);
  new ResizeObserver(() => Glass.update()).observe(popEl);
  bus.on('pop', (id) => { if (id) { unmagnify(); Dock.label(null); showDock(); } else scheduleHide(); });

  (async () => {
    cfg = await api.getConfig();
    Glass.scr = await api.screen();
    applyLook();
    render();
    await Glass.load();
    setInterval(() => Glass.load(), 30000);
    if (cfg.autoHide) scheduleHide();
  })();
})();
