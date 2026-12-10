// Tiempo detallado, Previsión, Reproduciendo (portada y mini), Tareas en el dock y Foto.
// Reutiliza los datos de weather.js (Wx), media.js (Media), notes.js (Todos) y las ayudas de clocks.js (Info).
(() => {
  const borrow = (ids, fb, def) => (window.Info && Info.borrow ? Info.borrow(ids, fb, def) : def);
  const svgIcon = (paths, cls) => h('span', { class: 'ic ' + (cls || ''), html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>` });
  const WIND = '<path d="M3 8.5h10.5a2.75 2.75 0 1 0-2.75-2.75"/><path d="M3 12.5h15.5a2.75 2.75 0 1 1-2.75 2.75"/><path d="M3 16.5h7.5"/>';
  const DROP = '<path d="M12 3.2c3.4 4.3 5.8 7.4 5.8 10.6a5.8 5.8 0 0 1-11.6 0c0-3.2 2.4-6.3 5.8-10.6z"/>';
  const THERMO = '<path d="M14.2 13.6V5.2a2.2 2.2 0 0 0-4.4 0v8.4a4.4 4.4 0 1 0 4.4 0z"/><path d="M12 9.5v7.2"/>';
  const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
  const PHOTO = '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.8" cy="10" r="1.7"/><path d="M21 15.5l-4.6-4.6L8 19"/>';
  const wdShort = (d) => fmt.cap(new Date(d).toLocaleDateString(LOCALE, { weekday: 'short' }).replace(/\./g, ''));

  // ───────── Tiempo detallado: «☁ 12° Nublado | viento · lluvia · máx/mín» ─────────
  defineWidget('weather-details', borrow(['weather'], 380, {
    name: 'Tiempo detallado',
    mount(tile, ctx) {
      tile.classList.add('wxd');
      const g = Wx.glyph(null, 1, 'wxd-g');
      const temp = h('div', { class: 'wxd-temp fx-d' }, '–'), cond = h('div', { class: 'wxd-cond' }, '–');
      const wind = h('span', {}, '–'), rain = h('span', {}, '–'), hl = h('span', {}, '–');
      const row = (paths, cls, val, tip) => h('div', { class: 'wxd-row', title: tip }, svgIcon(paths, cls), val);
      tile.append(
        h('div', { class: 'wxd-main' }, g, h('div', { class: 'wxd-t' }, temp, cond)),
        h('i', { class: 'fx-div' }),
        h('div', { class: 'wxd-stats' }, row(WIND, 'wind', wind, 'Viento'), row(DROP, 'drop', rain, 'Lluvia hoy'), row(THERMO, 'hl', hl, 'Máxima / mínima de hoy')));
      const draw = (w) => {
        if (!w || !w.current) return;
        const c = w.current, d = w.daily || {};
        Wx.set(g, c.weather_code, c.is_day);
        temp.textContent = Wx.deg(c.temperature_2m);
        cond.textContent = Wx.desc(c.weather_code, true);
        wind.textContent = c.wind_speed_10m != null ? `${Math.round(c.wind_speed_10m)} km/h` : '–';
        const mm = d.precipitation_sum ? d.precipitation_sum[0] : c.precipitation;
        rain.textContent = mm != null ? `${Wx.num1(mm)} mm` : '–';
        hl.textContent = d.temperature_2m_max ? `${Wx.deg(d.temperature_2m_max[0])} / ${Wx.deg(d.temperature_2m_min[0])}` : '–';
        tile.title = `${ctx.cfg.city.name}: ${Wx.desc(c.weather_code)}`;
      };
      ctx.on('data:weather', draw);
      ctx.every(10 * 60e3, async () => {
        try { draw(await Wx.load(ctx.cfg)); } catch { if (!Data.peek('weather')) { cond.textContent = 'Sin conexión'; tile.title = 'Sin conexión'; } }
      });
    },
  }));

  // ───────── Previsión: «☁ 8° Hoy | Mar Mié Jue» ─────────
  defineWidget('forecast', borrow(['weather'], 380, {
    name: 'Previsión',
    mount(tile, ctx) {
      tile.classList.add('fc');
      const g = Wx.glyph(null, 1, 'fc-g');
      const temp = h('div', { class: 'fc-temp fx-d' }, '–');
      const days = h('div', { class: 'fc-days' });
      tile.append(h('div', { class: 'fc-today' }, g, h('div', { class: 'fc-tt' }, temp, h('div', { class: 'fc-lbl' }, 'Hoy'))), h('i', { class: 'fx-div' }), days);
      const cols = [1, 2, 3].map(() => {
        const wd = h('div', { class: 'fc-wd' }, '–'), gl = Wx.glyph(null), mx = h('b', {}, '–'), mn = h('span', {}, '');
        days.append(h('div', { class: 'fc-day' }, wd, gl, h('div', { class: 'fc-hl' }, mx, mn)));
        return { wd, gl, mx, mn };
      });
      const draw = (w) => {
        if (!w || !w.current || !w.daily) return;
        Wx.set(g, w.current.weather_code, w.current.is_day);
        temp.textContent = Wx.deg(w.current.temperature_2m);
        cols.forEach((c, k) => {
          const i = k + 1;
          if (!w.daily.time[i]) return;
          c.wd.textContent = wdShort(w.daily.time[i] + 'T12:00');
          Wx.set(c.gl, w.daily.weather_code[i], 1);
          c.mx.textContent = Wx.deg(w.daily.temperature_2m_max[i]);
          c.mn.textContent = Wx.deg(w.daily.temperature_2m_min[i]);
        });
        tile.title = `${ctx.cfg.city.name}: ${Wx.desc(w.current.weather_code)}`;
      };
      ctx.on('data:weather', draw);
      ctx.every(10 * 60e3, async () => { try { draw(await Wx.load(ctx.cfg)); } catch {} });
    },
  }));

  // ───────── Reproduciendo (portada, título, artista, progreso y controles) ─────────
  defineWidget('nowplaying', borrow(['media'], 320, {
    name: 'Reproduciendo',
    mount(tile, ctx) {
      const M = window.Media;
      tile.classList.add('pl');
      const bg = h('div', { class: 'pl-bg' });
      const cov = h('div', { class: 'pl-cover' });
      const title = h('div', { class: 'pl-title' }), artist = h('div', { class: 'pl-artist' });
      const fill = h('i'), bar = h('div', { class: 'pl-bar' }, fill);
      const btn = (k, cls, ic) => h('button', { class: 'pl-btn ' + cls, title: { prev: 'Anterior', play: 'Reproducir / pausar', next: 'Siguiente' }[k], onClick: (e) => { e.stopPropagation(); M.ctl(k); } }, ic ? icon(ic) : null);
      const play = btn('play', 'main');
      tile.append(bg, cov, h('div', { class: 'pl-info' }, title, artist, bar), h('div', { class: 'pl-ctrls' }, btn('prev', 'side', 'prev'), play, btn('next', 'side', 'next')));
      let thumbShown, playShown;
      const tick = () => { fill.style.width = (100 * M.progress()).toFixed(2) + '%'; };
      const draw = () => {
        const s = M.state, on = !!s.active;
        tile.classList.toggle('idle', !on);
        title.textContent = on ? (s.title || 'Sin título') : 'Nada sonando';
        artist.textContent = on ? (s.artist || M.appName(s.app)) : '';
        artist.style.display = artist.textContent ? '' : 'none';
        const th = on ? s.thumb || null : null;
        if (th !== thumbShown) {
          thumbShown = th;
          cov.innerHTML = '';
          cov.append(th ? h('img', { src: th, alt: '' }) : icon('music'));
          const blur = ctx.cfg.theme === 'liquid' && th;
          bg.style.backgroundImage = blur ? `url("${th}")` : '';
          tile.classList.toggle('blurred', !!blur);
        }
        const p = on && !!s.playing;
        if (p !== playShown) { playShown = p; play.innerHTML = ''; play.append(icon(p ? 'pause' : 'play')); play.classList.toggle('is-play', !p); }
        bar.style.visibility = on && s.duration > 0 ? '' : 'hidden';
        tick();
        tile.title = on ? [s.title, s.artist].filter(Boolean).join(' — ') : 'Nada sonando';
      };
      ctx.on('media', draw);
      draw();
      ctx.every(2500, () => M.poll());
      ctx.every(1000, tick);
    },
  }));

  // ───────── Reproduciendo (mini): portada pequeña + botón redondo con anillo de progreso ─────────
  defineWidget('nowplaying-mini', borrow(['media'], 320, {
    name: 'Reproduciendo (mini)',
    mount(tile, ctx) {
      const M = window.Media;
      tile.classList.add('plm');
      const cov = h('div', { class: 'plm-cover' });
      const ringEl = h('span', { class: 'plm-ring', html: '<svg viewBox="0 0 36 36"><circle class="t" cx="18" cy="18" r="16.3"/><circle class="a" cx="18" cy="18" r="16.3" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>' });
      const core = h('span', { class: 'plm-core' });
      const button = h('button', { class: 'plm-btn', title: 'Reproducir / pausar', onClick: (e) => { e.stopPropagation(); M.ctl('play'); } }, ringEl, core);
      tile.append(cov, button);
      const arc = ringEl.querySelector('.a');
      let thumbShown, playShown;
      const tick = () => { arc.setAttribute('stroke-dashoffset', (100 - 100 * M.progress()).toFixed(2)); };
      const draw = () => {
        const s = M.state, on = !!s.active;
        tile.classList.toggle('idle', !on);
        const th = on ? s.thumb || null : null;
        if (th !== thumbShown) { thumbShown = th; cov.innerHTML = ''; cov.append(th ? h('img', { src: th, alt: '' }) : icon('music')); }
        const p = on && !!s.playing;
        if (p !== playShown) { playShown = p; core.innerHTML = ''; core.append(icon(p ? 'pause' : 'play')); core.classList.toggle('is-play', !p); }
        tick();
        tile.title = on ? [s.title, s.artist].filter(Boolean).join(' — ') : 'Nada sonando';
      };
      ctx.on('media', draw);
      draw();
      ctx.every(2500, () => M.poll());
      ctx.every(1000, tick);
    },
  }));

  // ───────── Tareas en el dock: contador + 2 pendientes con círculo para marcar ─────────
  defineWidget('todos', borrow(['notes'], 360, {
    name: 'Tareas en el dock',
    mount(tile, ctx) {
      tile.classList.add('tdo');
      const count = h('div', { class: 'tdo-count fx-d' });
      const list = h('div', { class: 'tdo-list' });
      tile.append(count, list);
      let busy = 0;
      const complete = (row, t, i) => {
        if (row.classList.contains('done')) return;
        row.classList.add('done');
        busy++;
        setTimeout(() => {
          const l = Todos.list();
          const j = l[i] && !l[i].done && l[i].text === t.text ? i : l.findIndex((x) => !x.done && x.text === t.text);
          busy--;
          if (j >= 0) { l[j] = { ...l[j], done: true }; Todos.save(l); } else draw();
        }, 620);
      };
      const draw = () => {
        if (busy) return;
        const pend = Todos.list().map((t, i) => ({ t, i })).filter((x) => !x.t.done);
        count.innerHTML = '';
        count.classList.toggle('zero', !pend.length);
        if (pend.length) count.textContent = pend.length; else count.append(svgIcon(CHECK));
        list.innerHTML = '';
        if (!pend.length) {
          list.append(h('div', { class: 'tdo-row' }, h('span', { class: 'tdo-txt' }, 'Nada pendiente')),
            h('div', { class: 'tdo-row sub' }, h('span', { class: 'tdo-txt' }, 'Clic para añadir una tarea')));
          tile.title = 'Sin tareas pendientes';
          return;
        }
        for (const { t, i } of pend.slice(0, 2)) {
          const row = h('div', { class: 'tdo-row' });
          row.append(h('button', { class: 'tdo-check', title: 'Marcar como hecha', onClick: (e) => { e.stopPropagation(); complete(row, t, i); } }), h('span', { class: 'tdo-txt' }, t.text));
          list.append(row);
        }
        tile.title = `${pend.length} tarea${pend.length === 1 ? '' : 's'} pendiente${pend.length === 1 ? '' : 's'}`;
      };
      ctx.on('store:todos', draw);
      draw();
    },
  }));
  // al abrir desde aquí, el panel de notas muestra la pestaña de tareas
  const todosDef = Widgets.todos, notesPop = todosDef.popover;
  if (notesPop) todosDef.popover = (body, ctx) => { if (store.get('notesTab', 'todos') !== 'todos') store.set('notesTab', 'todos'); return notesPop(body, ctx); };

  // ───────── Foto: una imagen tuya o, si no hay, tu fondo de pantalla ─────────
  let cache = { path: null, max: 0, url: null };
  async function photoSrc(cfg, maxPx = 512) {
    const p = cfg.photoPath;
    if (p) {
      if (cache.path === p && cache.max >= maxPx && cache.url) return cache.url;
      const url = await api.readImage(p, maxPx).catch(() => null);
      if (url) { if (maxPx <= 512 || cache.path !== p) cache = { path: p, max: maxPx, url }; return url; }
    }
    return Glass.url || null;
  }
  defineWidget('photo', {
    name: 'Foto',
    width: 320,
    mount(tile, ctx) {
      tile.classList.add('square', 'foto');
      const img = h('img', { class: 'foto-img', alt: '' });
      img.addEventListener('load', () => img.classList.add('ok'));
      tile.append(svgIcon(PHOTO, 'foto-ph'), img);
      let cur = null;
      // el fondo de pantalla puede llegar más tarde (Glass.load) o cambiar: se comprueba cada poco
      ctx.every(3000, async () => {
        const src = await photoSrc(ctx.cfg);
        tile.classList.toggle('empty', !src);
        if (src && src !== cur) { cur = src; img.classList.remove('ok'); img.src = src; }
      });
      tile.title = ctx.cfg.photoPath ? ctx.cfg.photoPath.split(/[\\/]/).pop() : 'Fondo de pantalla';
    },
    popover(body, ctx) {
      const cfg = ctx.cfg;
      const img = h('img', { alt: '' });
      const frame = h('div', { class: 'foto-big' }, img);
      img.addEventListener('load', () => frame.classList.add('ok'));
      const name = cfg.photoPath ? cfg.photoPath.split(/[\\/]/).pop() : 'Fondo de pantalla';
      body.append(
        h('div', { class: 'pop-title' }, h('h3', {}, 'Foto'), h('span', { class: 'lbl ellipsis', style: { maxWidth: '190px' } }, name)),
        frame,
        h('div', { class: 'foto-actions' },
          h('button', { class: 'btn primary', onClick: async () => {
            const p = await api.pickImage();
            if (p) { await api.setConfig({ photoPath: p }); toast('Foto cambiada'); }
          } }, icon('folder'), 'Cambiar foto…'),
          h('button', { class: 'btn', disabled: !cfg.photoPath, onClick: async () => { await api.setConfig({ photoPath: null }); toast('Se usa el fondo de pantalla'); } }, 'Usar el fondo de pantalla')));
      photoSrc(cfg, 1024).then((u) => { if (u) img.src = u; else frame.append(h('div', { class: 'empty' }, 'Sin imagen')); });
    },
  });
})();
