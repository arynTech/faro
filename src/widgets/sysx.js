// Faro — sistema: anillos CPU/RAM, temperatura, red, batería y tiempo de pantalla. Estilos en control.css.
(() => {
  const warned = new Set();
  const call = async (name, ...args) => {
    try { const f = api && api[name]; return typeof f === 'function' ? await f(...args) : undefined; }
    catch (e) { if (!warned.has(name)) { warned.add(name); console.warn('[sysx]', name, e && e.message); } return undefined; }
  };
  const num = (v) => typeof v === 'number' && isFinite(v);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const getStats = () => Data.get('sys', 1500, () => api.sys()).catch(() => undefined);
  const memPct = (s) => (s && s.mem && s.mem.total ? (100 * s.mem.used) / s.mem.total : NaN);
  const loadColor = (p) => (p > 90 ? 'var(--red)' : p > 75 ? 'var(--yellow)' : 'var(--blue)');
  // verde → amarillo → rojo según la temperatura
  const tempColor = (c) => `hsl(${Math.round(125 - 125 * clamp((c - 52) / 38))} 72% 48%)`;
  const ico = (name) => icon(name);
  const settings = (page) => { Pop.close(); call('open', page); };

  // Anillo escalable (viewBox) con número y etiqueta dentro
  function cxRing(cls = '') {
    const w = h('div', { class: 'cx-ring ' + cls });
    w.innerHTML = '<svg viewBox="0 0 36 36"><circle class="tr" cx="18" cy="18" r="15.5"/><circle class="ar" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="0 100"/></svg>';
    const arc = w.querySelector('.ar');
    const n = h('b', { class: 'n cx-num' }, '–'), l = h('small', { class: 'l' });
    w.append(h('div', { class: 'cx-ring-in' }, n, l));
    w.set = (frac, text, color, label) => {
      const p = num(frac) ? clamp(frac) * 100 : 0;
      arc.style.strokeDasharray = `${p.toFixed(2)} 100`;
      arc.style.opacity = p < 0.8 ? '0' : '1';
      if (color) arc.style.stroke = color;
      if (text != null) n.replaceChildren(text);
      if (label != null) l.replaceChildren(label);
    };
    return w;
  }

  // Filas «CPU ▬ 23%»
  function meters(keys) {
    const g = h('div', { class: 'cx-meters' }), m = {};
    for (const k of keys) {
      const fill = h('i'), bar = h('div', { class: 'b' }, fill), v = h('b', { class: 'v cx-num' }, '–');
      g.append(h('span', { class: 'k' }, k), bar, v);
      m[k] = { fill, bar, v };
    }
    g.set = (k, p) => {
      const x = m[k];
      if (!num(p)) { x.v.textContent = '–'; x.fill.style.width = '0%'; return; }
      x.fill.style.width = Math.max(0, Math.min(100, p)).toFixed(0) + '%';
      x.v.textContent = Math.round(p) + '%';
      x.bar.className = 'b' + (p > 90 ? ' hot' : p > 75 ? ' warn' : '');
    };
    return g;
  }

  const sysPopover = (body, ctx) => {
    if (Widgets.system && Widgets.system.popover) return Widgets.system.popover(body, ctx);
    body.append(h('div', { class: 'empty' }, 'No disponible'));
  };

  // ════════════════════ CPU y RAM (anillos) ════════════════════
  defineWidget('cpuram', {
    name: 'CPU y RAM (anillos)',
    width: 360,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-rings');
      const c = cxRing(), r = cxRing();
      c.set(0, '–', null, 'CPU'); r.set(0, '–', null, 'RAM');
      tile.append(c, r);
      ctx.every(2000, async () => {
        const s = await getStats();
        const cp = s ? s.cpu : NaN, mp = memPct(s);
        c.set(cp / 100, num(cp) ? String(Math.round(cp)) : '–', loadColor(cp));
        r.set(mp / 100, num(mp) ? String(Math.round(mp)) : '–', loadColor(mp));
        tile.title = num(cp) ? `CPU ${Math.round(cp)} % · RAM ${Math.round(mp)} %` : '';
      });
    },
    popover: sysPopover,
  });

  // ════════════════════ Temperatura (+ CPU / RAM) ════════════════════
  const getTemp = () => Data.get('temp', 4000, async () => (await call('cpuTemp')) || { ok: false });
  const celsiusOf = (r) => (r && r.ok && num(r.celsius) ? r.celsius : null);

  defineWidget('temp', {
    name: 'Temperatura',
    width: 360,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-temp');
      const rg = cxRing('lg'), m = meters(['CPU', 'RAM']);
      tile.append(rg, m);
      let celsius = null, s = null;
      const draw = () => {
        const cp = s ? s.cpu : NaN;
        if (celsius != null) rg.set(celsius / 100, Math.round(celsius) + '°', tempColor(celsius), 'CPU');
        else rg.set(cp / 100, num(cp) ? Math.round(cp) + '%' : '–', loadColor(cp), 'CPU');
        m.set('CPU', cp);
        m.set('RAM', memPct(s));
        tile.title = celsius != null ? `CPU a ${Math.round(celsius)} °C` : 'Temperatura no disponible: el anillo muestra el uso de CPU';
      };
      draw();
      ctx.every(5000, async () => { celsius = celsiusOf(await getTemp()); draw(); });
      ctx.every(2000, async () => { s = await getStats(); draw(); });
    },
    popover(body, ctx) {
      const clean = sysPopover(body, ctx);
      const val = h('b', { class: 'cx-num', style: { fontSize: '22px' } }, '–');
      const sub = h('span', { class: 'lbl' }, 'Sensor térmico');
      const card = h('div', { class: 'section card row between' }, h('div', { class: 'stack' }, h('b', { style: { fontSize: '13px' } }, 'Temperatura de la CPU'), sub), val);
      body.insertBefore(card, body.children[2] || null);
      const tick = async () => {
        const c = celsiusOf(await getTemp());
        val.textContent = c != null ? `${Math.round(c)} °C` : '–';
        val.style.color = c != null ? tempColor(c) : '';
        sub.textContent = c != null ? (c >= 85 ? 'Muy caliente' : c >= 70 ? 'Caliente' : 'Normal') : 'Este equipo no da la temperatura';
      };
      tick();
      const t = setInterval(tick, 5000);
      return () => { clearInterval(t); if (typeof clean === 'function') clean(); };
    },
  });

  // ════════════════════ Red (bajada / subida) ════════════════════
  const NET = { ok: null, rx: [], tx: [], cur: { rx: 0, tx: 0 } };
  const N = 30;
  const pollNet = () => Data.get('net', 900, async () => {
    const r = await call('net');
    if (r && r.ok) {
      NET.ok = true;
      NET.cur = { rx: Math.max(0, +r.rx || 0), tx: Math.max(0, +r.tx || 0) };
      NET.rx.push(NET.cur.rx); NET.tx.push(NET.cur.tx);
      if (NET.rx.length > N) { NET.rx.shift(); NET.tx.shift(); }
    } else NET.ok = false;
    return r || { ok: false };
  });
  const rate = (b) => fmt.bytes(b) + '/s';

  function sparkline(W, H, cls) {
    const el = h('div', { class: 'cx-spark ' + (cls || '') });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path class="a rx"/><path class="l rx"/><path class="l tx"/></svg>`;
    const [area, lrx, ltx] = el.querySelectorAll('path');
    const path = (arr, max) => {
      if (arr.length < 2) return '';
      return 'M' + arr.map((v, i) => `${((W * (N - arr.length + i)) / (N - 1)).toFixed(1)} ${(H - 1 - (v / max) * (H - 3)).toFixed(1)}`).join('L');
    };
    el.draw = () => {
      const max = Math.max(20 * 1024, ...NET.rx, ...NET.tx) * 1.1;
      const d = path(NET.rx, max);
      lrx.setAttribute('d', d);
      ltx.setAttribute('d', path(NET.tx, max));
      area.setAttribute('d', d ? `${d}L${W} ${H}L${((W * (N - NET.rx.length)) / (N - 1)).toFixed(1)} ${H}Z` : '');
    };
    return el;
  }

  defineWidget('network', {
    name: 'Red',
    width: 300,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-net');
      const dn = h('b', { class: 'cx-num' }, '–'), up = h('b', { class: 'cx-num' }, '–');
      const sp = sparkline(60, 24);
      tile.append(h('div', { class: 'cx-net-rows' },
        h('div', { class: 'cx-net-r cx-dn', title: 'Bajada' }, ico('cx-down'), dn),
        h('div', { class: 'cx-net-r cx-upr', title: 'Subida' }, ico('cx-upa'), up)), sp);
      const draw = () => {
        if (NET.ok) { dn.textContent = rate(NET.cur.rx); up.textContent = rate(NET.cur.tx); }
        else { dn.textContent = '–'; up.textContent = '–'; }
        tile.classList.toggle('na', NET.ok === false);
        sp.draw();
      };
      draw();
      ctx.on('data:net', draw);
      ctx.every(1000, pollNet);
    },
    popover(body) {
      const dn = h('b', { class: 'cx-num' }, '–'), up = h('b', { class: 'cx-num' }, '–');
      const peak = h('span', { class: 'lbl' });
      const sp = sparkline(300, 90, 'lg');
      body.append(
        h('div', { class: 'pop-title' }, h('h3', {}, 'Red'), peak),
        h('div', { class: 'cx-net-big' },
          h('div', { class: 'cx-net-r cx-dn' }, ico('cx-down'), h('div', { class: 'stack' }, h('span', { class: 'lbl' }, 'Bajada'), dn)),
          h('div', { class: 'cx-net-r cx-upr' }, ico('cx-upa'), h('div', { class: 'stack' }, h('span', { class: 'lbl' }, 'Subida'), up))),
        h('div', { class: 'card', style: { marginTop: '12px', padding: '10px' } }, sp),
        h('div', { class: 'footer' },
          h('button', { class: 'btn', onClick: () => settings('ms-settings:network-status') }, ico('gear'), 'Estado de la red'),
          h('button', { class: 'btn', onClick: () => settings('ms-settings:datausage') }, ico('activity'), 'Uso de datos')),
      );
      const draw = () => {
        if (NET.ok) { dn.textContent = rate(NET.cur.rx); up.textContent = rate(NET.cur.tx); }
        else { dn.textContent = '–'; up.textContent = '–'; }
        peak.textContent = NET.rx.length ? `Máx. ${rate(Math.max(...NET.rx))} · ${N} s` : (NET.ok === false ? 'No disponible' : '');
        sp.draw();
      };
      draw();
      const off = bus.on('data:net', draw);
      const t = setInterval(pollNet, 1000);
      return () => { off(); clearInterval(t); };
    },
  });

  // ════════════════════ Batería ════════════════════
  // navigator.getBattery(): en un sobremesa da charging=true, level=1, chargingTime=0 → «CA»
  const BAT = { st: null, p: null };
  function battery() {
    if (!BAT.p) BAT.p = (async () => {
      let b = null;
      try { b = navigator.getBattery ? await navigator.getBattery() : null; } catch {}
      if (!b) { BAT.st = { ac: true }; bus.emit('cx:battery', BAT.st); return; }
      let laptop = false;
      const upd = () => {
        const looksAC = b.charging && b.level === 1 && b.chargingTime === 0;
        BAT.st = { ac: looksAC && !laptop, level: Math.round(b.level * 100), charging: b.charging, chargingTime: b.chargingTime, dischargingTime: b.dischargingTime };
        bus.emit('cx:battery', BAT.st);
      };
      for (const ev of ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange']) b.addEventListener(ev, upd);
      upd();
      // Portátil cargado al 100 %: lo distingue que tenga brillo de pantalla interna
      if (BAT.st.ac) { const r = await call('brightness'); if (r && r.ok) { laptop = true; upd(); } }
    })();
    return BAT.p;
  }
  const batState = (st) => (st.charging ? 'chg' : st.level < 20 ? 'low' : '');
  const mins = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
  const batText = (st) => {
    if (!st) return '–';
    if (st.ac) return 'Conectado a la corriente (sin batería)';
    if (st.charging) return st.level >= 100 ? 'Cargada' : `Cargando${num(st.chargingTime) && st.chargingTime > 0 ? ' · llena en ' + mins(st.chargingTime) : ''}`;
    return num(st.dischargingTime) ? `Quedan ${mins(st.dischargingTime)}` : 'Con batería';
  };

  const WAVE = '<svg class="cx-wave b" viewBox="0 0 80 8" preserveAspectRatio="none"><path d="M0 4Q10 0 20 4T40 4T60 4T80 4V8H0z"/></svg>' +
               '<svg class="cx-wave" viewBox="0 0 80 8" preserveAspectRatio="none"><path d="M0 4Q10 0 20 4T40 4T60 4T80 4V8H0z"/></svg>';

  function batPopover(body) {
    const rg = cxRing('pop');
    const status = h('div', { class: 'muted', style: { fontSize: '13px' } });
    body.append(
      h('div', { class: 'pop-title' }, h('h3', {}, 'Batería')),
      h('div', { class: 'row', style: { gap: '16px' } }, rg, h('div', { class: 'stack' }, h('b', { style: { fontSize: '15px' } }, 'Nivel de carga'), status)),
      h('div', { class: 'footer' },
        h('button', { class: 'btn', onClick: () => settings('ms-settings:powersleep') }, ico('gear'), 'Energía'),
        h('button', { class: 'btn', onClick: () => settings('ms-settings:batterysaver') }, ico('cx-bolt'), 'Ahorro de batería')),
    );
    const draw = () => {
      const st = BAT.st;
      status.textContent = batText(st);
      if (!st || st.ac) { rg.set(1, ico('cx-plug'), 'var(--dim)', 'CA'); return; }
      rg.set(st.level / 100, String(st.level), st.charging ? 'var(--green)' : st.level < 20 ? 'var(--red)' : 'var(--blue)', st.charging ? ico('cx-bolt') : '%');
    };
    draw();
    battery().then(draw);
    return bus.on('cx:battery', draw);
  }

  defineWidget('battery', {
    name: 'Batería',
    width: 320,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-bat');
      const under = h('div', { class: 'cx-bat-txt' }), over = h('div', { class: 'cx-bat-txt over' });
      const water = h('div', { class: 'cx-bat-water', html: WAVE });
      tile.append(under, water, over);
      const draw = () => {
        const st = BAT.st;
        if (!st) { under.replaceChildren(h('b', { class: 'cx-num' }, '–')); over.replaceChildren(); return; }
        tile.classList.toggle('ac', !!st.ac);
        tile.title = batText(st);
        if (st.ac) {
          tile.style.setProperty('--lv', '0');
          under.replaceChildren(ico('cx-plug'), h('small', {}, 'CA'));
          over.replaceChildren();
          return;
        }
        const mk = () => [st.charging ? ico('cx-bolt') : null, h('b', { class: 'cx-num' }, String(st.level))].filter(Boolean);
        under.replaceChildren(...mk());
        over.replaceChildren(...mk());
        tile.style.setProperty('--lv', String(st.level));
        tile.dataset.state = batState(st);
      };
      draw();
      ctx.on('cx:battery', draw);
      battery().then(draw);
    },
    popover: batPopover,
  });

  defineWidget('battery-ring', {
    name: 'Batería (anillo)',
    width: 320,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-batr');
      const rg = cxRing('lg');
      tile.append(rg);
      const draw = () => {
        const st = BAT.st;
        if (!st) { rg.set(0, '–', null, ''); return; }
        tile.title = batText(st);
        if (st.ac) { rg.set(1, ico('cx-plug'), 'var(--dim)', 'CA'); return; }
        rg.set(st.level / 100, String(st.level), st.charging ? 'var(--green)' : st.level < 20 ? 'var(--red)' : 'var(--green)', st.charging ? ico('cx-bolt') : '%');
      };
      draw();
      ctx.on('cx:battery', draw);
      battery().then(draw);
    },
    popover: batPopover,
  });

  window.CX_SYS = { NET, BAT }; // estado compartido (depuración desde la consola)

  // ════════════════════ Tiempo de pantalla ════════════════════
  const getST = (force) => Data.get('screentime', force ? 0 : 25000, async () => (await call('screenTime')) || { ok: false });
  const dur = (ms) => {
    if (!num(ms)) return '–';
    const m = Math.round(ms / 60000);
    if (m < 60) return m + 'm';
    const hh = Math.floor(m / 60), r = m % 60;
    return r ? `${hh}h ${r}m` : `${hh}h`;
  };
  const prettyApp = (s) => { s = String(s || '').replace(/\.exe$/i, ''); return s.charAt(0).toUpperCase() + s.slice(1); };

  defineWidget('screentime', {
    name: 'Tiempo de pantalla',
    width: 360,
    mount(tile, ctx) {
      tile.classList.add('cx', 'cx-st');
      const big = h('b', { class: 'cx-num cx-st-big' }, '–');
      const bars = h('div', { class: 'cx-st-bars' });
      for (let i = 0; i < 24; i++) bars.append(h('i'));
      tile.append(h('span', { class: 'cx-st-ico' }, ico('cx-watch')), h('div', { class: 'cx-st-txt' }, h('span', { class: 'cx-st-lbl' }, 'Tiempo de pantalla'), big), bars);
      ctx.every(30000, async () => {
        const r = await getST();
        const ok = !!(r && r.ok);
        big.textContent = ok ? dur(r.today) : '–';
        tile.classList.toggle('na', !ok);
        const hours = ok && Array.isArray(r.hours) ? r.hours : [];
        const now = new Date().getHours();
        [...bars.children].forEach((b, i) => {
          const v = +hours[i] || 0;
          b.style.height = v > 0 ? Math.max(14, Math.min(100, v / 36000)) + '%' : '';
          b.className = v > 0 ? (i === now ? 'on now' : 'on') : '';
        });
      });
    },
    popover(body) {
      const total = h('div', { class: 'cx-num cx-stp-total' }, '–');
      const chart = h('div', { class: 'cx-stp-chart' });
      for (let i = 0; i < 24; i++) chart.append(h('i'));
      const axis = h('div', { class: 'cx-stp-axis' }, ...['0 h', '6 h', '12 h', '18 h'].map((t) => h('span', {}, t)));
      const list = h('div', { class: 'list' });
      body.append(
        h('div', { class: 'pop-title' }, h('h3', {}, 'Tiempo de pantalla'), h('span', { class: 'muted', style: { fontSize: '12px' } }, 'Hoy')),
        total, chart, axis,
        h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'Apps más usadas'), list),
      );
      const draw = (r) => {
        const ok = !!(r && r.ok);
        total.textContent = ok ? dur(r.today) : '–';
        const hours = ok && Array.isArray(r.hours) ? r.hours : [];
        const now = new Date().getHours();
        [...chart.children].forEach((b, i) => {
          const v = +hours[i] || 0;
          b.style.height = v > 0 ? Math.max(3, Math.min(100, v / 36000)) + '%' : '';
          b.className = (v > 0 ? 'on' : '') + (i === now ? ' now' : '');
          b.title = `${i}:00 · ${dur(v)}`;
        });
        const apps = ok && Array.isArray(r.apps) ? [...r.apps].filter((a) => a && +a.ms > 0).sort((a, b) => b.ms - a.ms).slice(0, 8) : [];
        if (!apps.length) { list.replaceChildren(h('div', { class: 'empty' }, ok ? 'Todavía no hay datos de hoy' : 'Tiempo de pantalla no disponible')); return; }
        const max = apps[0].ms;
        list.replaceChildren(...apps.map((a) => h('div', { class: 'cx-stp-app' },
          h('span', { class: 'cx-stp-av' }, prettyApp(a.name).charAt(0) || '?'),
          h('div', { class: 'grow', style: { minWidth: 0 } },
            h('div', { class: 'row between' }, h('span', { class: 'ellipsis', style: { fontWeight: 600 } }, prettyApp(a.name)), h('span', { class: 'muted cx-num', style: { fontWeight: 600 } }, dur(a.ms))),
            h('div', { class: 'cx-stp-bar' }, h('i', { style: { width: Math.max(2, (100 * a.ms) / max) + '%' } }))))));
      };
      draw(Data.peek('screentime'));
      getST(true).then(draw);
    },
  });
})();
