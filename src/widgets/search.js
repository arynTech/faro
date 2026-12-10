// Buscar apps desde el dock (píldora con lupa) + espacio flexible para el modo barra
(() => {
  // ───────── Datos: apps del menú Inicio + ancladas ─────────
  let appsP = null, appsAt = 0;
  const allApps = () => {
    if (!appsP || Date.now() - appsAt > 60000) { appsAt = Date.now(); appsP = api.apps().then((l) => (Array.isArray(l) ? l : [])).catch(() => []); }
    return appsP;
  };
  const icons = new Map();
  const iconOf = (p) => { if (!icons.has(p)) icons.set(p, api.icon(p).catch(() => null)); return icons.get(p); };

  // trozo que coincide (sin tildes) → índices en el nombre original, para resaltarlo
  function matchRange(name, nq) {
    let norm = '';
    const at = [];
    for (let i = 0; i < name.length; i++) { const n = normText(name[i]); for (const ch of n) { norm += ch; at.push(i); } }
    const k = norm.indexOf(nq);
    if (k < 0 || !nq) return null;
    return [at[k], at[k + nq.length - 1] + 1];
  }

  // Ordenar: primero lo que empieza por lo escrito (el nombre o una palabra), dentro de eso las ancladas,
  // luego lo que solo lo contiene. Sin tildes ni mayúsculas.
  function search(q, apps, pinned) {
    const nq = normText(q.trim());
    if (!nq) return [];
    const pinKeys = new Set(pinned.map((p) => normText(p.path)));
    const pinNames = new Set(pinned.map((p) => normText(p.name)));
    const seen = new Set(), out = [];
    for (const a of [...pinned, ...apps]) {
      if (!a || !a.name || !a.path) continue;
      const n = normText(a.name);
      if (seen.has(n)) continue;
      seen.add(n);
      let cls;
      if (n.startsWith(nq)) cls = 0;
      else if (n.split(/[\s\-_.()&+:]+/).some((w) => w.startsWith(nq))) cls = 1;
      else if (n.includes(nq)) cls = 2;
      else continue;
      out.push({ a, n, cls, pinned: pinKeys.has(normText(a.path)) || pinNames.has(n) });
    }
    out.sort((x, y) => (x.cls > 1) - (y.cls > 1) || y.pinned - x.pinned || x.cls - y.cls || x.n.length - y.n.length || x.n.localeCompare(y.n, 'es'));
    return out.slice(0, 8);
  }

  // estado de la búsqueda que tiene el foco (normalmente solo hay una)
  let active = null;

  function paint() {
    const S = active;
    if (!S || !S.body) return;
    const body = S.body;
    body.innerHTML = '';
    if (!S.results.length) {
      body.append(h('div', { class: 'empty' }, S.loading ? 'Buscando…' : `Ninguna app coincide con «${S.q.trim()}»`));
      return;
    }
    const nq = normText(S.q.trim());
    const list = h('div', { class: 'sr-list' });
    S.results.forEach((r, i) => {
      const ph = h('div', { class: 'ph' });
      iconOf(r.a.path).then((url) => { if (url && ph.isConnected) ph.replaceWith(h('img', { src: url })); });
      const name = r.a.name, m = matchRange(name, nq);
      const nm = h('span', { class: 'nm' });
      if (m) nm.append(name.slice(0, m[0]), h('mark', {}, name.slice(m[0], m[1])), name.slice(m[1]));
      else nm.append(name);
      const row = h('button', {
        class: 'sr-row' + (i === S.sel ? ' sel' : ''), title: r.a.path,
        // que el campo de texto no pierda el foco al pulsar un resultado
        onMousedown: (e) => e.preventDefault(),
        onMousemove: () => { if (S.sel !== i) { S.sel = i; paint(); } },
        onClick: () => S.open(r.a),
      }, ph, nm, r.pinned ? h('span', { class: 'tag' }, 'En el Dock') : null);
      list.append(row);
    });
    body.append(list, h('div', { class: 'sr-hint' },
      h('span', {}, h('kbd', {}, '↑'), h('kbd', {}, '↓'), ' elegir'),
      h('span', {}, h('kbd', {}, 'Intro'), ' abrir'),
      h('span', {}, h('kbd', {}, 'Esc'), ' cerrar')));
  }

  // Panel de resultados: usa el panel emergente normal del dock (cristal, posición, auto-ocultar…)
  defineWidget('search-results', {
    name: 'Resultados de la búsqueda',
    width: 340,
    popover(body) {
      body.classList.add('sr-body');
      if (active) { active.body = body; paint(); }
      return () => { if (active && active.body === body) active.body = null; };
    },
  });

  defineWidget('search', {
    name: 'Buscar',
    mount(tile, ctx) {
      tile.classList.add('search-tile');
      tile.title = '';
      const input = h('input', { class: 'search-input', type: 'text', placeholder: 'Buscar', spellcheck: false, autocomplete: 'off' });
      tile.append(icon('search'), input);

      const S = { q: '', results: [], sel: 0, body: null, loading: false, tile, input };
      const opened = () => Pop.id === 'search-results' && Pop.anchor === tile;
      const close = () => { if (opened()) Pop.close(); };
      const reset = () => { input.value = ''; S.q = ''; S.results = []; S.sel = 0; close(); };
      S.open = (a) => {
        reset();
        input.blur();
        api.activate(a.path).then((r) => { if (r === 'error') toast(`No se pudo abrir ${a.name}`); });
      };

      let seq = 0;
      const update = async () => {
        active = S;
        S.q = input.value;
        if (!S.q.trim()) { S.results = []; close(); return; }
        const my = ++seq;
        S.loading = !appsP;
        const apps = await allApps();
        if (my !== seq) return;
        S.loading = false;
        S.results = search(S.q, apps, ctx.cfg.pinned || []);
        S.sel = Math.min(S.sel, Math.max(0, S.results.length - 1));
        if (!opened()) Pop.open('search-results', tile);
        else paint();
      };

      // clic en cualquier parte de la píldora → foco en el campo
      tile.addEventListener('mousedown', (e) => { if (e.target !== input) { e.preventDefault(); input.focus(); } });
      tile.addEventListener('click', (e) => e.stopPropagation());
      input.addEventListener('focus', () => {
        active = S;
        tile.classList.add('focus');
        Dock.show(); // el dock no se esconde mientras escribes
        Dock.label(null);
        allApps();
        if (input.value.trim()) update();
      });
      input.addEventListener('blur', () => {
        tile.classList.remove('focus');
        // al salir (otra app, clic fuera…) se limpia, como Spotlight
        reset();
        Dock.scheduleHide();
      });
      input.addEventListener('input', () => { S.sel = 0; update(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!S.results.length) return;
          const n = S.results.length;
          S.sel = (S.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
          paint();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const r = S.results[S.sel];
          if (r) S.open(r.a);
        } else if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          if (input.value) reset(); else input.blur();
        }
      });
    },
  });

  // atajo: Ctrl+F / F3 cuando el dock tiene el foco → ir al buscador
  window.addEventListener('keydown', (e) => {
    if (!((e.ctrlKey && (e.key === 'f' || e.key === 'F')) || e.key === 'F3')) return;
    const inp = document.querySelector('.dock .search-input');
    if (inp) { e.preventDefault(); inp.focus(); inp.select(); }
  });

  // ───────── Espacio flexible (modo barra): un hueco invisible que empuja lo siguiente al otro lado ─────────
  defineWidget('spacer', {
    name: 'Espacio flexible',
    mount(tile) { tile.className = 'spacer'; tile.setAttribute('aria-hidden', 'true'); },
  });
})();
