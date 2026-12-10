// Faro — funciones nativas de Windows (audio, radios, idioma, tiempo de pantalla…)
// Los canales y la forma de sus respuestas están en preload.js (bloque «nativo»).
// El trabajo de bajo nivel lo hace helper.ps1 a través de ctx.callHelper(orden, arg, timeout).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const KEY_COMBOS = new Set(['win+n', 'win+a', 'win+d', 'win+space', 'win+b', 'win+tab']);
const RADIO_KINDS = new Set(['wifi', 'bluetooth', 'airplane', 'hotspot']);
const PEEK_MS = 20_000; // la barra de Windows asomada se vuelve a esconder sola
const STEP = 15_000; // tiempo de pantalla: una muestra cada 15 s
const IDLE_MAX = 120; // s sin tocar teclado/ratón → no cuenta
const KEEP_DAYS = 7;

let ctx = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const nn = (v) => (v === undefined ? null : v);

// Llama al ayudante y devuelve { ok, ...campos } sin el id interno
async function call(cmd, arg = '', timeout = 6000) {
  let r = null;
  try { r = await ctx.callHelper(cmd, arg, timeout); } catch {}
  const o = { ...(r || {}) };
  delete o.id;
  o.ok = !!o.ok;
  return o;
}

// Caché corta: varios widgets que preguntan a la vez comparten la misma respuesta
const memo = new Map();
function cached(key, ttl, fn) {
  const m = memo.get(key);
  if (m && Date.now() - m.at < ttl) return m.p;
  const p = fn();
  memo.set(key, { at: Date.now(), p });
  return p;
}
const forget = (...keys) => keys.forEach((k) => memo.delete(k));

// Para deslizadores: si llegan muchos valores seguidos solo se aplica el último
function coalesce(fn) {
  let busy = null, next = undefined;
  return (v) => {
    next = v;
    if (!busy) {
      busy = (async () => {
        let r;
        while (next !== undefined) { const x = next; next = undefined; r = await fn(x); }
        busy = null;
        return r;
      })();
    }
    return busy;
  };
}

// ───────────────────────── Audio ─────────────────────────
const audioShape = (r) => ({ ok: r.ok, volume: nn(r.volume), muted: !!r.muted, device: r.device || null, kind: r.kind || null, name: r.name || null });
const muteArg = (s) => (s === true ? '1' : s === false ? '0' : '');
const setVolume = coalesce((v) => call('audio-set', v).then(audioShape));

// ───────────────────────── Brillo ─────────────────────────
let noBrightUntil = 0; // sobremesa: no preguntamos a WMI cada vez
const setBrightness = coalesce((v) => call('brightness-set', v, 6000).then((r) => ({ ok: r.ok, value: nn(r.value), error: r.error })));

// ───────────────────────── Red (bytes/s) ─────────────────────────
let netPrev = null, netRate = { rx: 0, tx: 0 };
async function netSample() {
  const r = await call('net', '', 3000);
  return r.ok && typeof r.rx === 'number' ? { t: Date.now(), rx: r.rx, tx: r.tx } : null;
}
async function netSpeed() {
  let cur = await netSample();
  if (!cur) return { ok: false, rx: 0, tx: 0 };
  if (!netPrev || cur.t - netPrev.t > 60_000) { // sin muestra reciente: medimos dos seguidas
    netPrev = cur;
    await sleep(700);
    cur = await netSample();
    if (!cur) return { ok: false, rx: 0, tx: 0 };
  }
  const dt = (cur.t - netPrev.t) / 1000;
  if (dt >= 0.3) {
    netRate = { rx: Math.max(0, (cur.rx - netPrev.rx) / dt), tx: Math.max(0, (cur.tx - netPrev.tx) / dt) };
    netPrev = cur;
  }
  return { ok: true, rx: Math.round(netRate.rx), tx: Math.round(netRate.tx) };
}

// ───────────────────────── Barra de Windows (asomar la bandeja) ─────────────────────────
let peekTimer = null;
async function peek(on) {
  if (on == null) on = !peekTimer;
  clearTimeout(peekTimer); peekTimer = null;
  const r = await call('taskbar-peek', on ? '1' : '0', 3000);
  if (on && r.ok && r.peeking) {
    peekTimer = setTimeout(() => { peekTimer = null; call('taskbar-peek', '0', 3000); }, PEEK_MS);
  }
  return { ok: r.ok, peeking: !!r.peeking };
}

// ───────────────────────── Tiempo de pantalla ─────────────────────────
const st = { file: null, data: { v: 1, days: {} }, locked: false, dirty: false, busy: false, ticks: 0, timer: null };
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function stLoad() {
  try {
    const j = JSON.parse(fs.readFileSync(st.file, 'utf8'));
    if (j && j.days && typeof j.days === 'object') st.data = j;
  } catch {}
}
function stPrune() {
  const cut = new Date(); cut.setDate(cut.getDate() - (KEEP_DAYS - 1));
  const min = dayKey(cut);
  for (const k of Object.keys(st.data.days)) if (k < min) delete st.data.days[k];
}
function stSave() {
  if (!st.dirty || !st.file) return;
  stPrune();
  try {
    fs.mkdirSync(path.dirname(st.file), { recursive: true });
    const tmp = st.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(st.data));
    fs.renameSync(tmp, st.file);
    st.dirty = false;
  } catch {}
}
function stDay(k) {
  let d = st.data.days[k];
  if (!d || !Array.isArray(d.hours) || d.hours.length !== 24 || typeof d.apps !== 'object') {
    d = st.data.days[k] = { total: 0, hours: Array(24).fill(0), apps: {} };
  }
  return d;
}
function isOwnPid(pid) {
  try { return ctx.app.getAppMetrics().some((m) => m.pid === pid); } catch { return false; }
}
async function stTick(powerMonitor) {
  if (st.busy) return;
  st.busy = true;
  try {
    if (st.locked) return;
    let idle = 0;
    try { idle = powerMonitor.getSystemIdleTime(); } catch {}
    if (idle >= IDLE_MAX) return;
    try { if (powerMonitor.getSystemIdleState(IDLE_MAX) === 'locked') return; } catch {}
    const fg = await call('fg', '', 3000);
    if (fg.ok && /\\LockApp\.exe$/i.test(fg.path || '')) return; // pantalla de bloqueo
    const now = new Date();
    const d = stDay(dayKey(now));
    d.total += STEP;
    d.hours[now.getHours()] += STEP;
    if (fg.ok && (fg.path || fg.name)) {
      const own = isOwnPid(fg.pid);
      const p = own ? process.execPath : fg.path;
      const key = (p || fg.name).toLowerCase();
      const name = own ? 'Faro' : (fg.name || path.basename(p || '', '.exe'));
      const a = d.apps[key] || (d.apps[key] = { name, path: p || null, ms: 0 });
      a.ms += STEP;
      if (name) a.name = name;
    }
    st.dirty = true;
  } finally {
    st.busy = false;
    if (++st.ticks % 4 === 0) stSave(); // al disco cada minuto
  }
}
function stSnapshot() {
  const now = new Date();
  const d = st.data.days[dayKey(now)] || { total: 0, hours: Array(24).fill(0), apps: {} };
  const apps = Object.values(d.apps)
    .sort((a, b) => b.ms - a.ms).slice(0, 8)
    .map((a) => ({ name: a.name, ms: a.ms, path: a.path }));
  const days = [];
  for (let i = KEEP_DAYS - 1; i >= 0; i--) {
    const x = new Date(now); x.setDate(now.getDate() - i);
    const k = dayKey(x);
    days.push({ day: k, ms: (st.data.days[k] && st.data.days[k].total) || 0 });
  }
  return { ok: true, today: d.total, hours: d.hours.slice(), apps, days };
}
function startScreenTime() {
  const { powerMonitor } = require('electron');
  st.file = path.join(ctx.userData(), 'screentime.json');
  stLoad();
  try {
    powerMonitor.on('lock-screen', () => { st.locked = true; });
    powerMonitor.on('unlock-screen', () => { st.locked = false; });
    powerMonitor.on('suspend', () => { st.locked = true; stSave(); });
    powerMonitor.on('resume', () => { st.locked = false; });
  } catch {}
  st.timer = setInterval(() => { stTick(powerMonitor).catch(() => {}); }, STEP);
  ctx.app.on('before-quit', stSave);
}

// ───────────────────────── Registro de canales ─────────────────────────
function register(ipcMain, c) {
  ctx = c;

  ipcMain.handle('audio:get', () => cached('audio', 250, () => call('audio-get').then(audioShape)));
  ipcMain.handle('audio:set', async (_e, vol) => {
    const v = Number(vol);
    if (!Number.isFinite(v)) return { ok: false, error: 'volumen no válido' };
    forget('audio');
    return setVolume(Math.round(clamp(v, 0, 100)));
  });
  ipcMain.handle('audio:mute', (_e, state) => { forget('audio'); return call('audio-mute', muteArg(state)).then(audioShape); });
  ipcMain.handle('mic:get', () => cached('mic', 250, () => call('mic-get').then(audioShape)));
  ipcMain.handle('mic:mute', (_e, state) => { forget('mic'); return call('mic-mute', muteArg(state)).then(audioShape); });

  const radios = () => cached('radios', 1500, () => call('radios-get', '', 8000).then((r) => ({
    ok: r.ok, wifi: nn(r.wifi), bluetooth: nn(r.bluetooth), airplane: nn(r.airplane), hotspot: nn(r.hotspot),
  })));
  ipcMain.handle('radios:get', radios);
  ipcMain.handle('radios:set', async (_e, kind, on) => {
    kind = String(kind || '').toLowerCase();
    if (!RADIO_KINDS.has(kind)) return { ok: false, error: 'tipo desconocido' };
    if (typeof on !== 'boolean') { const cur = await radios(); on = !cur[kind]; } // sin valor: alternar
    forget('radios');
    const r = await call('radios-set', `${kind}:${on ? 1 : 0}`, kind === 'hotspot' ? 20_000 : 15_000);
    forget('radios');
    const out = { ok: r.ok };
    if (r.error) out.error = r.error;
    if (r.approx) out.approx = true; // modo avión aproximado (radios una a una)
    return out;
  });

  ipcMain.handle('brightness:get', async () => {
    if (Date.now() < noBrightUntil) return { ok: false };
    const r = await cached('bright', 1000, () => call('brightness-get', '', 6000));
    if (!r.ok && r.error) noBrightUntil = Date.now() + 60_000;
    return { ok: r.ok, value: nn(r.value) };
  });
  ipcMain.handle('brightness:set', (_e, v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return { ok: false, error: 'valor no válido' };
    forget('bright');
    return setBrightness(Math.round(clamp(n, 0, 100)));
  });

  const lang = () => cached('lang', 400, () => call('lang-get').then((r) => ({
    ok: r.ok, code: r.code || null, name: r.name || null, code3: r.code3 || null, tag: r.tag || null, layout: r.layout || null,
  })));
  ipcMain.handle('lang:get', lang);
  ipcMain.handle('lang:next', async () => {
    await call('keys', 'win+space');
    await sleep(350);
    forget('lang');
    return lang();
  });

  const theme = () => cached('theme', 1000, () => call('theme-get').then((r) => ({ ok: r.ok, light: !!r.light, system: !!r.system })));
  ipcMain.handle('theme:get', theme);
  ipcMain.handle('theme:set', async (_e, light) => {
    if (typeof light !== 'boolean') light = !(await theme()).light; // sin valor: alternar
    forget('theme');
    const r = await call('theme-set', light ? '1' : '0');
    return { ok: r.ok, light: !!r.light, system: !!r.system };
  });

  const dnd = () => cached('dnd', 1000, () => call('dnd-get').then((r) => ({ ok: r.ok, on: !!r.on, active: !!r.active })));
  ipcMain.handle('dnd:get', dnd);
  ipcMain.handle('dnd:set', async (_e, on) => {
    if (typeof on !== 'boolean') on = !(await dnd()).on;
    forget('dnd');
    const r = await call('dnd-set', on ? '1' : '0');
    if (r.ok) return { ok: true, on: !!r.on, active: !!r.active };
    // No se pudo: abrimos los ajustes de notificaciones para que lo haga el usuario
    try { await ctx.shell.openExternal('ms-settings:notifications'); } catch {}
    return { ok: false, opened: true };
  });

  ipcMain.handle('sys:keys', (_e, combo) => {
    const k = String(combo || '').toLowerCase().replace(/\s+/g, '');
    if (!KEY_COMBOS.has(k)) return { ok: false, error: 'combinación no permitida' };
    return call('keys', k);
  });

  ipcMain.handle('taskbar:peek', (_e, on) => peek(on == null ? null : !!on));
  ipcMain.handle('net:speed', () => cached('net', 250, netSpeed));
  ipcMain.handle('sys:temp', () => cached('temp', 10_000, () => call('temp', '', 8000).then((r) => ({
    ok: r.ok, celsius: typeof r.celsius === 'number' ? r.celsius : null,
  }))));
  ipcMain.handle('screentime:get', () => stSnapshot());

  // ── Wi-Fi: redes cercanas, conectar (con contraseña si hace falta), desconectar ──
  const wifiShape = (r) => ({
    ok: r.ok, denied: !!r.denied, noAdapter: !!r.noAdapter, state: r.state | 0,
    networks: (Array.isArray(r.networks) ? r.networks : []).map((n) => ({
      ssid: String(n.ssid || ''), signal: clamp(Number(n.signal) || 0, 0, 100), secure: !!n.secure,
      known: !!n.known, connected: !!n.connected, enterprise: [3, 6, 8, 11].includes(n.auth | 0),
    })).filter((n) => n.ssid),
  });
  const wifiList = () => call('wifi-list', '', 8000).then(wifiShape);
  let lastScan = 0;
  ipcMain.handle('wifi:list', async (_e, scan) => {
    // Buscar redes nuevas como mucho cada 8 s (Windows tarda ~2-4 s en terminar el barrido)
    if (scan && Date.now() - lastScan > 8000) {
      lastScan = Date.now();
      forget('wifi');
      await call('wifi-scan', '', 5000);
      await sleep(2500);
    }
    return cached('wifi', 1500, wifiList);
  });
  let wifiBusy = false;
  ipcMain.handle('wifi:connect', async (_e, ssid, password) => {
    ssid = String(ssid || '');
    password = password == null ? '' : String(password);
    if (!ssid || ssid.length > 32 || password.length > 63) return { ok: false, error: 'Datos no válidos' };
    if (password && password.length < 8) return { ok: false, badPassword: true, error: 'La contraseña tiene al menos 8 caracteres' };
    if (wifiBusy) return { ok: false, error: 'Ya hay una conexión en marcha' };
    wifiBusy = true;
    try {
      forget('wifi');
      const r = await call('wifi-connect', JSON.stringify({ ssid, password }), 12_000);
      if (r.needPassword) return { ok: false, needPassword: true };
      if (r.unsupported) return { ok: false, unsupported: true };
      if (!r.ok) return { ok: false, error: r.error === 'notfound' ? 'La red ya no está a la vista' : 'Windows no ha aceptado la conexión' };
      // Windows conecta en segundo plano: se espera a ver la red conectada (o la tarjeta otra vez libre)
      const t0 = Date.now();
      let connected = false;
      while (Date.now() - t0 < 20_000) {
        await sleep(900);
        const l = await wifiList();
        if (l.networks.some((n) => n.ssid === ssid && n.connected)) { connected = true; break; }
        if (Date.now() - t0 > 4000 && l.state === 4) break; // 4 = desconectada: el intento ha terminado sin éxito
      }
      forget('wifi', 'radios');
      if (connected) return { ok: true };
      if (r.created) await call('wifi-forget', ssid, 5000); // no dejar guardada una contraseña que no vale
      return { ok: false, badPassword: !!password, error: password ? 'No se ha podido conectar. Revisa la contraseña.' : 'No se ha podido conectar a la red' };
    } finally { wifiBusy = false; }
  });
  ipcMain.handle('wifi:disconnect', async () => { forget('wifi'); const r = await call('wifi-disconnect', '', 6000); forget('wifi'); return { ok: r.ok }; });

  // ── Bluetooth: dispositivos emparejados y conectar/desconectar los de audio ──
  const btList = () => call('bt-list', '', 8000).then((r) => ({
    ok: r.ok,
    devices: (Array.isArray(r.devices) ? r.devices : []).map((d) => ({
      name: String(d.name || ''), id: String(d.container || ''), connected: !!d.connected, audio: !!d.audio, cod: d.cod | 0, le: !!d.le,
    })).filter((d) => d.name),
  }));
  ipcMain.handle('bt:list', () => cached('bt', 1500, btList));
  ipcMain.handle('bt:connect', async (_e, id, on) => {
    id = String(id || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, error: 'Dispositivo no válido' };
    on = !!on;
    forget('bt');
    const r = await call('bt-connect', `${id}:${on ? 1 : 0}`, 10_000);
    if (!r.ok) return { ok: false, error: r.n === -1 ? 'Este dispositivo no se puede conectar desde aquí' : 'Windows no ha podido hablar con el dispositivo' };
    const t0 = Date.now();
    while (Date.now() - t0 < 12_000) {
      await sleep(800);
      const l = await btList();
      const d = l.devices.find((x) => x.id.toLowerCase() === id.toLowerCase());
      if (d && d.connected === on) { forget('bt'); return { ok: true }; }
    }
    forget('bt');
    return { ok: false, error: on ? 'No se ha podido conectar. ¿Está encendido y cerca?' : 'No se ha podido desconectar' };
  });

  try { startScreenTime(); } catch (e) { console.warn('screentime', e.message); }

  // Apps de la Tienda: se refresca la lista (y su copia en disco) cuando el ayudante ya está en marcha
  setTimeout(() => { refreshStore().catch(() => {}); }, 5000);
  setInterval(() => { refreshStore().catch(() => {}); }, STORE_TTL);
}

// ───────────────────────── Apps que más usas (UserAssist) ─────────────────────────
const UA_KEYS = ['{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}', '{F4E57C4B-2036-45F0-A9AB-443BCFE33D9F}'];
// Herramientas del sistema y ruido que no queremos en el dock
const EXCLUDE_EXE = /^(explorer|cmd|powershell|powershell_ise|pwsh|conhost|openconsole|mmc|control|regedit|regedt32|taskmgr|msiexec|rundll32|dllhost|wscript|cscript|msconfig|perfmon|resmon|eventvwr|cleanmgr|dfrgui|dxdiag|msinfo32|odbcad32|recoverydrive|electron|faro|unins\d*|setup|installer|uninstall|update|updater|werfault|consent)\.exe$/i;
const EXCLUDE_NAME = /^(run|ejecutar|command prompt|s[íi]mbolo del sistema|(windows )?powershell( ise)?( \d+)?( \(x86\))?|panel de control|control panel|administrador de tareas|task manager|editor del registro|registry editor|herramientas de windows|windows tools|herramientas administrativas|administrative tools|explorador de archivos|file explorer|explorador de windows|windows explorer|faro|electron)$|\b(setup|install(er)?|uninstall|desinstal\w*|updater?)\b/i;
const LAUNCHERS = /^(explorer|cmd|powershell|pwsh|rundll32|wscript|cscript|msiexec|chrome_proxy)\.exe$/i;

function knownFolders() {
  const env = process.env;
  const win = env.SystemRoot || env.windir || 'C:\\Windows';
  const home = os.homedir();
  const appdata = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const pd = env.ProgramData || 'C:\\ProgramData';
  const pf = env.ProgramW6432 || env.ProgramFiles || 'C:\\Program Files';
  const f = {
    '{6D809377-6AF0-444B-8957-A3773F02200E}': pf, // Program Files (x64)
    '{905E63B6-C1BF-494E-B29C-65B732D3D21A}': env.ProgramFiles || pf,
    '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}': env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    '{F7F1ED05-9F6D-47A2-AAAE-29D317C6F066}': env.CommonProgramFiles,
    '{6365D5A7-0F0D-45E5-87F6-0DA56B6A4F7D}': env.CommonProgramW6432 || env.CommonProgramFiles,
    '{DE974D24-D9C6-4D3E-BF91-F4455120B917}': env['CommonProgramFiles(x86)'],
    '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}': path.join(win, 'System32'),
    '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}': path.join(win, 'SysWOW64'),
    '{F38BF404-1D43-42F2-9305-67DE0B28FC23}': win,
    '{0139D44E-6AFE-49F2-8690-3DAFCAE6FFB8}': path.join(pd, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    '{A4115719-D62E-491D-AA7C-E74B8BE3B067}': path.join(pd, 'Microsoft', 'Windows', 'Start Menu'),
    '{A77F5D77-2E2B-44C3-A6A2-ABA601054A51}': path.join(appdata, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    '{625B53C3-AB48-4EC1-BA1F-A1EF4146FC19}': path.join(appdata, 'Microsoft', 'Windows', 'Start Menu'),
    '{9E3995AB-1F9C-4F13-B827-48B24B6C7174}': path.join(appdata, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned'),
    '{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}': local,
    '{5CD7AEE2-2219-4A67-B85D-6C9CE15660CB}': path.join(local, 'Programs'),
    '{3EB685DB-65F9-4CF6-A03A-E3EF65729F3D}': appdata,
    '{62AB5D82-FDC1-4DC3-A9DD-070D1D495D97}': pd,
    '{5E6C858F-0E22-4760-9AFE-EA3317B67173}': home,
    '{B4BFCC3A-DB2C-424C-B029-7FE99A87C641}': path.join(home, 'Desktop'),
    '{C4AA340D-F20F-4863-AFEF-F87EF2E6BA25}': path.join(env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
    '{374DE290-123F-4565-9164-39C4925E467B}': path.join(home, 'Downloads'),
    '{A3918781-E5F2-4890-B3D9-A7E54332328C}': path.join(local, 'Microsoft', 'Windows', 'Application Shortcuts'),
  };
  for (const k of Object.keys(f)) if (!f[k]) delete f[k];
  return f;
}

const rot13 = (s) => s.replace(/[a-z]/gi, (c) => {
  const b = c <= 'Z' ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
});
const norm = (p) => path.normalize(p).toLowerCase();

// Lee UserAssist con «reg export» (UTF-16, sin líos de codificación) → [{ name, count, focusN, focusMs, last }]
function readUserAssist() {
  const rows = [];
  const f = path.join(os.tmpdir(), `faro-ua-${process.pid}.reg`);
  try {
    // una sola exportaci\u00F3n de la clave padre (incluye las dos subclaves Count)
    execFileSync('reg', ['export', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist', f, '/y'],
      { windowsHide: true, stdio: 'ignore', timeout: 5000 });
    const txt = fs.readFileSync(f).toString('utf16le').replace(/^\uFEFF/, '').replace(/\\\r?\n\s*/g, '');
    let inCount = false; // solo las claves {GUID}\Count que nos interesan
    for (const line of txt.split(/\r?\n/)) {
      if (line.startsWith('[')) { inCount = UA_KEYS.some((g) => line.toUpperCase().endsWith(`\\${g}\\COUNT]`)); continue; }
      if (!inCount) continue;
      const m = line.match(/^"((?:[^"\\]|\\.)*)"=hex:([0-9a-f,]*)$/i);
      if (!m) continue;
      const name = rot13(m[1].replace(/\\(.)/g, '$1'));
      if (/^UEME_/i.test(name)) continue;
      const b = Buffer.from(m[2].split(',').filter(Boolean).map((h) => parseInt(h, 16)));
      if (b.length < 68) continue;
      const ft = b.readBigUInt64LE(60);
      const last = ft > 0n ? Number(ft / 10000n) - 11644473600000 : 0;
      rows.push({ name, count: b.readUInt32LE(4), focusN: b.readUInt32LE(8), focusMs: b.readUInt32LE(12), last: last > 0 ? last : 0 });
    }
  } catch {} finally { try { fs.unlinkSync(f); } catch {} }
  return rows;
}

// Lector de .lnk propio (formato MS-SHLLINK): ~20 veces más rápido que shell.readShortcutLink,
// que tarda ~5 ms por archivo y aquí se leen cientos de golpe en el proceso principal.
// Saca la ruta de destino (LinkInfo o bloque de variables de entorno) y el AppUserModelID.
const AUMID_FMTID = Buffer.from('55284C9F799F394BA8D0E1D42DE1D5F3', 'hex'); // {9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3}, pid 5
function cstr(b, o, wide) {
  let e = o;
  if (wide) { while (e + 1 < b.length && (b[e] | b[e + 1])) e += 2; return b.toString('utf16le', o, e); }
  while (e < b.length && b[e]) e++;
  return b.toString('latin1', o, e);
}
function expandEnv(s) {
  return s.replace(/%([^%]+)%/g, (m, k) => {
    const key = Object.keys(process.env).find((x) => x.toLowerCase() === k.toLowerCase());
    return key ? process.env[key] : m;
  });
}
function parseLnk(file) {
  const b = fs.readFileSync(file);
  if (b.length < 76 || b.readUInt32LE(0) !== 0x4c) return null;
  const flags = b.readUInt32LE(20);
  let o = 76, target = null, aumid = null, envTarget = null;
  if (flags & 0x1) o += 2 + b.readUInt16LE(o); // LinkTargetIDList
  if (flags & 0x2) { // LinkInfo
    const size = b.readUInt32LE(o);
    if (!(flags & 0x100)) {
      const hsize = b.readUInt32LE(o + 4), lflags = b.readUInt32LE(o + 8);
      if (lflags & 1) {
        const wide = hsize >= 0x24;
        const base = wide ? cstr(b, o + b.readUInt32LE(o + 28), true) : cstr(b, o + b.readUInt32LE(o + 16), false);
        const suf = wide ? cstr(b, o + b.readUInt32LE(o + 32), true) : cstr(b, o + b.readUInt32LE(o + 24), false);
        target = base + (suf && !base.endsWith('\\') ? '\\' + suf : suf);
      }
    }
    o += size;
  }
  const uni = !!(flags & 0x80);
  for (const bit of [0x4, 0x8, 0x10, 0x20, 0x40]) if (flags & bit) o += 2 + b.readUInt16LE(o) * (uni ? 2 : 1); // StringData
  while (o + 8 <= b.length) { // ExtraData
    const size = b.readUInt32LE(o);
    if (size < 8 || o + size > b.length) break;
    const sig = b.readUInt32LE(o + 4);
    if (sig === 0xA0000001 && size >= 788) { // EnvironmentVariableDataBlock
      const t = cstr(b, o + 268, true) || cstr(b, o + 8, false);
      if (t) envTarget = expandEnv(t);
    } else if (sig === 0xA0000009) { // PropertyStoreDataBlock
      for (let p = o + 8; p + 24 <= o + size;) {
        const ssize = b.readUInt32LE(p);
        if (ssize < 24) break;
        if (b.compare(AUMID_FMTID, 0, 16, p + 8, p + 24) === 0) {
          for (let q = p + 24; q + 17 <= p + ssize;) {
            const vsize = b.readUInt32LE(q);
            if (vsize < 13) break;
            const id = b.readUInt32LE(q + 4), vt = b.readUInt16LE(q + 9);
            if (id === 5 && (vt === 0x1f || vt === 0x08)) { // VT_LPWSTR (caracteres) o VT_BSTR (bytes)
              const n = b.readUInt32LE(q + 13);
              aumid = b.toString('utf16le', q + 17, Math.min(p + ssize, q + 17 + (vt === 0x1f ? n * 2 : n))).replace(/\0+$/, '');
            }
            q += vsize;
          }
        }
        p += ssize;
      }
    }
    o += size;
  }
  return { target: target || envTarget || null, appUserModelId: aumid || null };
}
const linkCache = new Map(); // ruta → { mtime, l }
function readLink(p) {
  let mtime = 0;
  try { mtime = fs.statSync(p).mtimeMs; } catch { return null; }
  const c = linkCache.get(p);
  if (c && c.mtime === mtime) return c.l;
  let l = null;
  try { l = parseLnk(p); } catch {}
  if (!l || !l.target) { // accesos solo con lista de IDs (instaladores MSI…): que lo resuelva Windows
    try {
      const e = require('electron').shell.readShortcutLink(p);
      l = { target: e.target || null, appUserModelId: (l && l.appUserModelId) || e.appUserModelId || null };
    } catch {}
  }
  linkCache.set(p, { mtime, l });
  return l;
}

function buildIndex(list) {
  const byLnk = new Map(), byTarget = new Map(), byAumid = new Map(), byName = new Map();
  for (const e of list) {
    if (!e || !e.path || !e.name) continue;
    const info = { e, target: null };
    byLnk.set(norm(e.path), info);
    if (!byName.has(e.name.toLowerCase())) byName.set(e.name.toLowerCase(), info);
    if (!/\.lnk$/i.test(e.path)) continue;
    const l = readLink(e.path);
    if (!l) continue;
    info.target = l.target || null;
    if (l.target && /\.exe$/i.test(l.target) && !LAUNCHERS.test(path.basename(l.target))) {
      const k = norm(l.target);
      if (!byTarget.has(k)) byTarget.set(k, info);
    }
    if (l.appUserModelId) {
      const k = l.appUserModelId.toLowerCase();
      if (!byAumid.has(k)) byAumid.set(k, info);
    }
  }
  return { byLnk, byTarget, byAumid, byName };
}

function matchRecord(name, idx, kf) {
  let file = null;
  const g = name.match(/^(\{[0-9A-F-]{36}\})(\\.*)?$/i);
  if (g) {
    const base = kf[g[1].toUpperCase()];
    if (!base) return null;
    file = path.join(base, g[2] || '');
  } else if (/^[a-z]:\\/i.test(name)) file = name;
  if (!file) return idx.byAumid.get(name.toLowerCase()) || null; // AppUserModelID («Chrome», «Microsoft.VisualStudioCode»…)
  if (/\.lnk$/i.test(file)) {
    const hit = idx.byLnk.get(norm(file));
    if (hit) return hit;
    // accesos anclados a la barra o del escritorio: por su destino o por su nombre
    const l = readLink(file);
    if (l && l.appUserModelId && idx.byAumid.has(l.appUserModelId.toLowerCase())) return idx.byAumid.get(l.appUserModelId.toLowerCase());
    if (l && l.target && idx.byTarget.has(norm(l.target))) return idx.byTarget.get(norm(l.target));
    return idx.byName.get(path.basename(file).replace(/\.lnk$/i, '').toLowerCase()) || null;
  }
  return idx.byTarget.get(norm(file)) || null;
}

// ───────────────────────── Apps de la Tienda (empaquetadas) ─────────────────────────
// La lista sale de la orden «startapps» del ayudante y se guarda en disco para poder usarla en
// síncrono (topUsedAppsSync se llama al arrancar, antes de que exista el ayudante).
const PKG_AUMID = /^[^\\!]+_[a-z0-9]{13}![^\\]+$/i;
const STORE_TTL = 10 * 60_000;
// Apps del sistema o que se abren solas con una tecla (Recortes con ImpPant, Game Bar…): no al dock
const EXCLUDE_STORE = /^(microsoft\.lockapp|microsoft\.windows\.(shellexperiencehost|startmenuexperiencehost|search|cortana|secondarytilehostexperience)|microsoftwindows\.client\.\w+|microsoft\.screensketch|microsoft\.xboxgamingoverlay|windows\.immersivecontrolpanel|microsoft\.windowsfeedbackhub|microsoft\.gethelp)_/i;
const PS_STARTAPPS = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $f=(New-Object -ComObject Shell.Application).NameSpace('shell:::{4234d49b-0245-4df3-b780-3893943456e1}'); " +
  "$o=@(foreach($i in $f.Items()){ if($i.Path -match '^[^\\\\!]+_[a-z0-9]{13}![^\\\\]+$'){ @{name=$i.Name;appId=$i.Path} } }); ConvertTo-Json -Compress -InputObject $o";
let store = { at: 0, list: null }; // list: [{ name, appId }]
let storeIdx = null;
const storePath = (appId) => 'shell:AppsFolder\\' + appId;
function storeFile() {
  try { return path.join(require('electron').app.getPath('userData'), 'startapps.json'); } catch { return null; }
}
function cleanStore(l) {
  return (Array.isArray(l) ? l : l ? [l] : [])
    .filter((a) => a && PKG_AUMID.test(String(a.appId || '')))
    .map((a) => ({ name: String(a.name || a.appId), appId: String(a.appId) }));
}
function setStore(list) {
  store = { at: Date.now(), list };
  storeIdx = null;
  try { const f = storeFile(); if (f && list.length) fs.writeFileSync(f, JSON.stringify(list)); } catch {}
}
function storeListSync() {
  if (store.list) return store.list;
  try { // 1) copia guardada en disco
    const l = cleanStore(JSON.parse(fs.readFileSync(storeFile(), 'utf8')));
    if (l.length) { store = { at: 0, list: l }; return l; }
  } catch {}
  try { // 2) primer arranque: una consulta directa a PowerShell (~1 s, una sola vez)
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_STARTAPPS],
      { windowsHide: true, timeout: 10_000, encoding: 'utf8' });
    const l = cleanStore(JSON.parse(out.replace(/^﻿/, '').trim() || '[]'));
    setStore(l);
    return l;
  } catch {
    store = { at: 0, list: [] };
    return [];
  }
}
async function refreshStore() {
  if (!ctx) return store.list || [];
  const r = await call('startapps', '', 10_000);
  if (r.ok && Array.isArray(r.list)) setStore(cleanStore(r.list));
  return store.list || [];
}
// Lista de apps de la Tienda para el lanzador y el buscador: [{ name, path: 'shell:AppsFolder\<AUMID>', appId }]
async function storeApps(force) {
  if (force || !store.list || !store.list.length || Date.now() - store.at > STORE_TTL) await refreshStore();
  return (store.list || storeListSync()).map((a) => ({ name: a.name, path: storePath(a.appId), appId: a.appId }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
function storeIndex() {
  if (storeIdx) return storeIdx;
  const byId = new Map(), byFamily = new Map();
  for (const a of storeListSync()) {
    const info = { e: { name: a.name, path: storePath(a.appId) }, target: null, appId: a.appId };
    byId.set(a.appId.toLowerCase(), info);
    const fam = a.appId.split('!')[0].toLowerCase();
    byFamily.set(fam, byFamily.has(fam) ? null : info); // null: varias apps en el mismo paquete (ambiguo)
  }
  return (storeIdx = { byId, byFamily });
}
function matchStore(name) {
  if (PKG_AUMID.test(name)) return storeIndex().byId.get(name.toLowerCase()) || null;
  // exe dentro de WindowsApps: …\WindowsApps\<Nombre>_<versión>_<arq>_<recurso>_<editor>\…
  const m = name.match(/\\WindowsApps\\([^\\]+)\\/i);
  if (m) {
    const parts = m[1].split('_');
    if (parts.length >= 5) return storeIndex().byFamily.get(`${parts[0]}_${parts[parts.length - 1]}`.toLowerCase()) || null;
  }
  return null;
}

function excluded(info) {
  const { e, target } = info;
  if (EXCLUDE_NAME.test(e.name)) return true;
  if (info.appId) return EXCLUDE_STORE.test(info.appId);
  if (/\\Startup\\/i.test(e.path)) return true; // se abren solas al iniciar sesión: no es «uso»
  if (target) {
    if (EXCLUDE_EXE.test(path.basename(target))) return true;
    if (norm(target) === norm(process.execPath)) return true;
  }
  return false;
}
function exists(info) {
  if (info.appId) return true; // sale de la lista de apps instaladas
  if (!fs.existsSync(info.e.path)) return false;
  if (info.target && /\.exe$/i.test(info.target) && !fs.existsSync(info.target)) return false;
  return true;
}

let topCache = { at: 0, list: null, n: 0, out: null };
function topUsedAppsSync(startMenuList, n = 9) {
  if (!Array.isArray(startMenuList) || !startMenuList.length) return [];
  if (topCache.list === startMenuList && topCache.n === n && Date.now() - topCache.at < 60_000) return topCache.out;
  const idx = buildIndex(startMenuList);
  const kf = knownFolders();
  const agg = new Map();
  for (const r of readUserAssist()) {
    const info = matchRecord(r.name, idx, kf) || matchStore(r.name);
    if (!info) continue;
    const a = agg.get(info.e.path) || { info, runs: 0, focusN: 0, focusMs: 0, last: 0 };
    a.runs += r.count; a.focusN += r.focusN; a.focusMs += r.focusMs; a.last = Math.max(a.last, r.last);
    agg.set(info.e.path, a);
  }
  const now = Date.now();
  const out = [];
  for (const a of agg.values()) {
    if (excluded(a.info) || !exists(a.info)) continue;
    const days = a.last ? Math.max(0, (now - a.last) / 864e5) : 365;
    // uso = veces abierta + tiempo con el foco; y un empujón si la has usado hace poco
    const neverFocused = !a.focusN && !a.focusMs; // abierta pero nunca usada de verdad
    const use = a.runs * (neverFocused ? 0.5 : 2) + Math.sqrt(a.focusMs / 60000) * 3 + a.focusN * 0.05;
    const score = (use + 3 * Math.exp(-days / 14)) * (0.4 + 0.6 * Math.exp(-days / 45));
    if (score < 0.5) continue;
    const item = { name: a.info.e.name, path: a.info.e.path, count: a.runs, minutes: Math.round(a.focusMs / 60000), score: Math.round(score * 10) / 10 };
    if (a.info.appId) item.appId = a.info.appId;
    out.push(item);
  }
  out.sort((x, y) => y.score - x.score);
  const res = out.slice(0, Math.max(0, n | 0));
  topCache = { at: now, list: startMenuList, n, out: res };
  return res;
}

module.exports = { register, topUsedAppsSync, storeApps };
