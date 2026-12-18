'use strict';
// Cuadro de mando de Obsolescencia — servidor local sin dependencias externas.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, tx, hashPassword, verifyPassword } = require('./lib/db');
const { FIELDS, GROUPS, COMBO_CATEGORIES } = require('./lib/fields');
const { importar } = require('./lib/importer');
const backup = require('./lib/backup');
const { validateDashboard } = require('./lib/dashboard');

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOSTNAME || '127.0.0.1';
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const PUBLIC = path.join(__dirname, 'public');
const APP_VERSION = require('./version.json').version;
const SESSION_HOURS = 10;
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
const ROLES = { admin: 'Administrador', editor: 'Lectura y escritura', lector: 'Solo lectura' };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon' };

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const now = () => new Date().toLocaleString('sv-SE').replace('T', ' ');

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(data);
}

function readBody(req, limit = 60 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Fichero demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const b = await readBody(req, 1024 * 1024);
  if (!b.length) return {};
  try {
    const value = JSON.parse(b.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Objeto requerido');
    return value;
  } catch { throw new HttpError(400, 'Se esperaba un objeto JSON válido'); }
}

function getCookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function sessionUser(req) {
  const tok = getCookie(req, 'obs_sid');
  if (!tok) return null;
  const row = db.prepare(`SELECT u.*, s.expira FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ?`).get(tok);
  if (!row || row.expira < Date.now() || !row.activo) return null;
  return row;
}
function publicUser(u) {
  let prefs = {};
  try { prefs = u.preferencias ? JSON.parse(u.preferencias) : {}; } catch { prefs = {}; }
  return { id: u.id, username: u.username, nombre: u.nombre, rol: u.rol, rolNombre: ROLES[u.rol], debe_cambiar: !!u.debe_cambiar, preferencias: prefs };
}
function need(user, ...roles) {
  if (!user) throw new HttpError(401, 'Sesión no iniciada o caducada');
  if (roles.length && !roles.includes(user.rol)) throw new HttpError(403, 'No tienes permisos para esta acción');
}

// Intentos de login (protección básica de fuerza bruta)
const attempts = new Map();

const combosAll = () => db.prepare('SELECT id,categoria,valor,orden FROM combos').all()
  .sort((a, b) => a.categoria.localeCompare(b.categoria, 'es') || a.valor.localeCompare(b.valor, 'es', { numeric: true, sensitivity: 'base' }));
const COMBO_ELIGIBLE = FIELDS.filter(f => f.editable && !['date', 'num', 'flag'].includes(f.type));
const configuredComboFields = () => {
  try { return JSON.parse(db.prepare("SELECT valor FROM config WHERE clave='combo_fields'").get()?.valor || '[]'); }
  catch { return []; }
};
const activeComboFields = () => configuredComboFields().filter(key => COMBO_ELIGIBLE.some(f => f.key === key));
const comboCategories = () => ({ ...COMBO_CATEGORIES, ...Object.fromEntries(activeComboFields().map(key => [key, FIELDS.find(f => f.key === key).label])) });
const comboFields = () => FIELDS.map(f => ({ ...f, combo: f.combo || (activeComboFields().includes(f.key) ? f.key : undefined) }));
const comboCandidates = () => COMBO_ELIGIBLE.map(f => ({ key: f.key, header: f.header, label: f.label,
  distintos: db.prepare(`SELECT COUNT(DISTINCT ${f.key}) n FROM servidores WHERE ${f.key} IS NOT NULL AND TRIM(${f.key}) <> ''`).get().n }));
const comboField = cat => comboFields().find(f => f.combo === cat);
const EDITABLE = FIELDS.filter((f) => f.editable);
const strip = (r) => { if (r) delete r.excel_snapshot; return r; };

// ---------------- Rutas API ----------------
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

route('POST', '/api/login', async (req, res) => {
  const ip = req.socket.remoteAddress;
  const a = attempts.get(ip) || { n: 0, t: 0 };
  if (a.n >= 8 && Date.now() - a.t < 5 * 60 * 1000) throw new HttpError(429, 'Demasiados intentos. Espera unos minutos.');
  const { username, password } = await readJson(req);
  const u = db.prepare('SELECT * FROM usuarios WHERE username = ?').get(String(username || '').trim());
  if (!u || !u.activo || !verifyPassword(String(password || ''), u.pass_hash)) {
    attempts.set(ip, { n: a.n + 1, t: Date.now() });
    throw new HttpError(401, 'Usuario o contraseña incorrectos');
  }
  attempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sesiones WHERE expira < ?').run(Date.now());
  db.prepare('INSERT INTO sesiones (token,usuario_id,expira) VALUES (?,?,?)').run(token, u.id, Date.now() + SESSION_HOURS * 3600e3);
  db.prepare('UPDATE usuarios SET ultimo_acceso = ? WHERE id = ?').run(now(), u.id);
  send(res, 200, { user: publicUser(u) }, {
    'Set-Cookie': `obs_sid=${token}; HttpOnly; Path=${BASE_PATH || '/'}; SameSite=Lax; Max-Age=${SESSION_HOURS * 3600}${COOKIE_SECURE ? '; Secure' : ''}`,
  });
});

route('POST', '/api/logout', async (req, res) => {
  const tok = getCookie(req, 'obs_sid');
  if (tok) db.prepare('DELETE FROM sesiones WHERE token = ?').run(tok);
  send(res, 200, { ok: true }, { 'Set-Cookie': `obs_sid=; HttpOnly; Path=${BASE_PATH || '/'}; SameSite=Lax; Max-Age=0` });
});

route('GET', '/api/me', async (req, res, p, user) => { need(user); send(res, 200, { user: publicUser(user) }); });

// Preferencias del usuario (columnas visibles, orden y anchos del listado). PATCH = mezcla de claves.
route('PATCH', '/api/me/preferencias', async (req, res, p, user) => {
  need(user);
  const body = await readJson(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Preferencias no válidas');
  let cur = {};
  try { cur = user.preferencias ? JSON.parse(user.preferencias) : {}; } catch { cur = {}; }
  for (const [k, v] of Object.entries(body)) { if (v === null) delete cur[k]; else cur[k] = v; }
  const json = JSON.stringify(cur);
  if (json.length > 20000) throw new HttpError(400, 'Preferencias demasiado grandes');
  db.prepare('UPDATE usuarios SET preferencias = ? WHERE id = ?').run(json, user.id);
  send(res, 200, { preferencias: cur });
});

route('POST', '/api/me/password', async (req, res, p, user) => {
  need(user);
  const { actual, nueva } = await readJson(req);
  if (!verifyPassword(String(actual || ''), user.pass_hash)) throw new HttpError(400, 'La contraseña actual no es correcta');
  if (!nueva || String(nueva).length < 6) throw new HttpError(400, 'La nueva contraseña debe tener al menos 6 caracteres');
  db.prepare('UPDATE usuarios SET pass_hash = ?, debe_cambiar = 0 WHERE id = ?').run(hashPassword(String(nueva)), user.id);
  send(res, 200, { ok: true });
});

route('GET', '/api/meta', async (req, res, p, user) => {
  need(user);
  const ultima = db.prepare('SELECT * FROM cargas ORDER BY id DESC LIMIT 1').get() || null;
  send(res, 200, { fields: comboFields(), groups: GROUPS, comboCategories: comboCategories(), comboCandidates: comboCandidates(), combos: combosAll(), roles: ROLES, ultimaCarga: ultima });
});

route('GET', '/api/servidores', async (req, res, p, user) => {
  need(user);
  const rows = db.prepare('SELECT * FROM servidores ORDER BY hostname').all().map(strip);
  send(res, 200, { servidores: rows });
});

route('GET', '/api/servidores/:host', async (req, res, p, user) => {
  need(user);
  const s = strip(db.prepare('SELECT * FROM servidores WHERE hostname = ?').get(p.host));
  if (!s) throw new HttpError(404, 'Servidor no encontrado');
  const cambios = db.prepare('SELECT * FROM cambios WHERE hostname = ? ORDER BY id DESC LIMIT 200').all(p.host);
  send(res, 200, { servidor: s, cambios });
});

route('PUT', '/api/servidores/:host', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const body = await readJson(req);
  const cur = db.prepare('SELECT * FROM servidores WHERE hostname = ?').get(p.host);
  if (!cur) throw new HttpError(404, 'Servidor no encontrado');
  const forbidden = Object.keys(body).filter((key) => key !== '_actualizado' && !EDITABLE.some((f) => f.key === key));
  if (forbidden.length) throw new HttpError(400, 'Solo se pueden editar columnas de obs_resumen que empiezan por minúscula, excepto c_imagen (hostname).');
  // Control de concurrencia optimista: si otro usuario lo cambió entretanto, avisar
  if (body._actualizado !== undefined && (body._actualizado || null) !== (cur.actualizado || null)) {
    throw new HttpError(409, 'Otro usuario ha modificado este servidor mientras lo editabas. Recarga y vuelve a intentarlo.');
  }
  const changes = [];
  for (const f of EDITABLE) {
    if (!(f.key in body)) continue;
    let v = body[f.key];
    v = v === null || v === undefined ? null : String(v).trim();
    if (v === '') v = null;
    if (f.key === 'status' && v) v = v.toUpperCase();
    if (f.choices && v && !f.choices.includes(v)) throw new HttpError(400, `Valor no válido en ${f.label}`);
    if (v && f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, `Fecha no válida en ${f.label}`);
    if (v && v.length > 4000) throw new HttpError(400, `${f.label} es demasiado largo`);
    if ((cur[f.key] ?? null) !== v) changes.push({ f, antes: cur[f.key], despues: v });
  }
  if (!changes.length) return send(res, 200, { servidor: strip(cur), sinCambios: true });
  const t = now() + '.' + String(Date.now() % 1000).padStart(3, '0');
  tx(() => {
    db.prepare(`UPDATE servidores SET ${changes.map((c) => c.f.key + ' = ?').join(', ')}, actualizado = ?, actualizado_por = ? WHERE hostname = ?`)
      .run(...changes.map((c) => c.despues), t, user.username, cur.hostname);
    const log = db.prepare('INSERT INTO cambios (hostname,fecha,usuario,origen,campo,antes,despues) VALUES (?,?,?,?,?,?,?)');
    for (const c of changes) log.run(cur.hostname, t, user.username, 'edicion', c.f.label, c.antes ?? null, c.despues);
  });
  send(res, 200, { servidor: strip(db.prepare('SELECT * FROM servidores WHERE hostname = ?').get(cur.hostname)) });
});

route('POST', '/api/importar', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const buf = await readBody(req);
  if (buf.length < 100) throw new HttpError(400, 'No se ha recibido ningún fichero');
  const nombre = decodeURIComponent(String(req.headers['x-filename'] || '')).slice(0, 200);
  const t0 = Date.now();
  try { backup.crear('precarga'); } catch (e) { console.error('No se pudo crear la copia previa a la carga:', e.message); }
  const r = importar(buf, user.username, nombre);
  send(res, 200, { ...r, ms: Date.now() - t0 });
});

route('GET', '/api/historico', async (req, res, p, user) => {
  need(user);
  const rows = db.prepare('SELECT fecha, datos FROM historico ORDER BY fecha').all().map((r) => ({ fecha: r.fecha, ...JSON.parse(r.datos) }));
  const tablas = Object.fromEntries(db.prepare('SELECT nombre, datos FROM excel_tablas').all().map((r) => [r.nombre, JSON.parse(r.datos)]));
  send(res, 200, { historico: rows, tablas });
});

route('GET', '/api/cargas', async (req, res, p, user) => {
  need(user);
  send(res, 200, { cargas: db.prepare('SELECT * FROM cargas ORDER BY id DESC LIMIT 100').all() });
});

// ---- Administración: usuarios
route('GET', '/api/usuarios', async (req, res, p, user) => {
  need(user, 'admin');
  send(res, 200, { usuarios: db.prepare('SELECT id,username,nombre,rol,activo,debe_cambiar,creado,ultimo_acceso FROM usuarios ORDER BY username').all() });
});
function validUser(b, creating) {
  const username = String(b.username || '').trim();
  if (creating && !/^[\w.\-@]{3,50}$/.test(username)) throw new HttpError(400, 'Usuario no válido (3-50 caracteres: letras, números, . - _ @)');
  if (!ROLES[b.rol]) throw new HttpError(400, 'Perfil no válido');
  if ((creating || b.password) && String(b.password || '').length < 6) throw new HttpError(400, 'La contraseña debe tener al menos 6 caracteres');
  return username;
}
route('POST', '/api/usuarios', async (req, res, p, user) => {
  need(user, 'admin');
  const b = await readJson(req);
  const username = validUser(b, true);
  if (db.prepare('SELECT 1 FROM usuarios WHERE username = ?').get(username)) throw new HttpError(409, 'Ya existe un usuario con ese nombre');
  db.prepare('INSERT INTO usuarios (username,nombre,rol,pass_hash,activo,debe_cambiar) VALUES (?,?,?,?,?,?)')
    .run(username, String(b.nombre || '').trim() || null, b.rol, hashPassword(String(b.password)), b.activo === false ? 0 : 1, b.debe_cambiar === false ? 0 : 1);
  send(res, 201, { ok: true });
});
route('PUT', '/api/usuarios/:id', async (req, res, p, user) => {
  need(user, 'admin');
  const b = await readJson(req);
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(Number(p.id));
  if (!u) throw new HttpError(404, 'Usuario no encontrado');
  validUser(b, false);
  const activo = b.activo === false ? 0 : 1;
  if (u.rol === 'admin' && (b.rol !== 'admin' || !activo)) {
    const n = db.prepare("SELECT COUNT(*) n FROM usuarios WHERE rol='admin' AND activo=1 AND id<>?").get(u.id).n;
    if (n === 0) throw new HttpError(400, 'Debe quedar al menos un administrador activo');
  }
  db.prepare('UPDATE usuarios SET nombre = ?, rol = ?, activo = ? WHERE id = ?').run(String(b.nombre || '').trim() || null, b.rol, activo, u.id);
  if (b.password) db.prepare('UPDATE usuarios SET pass_hash = ?, debe_cambiar = 1 WHERE id = ?').run(hashPassword(String(b.password)), u.id);
  if (!activo) db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(u.id);
  send(res, 200, { ok: true });
});
route('DELETE', '/api/usuarios/:id', async (req, res, p, user) => {
  need(user, 'admin');
  const id = Number(p.id);
  if (id === user.id) throw new HttpError(400, 'No puedes eliminar tu propio usuario');
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
  if (!u) throw new HttpError(404, 'Usuario no encontrado');
  if (u.rol === 'admin' && db.prepare("SELECT COUNT(*) n FROM usuarios WHERE rol='admin' AND activo=1 AND id<>?").get(id).n === 0)
    throw new HttpError(400, 'Debe quedar al menos un administrador activo');
  db.prepare('DELETE FROM usuarios WHERE id = ?').run(id);
  send(res, 200, { ok: true });
});

// ---- Administración: combos
route('POST', '/api/combos/campos', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const { campo } = await readJson(req);
  const f = COMBO_ELIGIBLE.find(item => item.key === campo);
  if (!f) throw new HttpError(400, 'Elige un campo editable de texto de obs_resumen');
  if (f.combo || activeComboFields().includes(f.key)) throw new HttpError(409, 'Ese campo ya tiene un combo');
  const values = db.prepare(`SELECT DISTINCT ${f.key} valor FROM servidores WHERE ${f.key} IS NOT NULL AND TRIM(${f.key}) <> '' ORDER BY ${f.key} COLLATE NOCASE`).all().map(row => row.valor);
  if (values.length > 500) throw new HttpError(400, 'El campo contiene demasiados valores para un combo');
  tx(() => {
    db.prepare("INSERT INTO config (clave,valor) VALUES ('combo_fields',?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor").run(JSON.stringify([...activeComboFields(), f.key]));
    const insert = db.prepare('INSERT OR IGNORE INTO combos (categoria,valor,orden) VALUES (?,?,?)');
    values.forEach((value, i) => insert.run(f.key, value, i + 1));
  });
  send(res, 201, { fields: comboFields(), comboCategories: comboCategories(), combos: combosAll() });
});
route('DELETE', '/api/combos/campos/:campo', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  if (!activeComboFields().includes(p.campo)) throw new HttpError(404, 'Combo configurable no encontrado');
  tx(() => {
    db.prepare("UPDATE config SET valor=? WHERE clave='combo_fields'").run(JSON.stringify(activeComboFields().filter(key => key !== p.campo)));
    db.prepare('DELETE FROM combos WHERE categoria=?').run(p.campo);
  });
  send(res, 200, { ok: true });
});
route('POST', '/api/combos', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const { categoria, valor } = await readJson(req);
  if (!comboCategories()[categoria]) throw new HttpError(400, 'Categoría no válida');
  const v = String(valor || '').trim();
  if (!v || v.length > 200) throw new HttpError(400, 'Valor no válido');
  if (db.prepare('SELECT 1 FROM combos WHERE categoria = ? AND valor = ?').get(categoria, v)) throw new HttpError(409, 'Ese valor ya existe');
  const max = db.prepare('SELECT COALESCE(MAX(orden),0) m FROM combos WHERE categoria = ?').get(categoria).m;
  db.prepare('INSERT INTO combos (categoria,valor,orden) VALUES (?,?,?)').run(categoria, v, max + 1);
  send(res, 201, { combos: combosAll() });
});
route('PUT', '/api/combos/:id', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const { valor, propagar } = await readJson(req);
  const c = db.prepare('SELECT * FROM combos WHERE id = ?').get(Number(p.id));
  if (!c) throw new HttpError(404, 'Valor no encontrado');
  const v = String(valor || '').trim();
  if (!v || v.length > 200) throw new HttpError(400, 'Valor no válido');
  if (v !== c.valor && db.prepare('SELECT 1 FROM combos WHERE categoria = ? AND valor = ?').get(c.categoria, v)) throw new HttpError(409, 'Ese valor ya existe');
  let afectados = 0;
  tx(() => {
    db.prepare('UPDATE combos SET valor = ? WHERE id = ?').run(v, c.id);
    const f = comboField(c.categoria);
    if (propagar && f && v !== c.valor) {
      afectados = db.prepare(`UPDATE servidores SET ${f.key} = ? WHERE ${f.key} = ?`).run(v, c.valor).changes;
    }
  });
  send(res, 200, { combos: combosAll(), afectados });
});
route('DELETE', '/api/combos/:id', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const c = db.prepare('SELECT * FROM combos WHERE id = ?').get(Number(p.id));
  if (!c) throw new HttpError(404, 'Valor no encontrado');
  db.prepare('DELETE FROM combos WHERE id = ?').run(c.id);
  send(res, 200, { combos: combosAll() });
});
route('POST', '/api/combos/orden', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const { ids } = await readJson(req);
  if (!Array.isArray(ids)) throw new HttpError(400, 'Orden no válido');
  const up = db.prepare('UPDATE combos SET orden = ? WHERE id = ?');
  tx(() => ids.forEach((id, i) => up.run(i + 1, Number(id))));
  send(res, 200, { combos: combosAll() });
});
route('GET', '/api/combos/uso', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const out = {};
  for (const f of comboFields().filter((x) => x.combo)) {
    out[f.combo] = Object.fromEntries(db.prepare(`SELECT ${f.key} v, COUNT(*) n FROM servidores WHERE ${f.key} IS NOT NULL GROUP BY ${f.key}`).all().map((r) => [r.v, r.n]));
  }
  out.so_cuadro = Object.fromEntries(db.prepare('SELECT so v, COUNT(*) n FROM servidores WHERE so IS NOT NULL GROUP BY so').all().map((r) => [r.v, r.n]));
  send(res, 200, { uso: out });
});

// ---- Cuadro de mando configurable (widgets)
route('GET', '/api/dashboard', async (req, res, p, user) => {
  need(user);
  const r = db.prepare("SELECT valor FROM config WHERE clave = 'dashboard'").get();
  send(res, 200, { widgets: r ? JSON.parse(r.valor) : null });
});
route('PUT', '/api/dashboard', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  const { widgets } = await readJson(req);
  const validation = validateDashboard(widgets);
  if (validation) throw new HttpError(400, validation);
  const json = JSON.stringify(widgets);
  if (json.length > 200000) throw new HttpError(400, 'Configuración demasiado grande');
  db.prepare("INSERT INTO config (clave,valor) VALUES ('dashboard',?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor").run(json);
  send(res, 200, { ok: true });
});
route('DELETE', '/api/dashboard', async (req, res, p, user) => {
  need(user, 'admin', 'editor');
  db.prepare("DELETE FROM config WHERE clave = 'dashboard'").run();
  send(res, 200, { ok: true });
});

// ---- Copias de seguridad (admin)
route('GET', '/api/backups', async (req, res, p, user) => {
  need(user, 'admin');
  send(res, 200, { copias: backup.listar(), config: backup.getCfg(), carpeta: backup.BK_DIR });
});
route('POST', '/api/backups', async (req, res, p, user) => {
  need(user, 'admin');
  send(res, 201, { copia: backup.crear('manual') });
});
route('PUT', '/api/backups/config', async (req, res, p, user) => {
  need(user, 'admin');
  send(res, 200, { config: backup.setCfg(await readJson(req)) });
});
route('GET', '/api/backups/:name', async (req, res, p, user) => {
  need(user, 'admin');
  const f = backup.ruta(p.name);
  if (!f) throw new HttpError(404, 'Copia no encontrada');
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="obsolescencia_${p.name}"`,
    'Content-Length': fs.statSync(f).size, 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
route('POST', '/api/backups/:name/restaurar', async (req, res, p, user) => {
  need(user, 'admin');
  const r = backup.restaurar(p.name);
  send(res, 200, { ok: true, ...r });
});
route('DELETE', '/api/backups/:name', async (req, res, p, user) => {
  need(user, 'admin');
  if (!backup.eliminar(p.name)) throw new HttpError(404, 'Copia no encontrada');
  send(res, 200, { ok: true });
});

// ---------------- Servidor ----------------
function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC, pathname));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Prohibido' });
  if (pathname === '/') file = path.join(PUBLIC, 'index.html');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: 'Archivo no encontrado' });
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000' : 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  if (pathname === '/') return res.end(fs.readFileSync(file, 'utf8').replaceAll('__BASE_PATH__', BASE_PATH).replaceAll('__APP_VERSION__', APP_VERSION));
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'Dirección no válida'); }
    if (BASE_PATH) {
      if (pathname !== BASE_PATH && !pathname.startsWith(BASE_PATH + '/')) throw new HttpError(404, 'Ruta no encontrada');
      pathname = pathname.slice(BASE_PATH.length) || '/';
    }
    if (pathname.startsWith('/api/')) {
      // Protección CSRF básica: las peticiones que modifican deben venir de la propia app
      if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'obs') throw new HttpError(403, 'Petición no permitida');
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = pathname.match(r.re);
        if (!m) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
        return await r.handler(req, res, params, sessionUser(req), url);
      }
      throw new HttpError(404, 'Ruta no encontrada');
    }
    serveStatic(req, res, pathname);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(new Date().toISOString(), e);
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'Error interno: ' + e.message : e.message });
  }
});

// Carga inicial: si la BD está vacía y existe el Excel junto a la aplicación, se importa automáticamente.
(function cargaInicial() {
  if (db.prepare('SELECT COUNT(*) n FROM servidores').get().n > 0) return;
  const xl = process.env.EXCEL_INICIAL || path.join(__dirname, '..', 'cuadro_mando_sinUsuario.xlsm');
  if (!fs.existsSync(xl)) return;
  try {
    const r = importar(fs.readFileSync(xl), 'sistema', path.basename(xl));
    console.log(`Carga inicial de ${path.basename(xl)}: ${r.nuevos} servidores, ${r.historico} fechas de histórico`);
  } catch (e) { console.error('Error en la carga inicial del Excel:', e.message); }
})();

backup.iniciarProgramador();

server.listen(PORT, HOST, () => {
  console.log(`Cuadro de mando de Obsolescencia escuchando en http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
