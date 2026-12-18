'use strict';
// Copias de seguridad de la base de datos SQLite (VACUUM INTO) + programación diaria.
const fs = require('node:fs');
const path = require('node:path');
const { db, DB_DIR, tx } = require('./db');

const BK_DIR = process.env.BACKUP_DIR || path.join(DB_DIR, 'backups');
fs.mkdirSync(BK_DIR, { recursive: true });
const NAME_RE = /^(manual|auto|precarga|prerestaurar)_\d{8}_\d{6}\.db$/;
const DEFAULTS = { activo: true, hora: '02:00', conservar: 14 };

const getCfg = () => {
  const r = db.prepare("SELECT valor FROM config WHERE clave = 'backup'").get();
  return { ...DEFAULTS, ...(r ? JSON.parse(r.valor) : {}) };
};
function setCfg(c) {
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(c.hora) ? c.hora : DEFAULTS.hora;
  const conservar = Math.max(1, Math.min(365, parseInt(c.conservar, 10) || DEFAULTS.conservar));
  const v = { activo: !!c.activo, hora, conservar };
  db.prepare("INSERT INTO config (clave,valor) VALUES ('backup',?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor").run(JSON.stringify(v));
  return v;
}

const stamp = () => new Date().toLocaleString('sv-SE').replace(/[-:]/g, '').replace(' ', '_');

function crear(tipo = 'manual') {
  let name = `${tipo}_${stamp()}.db`;
  let file = path.join(BK_DIR, name);
  for (let i = 1; fs.existsSync(file); i++) { // misma hora al segundo
    name = `${tipo}_${stamp().slice(0, -2)}${String(i).padStart(2, '0')}.db`; file = path.join(BK_DIR, name);
  }
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  podar();
  return info(name);
}

function info(name) {
  const st = fs.statSync(path.join(BK_DIR, name));
  const m = name.match(/^(\w+?)_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
  return { nombre: name, tipo: m[1], fecha: `${m[2]}-${m[3]}-${m[4]} ${m[5]}:${m[6]}:${m[7]}`, bytes: st.size };
}

function listar() {
  return fs.readdirSync(BK_DIR).filter((n) => NAME_RE.test(n)).map(info).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.nombre.localeCompare(a.nombre));
}

// Las copias manuales no se borran solas; del resto se conservan las N más recientes de cada tipo.
function podar() {
  const n = getCfg().conservar;
  const all = listar();
  for (const tipo of ['auto', 'precarga', 'prerestaurar']) {
    all.filter((b) => b.tipo === tipo).slice(n).forEach((b) => fs.rmSync(path.join(BK_DIR, b.nombre), { force: true }));
  }
}

function ruta(name) {
  if (!NAME_RE.test(name)) return null;
  const f = path.join(BK_DIR, name);
  return fs.existsSync(f) ? f : null;
}

function eliminar(name) {
  const f = ruta(name);
  if (!f) return false;
  fs.rmSync(f); return true;
}

// Restaura copiando el contenido de cada tabla desde la copia (la BD sigue abierta).
const TABLAS = ['usuarios', 'servidores', 'combos', 'historico', 'excel_tablas', 'cambios', 'cargas', 'config'];
function restaurar(name) {
  const f = ruta(name);
  if (!f) throw new Error('Copia no encontrada');
  const previa = crear('prerestaurar');
  db.exec(`ATTACH DATABASE '${f.replace(/'/g, "''")}' AS bk`);
  try {
    const bkTables = new Set(db.prepare("SELECT name FROM bk.sqlite_master WHERE type='table'").all().map((r) => r.name));
    if (!bkTables.has('servidores') || !bkTables.has('usuarios')) throw new Error('El fichero no es una copia válida de esta aplicación');
    db.exec('PRAGMA foreign_keys = OFF');
    tx(() => {
      for (const t of TABLAS) {
        if (!bkTables.has(t)) continue;
        const cur = db.prepare(`PRAGMA main.table_info(${t})`).all().map((c) => c.name);
        const bkc = new Set(db.prepare(`PRAGMA bk.table_info(${t})`).all().map((c) => c.name));
        const cols = cur.filter((c) => bkc.has(c)).join(',');
        db.exec(`DELETE FROM main.${t}`);
        db.exec(`INSERT INTO main.${t} (${cols}) SELECT ${cols} FROM bk.${t}`);
      }
      db.exec('DELETE FROM sesiones WHERE usuario_id NOT IN (SELECT id FROM usuarios)');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('DETACH DATABASE bk');
  }
  return { previa: previa.nombre };
}

// Programador: comprueba cada minuto si toca la copia diaria.
function iniciarProgramador() {
  const tick = () => {
    try {
      const c = getCfg();
      if (!c.activo) return;
      const now = new Date();
      const hhmm = now.toTimeString().slice(0, 5);
      const hoy = now.toLocaleDateString('sv-SE').replace(/-/g, '');
      if (hhmm < c.hora) return;
      if (listar().some((b) => b.tipo === 'auto' && b.nombre.includes(`_${hoy}_`))) return;
      const b = crear('auto');
      console.log(`Copia automática creada: ${b.nombre}`);
    } catch (e) { console.error('Error en la copia automática:', e.message); }
  };
  setTimeout(tick, 5000);
  setInterval(tick, 60 * 1000).unref?.();
}

module.exports = { crear, listar, ruta, eliminar, restaurar, getCfg, setCfg, iniciarProgramador, BK_DIR };
