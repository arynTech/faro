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
  function appItem({ name, iconPath, onClick, onMenu, hover }) {
    const fb = h('div', { class: 'fallback' }, (name || '?').charAt(0).toUpperCase());
    const el = h('button', { class: 'item app', 'data-name': name }, fb, h('i', { class: 'dot' }));
    if (iconPath) api.icon(iconPath).then((url) => {
      if (!url) return;
      const img = h('img', { src: url });
      img.onload = () => { if (img.naturalWidth <= 48) img.classList.add('small'); };
      fb.replaceWith(img);
    });
    el.addEventListener('click', (e) => { e.stopPropagation(); Hover.cancel(); onClick(el); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); Hover.cancel(); onMenu && onMenu(el); });
    // ratón encima un momento → sus ventanas en miniatura (si tiene varias)
    if (hover) {
      el.addEventListener('mouseenter', () => Hover.enter(el, hover));
      el.addEventListener('mouseleave', () => Hover.leave(el));
    }
    return el;
  }
  window.appItem = appItem;

  // ── Selector de ventanas: si una app tiene varias abiertas (p. ej. dos perfiles de Chrome),
  //    al dejar el ratón encima de su icono se despliegan sus ventanas en miniatura para elegir una (como en Windows) ──
  const allWins = (list) => list.flatMap((w) => (Array.isArray(w.wins) && w.wins.length ? w.wins : [w]));
  const groupKey = (w) => String(w.aumid || w.path || w.name || '').toLowerCase();
  const PICK = '__winpick';
  const OPEN_MS = 450, SWITCH_MS = 120, CLOSE_MS = 350;

  // hover = { list: async () => [ventanas], info: { name, iconPath, launchPath, onChange } }
  const Hover = {
    over: null, inPop: false, openT: null, closeT: null, bound: false,
    enter(el, hover) {
      this.over = el;
      clearTimeout(this.closeT);
      if (Pop.id === PICK && Pop.anchor === el) return;
      clearTimeout(this.openT);
      // las ventanas y sus miniaturas se piden ya, mientras se espera: al abrirse, las imágenes están listas
      const listP = hover.list().catch(() => []);
      const thumbsP = listP.then((l) => (l.length > 1 ? api.thumbs(l.map((w) => w.hwnd)) : {})).catch(() => ({}));
      // si ya hay un selector abierto, pasar de un icono a otro es casi inmediato
      this.openT = setTimeout(async () => {
        const list = await listP;
        if (this.over !== el) return;                     // el ratón ya se fue
        if (list.length > 1) pickWindows(el, list, hover.info, thumbsP);
        else if (Pop.id === PICK) Pop.close();
      }, Pop.id === PICK ? SWITCH_MS : OPEN_MS);
    },
    leave(el) {
      if (this.over === el) this.over = null;
      clearTimeout(this.openT);
      this.scheduleClose();
    },
    scheduleClose() {
      clearTimeout(this.closeT);
      this.closeT = setTimeout(() => {
        if (Pop.id !== PICK || this.inPop || (this.over && this.over === Pop.anchor)) return;
        Pop.close();
      }, CLOSE_MS);
    },
    cancel() {
      clearTimeout(this.openT); clearTimeout(this.closeT);
      if (Pop.id === PICK) Pop.close();
    },
    bindPop() {
      if (this.bound) return;
      this.bound = true;
      const pop = $('#popover');
      pop.addEventListener('mouseenter', () => { this.inPop = true; clearTimeout(this.closeT); });
      pop.addEventListener('mouseleave', () => { this.inPop = false; if (Pop.id === PICK) this.scheduleClose(); });
    },
  };

  // Baraja: las ventanas salen apiladas sobre el icono; al acercar el ratón se abren en fila,
  // y la que se señala pasa delante y crece. Clic → esa ventana; × → la cierra.
  function pickWindows(el, list, { name, iconPath, onChange }, thumbsP) {
    if (Pop.id === PICK && Pop.anchor === el) return;
    Hover.bindPop();
    Hover.inPop = false;
    const n = list.length, GAP = 16, STACK = 26;
    const cw = Math.round(Math.max(120, Math.min(220, (window.innerWidth - 80 - (n - 1) * GAP) / n)));
    const ch = Math.round(cw * 0.625);
    const width = n * cw + (n - 1) * GAP + 48;
    Widgets[PICK] = {
      bare: true,
      width,
      popover(body) {
        let cards = list.map((w) => ({ w }));
        const deck = h('div', { class: 'wd-deck', style: { height: (ch + 52) + 'px' } });
        const cap = h('div', { class: 'wd-cap' });
        let open = false, hi = null;
        const lay = () => {
          const k = cards.length, mid = width / 2;
          cards.forEach((c, i) => {
            // la más reciente (la primera) arriba del todo cuando están apiladas
            const off = open ? (i - (k - 1) / 2) * (cw + GAP) : (i - (k - 1) / 2) * STACK;
            const sc = hi === i ? 1.12 : open ? 0.97 : 1 - i * 0.03;
            c.el.style.left = (mid + off - cw / 2) + 'px';
            c.el.style.transform = `translateY(${hi === i ? -10 : open ? 0 : i * -4}px) scale(${sc})`;
            c.el.style.zIndex = hi === i ? 50 : k - i;
            c.el.classList.toggle('hi', hi === i);
          });
          cap.textContent = hi != null && cards[hi] ? (cards[hi].w.title || name) : '';
          cap.classList.toggle('show', hi != null);
        };
        const remove = (c) => {
          closeW(c.w);
          cards = cards.filter((x) => x !== c);
          c.el.remove();
          hi = null;
          if (!cards.length) Pop.close(); else lay();
          setTimeout(() => onChange && onChange(), 1200);
        };
        for (const c of cards) {
          c.shot = h('div', { class: 'wd-shot' }, h('span', { class: 'wd-ph' }));
          c.el = h('div', { class: 'wd-card', style: { width: cw + 'px', height: ch + 'px' }, onClick: () => { Pop.close(); focusW(c.w); } },
            c.shot,
            h('button', { class: 'wd-x', title: 'Cerrar ventana', onClick: (e) => { e.stopPropagation(); remove(c); } }, '×'));
          c.el.addEventListener('mouseenter', () => { open = true; hi = cards.indexOf(c); lay(); });
          c.el.addEventListener('mouseleave', () => { if (hi === cards.indexOf(c)) { hi = null; lay(); } });
          deck.append(c.el);
        }
        deck.addEventListener('mouseenter', () => { open = true; lay(); });
        deck.addEventListener('mouseleave', () => { open = false; hi = null; lay(); });
        (iconPath ? api.icon(iconPath).catch(() => null) : Promise.resolve(null)).then((url) => {
          if (!url) return;
          for (const c of cards) { const ph = c.shot.querySelector('.wd-ph'); if (ph) ph.append(h('img', { src: url })); }
        });
        (thumbsP || api.thumbs(list.map((w) => w.hwnd))).then((map) => {
          for (const c of cards) {
            const url = map && map[String(c.w.hwnd)];
            if (url) c.shot.replaceChildren(h('img', { src: url }));
          }
        }).catch(() => {});
        deck.append(cap);
        body.append(deck);
        lay();
      },
    };
    Dock.label(null);
    Pop.open(PICK, el);
  }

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
          hover: {
            list: async () => {
              const id = await identOf(a.path);
              return allWins(((await api.windows()) || []).filter((w) => matches(id, w)));
            },
            info: { name: a.name, iconPath: a.path, launchPath: a.path, onChange: () => refresh() },
          },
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
            hover: {
              // la lista más reciente de esta app (pueden haberse abierto o cerrado ventanas)
              list: async () => allWins([((await api.windows()) || []).find((x) => groupKey(x) === groupKey(w)) || w]),
              info: { name: nm, iconPath: wp, launchPath: wp, onChange: () => refresh() },
            },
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
