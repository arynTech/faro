const { contextBridge, ipcRenderer } = require('electron');

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (cb) => ipcRenderer.on(ch, (_e, d) => cb(d));

contextBridge.exposeInMainWorld('faro', {
  // ── configuración y ventana del dock ──
  getConfig: inv('config:get'),
  setConfig: inv('config:set'),
  onConfig: on('config:changed'),
  onBlur: on('dock:blur'),
  onScreen: on('dock:screen'),
  onFullscreen: on('dock:fullscreen'),
  onEdge: on('dock:edge'),             // el ratón ha llegado al borde de la pantalla (auto-ocultar)
  onSection: on('settings:section'),
  screen: inv('screen:get'),
  wallpaper: inv('wallpaper:get'),
  setIgnore: (v) => ipcRenderer.send('dock:ignore', v),
  // Vista previa en vivo (sin guardar): ajustes → dock. patch p.ej. { iconSize: 60 } o { layout: 'bar' }; null = fin de la vista previa
  previewLook: (patch) => ipcRenderer.send('dock:preview', patch),
  onPreview: on('dock:preview'),

  // ── apps ──
  apps: inv('apps:list'),
  icon: inv('apps:icon'),
  exe: inv('apps:exe'),
  windows: inv('apps:windows'),
  activate: inv('apps:activate'),
  launch: inv('apps:launch'),
  focusPid: inv('apps:focusPid'),
  focusWin: inv('apps:focusWin'),      // (hwnd, pid) trae al frente esa ventana
  closeWin: inv('apps:closeWin'),      // (hwnd, pid) cierra solo esa ventana
  thumbs: inv('apps:thumbs'),          // ([hwnd]) → { hwnd: dataURL } miniaturas de esas ventanas
  ident: inv('apps:ident'),            // (ruta) → { aumid, exe } de una app anclada
  closePid: inv('apps:closePid'),
  reveal: inv('apps:reveal'),
  pickApp: inv('apps:pick'),
  usedApps: inv('apps:mine'),          // [{ name, path, count }] apps que más usas (para anclar)
  menu: inv('menu:popup'),

  // ── sistema / datos ──
  sys: inv('sys:stats'),
  topProcs: inv('sys:top'),
  json: inv('net:json'),
  calendar: inv('cal:events'),
  media: inv('media:get'),
  key: inv('media:key'),
  pickImage: inv('img:pick'),          // → ruta o null
  readImage: inv('img:read'),          // (ruta, maxPx=512) → data URL o null

  // ── nativo (native.js + helper.ps1) ──
  audio: inv('audio:get'),             // → { ok, volume 0-100, muted, device }
  audioSet: inv('audio:set'),          // (volume 0-100)
  audioMute: inv('audio:mute'),        // (true|false|undefined=alternar)
  mic: inv('mic:get'),                 // → { ok, muted, device }
  micMute: inv('mic:mute'),            // (true|false|undefined)
  radios: inv('radios:get'),           // → { ok, wifi, bluetooth, airplane, hotspot } (true/false/null = no disponible)
  radioSet: inv('radios:set'),         // (kind, on) → { ok, error? }
  wifiList: inv('wifi:list'),          // (scan?) → { ok, denied, noAdapter, networks: [{ ssid, signal, secure, known, connected, enterprise }] }
  wifiConnect: inv('wifi:connect'),    // (ssid, password?) → { ok, needPassword?, badPassword?, unsupported?, error? }
  wifiDisconnect: inv('wifi:disconnect'),
  btList: inv('bt:list'),              // → { ok, devices: [{ name, id, connected, audio, cod, le }] }
  btConnect: inv('bt:connect'),        // (id, on) → { ok, error? }
  brightness: inv('brightness:get'),   // → { ok, value 0-100 } (ok:false en sobremesa)
  brightnessSet: inv('brightness:set'),
  lang: inv('lang:get'),               // → { ok, code: 'ES', name }
  langNext: inv('lang:next'),
  themeMode: inv('theme:get'),         // → { ok, light }
  themeSet: inv('theme:set'),          // (light: bool)
  dnd: inv('dnd:get'),                 // → { ok, on }
  dndSet: inv('dnd:set'),              // (on: bool)
  keys: inv('sys:keys'),               // ('win+n' | 'win+a' | 'win+d' | 'win+space' | 'win+b' …)
  taskbarPeek: inv('taskbar:peek'),    // (on: bool) muestra un momento la barra de Windows (bandeja)
  net: inv('net:speed'),               // → { ok, rx, tx } bytes/s
  cpuTemp: inv('sys:temp'),            // → { ok, celsius|null }
  screenTime: inv('screentime:get'),   // → { ok, today: ms, hours: [24 ms], apps: [{ name, ms }] }

  // ── IA (ai-usage.js) ──
  aiProviders: inv('ai:providers'),    // → [{ id, name, available, hint }]
  aiOpen: inv('ai:open'),              // (providerId) abre la página oficial de uso
  aiConnect: inv('ai:connect'),        // ('claude') abre la ventana para entrar en claude.ai → { ok }
  aiDisconnect: inv('ai:disconnect'),  // ('claude') borra la sesión de claude.ai de Faro
  aiUsage: inv('ai:usage'),            // (providerId, force?) → { ok, provider, name, plan?, windows:[{ id, label, usedPct, resetsAt }], model?, error?, needsLogin? }

  // ── app ──
  openSettings: inv('app:settings'),
  quit: inv('app:quit'),
  reload: inv('app:reload'),
  trash: inv('app:trash'),
  open: inv('app:open'),
});
