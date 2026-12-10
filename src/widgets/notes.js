// Notas rápidas y lista de tareas
(() => {
  const todos = () => store.get('todos', []);
  const pending = () => todos().filter((t) => !t.done).length;
  // Lo usa también el widget «todos» (infox.js): misma lista en localStorage ('todos')
  window.Todos = { list: todos, pending, save: (l) => store.set('todos', l) };

  defineWidget('notes', {
    name: 'Notas y tareas',
    width: 360,
    mount(tile, ctx) {
      tile.classList.add('square', 'clickable');
      tile.style.overflow = 'visible';
      const badge = h('span', { class: 'badge' });
      tile.append(icon('note'), badge);
      const draw = () => { const n = pending(); badge.textContent = n; badge.style.display = n ? '' : 'none'; };
      ctx.on('store:todos', draw);
      draw();
    },
    popover(body) {
      let tab = store.get('notesTab', 'todos');
      const tabs = h('div', { class: 'tabs' });
      const view = h('div');
      body.append(tabs, view);
      const drawTabs = () => {
        tabs.innerHTML = '';
        [['todos', 'Tareas'], ['notes', 'Notas']].forEach(([k, n]) => tabs.append(h('button', { class: tab === k ? 'on' : '', onClick: () => { tab = k; store.set('notesTab', k); drawTabs(); drawView(); } }, n)));
      };
      const drawView = () => {
        view.innerHTML = '';
        if (tab === 'notes') {
          const ta = h('textarea', { class: 'input', rows: 12, placeholder: 'Escribe lo que quieras… se guarda solo.' });
          ta.value = store.get('notes', '');
          let t;
          ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => store.set('notes', ta.value), 300); });
          view.append(ta);
          setTimeout(() => ta.focus(), 30);
          return;
        }
        const input = h('input', { class: 'input', placeholder: 'Nueva tarea y Enter…' });
        const list = h('div', { class: 'list', style: { marginTop: '8px' } });
        const save = (l) => { store.set('todos', l); drawList(); };
        const drawList = () => {
          list.innerHTML = '';
          const l = todos();
          if (!l.length) list.append(h('div', { class: 'empty' }, 'Nada pendiente'));
          l.forEach((t, i) => list.append(h('div', { class: 'list-item todo' + (t.done ? ' done' : '') },
            h('button', { class: 'check' + (t.done ? ' on' : ''), onClick: () => { l[i] = { ...t, done: !t.done }; save(l); } }),
            h('span', { class: 'grow txt' }, t.text),
            h('button', { class: 'x', onClick: () => { l.splice(i, 1); save(l); } }, icon('x', 14)))));
          if (l.some((t) => t.done)) list.append(h('button', { class: 'btn ghost', style: { marginTop: '6px' }, onClick: () => save(l.filter((t) => !t.done)) }, 'Borrar completadas'));
        };
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && input.value.trim()) { save([...todos(), { text: input.value.trim(), done: false }]); input.value = ''; }
        });
        view.append(input, list);
        drawList();
        setTimeout(() => input.focus(), 30);
      };
      drawTabs(); drawView();
    },
  });
})();
