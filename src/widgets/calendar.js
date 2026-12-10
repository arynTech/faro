// Calendario: eventos de calendarios ICS (Google, Outlook, iCloud) + eventos propios
(() => {
  const localEvents = () => store.get('events', []);
  const toLocal = (e) => {
    const [y, m, d] = e.date.split('-').map(Number);
    if (!e.time) return { ...e, allDay: true, day: e.date, start: new Date(y, m - 1, d).getTime(), end: new Date(y, m - 1, d, 23, 59).getTime(), local: true };
    const [hh, mm] = e.time.split(':').map(Number);
    const s = new Date(y, m - 1, d, hh, mm).getTime();
    return { ...e, allDay: false, start: s, end: s + 3600e3, local: true };
  };
  async function allEvents(force) {
    let remote = [];
    try { remote = (await Data.get('cal', force ? 0 : 5 * 60e3, () => api.calendar(!!force))).events || []; } catch {}
    return [...remote, ...localEvents().map(toLocal)].sort((a, b) => a.start - b.start);
  }
  const dayOf = (e) => e.allDay && e.day ? e.day : fmt.dayKey(e.start);

  defineWidget('calendar', {
    name: 'Calendario y próximo evento',
    width: 660,
    mount(tile, ctx) {
      const wd = h('small'), num = h('b');
      const title = h('div', { class: 'ellipsis cal-title' });
      const sub = h('div', { class: 'lbl ellipsis cal-sub' });
      tile.append(h('div', { class: 'datebox' }, wd, num), h('div', { class: 'stack ev-line' }, title, sub));
      const draw = async () => {
        const now = Date.now();
        wd.textContent = fmt.weekday(now, 'short').replace('.', '').toUpperCase();
        num.textContent = new Date().getDate();
        const evs = (await allEvents()).filter((e) => !e.allDay && e.end > now && e.start < now + 7 * 864e5);
        const next = evs[0];
        if (!next) { title.textContent = 'Sin eventos próximos'; sub.textContent = 'Clic para añadir uno'; return; }
        title.textContent = next.title;
        sub.textContent = next.start <= now ? `Ahora · hasta ${fmt.time(next.end)}` : `${fmt.time(next.start)} · ${fmt.rel(next.start - now)}`;
      };
      ctx.on('store:events', draw);
      ctx.every(30000, draw);
    },
    popover(body) {
      let view = new Date(); view.setDate(1);
      let sel = fmt.dayKey(Date.now());
      let events = [];
      const left = h('div'), right = h('div', { class: 'day-panel' });
      body.append(h('div', { class: 'cal-wrap' }, left, right));

      const drawGrid = () => {
        left.innerHTML = '';
        const title = fmt.cap(view.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }));
        left.append(h('div', { class: 'cal-head' }, h('h3', {}, title),
          h('button', { class: 'btn ghost', onClick: () => { view = new Date(); view.setDate(1); sel = fmt.dayKey(Date.now()); drawAll(); } }, 'Hoy'),
          h('button', { class: 'mini-btn', onClick: () => { view.setMonth(view.getMonth() - 1); drawGrid(); } }, icon('left')),
          h('button', { class: 'mini-btn', onClick: () => { view.setMonth(view.getMonth() + 1); drawGrid(); } }, icon('right'))));
        const grid = h('div', { class: 'cal-grid' });
        ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach((d) => grid.append(h('div', { class: 'cal-dow' }, d)));
        const first = new Date(view);
        const offset = (first.getDay() + 6) % 7;
        const start = new Date(first); start.setDate(1 - offset);
        const today = fmt.dayKey(Date.now());
        const byDay = {};
        for (const e of events) (byDay[dayOf(e)] ||= []).push(e);
        for (let i = 0; i < 42; i++) {
          const d = new Date(start); d.setDate(start.getDate() + i);
          const key = fmt.dayKey(d);
          const evs = byDay[key] || [];
          grid.append(h('button', {
            class: 'cal-day' + (d.getMonth() !== view.getMonth() ? ' other' : '') + (key === today ? ' today' : '') + (key === sel ? ' sel' : ''),
            onClick: () => { sel = key; drawAll(); },
          }, h('div', { class: 'dots' }, evs.slice(0, 3).map((e) => h('i', { class: e.local ? 'local' : '' }))), d.getDate()));
          if (i === 34 && d.getMonth() !== view.getMonth()) break;
        }
        left.append(grid);
      };

      const drawDay = () => {
        right.innerHTML = '';
        const [y, m, d] = sel.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        const evs = events.filter((e) => dayOf(e) === sel);
        right.append(h('div', { class: 'row between', style: { marginBottom: '8px' } },
          h('b', {}, sel === fmt.dayKey(Date.now()) ? 'Hoy' : fmt.cap(date.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'short' }))),
          h('span', { class: 'lbl' }, `${evs.length} evento${evs.length === 1 ? '' : 's'}`)));
        const list = h('div', { style: { overflowY: 'auto', maxHeight: '240px' } });
        if (!evs.length) list.append(h('div', { class: 'empty' }, 'Nada este día'));
        for (const e of evs) {
          list.append(h('div', { class: 'ev' + (e.local ? ' local' : '') },
            h('span', { class: 't' }, e.allDay ? 'Todo el día' : fmt.time(e.start)),
            h('div', { class: 'ttl' }, h('div', { style: { fontWeight: 600 } }, e.title), h('div', { class: 'lbl' }, e.local ? 'Faro' : e.cal + (e.location ? ' · ' + e.location : ''))),
            e.local ? h('button', { class: 'x mini-btn', title: 'Borrar', onClick: () => { store.set('events', localEvents().filter((x) => x.id !== e.id)); load(); } }, icon('x')) : h('span')));
        }
        right.append(list);
        const time = h('input', { class: 'input', type: 'time' });
        const name = h('input', { class: 'input', placeholder: 'Nuevo evento…' });
        const add = () => {
          if (!name.value.trim()) return name.focus();
          store.set('events', [...localEvents(), { id: Date.now().toString(36), title: name.value.trim(), date: sel, time: time.value }]);
          load();
        };
        name.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        right.append(h('div', { class: 'add-ev' }, time, name, h('button', { class: 'btn primary', onClick: add }, icon('plus'))));
      };
      const drawAll = () => { drawGrid(); drawDay(); };
      const load = async (force) => { events = await allEvents(force); drawAll(); };
      drawAll();
      load();
      const cfg = Dock.ctx.cfg;
      if (!(cfg.icsUrls || []).length) {
        body.append(h('div', { class: 'lbl', style: { marginTop: '10px' } }, 'Conecta Google, Outlook o iCloud pegando su enlace ICS en Ajustes → Calendario.'));
      }
    },
  });
})();
