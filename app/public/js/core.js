'use strict';
/* Utilidades comunes */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = (n) => (n ?? 0).toLocaleString('es-ES');
const fmtPct = (n) => (Number.isFinite(n) ? n.toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '0') + ' %';
const fmtDate = (d) => {
  if (!d) return '';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d);
};
const fmtDateTime = (d) => { if (!d) return ''; const [a, b] = String(d).split(' '); return fmtDate(a) + (b ? ' ' + b.slice(0, 5) : ''); };
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const ICONS = {
  table: '<path d="M3 3h18v18H3z"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  sort: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
};
const ico = (n, cls = '') => `<svg class="svg-ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* Estado global */
const App = { user: null, meta: null, servidores: null, historico: null, route: null };
const can = { write: () => ['admin', 'editor'].includes(App.user?.rol), admin: () => App.user?.rol === 'admin' };

async function api(path, opts = {}) {
  const headers = { 'X-Requested-With': 'obs', ...(opts.headers || {}) };
  let body = opts.body;
  if (body && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json'; body = JSON.stringify(body);
  }
  const r = await fetch((window.APP_BASE_PATH || '') + path, { method: opts.method || 'GET', headers, body, credentials: 'same-origin' });
  let data = {};
  try { data = await r.json(); } catch { /* */ }
  if (r.status === 401 && path !== '/api/login') { App.user = null; renderLogin(); throw new Error(data.error || 'Sesión caducada'); }
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
}

function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), err ? 6000 : 3500);
}

/* Modal genérico */
function openModal({ title, sub = '', body = '', foot = '', wide = false, onMount, onClose }) {
  closeModal();
  const bd = document.createElement('div'); bd.className = 'backdrop modal-bd'; bd.id = 'm-bd';
  const m = document.createElement('div'); m.className = 'modal' + (wide ? ' wide' : ''); m.id = 'm-box';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  m._onClose = onClose;
  m.innerHTML = `<div class="modal-h"><h3>${esc(title)}</h3>${sub ? `<p>${sub}</p>` : ''}</div>
    <div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}`;
  document.body.append(bd, m);
  bd.addEventListener('click', () => { if (!m.dataset.locked) closeModal(); });
  if (onMount) onMount(m);
  const f = m.querySelector('input:not([type=hidden]),select,textarea'); if (f) f.focus();
  return m;
}
function closeModal() { const m = $('#m-box'); const onClose = m?._onClose; $('#m-bd')?.remove(); m?.remove(); onClose?.(); }

function confirmDialog(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    const m = openModal({ title, sub: text, onClose: () => resolve(false), foot: `<button class="btn" data-a="no">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="ok">${esc(okLabel)}</button>` });
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); resolve(false); };
    m.querySelector('[data-a=ok]').onclick = () => { resolve(true); closeModal(); };
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('#m-box') && !$('#m-box').dataset.locked) return closeModal();
  if ($('#drawer')) $('#d-x')?.click();
});
window.addEventListener('beforeunload', (e) => {
  if (App.isDirty?.()) { e.preventDefault(); e.returnValue = ''; }
});

/* Datos compartidos */
async function loadMeta() { App.meta = await api('/api/meta'); return App.meta; }
async function loadServidores(force = false) {
  if (!App.servidores || force) App.servidores = (await api('/api/servidores')).servidores;
  return App.servidores;
}
async function loadHistorico(force = false) {
  if (!App.historico || force) { const r = await api('/api/historico'); App.historico = r.historico; App.tablasExcel = r.tablas || {}; }
  return App.historico;
}
const comboValues = (cat) => (App.meta?.combos || []).filter((c) => c.categoria === cat)
  .map((c) => c.valor).sort((a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' }));
const fieldByKey = (k) => App.meta.fields.find((f) => f.key === k);

/* Agrupación S.O del cuadro de mando: los S.O fuera del combo -> OTHERS */
function soGrupo(so) { return comboValues('so_cuadro').includes(so) ? so : 'OTHERS'; }

function badgeSituacion(v) {
  if (!v) return '<span class="badge none">Sin asignar</span>';
  const n = norm(v);
  let c = '';
  if (n.includes('proyecto')) c = 'info';
  else if (n.includes('sunset') || n.includes('decom')) c = 'ok';
  else if (n.includes('excepcion') || n.includes('mantener')) c = 'dark';
  else if (n.includes('estudio') || n.includes('planificar') || n.includes('cmdb')) c = 'med';
  return `<span class="badge ${c}">${esc(v)}</span>`;
}
function badgeStatus(v) {
  if (!v) return '';
  const c = v === 'OPERATING' ? '' : v === 'SUNSET' ? 'crit' : 'med';
  return `<span class="badge ${c}"><span class="dot"></span>${esc(v)}</span>`;
}

function downloadCSV(name, headers, rows) {
  const q = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [headers.map(q).join(';'), ...rows.map((r) => r.map(q).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Dimensiones y filtros (compartidos por el cuadro de mando y el listado) ---------- */
const flagTxt = (v) => (v === '1' ? 'Instalado' : 'No instalado');
const DIMS = {
  so_grupo: { label: 'S.O (grupo cuadro)', short: 'S.O', get: (s) => soGrupo(s.so), order: () => [...comboValues('so_cuadro'), 'OTHERS'] },
  so: { label: 'S.O', get: (s) => s.so || '' },
  ver_so: { label: 'Versión S.O', get: (s) => (s.ver_so ? String(s.ver_so).toLowerCase() : '') },
  status: { label: 'Estado', get: (s) => s.status || '', order: () => ['OPERATING', 'BUILD', 'SUNSET'] },
  situacion: { label: 'Situación', empty: 'Sin situación', get: (s) => s.situacion || '', order: () => ['', ...comboValues('situacion')] },
  responsable: { label: 'Responsable', get: (s) => s.responsable || '', order: () => comboValues('responsable') },
  seccion_resp: { label: 'Sección resp.', get: (s) => s.seccion_resp || '', order: () => comboValues('seccion_resp') },
  iniciativa: { label: 'Iniciativa', get: (s) => s.iniciativa || '', order: () => comboValues('iniciativa') },
  entorno: { label: 'Entorno', get: (s) => s.entorno || '' },
  managedby: { label: 'Gestionado por', get: (s) => s.managedby || '' },
  customer: { label: 'Cliente', get: (s) => s.customer || '' },
  classdesc: { label: 'Clase', get: (s) => s.classdesc || '' },
  type: { label: 'Tipo', get: (s) => s.type || '', order: () => ['APPLIANCE', 'SERVER', 'WORKSTATION'] },
  computer_type: { label: 'Tipo equipo', get: (s) => s.computer_type || '' },
  consumos: { label: 'Consumos', get: (s) => s.consumos || '', order: () => ['NO', 'SI'] },
  dmz: { label: 'DMZ', get: (s) => s.dmz || '', order: () => ['NO', 'SI'] },
  cluster: { label: 'Cluster', get: (s) => s.cluster || '' },
  cdw: { label: 'Crowdstrike', get: (s) => flagTxt(s.cdw) },
  deep: { label: 'Deep Security', get: (s) => flagTxt(s.deep) },
  dynatrace: { label: 'Dynatrace', get: (s) => flagTxt(s.dynatrace) },
  sep: { label: 'SEP', get: (s) => s.sep || '' },
  funcionalidad: { label: 'Funcionalidad', get: (s) => s.funcionalidad || '' },
  hostname: { label: 'Hostname', get: (s) => s.hostname || '' },
};
const OPS = { es: 'es', no_es: 'no es', contiene: 'contiene', en: 'está en (lista ,)', vacio: 'está vacío', no_vacio: 'no está vacío' };
const dimValues = (k, rows = App.servidores || []) => {
  const d = DIMS[k]; const present = [...new Set(rows.map(d.get))];
  const ord = d.order ? d.order() : [];
  return [...ord.filter((v) => present.includes(v)), ...present.filter((v) => !ord.includes(v)).sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }))];
};
const dimLabel = (v, dim) => (v === '' || v == null ? '— ' + (DIMS[dim]?.empty || 'Sin valor') : v);

function matchCond(s, c) {
  const d = DIMS[c.campo]; if (!d) return true;
  const v = norm(d.get(s)); const x = norm(c.valor ?? '').trim();
  switch (c.op) {
    case 'es': return v === x;
    case 'no_es': return v !== x;
    case 'contiene': return v.includes(x);
    case 'en': return x.split(',').map((t) => t.trim()).filter(Boolean).includes(v);
    case 'vacio': return v === '';
    case 'no_vacio': return v !== '';
    default: return true;
  }
}
function matchFiltro(s, f) {
  if (!f) return true;
  if (f.estado && s.status !== f.estado) return false;
  return (f.conds || []).every((c) => matchCond(s, c));
}
function describeFiltro(f) {
  if (!f) return '';
  const parts = [];
  if (f.estado) parts.push(`Estado es ${f.estado}`);
  for (const c of f.conds || []) parts.push(`${DIMS[c.campo]?.label || c.campo} ${OPS[c.op] || c.op}${['vacio', 'no_vacio'].includes(c.op) ? '' : ' «' + c.valor + '»'}`);
  return parts.join(' · ');
}
