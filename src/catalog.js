// Faro — catálogo único de widgets (lo usan el dock y la ventana de ajustes).
// id → nombre, emoji para la lista de ajustes, descripción, y qué archivo lo implementa.
window.FARO_CATALOG = [
  { cat: 'Dock', items: [
    { id: 'start',     em: '🪟', name: 'Inicio de Windows', desc: 'Abre el menú Inicio' },                 // basic.js
    { id: 'launcher',  em: '✨', name: 'Todas las apps',    desc: 'Buscador tipo Launchpad' },             // basic.js
    { id: 'search',    em: '🔎', name: 'Buscar',            desc: 'Escribe el nombre de una app y ábrela' }, // search.js
    { id: 'apps',      em: '📌', name: 'Apps',              desc: 'Ancladas y abiertas' },                 // apps.js
    { id: 'downloads', em: '📥', name: 'Descargas',         desc: 'Abre tu carpeta' },                     // basic.js
    { id: 'trash',     em: '🗑️', name: 'Papelera',          desc: 'Papelera de reciclaje' },               // basic.js
    { id: 'settings',  em: '⚙️', name: 'Ajustes',           desc: 'Abre los ajustes de Faro' },            // basic.js
    { id: 'desktop',   em: '🖥️', name: 'Mostrar escritorio', desc: 'Minimiza todo' },                      // control.js
    { id: 'sep',       em: '│',  name: 'Separador',         desc: 'Línea divisoria (repetible)' },         // basic.js
    { id: 'spacer',    em: '↔️', name: 'Espacio flexible',  desc: 'Empuja lo siguiente al otro lado (modo barra)' }, // search.js
  ] },
  { cat: 'IA', items: [
    { id: 'ai',        em: '🤖', name: 'Uso de IA',         desc: 'Sesión y semana de la IA que elijas' },  // ai.js
    { id: 'ai-limits', em: '🧠', name: 'Límites de IA',     desc: 'Dos IAs a la vez con su reinicio' },      // ai.js
  ] },
  { cat: 'Control', items: [
    { id: 'toggles',   em: '📶', name: 'Conexiones',        desc: 'Wi-Fi, Bluetooth, modo avión' },        // control.js
    { id: 'wifi',      em: '🛜', name: 'Wi-Fi',             desc: 'Redes cercanas, como en el Mac' },      // control.js
    { id: 'bluetooth', em: '🎧', name: 'Bluetooth',         desc: 'Tus dispositivos, como en el Mac' },    // control.js
    { id: 'audio',     em: '🔊', name: 'Volumen',           desc: 'Salida de audio con deslizador' },      // control.js
    { id: 'mic',       em: '🎙️', name: 'Micrófono',         desc: 'Silenciar micro y sonido' },            // control.js
    { id: 'brightness',em: '☀️', name: 'Brillo',            desc: 'Brillo de la pantalla (portátiles)' },  // control.js
    { id: 'dnd',       em: '🌙', name: 'No molestar',       desc: 'Silencia las notificaciones' },         // control.js
    { id: 'notifications', em: '🔔', name: 'Notificaciones', desc: 'Abre el centro de notificaciones' },   // control.js
    { id: 'lang',      em: '⌨️', name: 'Idioma',            desc: 'Distribución del teclado' },            // control.js
    { id: 'tray',      em: '⌃',  name: 'Bandeja',           desc: 'Iconos ocultos de la bandeja' },        // control.js
    { id: 'themetoggle', em: '🌗', name: 'Claro / oscuro',  desc: 'Cambia el tema de Windows' },           // control.js
  ] },
  { cat: 'Sistema', items: [
    { id: 'system',    em: '📊', name: 'CPU y RAM (barras)', desc: 'Uso con barras' },                     // system.js
    { id: 'cpuram',    em: '⭕', name: 'CPU y RAM (anillos)', desc: 'Dos anillos' },                       // sysx.js
    { id: 'temp',      em: '🌡️', name: 'Temperatura',       desc: 'Temperatura de la CPU + carga' },       // sysx.js
    { id: 'network',   em: '📡', name: 'Red',               desc: 'Velocidad de bajada y subida' },        // sysx.js
    { id: 'battery',   em: '🔋', name: 'Batería',           desc: 'Nivel con relleno' },                   // sysx.js
    { id: 'battery-ring', em: '🔋', name: 'Batería (anillo)', desc: 'Anillo de carga' },                   // sysx.js
    { id: 'screentime', em: '⏱️', name: 'Tiempo de pantalla', desc: 'Horas de uso de hoy' },              // sysx.js
  ] },
  { cat: 'Reloj y calendario', items: [
    { id: 'clock',     em: '🕒', name: 'Reloj y fecha',     desc: 'Relojes mundiales' },                   // basic.js
    { id: 'bigclock',  em: '⏰', name: 'Reloj grande',      desc: 'Hora con segundos y fecha' },           // clocks.js
    { id: 'today',     em: '📆', name: 'Hoy',               desc: 'Día, fecha, hora y tiempo' },            // clocks.js
    { id: 'calbadge',  em: '🗓️', name: 'Calendario mini',   desc: 'Hora y fecha estilo Apple' },           // clocks.js
    { id: 'calendar',  em: '📅', name: 'Calendario',        desc: 'Próximo evento + mes' },                // calendar.js
  ] },
  { cat: 'Tiempo', items: [
    { id: 'weather',   em: '⛅', name: 'El tiempo',         desc: 'Hoy y 7 días' },                        // weather.js
    { id: 'weather-details', em: '🌬️', name: 'Tiempo detallado', desc: 'Viento, lluvia, máx/mín' },      // infox.js
    { id: 'forecast',  em: '🌦️', name: 'Previsión',         desc: 'Hoy y los próximos 3 días' },           // infox.js
  ] },
  { cat: 'Música', items: [
    { id: 'media',     em: '🎵', name: 'Reproduciendo',     desc: 'Spotify, YouTube…' },                    // media.js
    { id: 'nowplaying', em: '💿', name: 'Reproduciendo (portada)', desc: 'Portada, título y controles' },  // infox.js
    { id: 'nowplaying-mini', em: '▶️', name: 'Reproduciendo (mini)', desc: 'Botón redondo con progreso' }, // infox.js
  ] },
  { cat: 'Productividad', items: [
    { id: 'pomodoro',  em: '🍅', name: 'Foco',              desc: 'Pomodoro, temporizador, cronómetro' },  // focus.js
    { id: 'notes',     em: '📝', name: 'Notas y tareas',    desc: 'Lista de pendientes' },                 // notes.js
    { id: 'todos',     em: '✅', name: 'Tareas en el dock', desc: 'Las tareas a la vista' },               // infox.js
    { id: 'photo',     em: '🖼️', name: 'Foto',              desc: 'Una imagen tuya o tu fondo' },          // infox.js
    { id: 'crypto',    em: '🪙', name: 'Cripto',            desc: 'Precios en directo' },                  // crypto.js
  ] },
];
window.FARO_WIDGET_META = Object.fromEntries(window.FARO_CATALOG.flatMap((c) => c.items).map((it) => [it.id, it]));
