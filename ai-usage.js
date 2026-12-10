// Faro — uso de las IAs (Claude, ChatGPT/Codex, Gemini…)
// Solo lectura: usa los inicios de sesión que ya hay en este PC y nunca escribe en ellos
// (no renueva tokens ni toca archivos de credenciales). Nada de esto sale del PC salvo
// el token de Claude Code, que solo se envía a api.anthropic.com.
// Claude, además, puede ir por una sesión propia de Faro en claude.ai: el usuario entra una vez
// en una ventana de Faro y la cookie se queda en el almacenamiento de Faro (partición aparte,
// solo se envía a claude.ai). «Desconectar» la borra.
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const zlib = require('zlib');
const crypto = require('crypto');
let electron = null;
try { electron = require('electron'); } catch {}

const HOME = os.homedir();
const CLAUDE_DIR = () => process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude');
const CLAUDE_JSON = () => (process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, '.claude.json') : path.join(HOME, '.claude.json'));
const CODEX_DIR = () => process.env.CODEX_HOME || path.join(HOME, '.codex');
const GEMINI_DIR = () => path.join(HOME, '.gemini');

const TTL = 55e3;                       // caché por proveedor (el widget sondea cada 60 s)
const H5 = 5 * 3600e3, D7 = 7 * 86400e3;
const NAMES = { claude: 'Claude', chatgpt: 'ChatGPT · Codex', gemini: 'Gemini' };
// Páginas oficiales de uso (para el botón «Ver en la web»)
const WEB = { claude: 'https://claude.ai/settings/usage', chatgpt: 'https://chatgpt.com/codex/settings/usage', gemini: 'https://gemini.google.com/' };

// ───────── utilidades ─────────
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const pct = (v) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(100, v)) : null);
function iso(v) {
  if (v == null || v === '') return null;
  const d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return isNaN(d) ? null : d.toISOString();
}

function getJson(url, headers, timeout = 8000) {
  return new Promise((resolve) => {
    let done = false;
    const end = (r) => { if (!done) { done = true; resolve(r); } };
    const req = https.get(url, { headers, timeout }, (res) => {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { b += d; if (b.length > 2e6) req.destroy(new Error('respuesta demasiado grande')); });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} end({ status: res.statusCode, json: j }); });
    });
    req.on('timeout', () => req.destroy(new Error('tiempo de espera agotado')));
    req.on('error', (e) => end({ status: 0, error: e.message }));
  });
}

// Quita lo que ya no vale de una lectura antigua: si la ventana ya se reinició, su % es desconocido.
function expireWindows(wins, asOfMs, now = Date.now()) {
  return wins.map((w) => {
    const len = w.id === 'session' ? H5 : D7;
    if (w.resetsAt && Date.parse(w.resetsAt) <= now) return { ...w, usedPct: null, resetsAt: null };
    if (!w.resetsAt && asOfMs + len <= now) return { ...w, usedPct: null };
    return w;
  });
}

// ───────── Claude (Claude Code) ─────────
function claudeCreds() {
  const j = readJson(path.join(CLAUDE_DIR(), '.credentials.json'));
  const c = j && j.claudeAiOauth;
  return c && typeof c.accessToken === 'string' && c.accessToken ? c : null;
}
function claudePlan(c) {
  const t = String((c && c.subscriptionType) || '').toLowerCase();
  const tier = String((c && c.rateLimitTier) || '').toLowerCase();
  if (t === 'max') return tier.includes('20x') ? 'Max 20×' : tier.includes('5x') ? 'Max 5×' : 'Max';
  return { pro: 'Pro', free: 'Free', team: 'Team', enterprise: 'Enterprise' }[t] || cap(t) || null;
}
function claudeModel() {
  const s = readJson(path.join(CLAUDE_DIR(), 'settings.json'));
  const m = s && typeof s.model === 'string' ? s.model.trim() : '';
  if (!m) return null;
  return /^[a-z]+(\[1m\])?$/i.test(m) ? cap(m.replace(/\[1m\]/i, '')) : m;
}
// Respuesta de GET /api/oauth/usage (misma forma que guarda Claude Code en cachedUsageUtilization)
function parseClaude(j) {
  const wins = [];
  const seen = new Set();
  const add = (id, label, o) => {
    if (seen.has(id) || !o || typeof o !== 'object') return;
    const p = pct(o.utilization_precise ?? o.utilization ?? o.percent_precise ?? o.percent);
    if (p == null) return;
    seen.add(id);
    wins.push({ id, label, usedPct: p, resetsAt: iso(o.resets_at) });
  };
  add('session', 'Sesión', j.five_hour);
  add('weekly', 'Semana', j.seven_day);
  const limits = Array.isArray(j.limits) ? j.limits : [];
  for (const l of limits) {
    if (!l) continue;
    if (l.kind === 'session') add('session', 'Sesión', l);
    else if (l.kind === 'weekly_all') add('weekly', 'Semana', l);
  }
  for (const l of limits) {
    const n = l && l.kind === 'weekly_scoped' && l.scope && l.scope.model && l.scope.model.display_name;
    if (n) add('weekly-' + String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-'), `${n} · semana`, l);
  }
  add('weekly-opus', 'Opus · semana', j.seven_day_opus);
  add('weekly-sonnet', 'Sonnet · semana', j.seven_day_sonnet);
  return wins;
}

// ───────── Claude (sesión de claude.ai dentro de Faro) ─────────
const WEB_PART = 'persist:faro-claude';
const WEB_ORIGIN = 'https://claude.ai';
let webOrg = null;            // { uuid, plan } de la organización con plan de chat
const webReady = () => !!(electron && electron.app && electron.app.isReady() && electron.session);
const webSes = () => electron.session.fromPartition(WEB_PART);
// El mismo agente que Chrome (sin «Electron/…»), para que claude.ai y Google acepten el inicio de sesión
const chromeUA = () => String((electron && electron.app && electron.app.userAgentFallback) || '').replace(/\s(?:Electron|faro-dock|Faro)\/\S+/gi, '');

async function webHasSession() {
  if (!webReady()) return false;
  try { return (await webSes().cookies.get({ url: WEB_ORIGIN })).some((c) => c.name === 'sessionKey'); } catch { return false; }
}
async function webGet(p) {
  try {
    const r = await webSes().fetch(WEB_ORIGIN + p, {
      headers: { accept: 'application/json', 'user-agent': chromeUA() },
      credentials: 'include',
      signal: AbortSignal.timeout(10000),
    });
    let json = null;
    try { json = await r.json(); } catch {}
    return { status: r.status, json };
  } catch (e) { return { status: 0, error: (e && e.message) || 'error' }; }
}
function webPlan(o) {
  const caps = Array.isArray(o.capabilities) ? o.capabilities : [];
  const tier = String(o.rate_limit_tier || '').toLowerCase();
  if (caps.includes('claude_max')) return tier.includes('20x') ? 'Max 20×' : tier.includes('5x') ? 'Max 5×' : 'Max';
  if (caps.includes('claude_pro')) return 'Pro';
  return caps.includes('chat') ? 'Free' : null;
}
const chatOrgs = (list) => (Array.isArray(list) ? list : []).filter((o) => o && typeof o.uuid === 'string' && Array.isArray(o.capabilities) && o.capabilities.includes('chat'));
// → { ok, plan, windows } | { dead } (sin sesión) | { error }
async function usageWeb() {
  if (!webOrg) {
    const r = await webGet('/api/organizations');
    if (r.status === 401 || r.status === 403) return { dead: true };
    if (r.status !== 200) return { error: r.status ? `claude.ai respondió ${r.status}` : 'Sin conexión con claude.ai' };
    const chat = chatOrgs(r.json);
    const o = chat.find((x) => x.capabilities.some((c) => /^claude_(max|pro)$/.test(c))) || chat[0];
    if (!o) return { error: 'Tu cuenta de claude.ai no tiene plan de chat' };
    webOrg = { uuid: o.uuid, plan: webPlan(o) };
  }
  const u = await webGet(`/api/organizations/${encodeURIComponent(webOrg.uuid)}/usage`);
  if (u.status === 401 || u.status === 403) { webOrg = null; return { dead: true }; }
  if (u.status !== 200 || !u.json || typeof u.json !== 'object') {
    return { error: u.status === 429 ? 'Demasiadas consultas; se reintentará en un momento' : u.status ? `claude.ai respondió ${u.status}` : 'Sin conexión con claude.ai' };
  }
  return { ok: true, plan: webOrg.plan, windows: parseClaude(u.json) };
}

// Ventana para iniciar sesión en claude.ai (contenido remoto: sin preload, sin Node, sin permisos)
let loginWin = null, loginP = null;
function connectClaude() {
  if (!webReady()) return Promise.resolve({ ok: false });
  if (loginWin && !loginWin.isDestroyed()) { loginWin.show(); loginWin.focus(); return loginP; }
  const { BrowserWindow, shell } = electron;
  const ses = webSes();
  ses.setUserAgent(chromeUA());
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  const webPreferences = { partition: WEB_PART, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };
  const win = loginWin = new BrowserWindow({
    width: 480, height: 760, minWidth: 380, minHeight: 560, center: true,
    title: 'Conectar con Claude · Faro', autoHideMenuBar: true, backgroundColor: '#262624', webPreferences,
  });
  win.setMenuBarVisibility(false);
  const okHost = (u) => {
    try {
      const { protocol, hostname: h } = new URL(u);
      return protocol === 'https:' && (h === 'claude.ai' || h.endsWith('.claude.ai') || h.endsWith('.anthropic.com')
        || h === 'accounts.google.com' || h === 'appleid.apple.com');
    } catch { return false; }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (okHost(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences } };
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  loginP = new Promise((resolve) => {
    let done = false, busy = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (ok) { webOrg = null; invalidate('claude'); }
      if (!win.isDestroyed()) win.close();
      resolve({ ok });
    };
    // Cuando ya no está en la página de entrar, se comprueba si la sesión vale
    const probe = async () => {
      if (done || busy || win.isDestroyed()) return;
      let p = '';
      try { const u = new URL(win.webContents.getURL()); if (u.hostname !== 'claude.ai') return; p = u.pathname; } catch { return; }
      if (/^\/(login|magic-link|sso|oauth|verify)/i.test(p)) return;
      busy = true;
      try {
        const r = await webGet('/api/organizations');
        if (r.status === 200 && chatOrgs(r.json).length) finish(true);
      } finally { busy = false; }
    };
    const timer = setInterval(probe, 2500);
    win.webContents.on('did-navigate', probe);
    win.webContents.on('did-navigate-in-page', probe);
    win.on('closed', () => { loginWin = null; loginP = null; finish(false); });
  });
  win.loadURL(WEB_ORIGIN + '/login').catch(() => {});
  return loginP;
}
async function disconnectClaude() {
  webOrg = null;
  delete last.claude;
  if (loginWin && !loginWin.isDestroyed()) loginWin.close();
  if (webReady()) { try { await webSes().clearStorageData(); await webSes().clearCache(); } catch {} }
  invalidate('claude');
  return { ok: true };
}

const cache = {};          // respuestas recientes por proveedor (para no repetir consultas)
const invalidate = (id) => { delete cache[id]; };
const last = {};          // última respuesta buena por proveedor (por si falla la red)
let claudeRejected = null; // huella del token que el servidor rechazó (no se reintenta con el mismo)

async function usageClaude() {
  const base = { provider: 'claude', name: NAMES.claude };
  const c = claudeCreds();
  const plan = c ? claudePlan(c) : null, model = claudeModel();
  let error = null;

  // 1) El token de Claude Code, si está vigente
  if (c) {
    const fp = crypto.createHash('sha256').update(c.accessToken).digest('hex').slice(0, 16);
    const expired = typeof c.expiresAt === 'number' && c.expiresAt <= Date.now() + 30e3;
    if (!expired && claudeRejected !== fp) {
      const r = await getJson('https://api.anthropic.com/api/oauth/usage', {
        Authorization: 'Bearer ' + c.accessToken,
        'anthropic-beta': 'oauth-2025-04-20',
        Accept: 'application/json',
        'User-Agent': 'Faro-dock',
      });
      if (r.status === 200 && r.json && typeof r.json === 'object') {
        const v = { ...base, ok: true, plan, model, windows: parseClaude(r.json), asOf: new Date().toISOString(), source: 'code' };
        last.claude = v;
        return v;
      }
      if (r.status === 401 || r.status === 403) claudeRejected = fp;
      else error = r.status === 429 ? 'Demasiadas consultas; se reintentará en un momento' : r.status ? `Claude respondió ${r.status}` : 'Sin conexión con Claude';
    }
  }

  // 2) La sesión de claude.ai de Faro
  let webDead = false;
  if (await webHasSession()) {
    const w = await usageWeb();
    if (w.ok) {
      const v = { ...base, ok: true, plan: w.plan || plan, model, windows: w.windows, asOf: new Date().toISOString(), source: 'web' };
      last.claude = v;
      return v;
    }
    if (w.dead) webDead = true;
    else error = w.error;
  }

  // 3) Sin red o con un fallo pasajero: la última lectura buena
  if (error && last.claude) {
    const asOf = Date.parse(last.claude.asOf);
    return { ...last.claude, stale: true, error, windows: expireWindows(last.claude.windows, asOf) };
  }
  if (error) return { ...base, ok: false, plan, model, windows: [], error };

  // 4) Hay que conectar: mientras, la última lectura que guardó Claude Code, si aún sirve
  error = webDead ? 'La sesión de claude.ai ha caducado' : 'Conecta tu cuenta de Claude';
  const hint = webDead ? 'Pulsa «Conectar» para volver a entrar' : 'Pulsa «Conectar» e inicia sesión en claude.ai (solo la primera vez)';
  const need = { needsLogin: true, canConnect: webReady(), error, hint };
  const cj = readJson(CLAUDE_JSON());
  const cached = cj && cj.cachedUsageUtilization;
  if (c && cached && cached.utilization && typeof cached.fetchedAtMs === 'number' && (!cached.accountUuid || !c.accountUuid || cached.accountUuid === c.accountUuid)) {
    const windows = expireWindows(parseClaude(cached.utilization), cached.fetchedAtMs);
    if (windows.some((w) => w.usedPct != null)) {
      return { ...base, ok: true, stale: true, plan, model, windows, asOf: new Date(cached.fetchedAtMs).toISOString(), ...need };
    }
  }
  return { ...base, ok: false, plan, model, windows: [], ...need };
}

// ───────── ChatGPT · Codex (registros locales de Codex) ─────────
function listRollouts() {
  const out = [];
  const walk = (dir, depth) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (out.length > 5000) return;
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && /^rollout-.*\.jsonl(\.zst)?$/i.test(e.name)) {
        try { const s = fs.statSync(p); out.push({ p, m: s.mtimeMs, size: s.size }); } catch {}
      }
    }
  };
  walk(path.join(CODEX_DIR(), 'sessions'), 0);
  walk(path.join(CODEX_DIR(), 'archived_sessions'), 0);
  return out.sort((a, b) => b.m - a.m);
}

// Descomprime en streaming y va pasando líneas (memoria acotada aunque el archivo sea enorme).
// Las líneas muy largas (imágenes, contexto…) se descartan: las que interesan ocupan poco.
const MAX_LINE = 256 * 1024;
function zstdLines(file, onLine) {
  return new Promise((resolve, reject) => {
    if (typeof zlib.createZstdDecompress !== 'function') return reject(new Error('zstd no disponible'));
    const src = fs.createReadStream(file);
    const dec = zlib.createZstdDecompress();
    let parts = [], len = 0, skip = false;
    const push = (s) => { if (skip) return; len += s.length; if (len > MAX_LINE) { skip = true; parts = []; } else parts.push(s); };
    const flush = () => { if (!skip && len) onLine(parts.join('')); parts = []; len = 0; skip = false; };
    src.on('error', (e) => { dec.destroy(); reject(e); });
    dec.on('error', reject);
    dec.setEncoding('utf8');
    dec.on('data', (chunk) => {
      let start = 0, i;
      while ((i = chunk.indexOf('\n', start)) >= 0) { push(chunk.slice(start, i)); flush(); start = i + 1; }
      if (start < chunk.length) push(chunk.slice(start));
    });
    dec.on('end', () => { flush(); resolve(); });
    src.pipe(dec);
  });
}

const rolloutCache = new Map(); // ruta → { m, size, v }
async function scanRollout(f) {
  const c = rolloutCache.get(f.p);
  if (c && c.m === f.m && c.size === f.size) return c.v;
  let ev = null, model = null;   // gana la última aparición de cada cosa
  const take = (l) => {
    if (l.includes('"token_count"') && l.includes('"rate_limits"')) {
      try { const j = JSON.parse(l); const rl = j.payload && j.payload.rate_limits; if (rl && (rl.primary || rl.secondary)) ev = j; } catch {}
    } else if (l.includes('"turn_context"')) {
      try { const j = JSON.parse(l); if (j.payload && typeof j.payload.model === 'string') model = j.payload.model; } catch {}
    }
  };
  if (/\.zst$/i.test(f.p)) await zstdLines(f.p, take);
  else {
    // .jsonl sin comprimir (sesión en curso): basta con el final
    const fh = await fs.promises.open(f.p, 'r');
    try {
      const len = Math.min(f.size, 8 * 1024 * 1024);
      const buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, f.size - len);
      buf.toString('utf8').split('\n').forEach(take);
    } finally { await fh.close(); }
  }
  const v = ev ? { ev, model } : null;
  rolloutCache.set(f.p, { m: f.m, size: f.size, v });
  if (rolloutCache.size > 50) rolloutCache.delete(rolloutCache.keys().next().value);
  return v;
}

function codexWindow(o, which, evMs, now = Date.now()) {
  if (!o || typeof o.used_percent !== 'number') return null;
  const mins = typeof o.window_minutes === 'number' ? o.window_minutes : null;
  let resetsAt = o.resets_at != null ? iso(o.resets_at)
    : typeof o.resets_in_seconds === 'number' ? new Date(evMs + o.resets_in_seconds * 1000).toISOString() : null;
  let usedPct = pct(o.used_percent);
  if (resetsAt && Date.parse(resetsAt) <= now) { usedPct = 0; resetsAt = null; }          // ya se reinició
  else if (!resetsAt && mins && evMs + mins * 60e3 <= now) usedPct = 0;
  let id, label;
  if (mins == null) [id, label] = which === 'primary' ? ['session', 'Sesión'] : ['weekly', 'Semana'];
  else if (mins <= 24 * 60) [id, label] = ['session', 'Sesión'];
  else if (mins >= 6 * 1440) [id, label] = ['weekly', 'Semana'];
  else [id, label] = [which, `${Math.round(mins / 60)} h`];
  return { id, label, usedPct, resetsAt };
}

const CODEX_PLANS = { free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' };

async function usageChatGPT() {
  const base = { provider: 'chatgpt', name: NAMES.chatgpt };
  const files = listRollouts();
  const logged = exists(path.join(CODEX_DIR(), 'auth.json'));
  if (!files.length) {
    return { ...base, ok: false, needsLogin: true, windows: [], error: 'Todavía no hay sesiones de Codex en este PC', hint: logged ? 'Usa Codex una vez para ver tus límites' : 'Inicia sesión en Codex (CLI o app)' };
  }
  let found = null;
  for (const f of files.slice(0, 6).filter((x) => x.size < 300e6)) {
    try { found = await scanRollout(f); } catch { found = null; }
    if (found) break;
  }
  if (!found) return { ...base, ok: false, needsLogin: true, windows: [], error: 'Las sesiones de Codex no traen límites', hint: 'Usa Codex una vez para ver tus límites' };
  const rl = found.ev.payload.rate_limits;
  const evMs = Date.parse(found.ev.timestamp) || Date.now();
  const windows = [codexWindow(rl.primary, 'primary', evMs), codexWindow(rl.secondary, 'secondary', evMs)].filter(Boolean);
  const pt = String(rl.plan_type || '').toLowerCase();
  return {
    ...base, ok: true, windows,
    plan: CODEX_PLANS[pt] || cap(pt) || null,
    model: found.model || null,
    asOf: new Date(evMs).toISOString(),
    source: 'local',
  };
}

// ───────── Gemini ─────────
// Gemini CLI no guarda la cuota en el PC (solo la consulta al servidor con un token que caduca
// en una hora y habría que renovar). Sin una fuente fiable, no se inventan números.
function geminiInfo() {
  const logged = exists(path.join(GEMINI_DIR(), 'oauth_creds.json'));
  return { logged, hint: logged ? 'Gemini no guarda tu cuota en el PC' : 'Inicia sesión en Gemini CLI' };
}
async function usageGemini() {
  const g = geminiInfo();
  return { ok: false, provider: 'gemini', name: NAMES.gemini, windows: [], unsupported: true, error: 'Gemini no expone tu cuota en este PC', hint: g.hint };
}

const USAGE = { claude: usageClaude, chatgpt: usageChatGPT, gemini: usageGemini };

async function providers() {
  const c = claudeCreds();
  const claudeOk = c && !(typeof c.expiresAt === 'number' && c.expiresAt <= Date.now() + 30e3);
  const web = await webHasSession();
  let codexHas = false;
  try { codexHas = exists(path.join(CODEX_DIR(), 'sessions')) && listRollouts().length > 0; } catch {}
  const g = geminiInfo();
  return [
    { id: 'claude', name: NAMES.claude, available: true, connected: !!(claudeOk || web), web, canConnect: webReady(),
      hint: claudeOk ? (claudePlan(c) ? 'Plan ' + claudePlan(c) + ' · Claude Code' : 'Con Claude Code')
        : web ? (webOrg && webOrg.plan ? 'Plan ' + webOrg.plan + ' · claude.ai' : 'Conectado con claude.ai')
        : 'Sin conectar: pulsa «Conectar»' },
    { id: 'chatgpt', name: NAMES.chatgpt, available: codexHas,
      hint: codexHas ? 'Según tu última sesión de Codex' : exists(path.join(CODEX_DIR(), 'auth.json')) ? 'Usa Codex una vez para ver tus límites' : 'Inicia sesión en Codex (CLI o app)' },
    { id: 'gemini', name: NAMES.gemini, available: false, hint: g.hint },
  ];
}

module.exports = {
  register(ipcMain, ctx) {
    ipcMain.handle('ai:providers', async () => { try { return await providers(); } catch { return []; } });
    ipcMain.handle('ai:usage', async (_e, id, force) => {
      const fn = USAGE[id];
      if (!fn) return { ok: false, provider: String(id), name: String(id), windows: [], error: 'IA desconocida' };
      const c = cache[id] || (cache[id] = {});
      if (!force && c.v && Date.now() - c.at < TTL) return c.v;
      if (c.p) return c.p;
      c.p = fn()
        .catch((e) => ({ ok: false, provider: id, name: NAMES[id], windows: [], error: (e && e.message) || 'Error' }))
        .then((v) => { c.v = v; c.at = Date.now(); return v; })
        .finally(() => { c.p = null; });
      return c.p;
    });
    // Iniciar / cerrar la sesión de claude.ai de Faro
    ipcMain.handle('ai:connect', (_e, id) => (id === 'claude' ? connectClaude() : { ok: false }));
    ipcMain.handle('ai:disconnect', (_e, id) => (id === 'claude' ? disconnectClaude() : { ok: false }));
    // Abre la página oficial de uso del proveedor (lista cerrada de direcciones)
    ipcMain.handle('ai:open', (_e, id) => { if (WEB[id] && ctx && ctx.shell) return ctx.shell.openExternal(WEB[id]); });
  },
  // para pruebas
  _test: { parseClaude, expireWindows, codexWindow, usageClaude, usageChatGPT, usageGemini, providers, webGet, webPlan, chatOrgs },
};
