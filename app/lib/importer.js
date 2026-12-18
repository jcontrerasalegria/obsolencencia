'use strict';
const { openWorkbook } = require('./xlsx');
const { FIELDS } = require('./fields');
const { db, tx } = require('./db');

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function normValue(v, f) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') v = v ? '1' : '0';
  if (f.type === 'num') {
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  }
  let s = typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6)) : String(v);
  s = s.replace(/\r/g, '').trim();
  if (s === '' || /^#(N\/A|VALUE!|REF!|DIV\/0!|NAME\?|NULL!|NUM!)$/i.test(s)) return null;
  if (f.type === 'date' && /^1899-12-3[01]$|^1900-01-0[01]$/.test(s)) return null; // fecha "0" de Excel
  return s;
}

function same(a, b, f) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (f.type === 'num') return Math.abs(Number(a) - Number(b)) < 0.005;
  return String(a) === String(b);
}

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const r = rows[i] || [];
    const n = r.map(norm);
    if (n.includes('c_imagen') && n.includes('c_so')) return i;
  }
  return -1;
}

function parseResumen(rows) {
  const h = findHeaderRow(rows);
  if (h < 0) throw new Error('No se encuentra la tabla tb_resumen (cabecera con "c_imagen") en la hoja obs_resumen');
  const header = rows[h].map(norm);
  const map = FIELDS.map((f) => ({ f, idx: header.indexOf(norm(f.header)) })).filter((m) => m.idx >= 0);
  const hostIdx = header.indexOf('c_imagen');
  const out = new Map();
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const host = normValue(r[hostIdx], {});
    if (!host) continue;
    const rec = {};
    for (const { f, idx } of map) rec[f.key] = normValue(r[idx], f);
    rec.hostname = host.toUpperCase();
    out.set(rec.hostname, rec); // si hubiera duplicados, gana la última fila
  }
  return { records: [...out.values()], columnas: map.map((m) => m.f.header) };
}

function parseHistorico(rows) {
  if (!rows) return [];
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i] || [];
    const c = r.findIndex((v) => norm(v) === 'date');
    if (c < 0 || norm(r[c + 1]) !== '2000') continue;
    const heads = [];
    for (let j = c + 1; j < r.length && r[j] !== null && r[j] !== undefined && r[j] !== ''; j++) heads.push(String(r[j]));
    const out = [];
    for (let k = i + 1; k < rows.length; k++) {
      const row = rows[k] || [];
      const d = row[c];
      if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        if (d === 'Promedio' || (d == null && !row[c + 1] && row[c + 1] !== 0)) break;
        continue;
      }
      const datos = {};
      heads.forEach((hd, j) => { const v = row[c + 1 + j]; datos[hd] = typeof v === 'number' ? v : (v == null ? null : Number(v)); });
      out.push({ fecha: d, datos });
    }
    return out;
  }
  return [];
}

// Tabla "Crowdstrike" de obs_análisis (viene de las hojas av_*, no de obs_resumen): se copia tal cual.
function parseCrowdstrike(rows) {
  if (!rows) return null;
  for (let i = 0; i < Math.min(rows.length, 80); i++) {
    const r = rows[i] || [];
    for (let c = 0; c < r.length; c++) {
      if (norm(r[c]) !== 'crowdstrike') continue;
      const hdr = rows[i + 1] || [];
      const cols = [];
      let j = c;
      while (j < c + 3 && (hdr[j] == null || hdr[j] === '')) j++; // primera cabecera no vacía
      for (; j < hdr.length && hdr[j] != null && hdr[j] !== ''; j++) cols.push({ j, name: String(hdr[j]) });
      if (!cols.some((x) => norm(x.name) === 'windows')) continue;
      const filas = [];
      for (let k = i + 2; k < Math.min(rows.length, i + 8); k++) {
        const row = rows[k] || [];
        const vals = cols.map((x) => row[x.j]);
        if (vals.every((v) => v == null || v === '')) break;
        filas.push({ label: row[c - 1] == null || row[c - 1] === '' ? 'Total' : String(row[c - 1]), valores: vals.map((v) => (typeof v === 'number' ? v : null)) });
      }
      return { columnas: cols.map((x) => x.name), filas };
    }
  }
  return null;
}

function importar(buffer, usuario, fichero) {
  const wb = openWorkbook(buffer);
  const resumen = wb.readSheet('obs_resumen');
  if (!resumen) throw new Error('El Excel no contiene la hoja "obs_resumen"');
  const { records } = parseResumen(resumen);
  if (!records.length) throw new Error('La hoja obs_resumen no contiene servidores');
  const analisis = wb.readSheet('obs_análisis');
  const hist = parseHistorico(analisis);
  const crowd = parseCrowdstrike(analisis);

  const keys = FIELDS.map((f) => f.key);
  const now = new Date().toLocaleString('sv-SE').replace('T', ' ');
  const sel = db.prepare('SELECT * FROM servidores WHERE hostname = ?');
  const ins = db.prepare(`INSERT INTO servidores (${keys.join(',')},creado,actualizado,actualizado_por,en_ultima_carga,excel_snapshot)
    VALUES (${keys.map(() => '?').join(',')},?,?,?,1,?)`);
  const logC = db.prepare('INSERT INTO cambios (hostname,fecha,usuario,origen,campo,antes,despues) VALUES (?,?,?,?,?,?,?)');
  const mark = db.prepare('UPDATE servidores SET en_ultima_carga = 1, excel_snapshot = ? WHERE hostname = ?');

  const res = { total: records.length, nuevos: 0, actualizados: 0, sin_cambios: 0, historico: 0, listaNuevos: [], listaActualizados: [] };

  tx(() => {
    db.exec('UPDATE servidores SET en_ultima_carga = 0');
    for (const rec of records) {
      const cur = sel.get(rec.hostname);
      const snap = JSON.stringify(rec);
      if (!cur) {
        ins.run(...keys.map((k) => rec[k] ?? null), now, now, usuario, snap);
        logC.run(rec.hostname, now, usuario, 'carga', null, null, 'Alta desde Excel');
        res.nuevos++; res.listaNuevos.push(rec.hostname);
        continue;
      }
      // Lo último que se importó del Excel para este servidor. Solo se aplica un campo si en el Excel
      // ha cambiado respecto a la carga anterior ("datos nuevos"); así no se pisan las ediciones hechas en la app.
      let prev = null;
      try { prev = cur.excel_snapshot ? JSON.parse(cur.excel_snapshot) : null; } catch { prev = null; }
      const changes = [];
      for (const f of FIELDS) {
        if (f.key === 'hostname') continue;
        const nv = rec[f.key];
        if (nv === null || nv === undefined) continue; // las celdas vacías no borran datos
        if (prev && same(prev[f.key], nv, f)) continue; // sin novedad en el Excel
        if (!same(cur[f.key], nv, f)) changes.push({ f, antes: cur[f.key], despues: nv });
      }
      if (changes.length) {
        const sets = changes.map((c) => `${c.f.key} = ?`).join(', ');
        db.prepare(`UPDATE servidores SET ${sets}, actualizado = ?, actualizado_por = ?, en_ultima_carga = 1, excel_snapshot = ? WHERE hostname = ?`)
          .run(...changes.map((c) => c.despues), now, usuario, snap, rec.hostname);
        for (const c of changes) logC.run(rec.hostname, now, usuario, 'carga', c.f.label, c.antes == null ? null : String(c.antes), String(c.despues));
        res.actualizados++; res.listaActualizados.push({ hostname: rec.hostname, campos: changes.map((c) => c.f.label) });
      } else {
        mark.run(snap, rec.hostname);
        res.sin_cambios++;
      }
    }

    // Histórico de evolución (obs_análisis)
    const selH = db.prepare('SELECT datos FROM historico WHERE fecha = ?');
    const upH = db.prepare('INSERT INTO historico (fecha,datos) VALUES (?,?) ON CONFLICT(fecha) DO UPDATE SET datos = excluded.datos');
    for (const h of hist) {
      const j = JSON.stringify(h.datos);
      const cur = selH.get(h.fecha);
      if (!cur || cur.datos !== j) { upH.run(h.fecha, j); res.historico++; }
    }

    if (crowd) {
      db.prepare(`INSERT INTO excel_tablas (nombre,datos,fecha) VALUES ('crowdstrike',?,?)
        ON CONFLICT(nombre) DO UPDATE SET datos = excluded.datos, fecha = excluded.fecha`).run(JSON.stringify(crowd), now);
    }

    // Nuevos valores de combos que vengan en el Excel
    let activeFields = [];
    try { activeFields = JSON.parse(db.prepare("SELECT valor FROM config WHERE clave='combo_fields'").get()?.valor || '[]'); } catch { /* sin configuración */ }
    for (const f of FIELDS.filter((x) => x.combo || activeFields.includes(x.key))) {
      const category = f.combo || f.key;
      const vals = db.prepare(`SELECT DISTINCT ${f.key} v FROM servidores WHERE ${f.key} IS NOT NULL AND ${f.key} <> ''`).all().map((r) => r.v);
      const max = db.prepare('SELECT COALESCE(MAX(orden),0) m FROM combos WHERE categoria = ?').get(category).m;
      const insC = db.prepare('INSERT OR IGNORE INTO combos (categoria,valor,orden) VALUES (?,?,?)');
      let o = max;
      for (const v of vals.sort((a, b) => a.localeCompare(b, 'es'))) {
        if (insC.run(category, v, o + 1).changes) o++;
      }
    }

    db.prepare('INSERT INTO cargas (fecha,usuario,fichero,total,nuevos,actualizados,sin_cambios,historico) VALUES (?,?,?,?,?,?,?,?)')
      .run(now, usuario, fichero || null, res.total, res.nuevos, res.actualizados, res.sin_cambios, res.historico);
  });
  return res;
}

module.exports = { importar };
