'use strict';
const { FIELDS } = require('./fields');
const TYPES = new Set(['kpi', 'tabla', 'barras', 'donut', 'evolucion', 'lista', 'excel']);
const DIMS = new Set([...FIELDS.map(f => f.key), 'so_grupo']);
const OPS = new Set(['es', 'no_es', 'contiene', 'en', 'vacio', 'no_vacio']);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
function validateDashboard(widgets) {
  if (!Array.isArray(widgets) || widgets.length > 100) return 'Se esperaba una lista de hasta 100 bloques';
  for (const [index, w] of widgets.entries()) {
    const fail = message => `Bloque ${index + 1}: ${message}`;
    if (!object(w) || !TYPES.has(w.tipo)) return fail('tipo de bloque no válido');
    if (w.titulo !== undefined && (typeof w.titulo !== 'string' || w.titulo.length > 300)) return fail('título no válido');
    if (!Number.isInteger(w.ancho) || w.ancho < 1 || w.ancho > 6) return fail('elige un tamaño de 1 a 6');
    if (w.tipo === 'tabla') {
      if (!DIMS.has(w.filas)) return fail('elige el campo de las filas');
      if (!Array.isArray(w.columnas) || w.columnas.length > 2 || w.columnas.some(c => !DIMS.has(c))) return fail('columnas no válidas');
      if (new Set(w.columnas).size !== w.columnas.length) return fail('los dos grupos de columnas deben usar campos diferentes');
    }
    if (['barras', 'donut'].includes(w.tipo) && !DIMS.has(w.dim)) return fail('elige un campo para agrupar');
    if (w.tipo === 'lista' && w.campos && (!Array.isArray(w.campos) || w.campos.some(c => !FIELDS.some(f => f.key === c)))) return fail('campos de lista no válidos');
    for (const key of ['top', 'limite']) if (w[key] !== undefined && (!Number.isInteger(w[key]) || w[key] < 1 || w[key] > 2000)) return fail(`${key === 'top' ? 'cantidad de grupos' : 'límite de filas'} no válido`);
    for (const f of [w.filtro, w.base]) {
      if (f === undefined) continue;
      if (!object(f)) return fail('filtro no válido');
      if (f.estado && !['OPERATING', 'BUILD', 'SUNSET'].includes(f.estado)) return fail('estado no válido');
      if (f.conds !== undefined && (!Array.isArray(f.conds) || f.conds.some(c => !object(c) || !DIMS.has(c.campo) || !OPS.has(c.op) || (c.valor !== undefined && typeof c.valor !== 'string')))) return fail('revisa los campos y condiciones del filtro');
    }
    if (w.tableLayout !== undefined) {
      if (!object(w.tableLayout)) return fail('configuración de filas y columnas no válida');
      for (const [axis, config] of Object.entries(w.tableLayout)) {
        if (!/^(row|col):/.test(axis) || !DIMS.has(axis.slice(4)) || !object(config)) return fail('configuración de filas y columnas no válida');
        for (const key of ['hidden', 'order']) if (config[key] !== undefined && (!Array.isArray(config[key]) || config[key].some(v => typeof v !== 'string'))) return fail('orden o visibilidad no válidos');
        if (config.labels !== undefined && (!object(config.labels) || Object.values(config.labels).some(v => typeof v !== 'string'))) return fail('nombres de filas o columnas no válidos');
      }
    }
  }
  return null;
}
module.exports = { validateDashboard };
