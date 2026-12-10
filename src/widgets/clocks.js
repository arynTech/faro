// Reloj grande, «Hoy» (tarjeta de fecha) y «Calendario mini» (icono tipo calendario de Apple).
// window.Info: ayudas compartidas con infox.js.
(() => {
  // ───────── Un único temporizador alineado al segundo para todos los relojes ─────────
  // Cada suscriptor va ligado a un elemento; cuando el dock se repinta y el elemento sale del DOM, se borra solo.
  const subs = new Set();
  let timer = null;
  const nextDelay = () => 1000 - (Date.now() % 1000) + 6;
  function loop() {
    timer = null;
    const now = new Date();
    for (const s of [...subs]) {
      if (!s.el.isConnected) { subs.delete(s); continue; }
      try { s.fn(now); } catch (e) { console.warn(e); }
    }
    if (subs.size) timer = setTimeout(loop, nextDelay());
  }
  function everySecond(el, fn) {
    const s = { el, fn };
    subs.add(s);
    try { fn(new Date()); } catch (e) { console.warn(e); }
    if (!timer) timer = setTimeout(loop, nextDelay());
    return () => subs.delete(s);
  }

  // ───────── Formato ─────────
  const noDot = (s) => s.replace(/\./g, '');
  const wdShort = (d) => noDot(d.toLocaleDateString(LOCALE, { weekday: 'short' }));       // «sáb»
  const monShort = (d) => noDot(d.toLocaleDateString(LOCALE, { month: 'short' }));        // «oct»
  const shortDate = (d) => `${wdShort(d)} ${d.getDate()} ${monShort(d)}`;                 // «sáb 10 oct»
  // { hm: '10:28', s: '28', ap: '' } o en 12 h { hm: '6:55', s: '05', ap: 'PM' }
  const timeParts = (d, h24) => {
    const H = d.getHours(), M = pad(d.getMinutes()), s = pad(d.getSeconds());
    if (h24 !== false) return { hm: `${pad(H)}:${M}`, s, ap: '' };
    return { hm: `${H % 12 || 12}:${M}`, s, ap: H < 12 ? 'AM' : 'PM' };
  };
  // tiempo actual (glifo + temperatura) en un par de elementos; se refresca con la caché compartida
  function liveWeather(ctx, gEl, tEl, onFail) {
    const draw = (w) => {
      if (!w || !w.current) return;
      if (gEl) { Wx.set(gEl, w.current.weather_code, w.current.is_day); gEl.style.display = ''; }
      tEl.textContent = Wx.deg(w.current.temperature_2m);
    };
    if (gEl) gEl.style.display = 'none';
    tEl.textContent = '–';
    if (!window.Wx) return;
    ctx.on('data:weather', draw);
    ctx.every(10 * 60e3, async () => {
      try { draw(await Wx.load(ctx.cfg)); } catch { if (onFail) onFail(); }
    });
  }
  window.Info = { everySecond, shortDate, wdShort, monShort, timeParts, liveWeather };

  // popover prestado de otro widget (el primero que exista de la lista)
  function borrow(ids, fallbackWidth, def) {
    const src = () => ids.map((i) => Widgets[i]).find((x) => x && x !== def && x.popover);
    Object.defineProperty(def, 'width', { enumerable: true, get: () => (src() || {}).width || fallbackWidth });
    def.popover = (body, ctx) => {
      const w = src();
      if (!w) { body.append(h('div', { class: 'empty' }, '–')); return undefined; }
      return w.popover(body, ctx);
    };
    return def;
  }
  window.Info.borrow = borrow;

  // ───────── Reloj grande «10:28:28 / sáb 10 oct» ─────────
  defineWidget('bigclock', borrow(['clock'], 330, {
    name: 'Reloj grande',
    mount(tile, ctx) {
      tile.classList.add('bigclock');
      const hm = h('span', { class: 'bc-hm' }), sec = h('span', { class: 'bc-sec' }), ap = h('span', { class: 'bc-ap' });
      const date = h('div', { class: 'bc-date' });
      tile.append(h('div', { class: 'bc-time' }, hm, sec, ap), date);
      let lastDay = -1;
      everySecond(tile, (now) => {
        const p = timeParts(now, ctx.cfg.clock24);
        if (hm.textContent !== p.hm) hm.textContent = p.hm;
        sec.textContent = ':' + p.s;
        ap.textContent = p.ap;
        ap.style.display = p.ap ? '' : 'none';
        if (now.getDate() !== lastDay) { lastDay = now.getDate(); date.textContent = shortDate(now); tile.title = fmt.cap(now.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })); }
      });
    },
  }));

  // ───────── Hoy: «JUEVES / 22 oct» | «12:40 / ☁ 33°» ─────────
  defineWidget('today', borrow(['calendar', 'clock'], 660, {
    name: 'Hoy',
    mount(tile, ctx) {
      tile.classList.add('hoy');
      const wd = h('div', { class: 'hoy-wd' }), date = h('div', { class: 'hoy-date' });
      const hm = h('span'), ap = h('span', { class: 'hoy-ap' });
      const g = window.Wx ? Wx.glyph(null) : h('span'), temp = h('span');
      tile.append(
        h('div', { class: 'hoy-l' }, wd, date),
        h('i', { class: 'fx-div' }),
        h('div', { class: 'hoy-r' }, h('div', { class: 'hoy-time' }, hm, ap), h('div', { class: 'hoy-wx' }, g, temp)));
      let lastDay = -1;
      everySecond(tile, (now) => {
        const p = timeParts(now, ctx.cfg.clock24);
        if (hm.textContent !== p.hm) hm.textContent = p.hm;
        ap.textContent = p.ap;
        ap.style.display = p.ap ? '' : 'none';
        if (now.getDate() !== lastDay) {
          lastDay = now.getDate();
          wd.textContent = fmt.weekday(now).toUpperCase();
          date.textContent = `${now.getDate()} ${monShort(now)}`;
        }
      });
      liveWeather(ctx, g, temp);
    },
  }));

  // ───────── Calendario mini (icono): hora arriba en rojo, día y temperatura abajo ─────────
  defineWidget('calbadge', borrow(['calendar', 'clock'], 660, {
    name: 'Calendario mini',
    mount(tile, ctx) {
      tile.classList.add('calbadge');
      const time = h('div', { class: 'cb-top' });
      const wd = h('span', { class: 'cb-wd' }), num = h('span', { class: 'cb-num' });
      const temp = h('span');
      tile.append(time, h('div', { class: 'cb-bot' }, h('div', { class: 'cb-day' }, wd, num), h('div', { class: 'cb-temp' }, temp)));
      let lastDay = -1;
      everySecond(tile, (now) => {
        const p = timeParts(now, ctx.cfg.clock24);
        if (time.textContent !== p.hm) time.textContent = p.hm;
        if (now.getDate() !== lastDay) {
          lastDay = now.getDate();
          wd.textContent = wdShort(now);
          num.textContent = now.getDate();
          tile.title = fmt.cap(now.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }));
        }
      });
      liveWeather(ctx, null, temp);
    },
  }));
})();
