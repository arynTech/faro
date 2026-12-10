// Faro — ventana de ajustes
const api = window.faro;
let cfg = null;
let section = (location.hash || '#look').slice(1) || 'look';

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const set = (patch) => api.setConfig(patch);

// Apps abiertas que no se enseñan en el dock (se ocultan con clic derecho → «No mostrar en el Dock»)
function hiddenAppsBlock() {
  const hid = Array.isArray(cfg.hiddenApps) ? cfg.hiddenApps.filter((x) => x && (x.exe || x.aumid)) : [];
  return [
    h('h2', {}, 'Apps ocultas'),
    h('p', { class: 'hint' }, 'Aunque estén abiertas, no salen en el dock. Para ocultar otra: clic derecho en ella en el dock → «No mostrar en el Dock».'),
    h('div', { class: 'card order' }, hid.length
      ? hid.map((x, i) => h('div', { class: 'it' },
        h('span', { class: 'nm' }, x.name || x.exe || x.aumid, h('small', {}, x.exe || x.aumid)),
        h('button', { class: 'btn sm', onClick: () => { const l = [...hid]; l.splice(i, 1); set({ hiddenApps: l }); } }, 'Mostrar otra vez')))
      : h('div', { class: 'it muted' }, 'Ninguna.')),
  ];
}
const svg = (d, s = 16) => { const e = h('span', { class: 'svg' }); e.innerHTML = `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`; return e; };
const I = {
  up: '<path d="M18 15l-6-6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  // secciones
  look: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18c1.2 0 1.6-.9 1.6-1.7 0-1.3-1-1.6-1-2.7 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10" cy="7" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/>',
  dock: '<rect x="2.5" y="15" width="19" height="5.5" rx="2.2"/><path d="M6 12.5V8M10 12.5V5M14 12.5V9M18 12.5V6.5"/>',
  widgets: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  apps: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M9 12h6M12 9v6"/>',
  ai: '<path d="M12 2.5c.6 4.6 2.6 7 8.5 9.5-5.9 2.5-7.9 4.9-8.5 9.5-.6-4.6-2.6-7-8.5-9.5 5.9-2.5 7.9-4.9 8.5-9.5z"/>',
  places: '<path d="M7 18a4.5 4.5 0 1 1 .9-8.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
};

const THEMES = [
  { id: 'liquid', name: 'Liquid Glass', desc: 'Cristal líquido que refleja tu fondo' },
  { id: 'ios', name: 'iOS Glass', desc: 'Cristal esmerilado claro' },
  { id: 'black', name: 'Negro', desc: 'Sólido y discreto' },
  { id: 'white', name: 'Blanco', desc: 'Limpio y luminoso' },
  { id: 'midnight', name: 'Medianoche', desc: 'Azul profundo' },
];
const THEME_NAME = Object.fromEntries(THEMES.map((t) => [t.id, t.name]));

// catálogo único de widgets (src/catalog.js)
const CATALOG = window.FARO_CATALOG || [];
const META = window.FARO_WIDGET_META || {};
const REPEATABLE = new Set(['sep', 'spacer']);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Plantillas de diseño (las capturas de referencia + el dock clásico)
const TEMPLATES = [
  { id: 'control', name: 'Control', desc: 'Conexiones y audio a la izquierda, sistema, tiempo y reloj grande a la derecha.', layout: 'bar', theme: 'black', iconSize: 50,
    widgets: ['toggles', 'audio', 'spacer', 'start', 'apps', 'spacer', 'cpuram', 'battery', 'weather-details', 'bigclock'] },
  { id: 'creador', name: 'Creador', desc: 'Cristal líquido con la música, anillos de sistema, audio y controles.', layout: 'bar', theme: 'liquid', iconSize: 50,
    widgets: ['start', 'apps', 'nowplaying', 'spacer', 'cpuram', 'audio', 'toggles', 'tray', 'dnd', 'bigclock'] },
  { id: 'productividad', name: 'Productividad', desc: 'Uso de IA, tus tareas y la fecha siempre a la vista.', layout: 'bar', theme: 'black', iconSize: 50,
    widgets: ['ai', 'spacer', 'start', 'apps', 'spacer', 'todos', 'today', 'toggles', 'tray'] },
  { id: 'musica', name: 'Música', desc: 'Medianoche con previsión, reproduciendo, temperatura y reloj.', layout: 'bar', theme: 'midnight', iconSize: 50,
    widgets: ['start', 'apps', 'forecast', 'nowplaying', 'spacer', 'temp', 'toggles', 'tray', 'lang', 'bigclock', 'notifications', 'trash'] },
  { id: 'completo', name: 'Completo', desc: 'Batería, tiempo de pantalla, audio, foto y calendario.', layout: 'bar', theme: 'black', iconSize: 50,
    widgets: ['battery', 'notifications', 'tray', 'screentime', 'spacer', 'start', 'apps', 'spacer', 'audio', 'toggles', 'photo', 'calbadge'] },
  { id: 'claro', name: 'Claro', desc: 'Barra blanca y luminosa con música, audio y calendario.', layout: 'bar', theme: 'white', iconSize: 50,
    widgets: ['apps', 'spacer', 'screentime', 'nowplaying', 'audio', 'toggles', 'photo', 'calbadge'] },
  { id: 'clasico', name: 'Dock clásico', desc: 'El Dock del Mac de siempre: centrado, con lupa.', layout: 'dock', theme: 'liquid', iconSize: 54,
    widgets: ['start', 'launcher', 'apps', 'sep', 'clock', 'trash'] },
];

const SECTIONS = [
  ['look', 'Estilo'], ['dock', 'Dock'], ['widgets', 'Widgets'], ['apps', 'Apps del Dock'], ['ai', 'IA'],
  ['places', 'Tiempo y relojes'], ['calendar', 'Calendario'], ['about', 'Acerca de'],
];

function nav() {
  const n = document.getElementById('nav');
  n.innerHTML = '';
  for (const [id, name] of SECTIONS) n.append(h('button', { class: section === id ? 'on' : '', onClick: () => go(id) }, svg(I[id] || '', 17), h('span', {}, name)));
}
function go(id) { section = id; document.getElementById('main').scrollTop = 0; draw(); }

function opt(title, desc, control) {
  return h('div', { class: 'opt' }, h('div', { class: 'txt' }, h('b', {}, title), desc ? h('small', {}, desc) : null), control);
}
function sw(key, onChange, disabled) {
  return h('button', { class: 'switch' + (cfg[key] ? ' on' : ''), disabled: !!disabled, onClick: () => (onChange ? onChange(!cfg[key]) : set({ [key]: !cfg[key] })) });
}
function seg(key, options) {
  return h('div', { class: 'seg' }, options.map(([v, n]) => h('button', { class: cfg[key] === v ? 'on' : '', onClick: () => set({ [key]: v }) }, n)));
}

// ───────── Aviso abajo (con «Deshacer») ─────────
let toastT = null;
function toast(msg, action, fn) {
  let t = document.getElementById('stoast');
  if (!t) { t = h('div', { id: 'stoast', class: 'stoast' }); document.body.append(t); }
  t.innerHTML = '';
  t.append(h('span', {}, msg));
  if (action) t.append(h('button', { class: 'btn sm', onClick: () => { hide(); fn(); } }, action));
  t.classList.add('show');
  clearTimeout(toastT);
  const hide = () => t.classList.remove('show');
  toastT = setTimeout(hide, 8000);
}

// ───────── Esquema de una plantilla (píldoras dibujadas con CSS) ─────────
const PV_W = {
  toggles: 30, audio: 25, cpuram: 17, battery: 8, 'battery-ring': 8, 'weather-details': 25, weather: 18, forecast: 30, bigclock: 21, clock: 22,
  nowplaying: 28, media: 22, 'nowplaying-mini': 8, tray: 6, dnd: 7, notifications: 7, mic: 7, lang: 9, desktop: 7, themetoggle: 7, brightness: 14,
  ai: 25, 'ai-limits': 25, todos: 27, today: 25, temp: 19, system: 20, network: 16, screentime: 19, photo: 9, calbadge: 9, calendar: 22,
  search: 24, pomodoro: 13, notes: 13, crypto: 18,
};
const GLYPHS = new Set(['start', 'launcher', 'trash', 'downloads', 'settings']);
function schematic(widgets, layout, theme) {
  const bar = h('div', { class: `sb ${layout === 'bar' ? 'is-bar' : 'is-dock'}` });
  for (const id of widgets) {
    if (id === 'spacer') { if (layout === 'bar') bar.append(h('i', { class: 'sp' })); }
    else if (id === 'apps') for (let k = 0; k < 4; k++) bar.append(h('i', { class: 'ap a' + k }));
    else if (GLYPHS.has(id)) bar.append(h('i', { class: 'ap g-' + id }));
    else if (id === 'sep') bar.append(h('i', { class: 'sl' }));
    else bar.append(h('i', { class: 'pl p-' + id, style: { flexBasis: (PV_W[id] || 14) + 'px' } }));
  }
  return h('div', { class: `sch th-${theme}` }, bar);
}

let lastTplUndo = null;
async function applyTemplate(t) {
  const prev = { layout: cfg.layout || 'dock', theme: cfg.theme, iconSize: cfg.iconSize, widgets: cfg.widgets };
  try { localStorage.setItem('faro.tplUndo', JSON.stringify(prev)); } catch {}
  lastTplUndo = prev;
  await set({ layout: t.layout, theme: t.theme, iconSize: t.iconSize, widgets: [...t.widgets] });
  toast(`Plantilla «${t.name}» aplicada.`, 'Deshacer', undoTemplate);
}
function undoTemplate() {
  let prev = lastTplUndo;
  try { prev = prev || JSON.parse(localStorage.getItem('faro.tplUndo')); } catch {}
  if (!prev) return;
  set(prev);
  try { localStorage.removeItem('faro.tplUndo'); } catch {}
  lastTplUndo = null;
  toast('Se ha recuperado tu diseño anterior.');
}
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

// ───────── Secciones ─────────
const VIEWS = {
  look() {
    const tplCards = TEMPLATES.map((t) => {
      const current = (cfg.layout || 'dock') === t.layout && cfg.theme === t.theme && sameList(cfg.widgets, t.widgets);
      return h('div', { class: 'tpl' + (current ? ' on' : '') },
        schematic(t.widgets, t.layout, t.theme),
        h('div', { class: 'tpl-info' },
          h('div', { class: 'tpl-txt' }, h('b', {}, t.name), h('small', {}, `${t.layout === 'bar' ? 'Barra' : 'Dock'} · ${THEME_NAME[t.theme]}`)),
          current ? h('span', { class: 'pill-ok' }, svg(I.check, 13), 'En uso')
            : h('button', { class: 'btn primary sm', onClick: () => applyTemplate(t) }, 'Aplicar')),
        h('p', { class: 'tpl-desc' }, t.desc));
    });
    let undo = null;
    try { undo = JSON.parse(localStorage.getItem('faro.tplUndo')); } catch {}
    return [
      h('h1', {}, 'Estilo'), h('p', { class: 'sub' }, 'Elige un diseño completo de una vez, o ajusta solo el tema y el color.'),
      h('div', { class: 'h2row' }, h('h2', {}, 'Plantillas de diseño'),
        undo ? h('button', { class: 'btn ghost sm', onClick: undoTemplate }, 'Deshacer la última plantilla') : null),
      h('p', { class: 'hint' }, 'Cambian el diseño, el tema, el tamaño y los widgets. Tus apps ancladas no se tocan.'),
      h('div', { class: 'tpls' }, tplCards),
      h('h2', {}, 'Tema'),
      h('div', { class: 'themes' }, THEMES.map((t) => h('button', { class: 'theme' + (cfg.theme === t.id ? ' on' : ''), onClick: () => set({ theme: t.id }) },
        h('div', { class: 'pv pv-' + t.id }, h('div', { class: 'bar' }, h('i'), h('i'), h('i'), h('i'))), h('b', {}, t.name), h('small', {}, t.desc)))),
      h('h2', {}, 'Color de acento'),
      h('div', { class: 'card' }, opt('Acento', 'Botones, puntos y detalles', h('div', { class: 'row' },
        ['#ff5a36', '#0a84ff', '#30d158', '#bf5af2', '#ff375f', '#ffd60a'].map((c) => h('button', { class: 'swatch' + ((cfg.accent || '#ff5a36').toLowerCase() === c ? ' on' : ''), style: { background: c }, title: c, onClick: () => set({ accent: c }) })),
        h('input', { type: 'color', value: cfg.accent || '#ff5a36', onChange: (e) => set({ accent: e.target.value }) })))),
    ];
  },

  dock() {
    const layout = cfg.layout === 'bar' ? 'bar' : 'dock';
    const size = Math.max(32, Math.min(96, Math.round(cfg.iconSize || 54)));
    const layoutCard = (id, name, desc, ws) => h('button', { class: 'lay' + (layout === id ? ' on' : ''), onClick: () => set({ layout: id }) },
      schematic(ws, id, cfg.theme || 'liquid'), h('b', {}, name), h('small', {}, desc));

    // deslizador de tamaño con vista previa en vivo (como en el Mac)
    const val = h('b', { class: 'szval' }, size + ' px');
    const range = h('input', { type: 'range', class: 'range', min: 32, max: 96, step: 1, value: size });
    const paint = () => range.style.setProperty('--p', ((range.value - 32) / 64) * 100 + '%');
    paint();
    range.addEventListener('input', () => { val.textContent = range.value + ' px'; paint(); api.previewLook({ iconSize: Number(range.value) }); });
    range.addEventListener('change', async () => { await set({ iconSize: Number(range.value) }); api.previewLook(null); });
    const presets = h('div', { class: 'chips' }, [[44, 'Pequeño'], [54, 'Mediano'], [66, 'Grande']].map(([v, n]) =>
      h('button', { class: 'chip' + (size === v ? ' on' : ''), onClick: () => set({ iconSize: v }) }, n)));

    return [
      h('h1', {}, 'Dock'), h('p', { class: 'sub' }, 'Diseño, tamaño, posición y comportamiento.'),
      h('h2', {}, 'Diseño'),
      h('div', { class: 'lays' },
        layoutCard('dock', 'Dock estilo Mac', 'Centrado, iconos con lupa', ['start', 'launcher', 'apps', 'sep', 'clock', 'trash']),
        layoutCard('bar', 'Barra', 'A lo ancho, widgets en píldoras', ['toggles', 'audio', 'spacer', 'start', 'apps', 'spacer', 'cpuram', 'weather-details', 'bigclock'])),
      h('p', { class: 'hint' }, 'En la barra, el widget «Espacio flexible» empuja lo que va después hacia el otro lado.'),
      h('h2', {}, 'Tamaño'),
      h('div', { class: 'card' },
        h('div', { class: 'opt size' },
          h('div', { class: 'txt' }, h('b', {}, 'Tamaño de los iconos'), h('small', {}, 'Se ve en directo en el dock. También puedes arrastrar el separador del dock arriba o abajo.')),
          val),
        h('div', { class: 'slider' }, h('i', { class: 'mini s' }), range, h('i', { class: 'mini l' })),
        h('div', { class: 'opt' }, h('div', { class: 'txt' }, h('b', {}, 'Rápido')), presets)),
      h('h2', {}, 'Comportamiento'),
      h('div', { class: 'card' },
        opt('Posición', 'Abajo como en el Mac, o arriba', seg('position', [['bottom', 'Abajo'], ['top', 'Arriba']])),
        opt('Ampliación', layout === 'bar' ? 'Solo en el diseño Dock (en la barra no se amplía)' : 'Los iconos crecen al pasar el ratón', sw('magnify', null, layout === 'bar')),
        opt('Ocultar automáticamente', 'Se esconde al momento y aparece al llevar el ratón al borde', sw('autoHide')),
        opt('Mostrar apps abiertas', 'Las apps abiertas no ancladas aparecen tras un separador', sw('showRunning')),
        opt('Reloj de 24 horas', 'Si lo desactivas, usa formato 12 h (AM/PM)', sw('clock24')),
      ),
      h('h2', {}, 'Windows'),
      h('div', { class: 'card' },
        opt('Ocultar la barra de tareas de Windows', 'Faro ocupa su lugar. Al salir de Faro, la barra vuelve tal como estaba. La tecla Windows sigue abriendo Inicio.', sw('hideTaskbar')),
        opt('Iniciar con Windows', 'Abrir Faro al encender el PC', sw('autostart')),
      ),
    ];
  },

  widgets() {
    const list = cfg.widgets || [];
    const tabs = [['all', 'Todos'], ...CATALOG.map((c) => [c.cat, c.cat])];
    const gridBox = h('div');
    const tabBox = h('div', { class: 'stabs' });
    const q = h('input', { class: 'input', placeholder: 'Buscar widgets…', value: W.q, spellcheck: false });
    q.addEventListener('input', () => { W.q = q.value; paintGrid(); });

    function card(it) {
      const count = list.filter((x) => x === it.id).length;
      const on = count > 0;
      if (REPEATABLE.has(it.id)) {
        // repetibles (separador, espacio): − cuántos +
        const less = () => { const l = [...list]; l.splice(l.lastIndexOf(it.id), 1); set({ widgets: l }); };
        return h('div', { class: 'wcard rep' + (on ? ' on' : '') },
          h('span', { class: 'em' }, it.em), h('span', { class: 'wtxt' }, h('b', {}, it.name), h('small', {}, it.desc),
            count > 1 ? h('a', { class: 'clearall', onClick: () => set({ widgets: list.filter((x) => x !== it.id) }) }, 'Quitar todos') : null),
          h('span', { class: 'stepper' },
            h('button', { title: 'Quitar uno', disabled: !count, onClick: less }, svg(I.minus, 15)),
            h('em', {}, String(count)),
            h('button', { title: 'Añadir otro', onClick: () => set({ widgets: [...list, it.id] }) }, svg(I.plus, 15))));
      }
      const ctl = h('span', { class: 'switch' + (on ? ' on' : '') });
      return h('button', {
        class: 'wcard' + (on ? ' on' : ''), title: on ? 'Quitar del dock' : 'Añadir al dock',
        onClick: () => set({ widgets: on ? list.filter((x) => x !== it.id) : [...list, it.id] }),
      }, h('span', { class: 'em' }, it.em), h('span', { class: 'wtxt' }, h('b', {}, it.name), h('small', {}, it.desc)), ctl);
    }
    function paintGrid() {
      tabBox.innerHTML = '';
      for (const [id, n] of tabs) tabBox.append(h('button', { class: W.tab === id ? 'on' : '', onClick: () => { W.tab = id; paintGrid(); } }, n));
      gridBox.innerHTML = '';
      const nq = norm(W.q.trim());
      let any = false;
      for (const c of CATALOG) {
        if (!nq && W.tab !== 'all' && c.cat !== W.tab) continue;
        const items = c.items.filter((it) => !nq || norm(it.name + ' ' + it.desc + ' ' + c.cat).includes(nq));
        if (!items.length) continue;
        any = true;
        gridBox.append(h('div', { class: 'cat' }, h('b', {}, c.cat), h('div', { class: 'wgrid' }, items.map(card))));
      }
      if (!any) gridBox.append(h('div', { class: 'empty' }, `Ningún widget coincide con «${W.q.trim()}».`));
    }
    paintGrid();

    // orden en el dock
    const orderBox = h('div', { class: 'card order' });
    let dragFrom = null;
    const move = (a, b) => { const l = [...list]; const [x] = l.splice(a, 1); l.splice(b, 0, x); set({ widgets: l }); };
    list.forEach((id, i) => {
      const m = META[id] || { em: '?', name: id };
      const it = h('div', { class: 'it', draggable: true },
        h('span', { class: 'handle' }, svg(I.grip)), h('span', { class: 'em sm' }, m.em), h('span', { class: 'nm' }, m.name),
        h('button', { class: 'ib', disabled: i === 0, title: 'Mover a la izquierda', onClick: () => move(i, i - 1) }, svg(I.up)),
        h('button', { class: 'ib', disabled: i === list.length - 1, title: 'Mover a la derecha', onClick: () => move(i, i + 1) }, svg(I.down)),
        h('button', { class: 'ib', title: 'Quitar', onClick: () => { const l = [...list]; l.splice(i, 1); set({ widgets: l }); } }, svg(I.x)));
      it.addEventListener('dragstart', () => { dragFrom = i; });
      it.addEventListener('dragover', (e) => { e.preventDefault(); it.classList.add('drag-over'); });
      it.addEventListener('dragleave', () => it.classList.remove('drag-over'));
      it.addEventListener('drop', () => { it.classList.remove('drag-over'); if (dragFrom != null && dragFrom !== i) move(dragFrom, i); dragFrom = null; });
      orderBox.append(it);
    });
    if (!list.length) orderBox.append(h('div', { class: 'it muted' }, 'El dock está vacío. Añade widgets de arriba o elige una plantilla en Estilo.'));

    // foto del widget «Foto»
    const thumb = h('div', { class: 'thumb' }, svg(I.image, 22));
    const putThumb = (url) => { if (url && thumb.isConnected !== false) { thumb.innerHTML = ''; thumb.append(h('img', { src: url })); } };
    if (cfg.photoPath) api.readImage(cfg.photoPath, 160).then(putThumb).catch(() => {});
    else api.wallpaper().then((w) => putThumb(w && w.url)).catch(() => {});
    const photoName = cfg.photoPath ? cfg.photoPath.split(/[\\/]/).pop() : 'Tu fondo de pantalla';

    return [
      h('h1', {}, 'Widgets'), h('p', { class: 'sub' }, 'Pulsa un widget para añadirlo o quitarlo. Abajo puedes ordenarlos (de izquierda a derecha en el dock).'),
      h('div', { class: 'wtools' }, h('div', { class: 'searchbox' }, svg(I.search, 15), q), tabBox),
      gridBox,
      h('h2', {}, 'Orden en el dock'), orderBox,
      h('h2', {}, 'Ajustes de los widgets'),
      h('div', { class: 'card' },
        h('div', { class: 'opt' }, thumb,
          h('div', { class: 'txt' }, h('b', {}, 'Foto'), h('small', {}, `Imagen del widget «Foto»: ${photoName}`)),
          h('button', { class: 'btn', onClick: async () => { const p = await api.pickImage(); if (p) set({ photoPath: p }); } }, 'Elegir foto…'),
          h('button', { class: 'btn' + (cfg.photoPath ? '' : ' ghost'), disabled: !cfg.photoPath, onClick: () => set({ photoPath: null }) }, 'Usar el fondo de pantalla'))),
    ];
  },

  apps() {
    const list = cfg.pinned || [];
    const box = h('div', { class: 'card order' });
    let dragFrom = null;
    const move = (a, b) => { const l = [...list]; const [x] = l.splice(a, 1); l.splice(b, 0, x); set({ pinned: l }); };
    list.forEach((a, i) => {
      const img = h('img');
      api.icon(a.path).then((u) => { if (u) img.src = u; });
      const it = h('div', { class: 'it', draggable: true }, h('span', { class: 'handle' }, svg(I.grip)), img,
        h('span', { class: 'nm' }, a.name, h('small', {}, a.path)),
        h('button', { class: 'ib', disabled: i === 0, onClick: () => move(i, i - 1) }, svg(I.up)),
        h('button', { class: 'ib', disabled: i === list.length - 1, onClick: () => move(i, i + 1) }, svg(I.down)),
        h('button', { class: 'ib', title: 'Quitar', onClick: () => { const l = [...list]; l.splice(i, 1); set({ pinned: l }); } }, svg(I.x)));
      it.addEventListener('dragstart', () => { dragFrom = i; });
      it.addEventListener('dragover', (e) => { e.preventDefault(); it.classList.add('drag-over'); });
      it.addEventListener('dragleave', () => it.classList.remove('drag-over'));
      it.addEventListener('drop', () => { it.classList.remove('drag-over'); if (dragFrom != null && dragFrom !== i) move(dragFrom, i); dragFrom = null; });
      box.append(it);
    });
    if (!list.length) box.append(h('div', { class: 'it muted' }, 'No hay apps ancladas.'));

    const q = h('input', { class: 'input', placeholder: 'Buscar una app instalada para añadirla…' });
    const res = h('div', { class: 'results' });
    let all = [];
    api.apps().then((l) => { all = l || []; });
    q.addEventListener('input', () => {
      res.innerHTML = '';
      const s = norm(q.value.trim());
      if (!s) return;
      all.filter((a) => norm(a.name).includes(s)).slice(0, 8).forEach((a) =>
        res.append(h('button', { onClick: () => { set({ pinned: [...list, a] }); q.value = ''; res.innerHTML = ''; } }, '+ ' + a.name)));
    });

    // «Usar mis apps más usadas»: primero se enseñan y luego se confirma
    let usedBox = null;
    if (USED.state === 'loading') usedBox = h('div', { class: 'card used' }, h('div', { class: 'note' }, 'Mirando qué apps usas más…'));
    else if (Array.isArray(USED.state)) {
      const found = USED.state;
      usedBox = h('div', { class: 'card used' },
        found.length
          ? [h('div', { class: 'note' }, `Estas son las ${found.length} apps que más usas. ¿Sustituyen a tus ${list.length} apps ancladas?`),
            h('div', { class: 'usedlist' }, found.map((a) => { const im = h('img'); api.icon(a.path).then((u) => { if (u) im.src = u; }); return h('span', { class: 'ua', title: a.path }, im, a.name); })),
            h('div', { class: 'row end' },
              h('button', { class: 'btn ghost', onClick: () => { USED.state = null; draw(); } }, 'Cancelar'),
              h('button', { class: 'btn primary', onClick: () => {
                const pick = found.map((a) => ({ name: a.name, path: a.path }));
                const explorer = list.find((a) => /\\explorer\.exe$/i.test(a.path));
                const next = explorer && !pick.some((a) => /\\explorer\.exe$/i.test(a.path)) ? [explorer, ...pick] : pick;
                USED.state = null;
                set({ pinned: next });
                toast('Apps del Dock sustituidas por tus más usadas.');
              } }, 'Sustituir'))]
          : [h('div', { class: 'note' }, 'No se ha podido saber qué apps usas más (Windows no tiene ese registro todavía).'),
            h('div', { class: 'row end' }, h('button', { class: 'btn ghost', onClick: () => { USED.state = null; draw(); } }, 'Vale'))]);
    }

    return [
      h('h1', {}, 'Apps del Dock'), h('p', { class: 'sub' }, 'Las apps ancladas. También puedes hacer clic derecho en una app del dock o del lanzador.'),
      h('div', { class: 'row', style: { marginBottom: '12px' } },
        h('button', { class: 'btn', disabled: USED.state === 'loading', onClick: async () => {
          USED.state = 'loading'; draw();
          let r = [];
          try { r = await api.usedApps(); } catch {}
          USED.state = Array.isArray(r) ? r.filter((a) => a && a.path) : [];
          draw();
        } }, svg(I.refresh, 15), 'Usar mis apps más usadas')),
      usedBox,
      box,
      h('h2', {}, 'Añadir'),
      h('div', { class: 'row' }, q, h('button', { class: 'btn', onClick: async () => { const a = await api.pickApp(); if (a) set({ pinned: [...list, a] }); } }, 'Elegir archivo…')),
      res,
      hiddenAppsBlock(),
    ];
  },

  ai() {
    if (AI.list === null) loadAi();
    const provs = Array.isArray(AI.list) ? AI.list : [];
    const pair = Array.isArray(cfg.aiPair) ? cfg.aiPair.slice(0, 2) : [];
    const status = (p) => (p.available && p.connected === false ? h('span', { class: 'no' }, 'Sin conectar')
      : p.available ? h('span', { class: 'ok' }, 'Disponible') : h('span', { class: 'no' }, 'No disponible'));

    const single = h('div', { class: 'card provs' }, provs.map((p) => h('button', {
      class: 'prov' + (cfg.aiProvider === p.id ? ' on' : ''), disabled: !p.available,
      onClick: () => set({ aiProvider: p.id }),
    }, h('span', { class: 'radio' }), h('span', { class: 'ptxt' }, h('b', {}, p.name), p.hint ? h('small', {}, p.hint) : null), status(p))));

    const double = h('div', { class: 'card provs' }, provs.map((p) => {
      const k = pair.indexOf(p.id);
      return h('button', {
        class: 'prov' + (k >= 0 ? ' on' : ''), disabled: !p.available && k < 0,
        onClick: () => {
          let next = pair.filter((x) => x !== p.id);
          if (k < 0) { next.push(p.id); if (next.length > 2) next = next.slice(-2); }
          set({ aiPair: next });
        },
      }, h('span', { class: 'num' }, k >= 0 ? String(k + 1) : ''), h('span', { class: 'ptxt' }, h('b', {}, p.name), p.hint ? h('small', {}, p.hint) : null), status(p));
    }));

    const empty = (txt) => h('div', { class: 'card' }, h('div', { class: 'it note', style: { padding: '14px 16px' } }, txt));
    const loading = AI.list === 'loading' || AI.list === null;

    // Cuenta de Claude: Faro entra en claude.ai una vez y lee de ahí tu uso
    const cl = provs.find((p) => p.id === 'claude');
    let account = null;
    if (cl && cl.canConnect) {
      const btn = h('button', { class: 'btn' + (cl.web ? '' : ' primary') }, cl.web ? 'Desconectar' : 'Conectar…');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        if (cl.web) await api.aiDisconnect('claude').catch(() => null);
        else { btn.textContent = 'Inicia sesión en la ventana…'; await api.aiConnect('claude').catch(() => null); }
        AI.list = null; draw();
      });
      account = [h('h2', {}, 'Cuenta de Claude'),
        h('div', { class: 'card' }, opt(cl.web ? 'Conectado con claude.ai' : 'Sin conectar',
          cl.web ? 'Faro lee tu uso de claude.ai. La sesión se guarda solo en Faro, en este PC.'
            : 'Se abre una ventana de claude.ai: inicia sesión una vez y Faro mostrará cuánto te queda. La sesión se guarda solo en Faro, en este PC.',
          btn))];
    }
    return [
      h('h1', {}, 'IA'), h('p', { class: 'sub' }, 'Qué IA enseñan los widgets «Uso de IA» y «Límites de IA».'),
      account,
      h('div', { class: 'h2row' }, h('h2', {}, 'Uso de IA'),
        h('button', { class: 'btn ghost sm', onClick: () => { AI.list = null; draw(); } }, svg(I.refresh, 14), 'Volver a comprobar')),
      h('p', { class: 'hint' }, 'Una IA: su sesión y su semana.'),
      loading ? empty('Buscando las IAs de este PC…') : provs.length ? single : empty('No se ha encontrado ninguna IA en este PC. Inicia sesión en la app o la herramienta de la IA y pulsa «Volver a comprobar».'),
      h('h2', {}, 'Límites de IA'),
      h('p', { class: 'hint' }, 'Elige dos: se ven a la vez con su reinicio. Pulsa para marcar o desmarcar (la 1 va a la izquierda).'),
      loading ? empty('Buscando las IAs de este PC…') : provs.length ? double : empty('Sin IAs disponibles todavía.'),
    ];
  },

  places() {
    const q = h('input', { class: 'input', placeholder: 'Busca tu ciudad…' });
    const res = h('div', { class: 'results' });
    let t;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        res.innerHTML = '';
        if (q.value.trim().length < 2) return;
        try {
          const r = await api.json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.value.trim())}&count=6&language=es`);
          (r.results || []).forEach((c) => res.append(h('button', { onClick: () => { set({ city: { name: c.name, lat: c.latitude, lon: c.longitude } }); q.value = ''; res.innerHTML = ''; } },
            `${c.name}${c.admin1 ? ', ' + c.admin1 : ''} (${c.country || ''})`)));
        } catch (e) { res.append(h('div', { class: 'note' }, 'Sin conexión: ' + e.message)); }
      }, 300);
    });

    const zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
    const tzSel = h('select', { class: 'input' }, h('option', { value: '' }, 'Añadir zona horaria…'), zones.map((z) => h('option', { value: z }, z.replace(/_/g, ' '))));
    tzSel.addEventListener('change', () => { if (tzSel.value) set({ worldClocks: [...(cfg.worldClocks || []), tzSel.value] }); });

    const coins = h('input', { class: 'input', value: (cfg.cryptos || []).join(', ') });
    coins.addEventListener('change', () => set({ cryptos: coins.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) }));

    return [
      h('h1', {}, 'Tiempo y relojes'), h('p', { class: 'sub' }, 'Ciudad para el tiempo, relojes mundiales y monedas.'),
      h('div', { class: 'card' }, opt('Ciudad', `Actual: ${cfg.city ? cfg.city.name : '—'}`, h('div', { style: { width: '320px' } }, q, res))),
      h('h2', {}, 'Relojes mundiales'),
      h('div', { class: 'card order' }, (cfg.worldClocks || []).map((z, i) => h('div', { class: 'it' }, h('span', { class: 'nm' }, z.replace(/_/g, ' ')),
        h('button', { class: 'ib', onClick: () => { const l = [...cfg.worldClocks]; l.splice(i, 1); set({ worldClocks: l }); } }, svg(I.x)))),
        h('div', { class: 'it' }, tzSel)),
      h('h2', {}, 'Cripto'),
      h('div', { class: 'card' },
        opt('Monedas', 'Identificadores de CoinGecko separados por comas (bitcoin, ethereum, solana…)', h('div', { style: { width: '320px' } }, coins)),
        opt('Divisa', null, seg('currency', [['eur', 'EUR'], ['usd', 'USD'], ['gbp', 'GBP']]))),
    ];
  },

  calendar() {
    const list = cfg.icsUrls || [];
    const inp = h('input', { class: 'input', placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics' });
    const add = () => { const v = inp.value.trim(); if (v) set({ icsUrls: [...list, v] }); };
    return [
      h('h1', {}, 'Calendario'), h('p', { class: 'sub' }, 'Conecta tus calendarios con su enlace privado ICS (solo lectura). Se quedan guardados en este PC.'),
      h('div', { class: 'card order' }, list.length ? list.map((u, i) => h('div', { class: 'it' }, h('span', { class: 'nm' }, u),
        h('button', { class: 'ib', onClick: () => { const l = [...list]; l.splice(i, 1); set({ icsUrls: l }); } }, svg(I.x)))) : h('div', { class: 'it muted' }, 'Ningún calendario conectado.')),
      h('div', { class: 'row', style: { marginTop: '10px' } }, inp, h('button', { class: 'btn primary', onClick: add }, 'Añadir')),
      h('h2', {}, 'Dónde encontrar el enlace'),
      h('div', { class: 'card', style: { padding: '14px 16px' } }, h('div', { class: 'note' },
        h('p', {}, h('b', {}, 'Google Calendar: '), 'Configuración → tu calendario → «Dirección secreta en formato iCal».'),
        h('p', {}, h('b', {}, 'Outlook: '), 'Configuración → Calendario → Calendarios compartidos → Publicar un calendario → enlace ICS.'),
        h('p', {}, h('b', {}, 'iCloud: '), 'Calendario → compartir → Calendario público → copia el enlace (webcal://).'))),
    ];
  },

  about() {
    return [
      h('h1', {}, 'Faro'), h('p', { class: 'sub' }, 'Un dock estilo Mac para Windows, con widgets.'),
      h('div', { class: 'card', style: { padding: '16px' } }, h('div', { class: 'note' },
        h('p', {}, 'Clic derecho en el dock: diseño (Dock o Barra), estilo, tamaño, posición, widgets y más.'),
        h('p', {}, 'Arrastra el separador del dock hacia arriba o hacia abajo para cambiar el tamaño, como en el Mac.'),
        h('p', {}, 'Clic derecho en una app: abrir, mostrar en el Explorador, mover o quitar del dock. Arrastra iconos para reordenarlos.'),
        h('p', {}, 'Faro no tiene cuenta ni servidor propio. El tiempo viene de Open-Meteo y las criptos de CoinGecko, directamente desde tu PC.'),
        h('p', {}, 'Si alguna vez la barra de tareas de Windows no volviera, abre Faro y desactiva «Ocultar la barra de tareas», o reinicia el Explorador de Windows.'))),
    ];
  },
};

// estado que sobrevive a los repintados
const W = { tab: 'all', q: '' };
const USED = { state: null };
const AI = { list: null };
function loadAi() {
  AI.list = 'loading';
  Promise.resolve().then(() => api.aiProviders())
    .then((l) => { AI.list = Array.isArray(l) ? l : []; })
    .catch(() => { AI.list = []; })
    .finally(() => { if (section === 'ai') draw(); });
}

function draw() {
  if (!cfg) return;
  nav();
  document.documentElement.style.setProperty('--accent', cfg.accent || '#ff5a36');
  const main = document.getElementById('main');
  const scroll = main.scrollTop;
  // conservar el foco del buscador de widgets al repintar
  const focused = document.activeElement && document.activeElement.closest && document.activeElement.closest('.searchbox') ? document.activeElement : null;
  const caret = focused ? focused.selectionStart : 0;
  main.innerHTML = '';
  main.append(...[].concat((VIEWS[section] || VIEWS.look)()).flat(Infinity).filter(Boolean));
  main.scrollTop = scroll;
  if (focused) { const nq = main.querySelector('.searchbox input'); if (nq) { nq.focus(); nq.setSelectionRange(caret, caret); } }
}

document.getElementById('quit').onclick = () => api.quit();
window.addEventListener('beforeunload', () => api.previewLook(null));
api.onConfig((c) => { cfg = c; draw(); });
api.onSection((s) => { if (s) { section = s; draw(); } });
api.getConfig().then((c) => { cfg = c; draw(); });
