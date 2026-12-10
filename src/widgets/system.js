// CPU, RAM, disco, batería y procesos (tile con barras; su panel lo reutilizan «cpuram» y «temp»)
(() => {
  const getStats = () => Data.get('sys', 1500, () => api.sys());
  const num = (v) => typeof v === 'number' && isFinite(v);
  const memPct = (s) => (s && s.mem && s.mem.total ? (100 * s.mem.used) / s.mem.total : NaN);
  // el anillo de core.js trae la pista en blanco translúcido: en temas claros no se ve
  const fixTrack = (r) => { const c = r.querySelector('circle'); if (c) c.style.stroke = 'var(--soft2)'; return r; };

  defineWidget('system', {
    name: 'CPU y RAM (barras)',
    width: 360,
    mount(tile, ctx) {
      tile.classList.add('clickable', 'cx', 'cx-sys');
      const grid = h('div', { class: 'cx-meters' });
      const mk = (k) => {
        const fill = h('i'), bar = h('div', { class: 'b' }, fill), val = h('b', { class: 'v cx-num' }, '–');
        grid.append(h('span', { class: 'k' }, k), bar, val);
        return { fill, bar, val };
      };
      const cpu = mk('CPU'), ram = mk('RAM');
      tile.append(grid);
      const set = (m, p) => {
        if (!num(p)) { m.fill.style.width = '0%'; m.val.textContent = '–'; return; }
        m.fill.style.width = Math.max(0, Math.min(100, p)).toFixed(0) + '%';
        m.val.textContent = Math.round(p) + '%';
        m.bar.className = 'b' + (p > 90 ? ' hot' : p > 75 ? ' warn' : '');
      };
      ctx.every(2000, async () => {
        let s;
        try { s = await getStats(); } catch {}
        set(cpu, s ? s.cpu : NaN);
        set(ram, memPct(s));
      });
    },
    popover(body) {
      const cpuRing = fixTrack(ring(0, 92, 8, 'var(--blue)', ''));
      const ramRing = fixTrack(ring(0, 92, 8, 'var(--green)', ''));
      const cpuTxt = h('div', { class: 'muted', style: { fontSize: '11.5px', textAlign: 'center' } });
      const ramTxt = h('div', { class: 'muted', style: { fontSize: '11.5px', textAlign: 'center' } });
      cpuRing.querySelector('span').style.fontSize = '17px';
      ramRing.querySelector('span').style.fontSize = '17px';
      const diskFill = h('i'), diskBar = h('div', { class: 'bar' }, diskFill), diskTxt = h('span', { class: 'muted' });
      const batt = h('div', { class: 'row between' });
      const up = h('span', { class: 'muted', style: { fontSize: '12px' } });
      const procs = h('div', { class: 'list' });

      body.append(
        h('div', { class: 'pop-title' }, h('h3', {}, 'Sistema'), up),
        h('div', { class: 'row', style: { justifyContent: 'space-around' } },
          h('div', { class: 'stack', style: { alignItems: 'center', gap: '6px' } }, cpuRing, h('b', {}, 'CPU'), cpuTxt),
          h('div', { class: 'stack', style: { alignItems: 'center', gap: '6px' } }, ramRing, h('b', {}, 'Memoria'), ramTxt)),
        h('div', { class: 'section card' },
          h('div', { class: 'row between', style: { marginBottom: '8px', fontSize: '13px' } }, h('b', {}, 'Disco C:'), diskTxt), diskBar),
        h('div', { class: 'section card', style: { fontSize: '13px' } }, batt),
        h('div', { class: 'section' }, h('span', { class: 'lbl' }, 'Procesos que más memoria usan'), procs),
        h('div', { class: 'footer' }, h('button', { class: 'btn', onClick: () => { Pop.close(); api.open('taskmgr'); } }, icon('activity'), 'Administrador de tareas')),
      );

      const tick = async () => {
        let s;
        try { s = await getStats(); } catch {}
        if (!s) { cpuRing.set(0, '–'); ramRing.set(0, '–'); return; }
        if (num(s.cpu)) cpuRing.set(s.cpu / 100, s.cpu.toFixed(0) + '%');
        cpuTxt.textContent = s.cores ? `${s.cores} hilos` : '';
        cpuTxt.title = s.cpuName || '';
        const rp = memPct(s) / 100;
        if (num(rp)) {
          ramRing.set(rp, (rp * 100).toFixed(0) + '%');
          ramTxt.textContent = `${fmt.bytes(s.mem.used)} de ${fmt.bytes(s.mem.total)}`;
        }
        if (s.disk && s.disk.total) {
          const used = s.disk.total - s.disk.free, p = (100 * used) / s.disk.total;
          diskFill.style.width = p + '%'; diskBar.className = barClass(p);
          diskTxt.textContent = `${fmt.bytes(s.disk.free)} libres de ${fmt.bytes(s.disk.total)}`;
        }
        if (num(s.uptime)) {
          const hrs = Math.floor(s.uptime / 3600);
          up.textContent = `Encendido ${hrs >= 24 ? Math.floor(hrs / 24) + 'd ' : ''}${hrs % 24}h ${Math.floor((s.uptime % 3600) / 60)}m`;
        }
      };
      const tickProcs = async () => {
        let list = [];
        try { list = (await api.topProcs()) || []; } catch {}
        procs.innerHTML = '';
        if (!list.length) procs.append(h('div', { class: 'empty' }, '–'));
        for (const p of list) procs.append(h('div', { class: 'list-item' }, h('span', { class: 'grow ellipsis' }, p.name), h('span', { class: 'muted' }, Number(p.mb || 0).toLocaleString(LOCALE) + ' MB')));
      };
      (async () => {
        try {
          const b = await navigator.getBattery();
          const draw = () => {
            batt.innerHTML = '';
            const p = Math.round(b.level * 100);
            if (b.charging && b.level === 1 && b.chargingTime === 0) { batt.append(h('b', {}, 'Corriente'), h('span', { class: 'muted' }, 'Conectado (sin batería)')); return; }
            batt.append(h('b', {}, 'Batería'), h('span', { class: p < 20 && !b.charging ? 'down' : 'muted' },
              `${p} %${b.charging ? ' · cargando' : ''}${!b.charging && isFinite(b.dischargingTime) ? ' · ' + Math.round(b.dischargingTime / 60) + ' min restantes' : ''}`));
          };
          draw(); b.onlevelchange = draw; b.onchargingchange = draw;
        } catch { batt.textContent = 'Batería no disponible'; }
      })();
      tick(); tickProcs();
      const a = setInterval(tick, 2000), b = setInterval(tickProcs, 5000);
      return () => { clearInterval(a); clearInterval(b); };
    },
  });
})();
