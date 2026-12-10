// Uso de IA: cuánto te queda del plan de Claude, ChatGPT (Codex), Gemini…
// Los datos vienen de ai-usage.js (proceso principal), que lee los inicios de sesión de este PC.
(() => {
  const NAMES = { claude: 'Claude', chatgpt: 'ChatGPT · Codex', gemini: 'Gemini' };
  const SHORT = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini' };
  const TTL = 55e3;
  const key = (id) => 'ai:' + id;
  const empty = (id, error) => ({ ok: false, provider: id, name: NAMES[id] || id, windows: [], error });
  const load = (id) => Data.get(key(id), TTL, async () => (await api.aiUsage(id)) || empty(id, 'Sin respuesta'));
  const refresh = (id) => { Data.drop(key(id)); return Data.get(key(id), TTL, async () => (await api.aiUsage(id, true)) || empty(id, 'Sin respuesta')); };
  const safe = (id) => load(id).catch((e) => empty(id, e.message));

  const provOf = (cfg) => (typeof cfg.aiProvider === 'string' && cfg.aiProvider) || 'claude';
  const pairOf = (cfg) => {
    const p = Array.isArray(cfg.aiPair) ? cfg.aiPair.filter((x) => typeof x === 'string') : [];
    return [p[0] || 'claude', p[1] && p[1] !== p[0] ? p[1] : (p[0] === 'chatgpt' ? 'claude' : 'chatgpt')];
  };

  // ───────── Logos (Claude: imagen; el resto dibujados a mano) ─────────
  let gid = 0;
  // nudo hexagonal: seis eslabones redondeados que salen de los lados de un hexágono central
  const KNOT = (() => {
    const r = 3.4, L = 9.5, w = 5.6; let g = '';
    for (let k = 0; k < 6; k++) {
      const a = 60 * k, x = 12 + r * Math.cos((a * Math.PI) / 180), y = 12 + r * Math.sin((a * Math.PI) / 180);
      g += `<rect x="0" y="${-w}" width="${L}" height="${w}" rx="${w / 2}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${a + 120})"/>`;
    }
    return g;
  })();
  const SVG = {
    // la chispa de Claude tal cual (recortada del icono oficial de la app de Claude)
    claude: () => '<img class="ai-img" src="widgets/claude.png" alt="" draggable="false">',
    chatgpt: () => `<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${KNOT}</g></svg>`,
    gemini: () => {
      const g = 'aig' + (++gid);
      return `<svg viewBox="0 0 24 24"><defs><linearGradient id="${g}" x1="3" y1="21" x2="21" y2="3" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#1b6cff"/><stop offset=".55" stop-color="#4f9bff"/><stop offset="1" stop-color="#9f8cff"/></linearGradient></defs>
        <path d="M12 1.8c.6 5.4 4.8 9.6 10.2 10.2-5.4.6-9.6 4.8-10.2 10.2-.6-5.4-4.8-9.6-10.2-10.2C7.2 11.4 11.4 7.2 12 1.8z" fill="url(#${g})"/></svg>`;
    },
  };
  function logo(id, cls = '') {
    const el = h('span', { class: `ai-logo ai-${id} ${cls}` });
    if (SVG[id]) el.innerHTML = SVG[id]();
    else el.append(icon('spark'));
    return el;
  }

  // ───────── Formato ─────────
  const clampP = (p) => Math.max(0, Math.min(100, p));
  const level = (p) => (p >= 85 ? 'hot' : p >= 60 ? 'warn' : '');
  function left(ms) {
    const m = Math.max(1, Math.round(ms / 60000));
    if (m < 60) return `${m}m`;
    const hh = Math.floor(m / 60);
    if (hh < 24) return `${hh}h ${m % 60}m`;
    return hh % 24 ? `${Math.floor(hh / 24)}d ${hh % 24}h` : `${hh / 24}d`;
  }
  const wdShort = (d) => d.toLocaleDateString(LOCALE, { weekday: 'short' }).replace('.', '');
  function resetShort(w) {
    if (!w || !w.resetsAt) return '–';
    const t = Date.parse(w.resetsAt), ms = t - Date.now();
    if (ms <= 0) return 'ya';
    if (w.id === 'session' || ms < 20 * 3600e3) return left(ms);
    const d = new Date(t);
    return `${wdShort(d)} ${d.getDate()}`;
  }
  function resetLong(w) {
    if (!w.resetsAt) {
      if (w.usedPct == null) return 'Sin datos desde el último reinicio';
      return w.usedPct === 0 ? 'Sin usar · la ventana empieza cuando la uses' : 'Sin fecha de reinicio';
    }
    const t = new Date(w.resetsAt), ms = t - Date.now();
    if (ms <= 0) return 'Se acaba de reiniciar';
    const k = fmt.dayKey(t);
    const when = k === fmt.dayKey(Date.now()) ? 'hoy' : k === fmt.dayKey(Date.now() + 86400e3) ? 'mañana'
      : t.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
    return `Se reinicia en ${left(ms)} · ${when} a las ${fmt.time(t)}`;
  }
  const longLabel = (w) => (w.id === 'session' ? 'Últimas 5 horas' : w.id === 'weekly' ? 'Semana · 7 días' : w.label || w.id);
  function ago(iso) {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!isFinite(m)) return '';
    if (m < 2) return 'ahora mismo';
    if (m < 60) return `hace ${m} min`;
    if (m < 48 * 60) return `hace ${Math.round(m / 60)} h`;
    return `hace ${Math.round(m / 1440)} días`;
  }
  const dateTime = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' }).replace('.', '')}, ${fmt.time(d)}`; };
  const offText = (u) => (u.needsLogin ? 'Conectar' : u.unsupported ? 'Sin datos' : 'Sin conexión');
  const tipOf = (id, u) => [NAMES[id] || id, u && u.plan, u && u.error, u && u.hint].filter(Boolean).join(' · ');

  function pickTwo(u) {
    const ws = (u && u.ok && u.windows) || [];
    const s = ws.find((w) => w.id === 'session'), wk = ws.find((w) => w.id === 'weekly');
    const rest = ws.filter((w) => w !== s && w !== wk);
    return [[s || rest.shift(), '5 h'], [wk || rest.shift(), 'Semana']];
  }
  const bar = (p, cls = '') => h('span', { class: `ai-bar ${p != null ? level(p) : ''} ${cls}` }, h('i', { style: { width: (p || 0) + '%' } }));

  // ───────── Tile «Uso de IA» ─────────
  function drawMain(tile, id, u) {
    tile.innerHTML = '';
    const off = !!(u && !u.ok);
    tile.classList.toggle('ai-off', off);
    tile.classList.toggle('ai-stale', !!(u && u.ok && u.stale));
    tile.title = tipOf(id, u);
    tile.append(logo(id, off ? 'dim' : ''));
    if (off) {
      tile.append(h('div', { class: 'ai-offtxt' }, h('b', {}, SHORT[id] || id), h('span', { class: u.needsLogin ? '' : 'na' }, offText(u))));
      return;
    }
    const grid = h('div', { class: 'ai-grid' });
    for (const [w, fb] of pickTwo(u)) {
      const p = w && w.usedPct != null ? clampP(w.usedPct) : null;
      grid.append(
        h('span', { class: 'ai-lbl' }, w ? (w.id === 'session' ? '5 h' : w.id === 'weekly' ? 'Semana' : w.label) : fb),
        bar(p),
        h('span', { class: 'ai-rst' }, resetShort(w)),
        h('b', { class: 'ai-pct' }, p != null ? Math.round(p) + '%' : '–'));
    }
    tile.append(grid);
  }

  // ───────── Tile «Límites de IA» (dos IAs) ─────────
  function drawPair(tile, pair, us) {
    tile.innerHTML = '';
    const grid = h('div', { class: 'ai-pgrid' });
    pair.forEach((id, i) => {
      const u = us[i];
      const off = !!(u && !u.ok);
      grid.append(logo(id, 'sm' + (off ? ' dim' : '')));
      if (off) { grid.append(h('span', { class: 'ai-pconn' + (u.needsLogin ? '' : ' na') }, offText(u))); return; }
      const w = u && u.ok ? (u.windows.find((x) => x.id === 'session') || u.windows[0]) : null;
      const p = w && w.usedPct != null ? clampP(w.usedPct) : null;
      grid.append(bar(p, u && u.stale ? 'stale' : ''), h('b', { class: 'ai-pct' }, p != null ? Math.round(p) + '%' : '–'));
    });
    tile.append(grid);
    tile.title = pair.map((id, i) => tipOf(id, us[i])).join('\n');
  }

  // ───────── Panel ─────────
  // Tras cambiar la config el dock se vuelve a pintar y cierra el panel: lo reabrimos en el tile nuevo.
  async function setAndReopen(patch, wid) {
    const old = Pop.anchor;
    const idx = Math.max(0, [...document.querySelectorAll(`[data-widget="${wid}"]`)].indexOf(old));
    try { await api.setConfig(patch); } catch { return; }
    const t0 = Date.now();
    const tryOpen = () => {
      const t = document.querySelectorAll(`[data-widget="${wid}"]`)[idx];
      if (t && t !== old) { if (Pop.id !== wid) Pop.open(wid, t); }
      else if (Date.now() - t0 < 2500) setTimeout(tryOpen, 60);
    };
    setTimeout(tryOpen, 60);
  }

  function refreshBtn(onClick) {
    const b = h('button', { class: 'btn ai-refresh', title: 'Volver a consultar ahora' }, icon('refresh'), 'Actualizar');
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (b.classList.contains('spin')) return;
      b.classList.add('spin');
      try { await onClick(); } finally { b.classList.remove('spin'); }
    });
    return b;
  }

  function head(id, u) {
    const sub = [u && u.plan ? 'Plan ' + u.plan : null, u && u.model ? 'Modelo ' + u.model : null].filter(Boolean).join(' · ');
    return h('div', { class: 'ai-head' }, logo(id, 'lg'),
      h('div', { class: 'stack grow' }, h('b', { class: 'ellipsis' }, (u && u.name) || NAMES[id] || id), h('small', { class: 'ellipsis' }, sub || ' ')));
  }

  // Botón para entrar en claude.ai desde Faro (se abre una ventana; al entrar, se cierra sola)
  function connectBtn(id) {
    const label = 'Conectar con claude.ai';
    const b = h('button', { class: 'btn primary sm ai-connect' }, label);
    b.addEventListener('click', async () => {
      if (!api.aiConnect) return;
      b.disabled = true; b.textContent = 'Inicia sesión en la ventana…';
      const r = await api.aiConnect(id).catch(() => null);
      if (r && r.ok) { b.textContent = 'Conectado'; await refresh(id).catch(() => {}); }
      else { b.disabled = false; b.textContent = label; }
    });
    return b;
  }
  function note(id, u) {
    const btn = u.needsLogin && u.canConnect ? connectBtn(id) : null;
    if (!u.ok) return h('div', { class: 'ai-note' }, h('b', {}, u.error || 'Sin datos'), u.hint ? h('div', { class: 'muted' }, u.hint) : null, btn);
    if (u.stale) {
      return h('div', { class: 'ai-note' },
        h('b', {}, `Última lectura ${u.asOf ? ago(u.asOf) : ''}`.trim()),
        h('div', { class: 'muted' }, u.hint || u.error || 'No se ha podido actualizar'), btn);
    }
    return null;
  }

  function windowsBlock(u, compact) {
    const ws = u.windows || [];
    if (!ws.length) return h('div', { class: 'empty' }, 'Sin ventanas de uso');
    const one = (w) => {
      const p = w.usedPct != null ? clampP(w.usedPct) : null;
      return h('div', { class: compact ? 'ai-row' : 'ai-win' },
        h('div', { class: 'top' }, h('b', {}, longLabel(w)), h('span', { class: 'num' }, p != null ? Math.round(p) + '%' : '–')),
        bar(p, u.stale ? 'stale' : ''),
        h('div', { class: 'when' }, resetLong(w)));
    };
    return compact ? h('div', { class: 'ai-rows' }, ws.map(one)) : ws.map(one);
  }

  function footnote(u) {
    if (!u.ok || !u.asOf || u.stale) return null;
    if (u.source === 'local') return h('div', { class: 'ai-foot' }, `Según tu última sesión de Codex · ${dateTime(u.asOf)}`);
    if (u.source === 'web') return h('div', { class: 'ai-foot' }, `Desde claude.ai · actualizado ${ago(u.asOf)}`);
    return h('div', { class: 'ai-foot' }, `Actualizado ${ago(u.asOf)}`);
  }

  function detail(id, u, compact) {
    if (!u) return [head(id, null), h('div', { class: 'empty' }, 'Cargando…')];
    return [head(id, u), note(id, u), u.ok ? windowsBlock(u, compact) : null, footnote(u)].flat().filter(Boolean);
  }
  const webBtn = (id) => (api.aiOpen ? h('button', { class: 'btn', onClick: () => { api.aiOpen(id); Pop.close(); } }, 'Ver uso en la web') : null);

  function providerList(body, current, onPick) {
    const box = h('div', { class: 'ai-pick-list' }, h('div', { class: 'empty' }, 'Buscando…'));
    body.append(h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'Elige la IA'), box));
    api.aiProviders().then((list) => {
      box.innerHTML = '';
      if (!list || !list.length) { box.append(h('div', { class: 'empty' }, 'No se ha encontrado ninguna IA')); return; }
      for (const p of list) {
        const on = p.id === current;
        box.append(h('button', {
          class: 'ai-pick' + (on ? ' on' : '') + (p.available ? '' : ' na'),
          disabled: !p.available && !on,
          title: p.hint || '',
          onClick: () => { if (!on) onPick(p.id); },
        }, logo(p.id, 'md'),
        h('span', { class: 'stack grow' }, h('b', {}, p.name), p.hint ? h('small', { class: 'ellipsis' }, p.hint) : null),
        on ? h('span', { class: 'ai-check' }) : null));
      }
    }).catch(() => { box.innerHTML = ''; box.append(h('div', { class: 'empty' }, '–')); });
  }

  function popMain(body, ctx) {
    const id = provOf(ctx.cfg);
    const box = h('div');
    body.append(box);
    let cur = Data.peek(key(id)) || null;
    const paint = (u) => { cur = u; box.innerHTML = ''; box.append(...detail(id, u, false)); };
    paint(cur);
    safe(id).then((u) => { if (box.isConnected) paint(u); });
    providerList(body, id, (pid) => setAndReopen({ aiProvider: pid }, 'ai'));
    body.append(h('div', { class: 'footer' },
      refreshBtn(async () => paint(await refresh(id).catch((e) => empty(id, e.message)))),
      webBtn(id)));
    return bus.on('data:' + key(id), (u) => { if (box.isConnected && u !== cur) paint(u); });
  }

  function popPair(body, ctx) {
    const pair = pairOf(ctx.cfg);
    const boxes = pair.map(() => h('div', { class: 'ai-pblock' }));
    const all = async (force) => Promise.all(pair.map((id) => (force ? refresh(id) : load(id)).catch((e) => empty(id, e.message))));
    const paintOne = (i, u) => { boxes[i].innerHTML = ''; boxes[i].append(...detail(pair[i], u, true)); };
    const paint = (us) => us.forEach((u, i) => paintOne(i, u));
    body.append(h('div', { class: 'pop-title' }, h('h3', {}, 'Límites de IA'), refreshBtn(async () => paint(await all(true)))), ...boxes);
    paint(pair.map((id) => Data.peek(key(id)) || null));
    all(false).then((us) => { if (body.isConnected) paint(us); });

    // elegir las dos IAs
    const rows = h('div', { class: 'ai-pair-pick' });
    body.append(h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'IAs que se muestran'), rows));
    api.aiProviders().then((list) => {
      if (!list || !list.length) rows.append(h('div', { class: 'empty' }, '–'));
      pair.forEach((sel, i) => {
        rows.append(h('div', { class: 'row' }, h('span', { class: 'ai-slot' }, String(i + 1)),
          h('div', { class: 'chips' }, (list || []).map((p) => h('button', {
            class: 'chip ai-chip' + (p.id === sel ? ' on' : ''),
            disabled: !p.available && p.id !== sel,
            title: p.hint || '',
            onClick: () => {
              if (p.id === sel) return;
              const next = [...pair];
              if (next[1 - i] === p.id) next[1 - i] = sel;
              next[i] = p.id;
              setAndReopen({ aiPair: next }, 'ai-limits');
            },
          }, logo(p.id, 'xs'), SHORT[p.id] || p.name)))));
      });
    }).catch(() => rows.append(h('div', { class: 'empty' }, '–')));
    const offs = pair.map((id, i) => bus.on('data:' + key(id), (u) => { if (boxes[i].isConnected) paintOne(i, u); }));
    return () => offs.forEach((f) => f());
  }

  defineWidget('ai', {
    name: 'Uso de IA',
    width: 340,
    mount(tile, ctx) {
      const id = provOf(ctx.cfg);
      tile.classList.add('ai-tile');
      drawMain(tile, id, Data.peek(key(id)) || null);
      ctx.every(60e3, async () => { const u = await safe(id); if (tile.isConnected) drawMain(tile, id, u); });
      ctx.on('data:' + key(id), (u) => { if (tile.isConnected) drawMain(tile, id, u); });
    },
    popover: popMain,
  });

  defineWidget('ai-limits', {
    name: 'Límites de IA',
    width: 340,
    mount(tile, ctx) {
      const pair = pairOf(ctx.cfg);
      tile.classList.add('ai-pair');
      const us = pair.map((id) => Data.peek(key(id)) || null);
      drawPair(tile, pair, us);
      ctx.every(60e3, async () => {
        const r = await Promise.all(pair.map(safe));
        r.forEach((u, i) => { us[i] = u; });
        if (tile.isConnected) drawPair(tile, pair, us);
      });
      pair.forEach((id, i) => ctx.on('data:' + key(id), (u) => { us[i] = u; if (tile.isConnected) drawPair(tile, pair, us); }));
    },
    popover: popPair,
  });
})();
