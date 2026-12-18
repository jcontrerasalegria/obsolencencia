'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { FIELDS, COMBO_SEED } = require('./fields');

const DB_DIR = process.env.DB_DIR || path.join(__dirname, '..', '..', 'data');
fs.mkdirSync(DB_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DB_DIR, 'app.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');

const cols = FIELDS.filter((f) => f.key !== 'hostname')
  .map((f) => `${f.key} ${f.type === 'num' ? 'REAL' : 'TEXT'}`).join(',\n  ');

db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nombre TEXT,
  rol TEXT NOT NULL CHECK (rol IN ('admin','editor','lector')),
  pass_hash TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1,
  debe_cambiar INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  ultimo_acceso TEXT
);
CREATE TABLE IF NOT EXISTS sesiones (
  token TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS servidores (
  hostname TEXT PRIMARY KEY COLLATE NOCASE,
  ${cols},
  creado TEXT,
  actualizado TEXT,
  actualizado_por TEXT,
  en_ultima_carga INTEGER NOT NULL DEFAULT 1,
  excel_snapshot TEXT
);
CREATE TABLE IF NOT EXISTS combos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  categoria TEXT NOT NULL,
  valor TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  UNIQUE (categoria, valor)
);
CREATE TABLE IF NOT EXISTS historico (
  fecha TEXT PRIMARY KEY,
  datos TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS config (
  clave TEXT PRIMARY KEY,
  valor TEXT
);
CREATE TABLE IF NOT EXISTS excel_tablas (
  nombre TEXT PRIMARY KEY,
  datos TEXT NOT NULL,
  fecha TEXT
);
CREATE TABLE IF NOT EXISTS cambios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hostname TEXT NOT NULL,
  fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  usuario TEXT,
  origen TEXT NOT NULL,
  campo TEXT,
  antes TEXT,
  despues TEXT
);
CREATE INDEX IF NOT EXISTS ix_cambios_host ON cambios(hostname);
CREATE TABLE IF NOT EXISTS cargas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  usuario TEXT,
  fichero TEXT,
  total INTEGER, nuevos INTEGER, actualizados INTEGER, sin_cambios INTEGER, historico INTEGER
);
`);

// Migración ligera: añade columnas nuevas si se amplía FIELDS
const existing = new Set(db.prepare('PRAGMA table_info(servidores)').all().map((c) => c.name));
if (!existing.has('excel_snapshot')) db.exec('ALTER TABLE servidores ADD COLUMN excel_snapshot TEXT');
if (!db.prepare('PRAGMA table_info(usuarios)').all().some((c) => c.name === 'preferencias')) db.exec('ALTER TABLE usuarios ADD COLUMN preferencias TEXT');
for (const f of FIELDS) {
  if (!existing.has(f.key)) db.exec(`ALTER TABLE servidores ADD COLUMN ${f.key} ${f.type === 'num' ? 'REAL' : 'TEXT'}`);
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${h}`;
}
function verifyPassword(pw, stored) {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const calc = crypto.scryptSync(pw, salt, 64);
  const buf = Buffer.from(h, 'hex');
  return buf.length === calc.length && crypto.timingSafeEqual(buf, calc);
}

// Semillas
if (db.prepare('SELECT COUNT(*) n FROM usuarios').get().n === 0) {
  db.prepare('INSERT INTO usuarios (username,nombre,rol,pass_hash,debe_cambiar) VALUES (?,?,?,?,0)')
    .run('admin', 'Administrador', 'admin', hashPassword('admin'));
}
const insCombo = db.prepare('INSERT OR IGNORE INTO combos (categoria,valor,orden) VALUES (?,?,?)');
for (const [cat, vals] of Object.entries(COMBO_SEED)) {
  if (db.prepare('SELECT COUNT(*) n FROM combos WHERE categoria=?').get(cat).n === 0) {
    vals.forEach((v, i) => insCombo.run(cat, v, i + 1));
  }
}

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, tx, hashPassword, verifyPassword, DB_DIR };
