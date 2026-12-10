// El tiempo (Open-Meteo, sin clave) + iconos del tiempo dibujados en SVG.
// window.Wx lo comparten clocks.js e infox.js: una sola descarga (Data 'weather') para todos los tiles.
(() => {
  // ───────── Códigos WMO → descripción ─────────
  const DESC = (c, short) => {
    if (c === 0) return 'Despejado';
    if (c === 1) return short ? 'Poco nuboso' : 'Casi despejado';
    if (c === 2) return short ? 'Nubes y claros' : 'Parcialmente nublado';
    if (c === 3) return 'Nublado';
    if (c === 45 || c === 48) return 'Niebla';
    if (c >= 51 && c <= 57) return 'Llovizna';
    if (c >= 61 && c <= 67) return 'Lluvia';
    if (c >= 71 && c <= 77) return 'Nieve';
    if (c >= 80 && c <= 82) return 'Chubascos';
    if (c === 85 || c === 86) return short ? 'Nieve' : 'Chubascos de nieve';
    if (c >= 95) return 'Tormenta';
    return '–';
  };
  const KIND = (c) => {
    if (c === 0) return 'clear';
    if (c === 1 || c === 2) return 'partly';
    if (c === 3) return 'cloudy';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 51 && c <= 57) return 'drizzle';
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
    if (c >= 95) return 'storm';
    return 'cloudy';
  };

  // ───────── Iconos tipo app Tiempo (SVG propio, 32×32) ─────────
  // Los colores de la nube salen de --wx-* (info.css) para que se vea en temas claros y oscuros.
  let uid = 0;
  const CLOUD = 'M9 25h14.5a5.5 5.5 0 0 0 .6-10.97A7.5 7.5 0 0 0 9.6 13.2A6 6 0 0 0 9 25z';
  const cloud = (u, tf, back) => `<path d="${CLOUD}" transform="${tf}" fill="url(#${u}${back ? 'b' : 'c'})"/>`;
  const sun = (u, cx, cy, r, rays = true) => {
    let s = '';
    if (rays) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4, r1 = r + r * 0.42, r2 = r + r * 0.78;
        s += `<line x1="${(cx + r1 * Math.cos(a)).toFixed(2)}" y1="${(cy + r1 * Math.sin(a)).toFixed(2)}" x2="${(cx + r2 * Math.cos(a)).toFixed(2)}" y2="${(cy + r2 * Math.sin(a)).toFixed(2)}"/>`;
      }
      s = `<g stroke="#ffc21a" stroke-width="${(r * 0.36).toFixed(2)}" stroke-linecap="round">${s}</g>`;
    }
    return s + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${u}s)"/>`;
  };
  const moon = (u, cx, cy, r) => `<mask id="${u}k"><rect width="32" height="32" fill="#fff"/><circle cx="${cx + r * 0.62}" cy="${cy - r * 0.5}" r="${r * 0.8}" fill="#000"/></mask>`
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${u}m)" mask="url(#${u}k)"/>`;
  const star = (x, y, s) => `<path d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}z" style="fill:var(--wx-star)"/>`;
  const UP = 'translate(2.4,-3.2) scale(.85)'; // nube subida para dejar sitio a la lluvia/nieve

  function svg(code, day = 1) {
    const u = 'wx' + (++uid);
    const kind = KIND(code);
    const defs = `<defs>
      <linearGradient id="${u}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--wx-c1)"/><stop offset="1" style="stop-color:var(--wx-c2)"/></linearGradient>
      <linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--wx-b1)"/><stop offset="1" style="stop-color:var(--wx-b2)"/></linearGradient>
      <radialGradient id="${u}s" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#ffe866"/><stop offset="1" stop-color="#ffaa00"/></radialGradient>
      <linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--wx-m1)"/><stop offset="1" style="stop-color:var(--wx-m2)"/></linearGradient>
    </defs>`;
    let g = '';
    const drops = (n, len) => {
      let s = '';
      const xs = n === 3 ? [10.6, 16.2, 21.8] : [9.5, 14.2, 18.9, 23.6];
      for (const x of xs) s += `<line x1="${x}" y1="21.4" x2="${(x - len * 0.38).toFixed(2)}" y2="${(21.4 + len).toFixed(2)}"/>`;
      return `<g stroke="#38a8ff" stroke-width="2.3" stroke-linecap="round">${s}</g>`;
    };
    switch (kind) {
      case 'clear':
        g = day ? sun(u, 16, 16, 6.4) : moon(u, 15, 17, 10) + star(24.5, 8.5, 2.2) + star(27.5, 15, 1.3);
        break;
      case 'partly':
        g = (day ? sun(u, 11.2, 11, 5) : moon(u, 11.5, 11.5, 7.2)) + cloud(u, 'translate(4.8,5.8) scale(.82)');
        break;
      case 'cloudy':
        g = cloud(u, 'translate(8.4,-1.4) scale(.72)', true) + cloud(u, 'translate(-.6,3.2) scale(.88)');
        break;
      case 'fog':
        g = cloud(u, 'translate(2.4,-3.6) scale(.85)')
          + '<g stroke-width="2.2" stroke-linecap="round" style="stroke:var(--wx-fog)"><line x1="6" y1="22.6" x2="22" y2="22.6"/><line x1="10" y1="27.4" x2="26.5" y2="27.4"/></g>';
        break;
      case 'drizzle': {
        let d = '';
        for (const [x, y] of [[10.8, 22.6], [16.4, 22.6], [22, 22.6], [13.6, 27.4], [19.2, 27.4]]) d += `<circle cx="${x}" cy="${y}" r="1.35"/>`;
        g = cloud(u, UP) + `<g fill="#38a8ff">${d}</g>`;
        break;
      }
      case 'rain':
        g = (day && code >= 80 ? sun(u, 8.6, 8, 4.2, false) : '') + cloud(u, UP) + drops(3, 5.4);
        break;
      case 'snow': {
        // copos: asteriscos de 6 brazos
        let d = '';
        for (const [x, y, r] of [[10.4, 23.2, 2.1], [21.8, 23.2, 2.1], [16.1, 27.6, 2.3]]) {
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI) / 3 + Math.PI / 2, dx = (r * Math.cos(a)).toFixed(2), dy = (r * Math.sin(a)).toFixed(2);
            d += `<line x1="${(x - dx).toFixed(2)}" y1="${(y - dy).toFixed(2)}" x2="${(x + +dx).toFixed(2)}" y2="${(y + +dy).toFixed(2)}"/>`;
          }
        }
        g = cloud(u, UP) + `<g stroke-width="1.5" stroke-linecap="round" style="stroke:var(--wx-snow)">${d}</g>`;
        break;
      }
      case 'storm':
        g = cloud(u, UP, true) + '<path d="M17.4 17.2l-6 8.2h4.2l-2.2 6.1 7.5-9h-4.3l2.4-5.3z" fill="#ffd60a" stroke="#f5a300" stroke-width=".6" stroke-linejoin="round"/>';
        break;
    }
    return `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">${defs}${g}</svg>`;
  }
  // <span class="wx"> con el icono; set() solo repinta si cambia
  function glyph(code, day = 1, cls = '') {
    const el = h('span', { class: 'wx' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' });
    if (code != null) set(el, code, day);
    return el;
  }
  function set(el, code, day = 1) {
    const k = code + '|' + (day ? 1 : 0);
    if (el.dataset.k === k) return;
    el.dataset.k = k;
    el.innerHTML = svg(code, day);
  }

  // ───────── Datos (caché compartida; si cambias de ciudad se vuelve a pedir) ─────────
  const load = (cfg) => {
    const { lat, lon } = (cfg && cfg.city) || {};
    const key = `${lat},${lon}`;
    const prev = Data.peek('weather');
    if (prev && prev._key !== key) Data.drop('weather');
    return Data.get('weather', 15 * 60e3, async () => {
      const w = await api.json(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
        + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day,precipitation'
        + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day'
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,precipitation_sum'
        + '&timezone=auto&forecast_days=7');
      if (!w || !w.current) throw new Error('respuesta vacía');
      w._key = key;
      return w;
    });
  };
  const deg = (v) => (v == null || isNaN(v) ? '–' : Math.round(v) + '°');
  const num1 = (v) => new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(v);
  window.loadWeather = load;
  window.Wx = { load, svg, glyph, set, desc: DESC, kind: KIND, deg, num1 };

  defineWidget('weather', {
    name: 'El tiempo',
    width: 380,
    mount(tile, ctx) {
      tile.classList.add('clickable', 'wx-tile');
      const e = glyph(null);
      const t = h('span', { class: 'wx-temp' }, '–°');
      tile.append(e, t);
      const draw = (w) => {
        if (!w || !w.current) return;
        set(e, w.current.weather_code, w.current.is_day);
        t.textContent = deg(w.current.temperature_2m);
        tile.title = `${ctx.cfg.city.name}: ${DESC(w.current.weather_code)}`;
      };
      ctx.on('data:weather', draw);
      ctx.every(10 * 60e3, async () => {
        try { draw(await load(ctx.cfg)); } catch { t.textContent = '–°'; tile.title = 'Sin conexión'; }
      });
    },
    popover(body, ctx) {
      body.append(h('div', { class: 'empty' }, 'Cargando…'));
      load(ctx.cfg).then((w) => {
        body.innerHTML = '';
        const c = w.current;
        const big = glyph(c.weather_code, c.is_day);
        big.style.width = big.style.height = '64px';
        body.append(
          h('div', { class: 'row between' },
            h('div', {}, h('div', { class: 'lbl' }, ctx.cfg.city.name), h('div', { style: { fontSize: '46px', fontWeight: 700, lineHeight: 1.1, fontFamily: '"Segoe UI Variable Display", "Segoe UI", sans-serif' } }, deg(c.temperature_2m)),
              h('div', { class: 'muted' }, `${DESC(c.weather_code)} · Máx ${deg(w.daily.temperature_2m_max[0])} Mín ${deg(w.daily.temperature_2m_min[0])}`)),
            big),
          h('div', { class: 'row lbl', style: { marginTop: '8px', gap: '14px' } },
            h('span', {}, `Sensación ${deg(c.apparent_temperature)}`), h('span', {}, `Humedad ${c.relative_humidity_2m}%`), h('span', {}, `Viento ${Math.round(c.wind_speed_10m)} km/h`)));
        const hourly = h('div', { class: 'hourly' });
        const now = Date.now();
        let start = w.hourly.time.findIndex((t) => new Date(t).getTime() > now - 3600e3);
        if (start < 0) start = 0;
        for (let i = start; i < start + 24 && i < w.hourly.time.length; i++) {
          const gi = glyph(w.hourly.weather_code[i], w.hourly.is_day[i], 'e');
          gi.style.width = gi.style.height = '24px';
          hourly.append(h('div', { class: 'hour' }, h('span', { class: 'lbl' }, i === start ? 'Ahora' : new Date(w.hourly.time[i]).getHours() + 'h'),
            gi, h('b', {}, deg(w.hourly.temperature_2m[i])),
            w.hourly.precipitation_probability[i] > 20 ? h('span', { class: 'lbl', style: { color: 'var(--blue)' } }, w.hourly.precipitation_probability[i] + '%') : null));
        }
        const lo = Math.min(...w.daily.temperature_2m_min), hi = Math.max(...w.daily.temperature_2m_max);
        const daily = h('div');
        w.daily.time.forEach((d, i) => {
          const mn = w.daily.temperature_2m_min[i], mx = w.daily.temperature_2m_max[i];
          const gd = glyph(w.daily.weather_code[i], 1);
          gd.style.width = gd.style.height = '24px';
          daily.append(h('div', { class: 'daily-row' },
            h('span', {}, i === 0 ? 'Hoy' : fmt.cap(fmt.weekday(d + 'T12:00', 'short').replace('.', ''))),
            gd,
            h('span', { class: 'muted', style: { textAlign: 'right' } }, deg(mn)),
            h('div', { class: 'range' }, h('i', { style: { left: (100 * (mn - lo) / (hi - lo || 1)) + '%', right: (100 * (hi - mx) / (hi - lo || 1)) + '%' } })),
            h('b', {}, deg(mx))));
        });
        body.append(
          h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'Por horas'), hourly),
          h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'Próximos 7 días'), daily),
          h('div', { class: 'row between card', style: { marginTop: '10px', fontSize: '13px' } },
            h('div', { class: 'row' }, icon('sunrise', 18), 'Amanecer ' + fmt.time(w.daily.sunrise[0])),
            h('div', { class: 'row' }, icon('sunset', 18), 'Atardecer ' + fmt.time(w.daily.sunset[0]))));
      }).catch((e) => { body.innerHTML = ''; body.append(h('div', { class: 'empty' }, 'No se pudo cargar el tiempo: ' + e.message)); });
    },
  });
})();
