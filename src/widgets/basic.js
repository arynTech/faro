// Inicio, lanzador de apps, descargas, papelera, separador y reloj
(() => {
  // Icono "dibujado" con el mismo tamaño/lupa que una app
  function glyphItem(name, cls, inner, onClick) {
    const el = h('button', { class: 'item', 'data-name': name }, h('div', { class: 'glyph ' + cls }, inner));
    el.addEventListener('click', (e) => { e.stopPropagation(); onClick && onClick(el); });
    return el;
  }
  const replaceTile = (tile, el, id) => { el.dataset.widget = id; tile.replaceWith(el); return el; };

  // ───────── Botón de Inicio de Windows ─────────
  defineWidget('start', {
    name: 'Inicio de Windows',
    mount(tile) {
      const logo = h('div', { class: 'winlogo' }, h('i'), h('i'), h('i'), h('i'));
      replaceTile(tile, glyphItem('Inicio', 'start', logo, () => api.key('start')), 'start');
    },
  });

  // ───────── Lanzador (todas las apps, tipo Launchpad) ─────────
  defineWidget('launcher', {
    name: 'Todas las apps',
    width: 600,
    mount(tile) {
      const el = glyphItem('Todas las apps', 'launch', icon('spark'), (el) => Pop.toggle('launcher', el));
      replaceTile(tile, el, 'launcher');
    },
    popover(body) {
      let apps = [], sel = 0, shown = [];
      const input = h('input', { class: 'input', placeholder: 'Buscar apps…', spellcheck: false });
      const grid = h('div', { class: 'app-grid' });
      const io = new IntersectionObserver((ents) => {
        for (const e of ents) {
          if (!e.isIntersecting) continue;
          const ph = e.target; io.unobserve(ph);
          api.icon(ph.dataset.path).then((url) => { if (url && ph.isConnected) ph.replaceWith(h('img', { src: url })); });
        }
      }, { root: body });

      const launch = (a) => { api.activate(a.path); Pop.close(); };
      const render = () => {
        const q = normText(input.value.trim());
        shown = q ? apps.filter((a) => normText(a.name).includes(q)).sort((a, b) => normText(a.name).indexOf(q) - normText(b.name).indexOf(q)) : apps;
        sel = Math.min(sel, Math.max(0, shown.length - 1));
        grid.innerHTML = '';
        if (!shown.length) grid.append(h('div', { class: 'empty', style: { gridColumn: '1/-1' } }, apps.length ? 'Nada encontrado' : 'Cargando…'));
        shown.slice(0, 150).forEach((a, i) => {
          const ph = h('div', { class: 'ph', 'data-path': a.path });
          grid.append(h('button', {
            class: 'app-cell' + (i === sel && q ? ' sel' : ''), title: a.name,
            onClick: () => launch(a),
            onContextmenu: async (e) => {
              e.preventDefault();
              const cfg = Dock.ctx.cfg;
              const pinned = cfg.pinned.some((p) => p.path === a.path);
              const r = await api.menu([
                { id: 'open', label: 'Abrir' },
                { id: 'pin', label: pinned ? 'Ya está en el Dock' : 'Añadir al Dock', enabled: !pinned },
                { id: 'loc', label: 'Mostrar en el Explorador' },
              ]);
              if (r === 'open') launch(a);
              if (r === 'pin') { await api.setConfig({ pinned: [...cfg.pinned, a] }); toast(`${a.name} añadida al Dock`); }
              if (r === 'loc') api.reveal(a.path);
            },
          }, ph, h('span', {}, a.name)));
          io.observe(ph);
        });
      };
      input.addEventListener('input', () => { sel = 0; render(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && shown[sel]) launch(shown[sel]);
        if (e.key === 'ArrowRight') { sel = Math.min(shown.length - 1, sel + 1); render(); }
        if (e.key === 'ArrowLeft') { sel = Math.max(0, sel - 1); render(); }
      });

      body.append(
        h('div', { class: 'row' }, icon('search', 18), input),
        h('div', { class: 'lbl', style: { marginTop: '8px' } }, 'Clic derecho en una app → Añadir al Dock'),
        grid,
        h('div', { class: 'footer' },
          h('button', { class: 'btn', onClick: () => { Pop.close(); api.openSettings(); } }, icon('gear'), 'Ajustes de Faro'),
          h('button', { class: 'btn', onClick: () => { Pop.close(); api.open('taskmgr'); } }, icon('activity'), 'Administrador de tareas'),
          h('div', { class: 'grow' }),
          h('button', { class: 'btn ghost', onClick: () => api.quit() }, icon('power'), 'Salir de Faro'),
        ),
      );
      render();
      api.apps().then((list) => { apps = list; render(); });
      setTimeout(() => input.focus(), 40);
      return () => io.disconnect();
    },
  });

  // ───────── Descargas ─────────
  defineWidget('downloads', {
    name: 'Descargas',
    mount(tile) { replaceTile(tile, glyphItem('Descargas', 'down', icon('folder'), () => api.open('downloads')), 'downloads'); },
  });

  // ───────── Papelera ─────────
  defineWidget('trash', {
    name: 'Papelera',
    mount(tile) { replaceTile(tile, glyphItem('Papelera', 'trash', icon('trash'), () => api.trash()), 'trash'); },
  });

  // ───────── Ajustes rápidos ─────────
  defineWidget('settings', {
    name: 'Ajustes de Faro',
    mount(tile) { replaceTile(tile, glyphItem('Ajustes de Faro', 'settings', icon('gear'), () => api.openSettings()), 'settings'); },
  });

  // ───────── Separador ─────────
  defineWidget('sep', { name: 'Separador', mount(tile) { tile.className = 'sep'; } });

  // ───────── Reloj y fecha ─────────
  const cityOf = (tz) => tz.split('/').pop().replace(/_/g, ' ');
  const tzOffsetMin = (tz, d = new Date()) => {
    const s = d.toLocaleString('en-US', { timeZone: tz });
    return Math.round((new Date(s) - new Date(d.toLocaleString('en-US'))) / 60000);
  };
  const clockFmt = (d, cfg, opts = {}) => new Date(d).toLocaleTimeString(cfg.clock24 ? LOCALE : 'en-US', { hour: '2-digit', minute: '2-digit', hour12: !cfg.clock24, ...opts });

  defineWidget('clock', {
    name: 'Reloj y fecha',
    width: 330,
    mount(tile, ctx) {
      tile.classList.add('clickable');
      const wd = h('div', { class: 'lbl accent', style: { textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '9.5px' } });
      const date = h('div', { style: { fontSize: '12.5px', fontWeight: 600 } });
      const time = h('div', { class: 'big', style: { fontSize: '17px', fontVariantNumeric: 'tabular-nums' } });
      tile.append(h('div', { class: 'stack' }, wd, date), time);
      let last = '';
      ctx.every(1000, () => {
        const now = new Date();
        const t = clockFmt(now, ctx.cfg);
        if (t === last) return;
        last = t;
        time.textContent = t;
        wd.textContent = fmt.weekday(now);
        date.textContent = fmt.dateLong(now);
      });
    },
    popover(body, ctx) {
      const size = 150;
      const face = h('div', { style: { width: size + 'px', height: size + 'px', margin: '0 auto' } });
      let ticks = '';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 2 * Math.PI, r1 = 64, r2 = i % 3 ? 60 : 55;
        ticks += `<line x1="${75 + r1 * Math.sin(a)}" y1="${75 - r1 * Math.cos(a)}" x2="${75 + r2 * Math.sin(a)}" y2="${75 - r2 * Math.cos(a)}" stroke="currentColor" stroke-opacity="${i % 3 ? .35 : 1}" stroke-width="${i % 3 ? 1.5 : 2.5}" stroke-linecap="round"/>`;
      }
      face.innerHTML = `<svg viewBox="0 0 150 150" width="${size}" height="${size}">
        <circle cx="75" cy="75" r="72" fill="var(--soft)" stroke="var(--line)"/>${ticks}
        <line id="hh" x1="75" y1="75" x2="75" y2="40" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>
        <line id="mm" x1="75" y1="75" x2="75" y2="22" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>
        <line id="ss" x1="75" y1="85" x2="75" y2="18" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="75" cy="75" r="4" fill="var(--accent)"/></svg>`;
      const digital = h('div', { class: 'big-time', style: { fontSize: '34px', margin: '10px 0 0' } });
      const full = h('div', { class: 'muted', style: { textAlign: 'center', fontSize: '13px' } });
      const world = h('div', { class: 'world card' });
      const sun = h('div', { class: 'row between card', style: { marginTop: '8px', fontSize: '13px' } });

      const rot = (id, deg) => face.querySelector('#' + id).setAttribute('transform', `rotate(${deg} 75 75)`);
      const draw = () => {
        const n = new Date();
        rot('hh', (n.getHours() % 12) * 30 + n.getMinutes() * 0.5);
        rot('mm', n.getMinutes() * 6 + n.getSeconds() * 0.1);
        rot('ss', n.getSeconds() * 6);
        digital.textContent = clockFmt(n, ctx.cfg, { second: '2-digit' });
        const week = (() => { const d = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return Math.ceil(((d - y) / 864e5 + 1) / 7); })();
        full.textContent = `${fmt.cap(n.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · semana ${week}`;
        world.innerHTML = '';
        const zones = ctx.cfg.worldClocks || [];
        if (!zones.length) world.append(h('div', { class: 'muted', style: { gridColumn: '1/-1' } }, 'Añade relojes mundiales en Ajustes'));
        for (const tz of zones) {
          let t = '—', off = 0;
          try { t = clockFmt(n, ctx.cfg, { timeZone: tz }); off = tzOffsetMin(tz, n); } catch {}
          const oh = off / 60;
          world.append(h('div', {}, cityOf(tz), h('div', { class: 'off' }, off === 0 ? 'Misma hora' : `${oh > 0 ? '+' : ''}${Number.isInteger(oh) ? oh : oh.toFixed(1)} h`)),
            h('div', { class: 'big', style: { fontVariantNumeric: 'tabular-nums' } }, t));
        }
      };
      const w = Data.peek('weather');
      if (w && w.daily) {
        sun.append(h('div', { class: 'row' }, icon('sunrise', 18), 'Amanecer ' + fmt.time(w.daily.sunrise[0])),
          h('div', { class: 'row' }, icon('sunset', 18), 'Atardecer ' + fmt.time(w.daily.sunset[0])));
      }
      draw();
      const iv = setInterval(draw, 1000);
      body.append(face, digital, full, h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'Relojes mundiales'), world));
      if (w && w.daily) body.append(sun);
      return () => clearInterval(iv);
    },
  });
})();
