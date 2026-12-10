// Apps ancladas + apps abiertas (como el Dock del Mac)
(() => {
  // Identidad de cada app anclada ({ aumid, exe }) y si una ventana es suya (mismas reglas que main.js)
  const identCache = new Map();
  const identOf = (p) => { if (!identCache.has(p)) identCache.set(p, api.ident(p).catch(() => ({ aumid: null, exe: null }))); return identCache.get(p); };
  function matches(id, w) {
    const wa = w.aumid ? w.aumid.toLowerCase() : null;
    if (id.aumid && wa && id.aumid === wa) return true;
    if (!id.exe || w.exe !== id.exe) return false;
    return !(wa && wa !== id.aumid && w.app && w.app.exe && w.app.exe !== id.exe);
  }
  const focusW = (w) => api.focusWin(w.hwnd, w.pid);
  const closeW = (w) => api.closeWin(w.hwnd, w.pid);
  // Apps de la Tienda (WhatsApp, Claude…): ruta 'shell:AppsFolder\<AUMID>'
  const AF = 'shell:AppsFolder\\';
  const aumidOf = (p) => (String(p || '').toLowerCase().startsWith(AF.toLowerCase()) ? p.slice(AF.length).toLowerCase() : null);
  const winPath = (w) => (w.aumid ? AF + w.aumid : w.path);
  const pretty = (n) => n.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  // Apps abiertas que el usuario ha pedido no ver en el dock (Ajustes → Apps del Dock → Apps ocultas)
  const hiddenList = (cfg) => (Array.isArray(cfg.hiddenApps) ? cfg.hiddenApps.filter((x) => x && (x.exe || x.aumid)) : []);
  const isHidden = (cfg, w) => hiddenList(cfg).some((x) =>
    (x.exe && w.exe && String(x.exe).toLowerCase() === w.exe) || (x.aumid && w.aumid && String(x.aumid).toLowerCase() === w.aumid.toLowerCase()));

  // Crea un icono de app del dock
  function appItem({ name, iconPath, onClick, onMenu }) {
    const fb = h('div', { class: 'fallback' }, (name || '?').charAt(0).toUpperCase());
    const el = h('button', { class: 'item app', 'data-name': name }, fb, h('i', { class: 'dot' }));
    if (iconPath) api.icon(iconPath).then((url) => {
      if (!url) return;
      const img = h('img', { src: url });
      img.onload = () => { if (img.naturalWidth <= 48) img.classList.add('small'); };
      fb.replaceWith(img);
    });
    el.addEventListener('click', (e) => { e.stopPropagation(); onClick(el); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); onMenu && onMenu(el); });
    return el;
  }
  window.appItem = appItem;

  const bounce = (el) => { el.classList.remove('bounce'); void el.offsetWidth; el.classList.add('bounce'); setTimeout(() => el.classList.remove('bounce'), 1600); };

  defineWidget('apps', {
    name: 'Apps (ancladas y abiertas)',
    mount(tile, ctx) {
      tile.style.display = 'contents';
      const cfg = ctx.cfg;
      const pinned = cfg.pinned || [];
      const save = (list) => api.setConfig({ pinned: list });
      let wins = [];
      const winFor = async (p) => { const id = await identOf(p); return wins.find((w) => matches(id, w)) || null; };

      // ── ancladas ──
      let dragFrom = null;
      const items = pinned.map((a, i) => {
        const el = appItem({
          name: a.name, iconPath: a.path,
          onClick: async (el) => {
            const running = el.classList.contains('running');
            if (!running) bounce(el);
            const r = await api.activate(a.path);
            if (r === 'error') toast(`No se pudo abrir ${a.name}`);
          },
          onMenu: async () => {
            const w = await winFor(a.path);
            const r = await api.menu([
              { id: 'open', label: w ? 'Mostrar' : 'Abrir' },
              { id: 'new', label: 'Nueva ventana', enabled: !!w },
              { id: 'loc', label: 'Mostrar en el Explorador' },
              { type: 'separator' },
              { id: 'left', label: 'Mover a la izquierda', enabled: i > 0 },
              { id: 'right', label: 'Mover a la derecha', enabled: i < pinned.length - 1 },
              { id: 'unpin', label: 'Quitar del Dock' },
              { type: 'separator' },
              { id: 'close', label: 'Cerrar', enabled: !!w },
            ]);
            const list = [...pinned];
            if (r === 'open') api.activate(a.path);
            if (r === 'new') api.launch(a.path);
            if (r === 'loc') api.reveal(a.path);
            if (r === 'close' && w) closeW(w);
            if (r === 'unpin') { list.splice(i, 1); save(list); }
            if (r === 'left' || r === 'right') {
              const j = r === 'left' ? i - 1 : i + 1;
              [list[i], list[j]] = [list[j], list[i]];
              save(list);
            }
          },
        });
        // arrastrar para reordenar
        el.draggable = true;
        el.addEventListener('dragstart', (e) => { dragFrom = i; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; Dock.label(null); });
        el.addEventListener('dragend', () => el.classList.remove('dragging'));
        el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
        el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
        el.addEventListener('drop', (e) => {
          e.preventDefault(); el.classList.remove('drag-over');
          if (dragFrom == null || dragFrom === i) return;
          const list = [...pinned];
          const [moved] = list.splice(dragFrom, 1);
          list.splice(i, 0, moved);
          dragFrom = null;
          save(list);
        });
        tile.append(el);
        return { el, path: a.path };
      });

      // ── abiertas no ancladas ──
      const runSep = h('div', { class: 'sep', style: { display: 'none' } });
      const runBox = h('div', { style: { display: 'contents' } });
      tile.append(runSep, runBox);
      let lastKey = '';

      const refresh = async () => {
        wins = (await api.windows()) || [];
        const ids = await Promise.all(items.map((it) => identOf(it.path)));
        const claimed = new Set();
        items.forEach((it, i) => {
          const mine = wins.filter((w) => matches(ids[i], w));
          mine.forEach((w) => claimed.add(w));
          it.el.classList.toggle('running', mine.length > 0);
        });
        if (!ctx.cfg.showRunning) { runBox.innerHTML = ''; runSep.style.display = 'none'; return; }
        const extra = wins.filter((w) => !claimed.has(w) && w.path && !isHidden(ctx.cfg, w));
        const key = extra.map((w) => (w.aumid || w.exe) + ':' + w.hwnd).join('|');
        if (key === lastKey) return;
        lastKey = key;
        runBox.innerHTML = '';
        runSep.style.display = extra.length && items.length ? '' : 'none';
        for (const w of extra) {
          const nm = w.app ? w.app.name : pretty(w.name);
          const wp = w.app ? w.app.path : winPath(w);
          const el = appItem({
            name: nm, iconPath: wp,
            onClick: () => focusW(w),
            onMenu: async () => {
              const r = await api.menu([
                { id: 'show', label: 'Mostrar' },
                { id: 'pin', label: 'Mantener en el Dock' },
                { id: 'loc', label: 'Mostrar en el Explorador' },
                { id: 'hide', label: 'No mostrar en el Dock' },
                { type: 'separator' },
                { id: 'close', label: 'Cerrar' },
              ]);
              if (r === 'hide') {
                const entry = { name: nm, exe: w.aumid ? null : w.exe || null, aumid: w.aumid ? w.aumid.toLowerCase() : null };
                api.setConfig({ hiddenApps: [...hiddenList(ctx.cfg), entry] });
              }
              if (r === 'show') focusW(w);
              if (r === 'pin') save([...pinned, { name: nm, path: wp }]);
              if (r === 'loc') api.reveal(w.path);
              if (r === 'close') { closeW(w); setTimeout(refresh, 1200); }
            },
          });
          el.classList.add('running');
          runBox.append(el);
        }
        Dock.relayout();
      };
      ctx.every(2500, refresh);
    },
  });
})();
