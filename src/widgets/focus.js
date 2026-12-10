// Pomodoro, temporizador y cronómetro
(() => {
  const MODES = { focus: { name: 'Enfoque', min: 25 }, short: { name: 'Pausa', min: 5 }, long: { name: 'Pausa larga', min: 15 } };
  const today = () => fmt.dayKey(Date.now());
  const P = { mode: 'focus', running: false, endsAt: 0, left: 25 * 60e3 };          // pomodoro
  const T = { running: false, endsAt: 0, left: 5 * 60e3, total: 5 * 60e3 };          // temporizador
  const S = { running: false, startedAt: 0, acc: 0, laps: [] };                       // cronómetro

  const pLeft = () => (P.running ? P.endsAt - Date.now() : P.left);
  const tLeft = () => (T.running ? T.endsAt - Date.now() : T.left);
  const sTime = () => S.acc + (S.running ? Date.now() - S.startedAt : 0);
  const done = () => { const d = store.get('pomo', {}); return d.day === today() ? d.n : 0; };

  function setMode(m) { P.mode = m; P.running = false; P.left = MODES[m].min * 60e3; }
  function tick() {
    if (P.running && pLeft() <= 0) {
      P.running = false;
      if (P.mode === 'focus') {
        store.set('pomo', { day: today(), n: done() + 1 });
        notify('¡Pomodoro completado!', 'Tómate un descanso.');
        setMode(done() % 4 === 0 ? 'long' : 'short');
      } else { notify('Fin del descanso', 'A por el siguiente.'); setMode('focus'); }
    }
    if (T.running && tLeft() <= 0) { T.running = false; T.left = 0; notify('Temporizador', '¡Se acabó el tiempo!'); }
    bus.emit('focus:tick');
  }
  setInterval(tick, 250);

  defineWidget('pomodoro', {
    name: 'Pomodoro / temporizador',
    width: 330,
    mount(tile, ctx) {
      tile.classList.add('clickable');
      const r = ring(0, 34, 3.5, 'var(--accent)', '');
      const txt = h('div', { class: 'stack' }, h('div', { class: 'lbl' }), h('div', { class: 'big', style: { fontVariantNumeric: 'tabular-nums' } }));
      tile.append(r, txt);
      let last = '';
      const draw = () => {
        let label, time, pct;
        if (T.running) { label = 'Temporizador'; time = fmt.mmss(tLeft()); pct = 1 - tLeft() / T.total; }
        else if (S.running) { label = 'Cronómetro'; time = fmt.mmss(sTime()); pct = (sTime() % 60e3) / 60e3; }
        else { label = MODES[P.mode].name; time = fmt.mmss(pLeft()); pct = 1 - pLeft() / (MODES[P.mode].min * 60e3); }
        const key = label + time;
        if (key === last) return;
        last = key;
        r.set(pct, '');
        txt.firstChild.textContent = label; txt.lastChild.textContent = time;
      };
      ctx.on('focus:tick', draw);
      draw();
    },
    popover(body) {
      let tab = 'pomo';
      const tabs = h('div', { class: 'tabs' });
      const view = h('div');
      body.append(tabs, view);
      let refresh = () => {};
      const drawTabs = () => {
        tabs.innerHTML = '';
        [['pomo', 'Pomodoro'], ['timer', 'Temporizador'], ['watch', 'Cronómetro']].forEach(([k, n]) =>
          tabs.append(h('button', { class: tab === k ? 'on' : '', onClick: () => { tab = k; drawTabs(); drawView(); } }, n)));
      };
      const drawView = () => {
        view.innerHTML = '';
        if (tab === 'pomo') {
          const time = h('div', { class: 'big-time' });
          const chips = h('div', { class: 'chips', style: { justifyContent: 'center' } });
          Object.entries(MODES).forEach(([k, m]) => chips.append(h('button', { class: 'chip' + (P.mode === k ? ' on' : ''), onClick: () => { setMode(k); drawView(); } }, `${m.name} ${m.min}′`)));
          const play = h('button', { class: 'btn round primary', style: { width: '56px', height: '56px', borderRadius: '28px' } });
          play.onclick = () => { if (P.running) { P.left = pLeft(); P.running = false; } else { P.endsAt = Date.now() + P.left; P.running = true; } refresh(); };
          const dots = h('div', { class: 'pomo-dots' });
          view.append(chips, time,
            h('div', { class: 'controls' },
              h('button', { class: 'btn round ghost', title: 'Reiniciar', onClick: () => { setMode(P.mode); refresh(); } }, icon('reset')),
              play,
              h('button', { class: 'btn round ghost', title: 'Saltar', onClick: () => { setMode(P.mode === 'focus' ? 'short' : 'focus'); drawView(); } }, icon('skip'))),
            dots, h('div', { class: 'lbl', style: { textAlign: 'center', marginTop: '6px' } }, 'Pomodoros de hoy'));
          refresh = () => {
            time.textContent = fmt.mmss(pLeft());
            play.innerHTML = ''; play.append(icon(P.running ? 'pause' : 'play'));
            dots.innerHTML = '';
            for (let i = 0; i < Math.max(4, done()); i++) dots.append(h('i', { class: i < done() ? 'on' : '' }));
          };
        } else if (tab === 'timer') {
          const time = h('div', { class: 'big-time' });
          const chips = h('div', { class: 'chips', style: { justifyContent: 'center' } });
          const setT = (min) => { T.running = false; T.total = T.left = min * 60e3; refresh(); };
          [1, 3, 5, 10, 15, 30, 60].forEach((m) => chips.append(h('button', { class: 'chip', onClick: () => setT(m) }, m + ' min')));
          const custom = h('input', { class: 'input', type: 'number', min: 1, max: 600, placeholder: 'Minutos…', style: { width: '110px' } });
          custom.addEventListener('keydown', (e) => { if (e.key === 'Enter' && +custom.value > 0) setT(+custom.value); });
          const play = h('button', { class: 'btn round primary', style: { width: '56px', height: '56px', borderRadius: '28px' } });
          play.onclick = () => { if (T.running) { T.left = tLeft(); T.running = false; } else if (T.left > 0) { T.endsAt = Date.now() + T.left; T.running = true; } refresh(); };
          view.append(time, chips, h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '10px' } }, custom),
            h('div', { class: 'controls' }, h('button', { class: 'btn round ghost', onClick: () => setT(T.total / 60e3) }, icon('reset')), play));
          refresh = () => { time.textContent = fmt.mmss(tLeft()); play.innerHTML = ''; play.append(icon(T.running ? 'pause' : 'play')); };
        } else {
          const time = h('div', { class: 'big-time' });
          const laps = h('div', { class: 'list', style: { maxHeight: '160px', overflowY: 'auto', marginTop: '8px' } });
          const play = h('button', { class: 'btn round primary', style: { width: '56px', height: '56px', borderRadius: '28px' } });
          play.onclick = () => { if (S.running) { S.acc = sTime(); S.running = false; } else { S.startedAt = Date.now(); S.running = true; } refresh(); };
          view.append(time, h('div', { class: 'controls' },
            h('button', { class: 'btn round ghost', title: 'Reiniciar', onClick: () => { S.running = false; S.acc = 0; S.laps = []; refresh(); } }, icon('reset')),
            play,
            h('button', { class: 'btn round ghost', title: 'Vuelta', onClick: () => { if (sTime() > 0) S.laps.unshift(sTime()); refresh(); } }, icon('flag'))), laps);
          refresh = () => {
            const ms = sTime();
            time.textContent = `${fmt.mmss(ms)}.${String(Math.floor((ms % 1000) / 100))}`;
            play.innerHTML = ''; play.append(icon(S.running ? 'pause' : 'play'));
            if (laps.childElementCount !== S.laps.length) {
              laps.innerHTML = '';
              S.laps.forEach((l, i) => laps.append(h('div', { class: 'list-item' }, h('span', { class: 'grow muted' }, `Vuelta ${S.laps.length - i}`), h('b', {}, fmt.mmss(l)))));
            }
          };
        }
        refresh();
      };
      drawTabs(); drawView();
      if (T.running) { tab = 'timer'; drawTabs(); drawView(); } else if (S.running) { tab = 'watch'; drawTabs(); drawView(); }
      const iv = setInterval(() => refresh(), 100);
      return () => clearInterval(iv);
    },
  });
})();
