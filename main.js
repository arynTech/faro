// Faro — proceso principal de Electron
const { app, BrowserWindow, ipcMain, screen, shell, Menu, dialog, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFile } = require('child_process');
const native = require('./native');     // audio, radios, idioma, tiempo de pantalla… (helper.ps1)
const aiUsage = require('./ai-usage');  // uso de Claude / ChatGPT / Gemini…

// Perfil aparte (pruebas): FARO_PROFILE=carpeta → otra config y otra instancia
if (process.env.FARO_PROFILE) app.setPath('userData', process.env.FARO_PROFILE);

const WIN_HEIGHT = 720; // alto de la ventana transparente (dock + paneles)
let dockWin = null;
let settingsWin = null;
let quitting = false;

// «Siempre activo» (instalar/instalar.ps1): la tarea programada «Faro» abre faro-siempre.js al iniciar sesión,
// y este vuelve a abrir Faro si se cierra sin querer. Si lo cierras tú (Salir), queda la marca «detenido»
// y no lo reabre hasta que vuelvas a abrir Faro o inicies sesión de nuevo.
const MANAGED = fs.existsSync(path.join(path.dirname(process.execPath), 'faro-siempre.js'));
const stopFlag = () => path.join(app.getPath('userData'), 'detenido');
function quitByUser() {
  try { fs.writeFileSync(stopFlag(), new Date().toISOString()); } catch {}
  app.quit();
}

// ───────────────────────── Configuración ─────────────────────────
const DEFAULTS = {
  widgets: ['start', 'launcher', 'search', 'apps', 'sep', 'clock', 'trash'],
  theme: 'liquid', // liquid | ios | black | white | midnight
  size: 'M', // (antiguo) S | M | L → iconSize
  iconSize: 54, // px del icono (32–96), se ajusta con un deslizador como en el Mac
  layout: 'dock', // dock (centrado, estilo Mac) | bar (barra ancha con widgets en píldoras)
  aiProvider: 'claude', // IA del widget «Uso de IA»
  aiPair: ['claude', 'chatgpt'], // IAs del widget «Límites de IA»
  photoPath: null, // imagen del widget «Foto»
  position: 'bottom', // bottom | top
  clock24: true,
  magnify: true,
  showRunning: true,
  hiddenApps: [], // apps abiertas que no se enseñan en el dock: [{ name, exe?, aumid? }]
  pinned: null, // se rellena en el primer arranque
  city: { name: 'Madrid', lat: 40.4168, lon: -3.7038 },
  icsUrls: [],
  worldClocks: ['America/New_York', 'Europe/London', 'Asia/Tokyo'],
  cryptos: ['bitcoin', 'ethereum', 'solana'],
  currency: 'eur',
  hideTaskbar: true, // el dock sustituye a la barra de tareas (se restaura al salir)
  autoHide: true, // como en el Mac: se esconde y aparece al llevar el ratón al borde
  accent: '#ff5a36',
  autostart: false,
  taskbarOriginalState: null,
};
let config;
const cfgFile = () => path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  try { config = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(cfgFile(), 'utf8')) }; }
  catch { config = { ...DEFAULTS }; }
  if (!Array.isArray(config.pinned)) config.pinned = defaultPinned();
  // migración: tamaño S/M/L → píxeles
  if (!config.iconSize || typeof config.iconSize !== 'number') config.iconSize = { S: 44, M: 54, L: 66 }[config.size] || 54;
  // quitar del dock las apps que ya no existen
  config.pinned = config.pinned.filter(appExists);
}
function appExists(a) {
  if (!a || !a.path) return false;
  if (isAumid(a.path)) return true;
  if (!fs.existsSync(a.path)) return false;
  if (/\.lnk$/i.test(a.path)) {
    const l = resolveTarget(a.path);
    if (l && l.target && /\.exe$/i.test(l.target) && !fs.existsSync(l.target)) return false;
  }
  return true;
}
function saveConfig() {
  fs.mkdirSync(path.dirname(cfgFile()), { recursive: true });
  fs.writeFileSync(cfgFile(), JSON.stringify(config, null, 2));
}

// ───────────────────────── Apps del menú Inicio ─────────────────────────
const START_DIRS = () => [
  path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
];
const SKIP = /uninstall|desinstal|readme|l[eé]ame|\bhelp\b|ayuda|website|sitio web|documentation|release notes|manual/i;
let appCache = null, appCacheAt = 0;
// Apps de la Tienda / empaquetadas: { name, path: 'shell:AppsFolder\\<AUMID>' } (las da el ayudante)
let storeApps = [];
const isAumid = (p) => /^shell:AppsFolder\\/i.test(String(p || ''));
async function loadStoreApps() {
  try {
    const list = native.storeApps ? await native.storeApps() : [];
    if (Array.isArray(list) && list.length) {
      storeApps = list.filter((a) => a && a.name && a.path && !SKIP.test(a.name)).map((a) => ({ name: a.name, path: a.path }));
      appCache = null;
    }
  } catch {}
}

function scanStartMenu() {
  if (appCache && Date.now() - appCacheAt < 60_000) return appCache;
  const out = new Map();
  const walk = (dir, depth = 0) => {
    if (depth > 4) return;
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.(lnk|url)$/i.test(e.name)) {
        const name = e.name.replace(/\.(lnk|url)$/i, '');
        if (SKIP.test(name)) continue;
        const key = name.toLowerCase();
        if (!out.has(key)) out.set(key, { name, path: p });
      }
    }
  };
  START_DIRS().forEach((d) => walk(d));
  for (const a of storeApps) { const key = a.name.toLowerCase(); if (!out.has(key)) out.set(key, a); }
  appCache = [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  appCacheAt = Date.now();
  return appCache;
}

function defaultPinned() {
  const list = scanStartMenu();
  // Primero: las apps que de verdad usas (registro UserAssist de Windows)
  try {
    const mine = native.topUsedAppsSync ? native.topUsedAppsSync(list, 9) : [];
    if (mine && mine.length >= 3) return [{ name: 'Explorador de archivos', path: 'C:\\Windows\\explorer.exe' }, ...mine.filter((a) => !/explorer\.exe$/i.test(a.path)).slice(0, 9)];
  } catch (e) { console.warn('topUsedApps', e.message); }
  const wanted = ['Google Chrome', 'Microsoft Edge', 'Firefox', 'Visual Studio Code', 'Spotify', 'Discord', 'WhatsApp', 'Telegram', 'Steam', 'Notion'];
  const pinned = [{ name: 'Explorador de archivos', path: 'C:\\Windows\\explorer.exe' }];
  for (const w of wanted) {
    const hit = list.find((a) => a.name.toLowerCase() === w.toLowerCase()) || list.find((a) => a.name.toLowerCase().startsWith(w.toLowerCase()));
    if (hit && pinned.length < 9) pinned.push(hit);
  }
  return pinned;
}

function resolveTarget(p) {
  if (/\.lnk$/i.test(p)) {
    try { return shell.readShortcutLink(p); } catch { return null; }
  }
  return null;
}

const iconCache = new Map();
async function iconFor(p) {
  if (iconCache.has(p)) return iconCache.get(p);
  // 1) icono grande de 256 px vía el ayudante nativo
  const big = await callHelper('icon', p, 6000);
  if (big.ok && big.url) { iconCache.set(p, big.url); return big.url; }
  // 2) icono estándar de Electron (32 px)
  let src = p;
  const link = resolveTarget(p);
  if (link) {
    if (link.icon && fs.existsSync(link.icon) && !/\.dll$/i.test(link.icon)) src = link.icon;
    else if (link.target && fs.existsSync(link.target)) src = link.target;
  }
  let url = null;
  try { url = (await app.getFileIcon(src, { size: 'large' })).toDataURL(); } catch {}
  if (!url) { try { url = (await app.getFileIcon(p, { size: 'large' })).toDataURL(); } catch {} }
  iconCache.set(p, url);
  return url;
}

function exeOf(p) {
  const link = resolveTarget(p);
  const t = (link && link.target) || p;
  return /\.exe$/i.test(t) ? path.basename(t).toLowerCase() : null;
}

// Identidad de una app anclada: su AUMID (apps de la Tienda, o el que lleva el acceso directo,
// p. ej. «Chrome._crx_…» de una app de Chrome) y el .exe al que apunta
function identOf(p) {
  if (isAumid(p)) return { aumid: p.slice('shell:AppsFolder\\'.length).toLowerCase(), exe: null };
  const link = resolveTarget(p);
  const t = (link && link.target) || p;
  return { aumid: link && link.appUserModelId ? String(link.appUserModelId).toLowerCase() : null, exe: /\.exe$/i.test(t) ? path.basename(t).toLowerCase() : null };
}
// ¿Esta ventana es de esa app? Primero por AUMID; si no, por el .exe, salvo que la ventana sea de otra app
// registrada con su propio acceso directo (una app de Chrome no enciende el puntito de Chrome)
function winMatches(id, w) {
  const wa = w.aumid ? w.aumid.toLowerCase() : null;
  if (id.aumid && wa && id.aumid === wa) return true;
  if (!id.exe || w.exe !== id.exe) return false;
  return !(wa && wa !== id.aumid && w.app && w.app.exe && w.app.exe !== id.exe);
}
// AUMID → app del menú Inicio (nombre, acceso directo y su .exe), para nombrar las ventanas sueltas
const lnkIdCache = new Map();
function startAppsById() {
  const m = new Map();
  for (const a of scanStartMenu()) {
    let id = null, exe = null;
    if (isAumid(a.path)) id = a.path.slice('shell:AppsFolder\\'.length);
    else if (/\.lnk$/i.test(a.path)) {
      if (!lnkIdCache.has(a.path)) lnkIdCache.set(a.path, identOf(a.path));
      const it = lnkIdCache.get(a.path); id = it.aumid; exe = it.exe;
    }
    if (id && !m.has(id.toLowerCase())) m.set(id.toLowerCase(), { name: a.name, path: a.path, exe });
  }
  return m;
}

// Ventanas abiertas (para el puntito y las apps abiertas no ancladas)
const HIDDEN_PROCS = new Set(['applicationframehost', 'textinputhost', 'shellexperiencehost', 'searchhost', 'startmenuexperiencehost', 'lockapp', 'nvidia share', 'systemsettings']);
let winCache = { at: 0, list: [] };
async function openWindows() {
  if (Date.now() - winCache.at < 1500) return winCache.list;
  const r = await callHelper('windows', '', 5000);
  if (r.ok && Array.isArray(r.list)) {
    const seen = new Map();
    let byId = null;
    for (const w of r.list) {
      if (!w || w.pid === process.pid || HIDDEN_PROCS.has(String(w.name).toLowerCase())) continue;
      if (isOwnPid(w.pid)) continue;
      const exe = w.path ? path.basename(w.path).toLowerCase() : (w.name + '.exe').toLowerCase();
      let a = null;
      if (w.aumid) { byId = byId || startAppsById(); a = byId.get(w.aumid.toLowerCase()) || null; }
      // Ventana con AUMID propio del mismo programa (perfiles de Chrome/Edge): se agrupa con su .exe.
      // Las apps instaladas desde el navegador (otro acceso directo, otro .exe) siguen aparte.
      const merge = !!(w.wid && w.path && (!a || !a.exe || a.exe === exe));
      const key = (merge ? w.path : (w.aumid || w.path || w.name)).toLowerCase();
      const one = { pid: w.pid, hwnd: Number(w.hwnd) || 0, title: w.title };
      // la primera que llega es la más reciente (orden de Alt+Tab): es la que se trae al frente
      if (!seen.has(key)) {
        const e = { ...one, name: w.name, path: w.path, aumid: merge ? null : w.aumid || null, exe, wins: [] };
        if (a && !merge) e.app = a;
        seen.set(key, e);
      }
      seen.get(key).wins.push(one);   // todas las ventanas de la app (para elegir una desde el dock)
    }
    winCache = { at: Date.now(), list: [...seen.values()] };
  }
  return winCache.list;
}
function isOwnPid(pid) {
  try { return app.getAppMetrics().some((m) => m.pid === pid); } catch { return false; }
}

function topProcesses() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve([]);
      const agg = new Map();
      for (const line of out.split(/\r?\n/)) {
        const cols = line.match(/"([^"]*)"/g);
        if (!cols || cols.length < 5) continue;
        const name = cols[0].slice(1, -1);
        const kb = parseInt(cols[4].replace(/[^\d]/g, ''), 10) || 0;
        agg.set(name, (agg.get(name) || 0) + kb);
      }
      resolve([...agg.entries()].map(([name, kb]) => ({ name: name.replace(/\.exe$/i, ''), mb: Math.round(kb / 1024) }))
        .sort((a, b) => b.mb - a.mb).slice(0, 6));
    });
  });
}

// ───────────────────────── Ayudante PowerShell ─────────────────────────
let helper = null, seq = 0;
const pending = new Map();
function helperPath() {
  return path.join(__dirname, 'helper.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
}
// Guardián: proceso aparte (fuera del "job" de Electron, que mata a los hijos junto con Faro).
// Espera a que Faro termine y, si fue de golpe y la barra de tareas seguía oculta, la devuelve.
function startGuardian() {
  try {
    const dir = path.dirname(helperPath());
    const g = spawn('wscript.exe', ['//B', '//Nologo', path.join(dir, 'guard.js'), String(process.pid), cfgFile(), path.join(dir, 'guard.ps1')],
      { windowsHide: true, detached: true, stdio: 'ignore' });
    g.on('error', (err) => console.warn('guardian', err.message));
    g.unref();
  } catch (err) { console.warn('guardian', err.message); }
}
function startHelper() {
  helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helperPath()], { windowsHide: true });
  let buf = '';
  helper.stdout.setEncoding('utf8');
  helper.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        const cb = pending.get(msg.id);
        if (cb) { pending.delete(msg.id); cb(msg); }
      } catch {}
    }
  });
  helper.stderr.on('data', () => {});
  helper.on('exit', () => {
    helper = null;
    for (const cb of pending.values()) cb({ ok: false });
    pending.clear();
    if (!quitting) setTimeout(startHelper, 2000);
  });
}
function callHelper(cmd, arg = '', timeout = 6000) {
  return new Promise((resolve) => {
    if (!helper) return resolve({ ok: false });
    const id = ++seq;
    const t = setTimeout(() => { pending.delete(id); resolve({ ok: false, timeout: true }); }, timeout);
    pending.set(id, (m) => { clearTimeout(t); resolve(m); });
    helper.stdin.write(JSON.stringify({ id, cmd, arg: String(arg) }) + '\n');
  });
}

// ───────────────────────── Barra de tareas de Windows ─────────────────────────
async function applyTaskbar() {
  if (config.hideTaskbar) {
    if (config.taskbarOriginalState == null) {
      const r = await callHelper('taskbar-get');
      config.taskbarOriginalState = typeof r.state === 'number' ? r.state : 2;
      saveConfig();
    }
    await callHelper('taskbar-hide', config.taskbarOriginalState);
  } else if (config.taskbarOriginalState != null) {
    await callHelper('taskbar-show', config.taskbarOriginalState);
    config.taskbarOriginalState = null;
    saveConfig();
  }
  setTimeout(positionDock, 400);
  setTimeout(positionDock, 1500);
}

// Ocultar el dock cuando un juego o vídeo está a pantalla completa
let lastFull = false;
async function pollFullscreen() {
  if (quitting) return;
  const r = await callHelper('fullscreen', process.pid, 3000);
  const full = !!r.full;
  if (full !== lastFull) {
    lastFull = full;
    if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('dock:fullscreen', full);
  }
  setTimeout(pollFullscreen, 1500);
}

// ───────────────────────── Miniaturas de ventanas (selector de ventanas del dock) ─────────────────────────
// Las ventanas tapadas por otras no se pintan (Chrome las deja en negro), así que se guarda la última
// imagen de cada ventana mientras está en primer plano, y el selector enseña esa.
const thumbCache = new Map();          // hwnd → { url, at }
let fgSnap = { hwnd: 0, at: 0 };
async function snapForeground() {
  if (quitting) return;
  if (!lastFull) {
    // la misma ventana se vuelve a capturar como mucho cada 6 s
    const skip = Date.now() - fgSnap.at < 6000 ? fgSnap.hwnd : 0;
    const r = await callHelper('thumb-fg', String(skip), 3000);
    const hw = Number(r && r.hwnd) || 0;
    if (r && r.ok && hw && r.url) {
      thumbCache.set(String(hw), { url: r.url, at: Date.now() });
      fgSnap = { hwnd: hw, at: Date.now() };
    }
    if (thumbCache.size > 40) {
      const alive = new Set(winCache.list.flatMap((w) => (w.wins || []).map((x) => String(x.hwnd))));
      for (const k of thumbCache.keys()) if (!alive.has(k)) thumbCache.delete(k);
    }
  }
  setTimeout(snapForeground, 2000);
}
// Para cada ventana: la imagen guardada; si no hay ninguna, se captura ahora (la de primer plano siempre fresca)
async function windowThumbs(hwnds) {
  const list = (Array.isArray(hwnds) ? hwnds : []).map((n) => Number(n) || 0).filter(Boolean).slice(0, 12);
  const out = {};
  const missing = [];
  for (const hw of list) {
    const c = thumbCache.get(String(hw));
    if (c && hw !== fgSnap.hwnd) out[hw] = c.url; else missing.push(hw);
  }
  if (missing.length) {
    const r = await callHelper('thumbs', missing.join(','), 5000);
    for (const [k, url] of Object.entries((r.ok && r.map) || {})) {
      out[k] = url;
      if (!thumbCache.has(k)) thumbCache.set(k, { url, at: Date.now() });
    }
  }
  return out;
}

// ───────────────────────── Fondo de pantalla (para el efecto cristal) ─────────────────────────
function wallpaperFile() {
  const t = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
  if (fs.existsSync(t)) return t;
  const c = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'CachedFiles');
  try {
    const f = fs.readdirSync(c).find((n) => /\.(jpe?g|png|bmp)$/i.test(n));
    if (f) return path.join(c, f);
  } catch {}
  return null;
}
let wpCache = { mtime: 0, url: null };
function wallpaper() {
  const f = wallpaperFile();
  if (!f) return { url: null, mtime: 0 };
  const st = fs.statSync(f);
  if (st.mtimeMs !== wpCache.mtime) {
    const buf = fs.readFileSync(f);
    const type = buf[0] === 0x89 ? 'image/png' : buf[0] === 0x42 ? 'image/bmp' : 'image/jpeg';
    wpCache = { mtime: st.mtimeMs, url: `data:${type};base64,${buf.toString('base64')}` };
  }
  return wpCache;
}

// ───────────────────────── Sistema ─────────────────────────
let lastCpu = os.cpus();
function cpuPercent() {
  const now = os.cpus();
  let idle = 0, total = 0;
  now.forEach((c, i) => {
    const prev = lastCpu[i] ? lastCpu[i].times : { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
    const t = c.times;
    const dt = (t.user - prev.user) + (t.nice - prev.nice) + (t.sys - prev.sys) + (t.idle - prev.idle) + (t.irq - prev.irq);
    total += dt; idle += t.idle - prev.idle;
  });
  lastCpu = now;
  return total > 0 ? Math.max(0, Math.min(100, 100 * (1 - idle / total))) : 0;
}
async function diskC() {
  try {
    const s = await fs.promises.statfs('C:\\');
    return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch { return null; }
}

// ───────────────────────── Calendario (ICS) ─────────────────────────
let calCache = { at: 0, events: [], errors: [] };
async function calendarEvents(force) {
  if (!force && Date.now() - calCache.at < 10 * 60_000) return calCache;
  const ical = require('node-ical');
  const from = new Date(Date.now() - 31 * 864e5);
  const to = new Date(Date.now() + 62 * 864e5);
  const events = [], errors = [];
  for (const raw of config.icsUrls || []) {
    const url = raw.trim().replace(/^webcal:\/\//i, 'https://');
    if (!url) continue;
    try {
      const data = await ical.async.fromURL(url);
      const calName = (data.vcalendar && data.vcalendar['WR-CALNAME']) || new URL(url).hostname;
      for (const ev of Object.values(data)) {
        if (!ev || ev.type !== 'VEVENT') continue;
        let instances = [];
        try { instances = ical.expandRecurringEvent(ev, { from, to, expandOngoing: true }); } catch { continue; }
        for (const inst of instances) {
          const start = new Date(inst.start), end = inst.end ? new Date(inst.end) : start;
          const allDay = !!inst.isFullDay;
          let day = null;
          if (allDay) {
            day = new Intl.DateTimeFormat('en-CA', { timeZone: (inst.start && inst.start.tz) || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(start);
          }
          events.push({
            title: String((inst.summary && inst.summary.val) || inst.summary || '(sin título)'),
            start: start.getTime(), end: end.getTime(), allDay, day,
            location: ev.location ? String(ev.location.val || ev.location) : '', cal: String(calName.val || calName),
          });
        }
      }
    } catch (e) { errors.push(`${url.slice(0, 60)}…: ${e.message}`); }
  }
  events.sort((a, b) => a.start - b.start);
  calCache = { at: Date.now(), events, errors };
  return calCache;
}

// ───────────────────────── Ventanas ─────────────────────────
function dockBounds() {
  const d = screen.getPrimaryDisplay();
  const area = config.hideTaskbar ? d.bounds : d.workArea;
  const h = Math.min(WIN_HEIGHT, area.height);
  const y = config.position === 'top' ? area.y : area.y + area.height - h;
  return { x: area.x, y, width: area.width, height: h };
}
function screenInfo() {
  const d = screen.getPrimaryDisplay();
  const b = dockBounds();
  return { sw: d.bounds.width, sh: d.bounds.height, wx: b.x - d.bounds.x, wy: b.y - d.bounds.y };
}
// El dock tiene que estar siempre: si su ventana se cerró o su proceso murió (p. ej. al suspender el
// portátil), se vuelve a crear. Se mira cada 5 s y al despertar / desbloquear.
function ensureDock(why) {
  if (quitting || !app.isReady()) return;
  if (dockWin && !dockWin.isDestroyed()) {
    const wc = dockWin.webContents;
    if (!wc.isCrashed() && wc.getOSProcessId()) {
      if (!dockWin.isVisible()) dockWin.showInactive();
      return;
    }
    console.warn('dock: se vuelve a crear (' + why + ')');
    dockWin.destroy();
  } else console.warn('dock: se vuelve a crear (' + why + ')');
  dockWin = null;
  createDock();
}

function positionDock() {
  if (!dockWin || dockWin.isDestroyed()) return;
  dockWin.setBounds(dockBounds());
  dockWin.webContents.send('dock:screen', screenInfo());
}

// Borde que hace aparecer el dock oculto. Se vigila el puntero desde aquí (además de los
// movimientos que recibe la ventana, que a veces no llegan): basta con llevar el ratón al
// fondo de la pantalla, aunque esté pegado del todo o incluso más abajo que el dock.
const EDGE_PX = 10;
let edgeIn = false, edgeSent = 0;
function watchEdge() {
  setInterval(() => {
    if (!config.autoHide || !dockWin || dockWin.isDestroyed()) { edgeIn = false; return; }
    const p = screen.getCursorScreenPoint();
    const b = dockBounds();
    const inX = p.x >= b.x && p.x < b.x + b.width;
    const inY = config.position === 'top' ? p.y < b.y + EDGE_PX : p.y >= b.y + b.height - EDGE_PX;
    const now = inX && inY;
    // al entrar en la zona y, mientras siga ahí, cada medio segundo (por si se perdió el aviso)
    if (now && (!edgeIn || Date.now() - edgeSent > 500)) { dockWin.webContents.send('dock:edge'); edgeSent = Date.now(); }
    edgeIn = now;
  }, 40);
}

function createDock() {
  dockWin = new BrowserWindow({
    ...dockBounds(),
    frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false, backgroundColor: '#00000000', thickFrame: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  dockWin.setAlwaysOnTop(true, 'pop-up-menu');
  dockWin.setIgnoreMouseEvents(true, { forward: true });
  dockWin.loadFile(path.join(__dirname, 'src', 'index.html'));
  dockWin.once('ready-to-show', () => dockWin.showInactive());
  // si el proceso del dock se cae, se recarga solo (Faro sigue abierto)
  dockWin.webContents.on('render-process-gone', (_e, d) => {
    console.warn('dock caído:', d.reason);
    setTimeout(() => ensureDock('proceso caído'), 1000);
  });
  dockWin.webContents.on('console-message', (e) => {
    const { level, message, lineNumber, sourceId } = e;
    if (level !== 'info' && level !== 0 && level !== 1) console.log(`[dock:${level}] ${message} (${path.basename(String(sourceId || ''))}:${lineNumber})`);
  });
  // Depuración: FARO_SHOT=ruta.png guarda una captura de la ventana del dock
  if (process.env.FARO_SHOT) {
    setTimeout(async () => {
      // FARO_EVAL: lista de scripts separados por ";;" → una captura por script (_0, _1, …)
      const steps = (process.env.FARO_EVAL || '').split(';;').filter(Boolean);
      if (!steps.length) steps.push('');
      for (let i = 0; i < steps.length; i++) {
        if (steps[i]) { try { await dockWin.webContents.executeJavaScript(steps[i]); } catch (e) { console.log('eval error', e.message); } }
        await new Promise((r) => setTimeout(r, 1800));
        const img = await dockWin.webContents.capturePage();
        const out = steps.length > 1 ? process.env.FARO_SHOT.replace(/\.png$/i, `_${i}.png`) : process.env.FARO_SHOT;
        fs.writeFileSync(out, img.toPNG());
        console.log('captura guardada', out);
        if (settingsWin && !settingsWin.isDestroyed()) {
          const si = await settingsWin.webContents.capturePage();
          fs.writeFileSync(out.replace(/\.png$/i, '_ajustes.png'), si.toPNG());
        }
      }
      if (process.env.FARO_EXIT) app.quit();
    }, Number(process.env.FARO_SHOT_DELAY || 7000));
  }
  dockWin.on('blur', () => dockWin.webContents.send('dock:blur'));
  const thisWin = dockWin;
  dockWin.on('closed', () => { if (dockWin === thisWin) dockWin = null; });
}

function openSettings(section) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show(); settingsWin.focus();
    if (section) settingsWin.webContents.send('settings:section', section);
    return;
  }
  settingsWin = new BrowserWindow({
    width: 900, height: 740, minWidth: 760, minHeight: 540, title: 'Ajustes de Faro', backgroundColor: '#101014',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(__dirname, 'src', 'settings.html'), { hash: section || '' });
  settingsWin.on('closed', () => { settingsWin = null; });
}

function broadcastConfig() {
  for (const w of [dockWin, settingsWin]) if (w && !w.isDestroyed()) w.webContents.send('config:changed', config);
}

function setAutostart() {
  // con «siempre activo» arranca la tarea programada (que mira config.autostart): sin entrada en Run, o se abriría dos veces
  const opts = { openAtLogin: !MANAGED && !!config.autostart };
  if (!app.isPackaged) Object.assign(opts, { path: process.execPath, args: [app.getAppPath()] });
  try { app.setLoginItemSettings(opts); } catch {}
}

async function setConfig(patch) {
  const before = { ...config };
  config = { ...config, ...patch };
  saveConfig();
  if ('hideTaskbar' in patch && patch.hideTaskbar !== before.hideTaskbar) await applyTaskbar();
  if ('position' in patch && patch.position !== before.position) positionDock();
  if ('icsUrls' in patch) calCache.at = 0;
  if ('autostart' in patch) setAutostart();
  broadcastConfig();
  return config;
}

// ───────────────────────── IPC ─────────────────────────
const ALLOWED_HOSTS = new Set(['api.open-meteo.com', 'geocoding-api.open-meteo.com', 'api.coingecko.com']);

function buildMenu(items, done) {
  return Menu.buildFromTemplate(items.map((it) => {
    if (it.type === 'separator') return { type: 'separator' };
    const item = { label: it.label, enabled: it.enabled !== false };
    if (it.submenu) item.submenu = buildMenu(it.submenu, done);
    else item.click = () => done(it.id);
    if (it.checked != null) { item.type = it.radio ? 'radio' : 'checkbox'; item.checked = !!it.checked; }
    return item;
  }));
}

function registerIpc() {
  ipcMain.handle('config:get', () => config);
  ipcMain.on('dock:preview', (_e, patch) => { if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('dock:preview', patch); });
  ipcMain.handle('apps:mine', () => (native.topUsedAppsSync ? native.topUsedAppsSync(scanStartMenu(), 16) : []));
  ipcMain.handle('img:pick', async () => {
    const r = await dialog.showOpenDialog(settingsWin && !settingsWin.isDestroyed() ? settingsWin : dockWin, {
      title: 'Elige una imagen', properties: ['openFile'], filters: [{ name: 'Imágenes', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('img:read', (_e, p, maxPx = 512) => {
    if (!p || !/\.(jpe?g|png|webp|bmp|gif)$/i.test(p) || !fs.existsSync(p)) return null;
    const { nativeImage } = require('electron');
    let im = nativeImage.createFromPath(p);
    if (im.isEmpty()) return null;
    const { width, height } = im.getSize();
    const k = Math.min(1, maxPx / Math.max(width, height));
    if (k < 1) im = im.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'best' });
    return im.toDataURL();
  });
  const nctx = { app, shell, callHelper, getConfig: () => config, setConfig, scanStartMenu, dockWin: () => dockWin, userData: () => app.getPath('userData') };
  native.register(ipcMain, nctx);
  aiUsage.register(ipcMain, nctx);
  ipcMain.handle('config:set', (_e, patch) => setConfig(patch));
  ipcMain.handle('screen:get', () => screenInfo());
  ipcMain.handle('wallpaper:get', () => wallpaper());

  ipcMain.on('dock:ignore', (_e, ignore) => {
    if (dockWin && !dockWin.isDestroyed()) dockWin.setIgnoreMouseEvents(!!ignore, { forward: true });
  });

  ipcMain.handle('apps:list', () => scanStartMenu());
  ipcMain.handle('apps:icon', (_e, p) => iconFor(p));
  ipcMain.handle('apps:exe', (_e, p) => exeOf(p));
  ipcMain.handle('apps:ident', (_e, p) => identOf(String(p || '')));
  ipcMain.handle('apps:windows', () => openWindows());
  ipcMain.handle('apps:reveal', (_e, p) => shell.showItemInFolder(p));
  ipcMain.handle('apps:activate', async (_e, p) => {
    const id = identOf(String(p || ''));
    // el Explorador siempre abre una ventana nueva (como el Finder con clic en el Dock)
    if (id.exe !== 'explorer.exe') {
      const win = (await openWindows()).find((w) => winMatches(id, w));
      if (win && (await focusWin(win))) return 'focused';
    }
    if (isAumid(p)) { spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref(); return 'launched'; }
    const err = await shell.openPath(p);
    return err ? 'error' : 'launched';
  });
  // Se trae al frente esa ventana en concreto (no «la principal» del proceso, que puede ser una oculta)
  const focusWin = async (w) => (w.hwnd ? (await callHelper('focus-hwnd', String(w.hwnd))).ok : false) || (await callHelper('focus-pid', w.pid)).ok;
  ipcMain.handle('apps:focusWin', async (_e, hwnd, pid) => focusWin({ hwnd: Number(hwnd) || 0, pid: Number(pid) || 0 }));
  ipcMain.handle('apps:closeWin', async (_e, hwnd, pid) => {
    winCache.at = 0;
    if (Number(hwnd)) return (await callHelper('close-hwnd', String(Number(hwnd)))).ok;
    return (await callHelper('close-pid', pid)).ok;
  });
  // Miniaturas de ventanas concretas (hwnd → data: URL), como las vistas previas de la barra de Windows.
  ipcMain.handle('apps:thumbs', (_e, hwnds) => windowThumbs(hwnds));
  ipcMain.handle('apps:focusPid',async (_e, pid) => (await callHelper('focus-pid', pid)).ok);
  ipcMain.handle('apps:closePid', async (_e, pid) => { winCache.at = 0; return (await callHelper('close-pid', pid)).ok; });
  ipcMain.handle('apps:launch', async (_e, p) => {
    if (isAumid(p)) { spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref(); return true; }
    return !(await shell.openPath(p));
  });
  ipcMain.handle('apps:pick', async () => {
    const r = await dialog.showOpenDialog(settingsWin || dockWin, {
      title: 'Elige una aplicación', properties: ['openFile'],
      filters: [{ name: 'Aplicaciones', extensions: ['exe', 'lnk', 'url', 'bat', 'cmd'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0];
    return { name: path.basename(p).replace(/\.(exe|lnk|url|bat|cmd)$/i, ''), path: p };
  });

  ipcMain.handle('menu:popup', (e, items) => new Promise((resolve) => {
    let chosen = null;
    const menu = buildMenu(items, (id) => { chosen = id; });
    menu.popup({ window: BrowserWindow.fromWebContents(e.sender), callback: () => setTimeout(() => resolve(chosen), 30) });
  }));

  ipcMain.handle('sys:stats', async () => {
    const total = os.totalmem(), free = os.freemem();
    return { cpu: cpuPercent(), mem: { total, used: total - free }, disk: await diskC(), uptime: os.uptime(), cpuName: (os.cpus()[0] || {}).model, cores: os.cpus().length };
  });
  ipcMain.handle('sys:top', () => topProcesses());

  ipcMain.handle('net:json', async (_e, url) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new Error('host no permitido');
    const r = await fetch(url, { headers: { 'User-Agent': 'FaroDock/1.0' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });

  ipcMain.handle('cal:events', (_e, force) => calendarEvents(force));

  ipcMain.handle('media:get', (_e, withThumb) => callHelper('media', withThumb ? 'thumb' : '', 5000));
  ipcMain.handle('media:key', (_e, k) => {
    const keys = { play: 0xb3, next: 0xb0, prev: 0xb1, volup: 0xaf, voldown: 0xae, mute: 0xad, start: 0x5b };
    return keys[k] ? callHelper('key', keys[k]) : { ok: false };
  });

  ipcMain.handle('app:settings', (_e, section) => openSettings(section));
  ipcMain.handle('app:quit', () => quitByUser());
  ipcMain.handle('app:reload', () => { appCache = null; iconCache.clear(); dockWin && dockWin.reload(); });
  ipcMain.handle('app:trash', () => shell.openExternal('shell:RecycleBinFolder').catch(() => spawn('explorer.exe', ['shell:RecycleBinFolder'])));
  ipcMain.handle('app:open', (_e, target) => {
    if (target === 'taskmgr') return spawn('taskmgr.exe', [], { detached: true, stdio: 'ignore' }).unref();
    if (target === 'downloads') return shell.openPath(path.join(os.homedir(), 'Downloads'));
    if (/^ms-settings:[a-z-]*$/.test(target) || target === 'ms-availablenetworks:') return shell.openExternal(target);
  });
}

// ───────────────────────── Arranque ─────────────────────────
// «Faro.exe --quit» cierra el Faro abierto como si pulsaras Salir (lo usa instalar.ps1 para actualizar)
if (!app.requestSingleInstanceLock() || process.argv.includes('--quit')) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (argv.includes('--quit')) return quitByUser();
    if (argv.includes('--background')) return;   // lo lanzó el vigilante y ya estaba abierto: nada que enseñar
    openSettings();
  });
  app.whenReady().then(async () => {
    loadConfig();
    saveConfig();
    try { fs.rmSync(stopFlag(), { force: true }); } catch {}
    if (MANAGED) setAutostart();
    registerIpc();
    startHelper();
    startGuardian();
    loadStoreApps(); setInterval(loadStoreApps, 10 * 60_000);
    createDock();
    watchEdge();
    if (config.hideTaskbar || config.taskbarOriginalState != null) setTimeout(applyTaskbar, 1500);
    setTimeout(pollFullscreen, 3000);
    setTimeout(snapForeground, 4000);
    setInterval(() => ensureDock('vigilancia'), 5000);
    const wake = (why) => setTimeout(() => { ensureDock(why); positionDock(); }, 2000);
    powerMonitor.on('resume', () => wake('al despertar'));
    powerMonitor.on('unlock-screen', () => wake('al desbloquear'));
    screen.on('display-metrics-changed', positionDock);
    screen.on('display-added', positionDock);
    screen.on('display-removed', positionDock);
  });

  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    if (config && config.taskbarOriginalState != null) {
      e.preventDefault();
      // Devolver la barra de tareas de Windows antes de salir
      callHelper('taskbar-show', config.taskbarOriginalState, 3000).finally(() => {
        config.taskbarOriginalState = null; saveConfig();
        if (helper) helper.kill();
        app.exit(0);
      });
    } else if (helper) helper.kill();
  });
  app.on('window-all-closed', () => {});
}
