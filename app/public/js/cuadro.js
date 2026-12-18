'use strict';
/* Pestaña Cuadro de mando — configurable por widgets (admin y lectura/escritura) */

const LEGACY_LIST = 'WS 2000, WS 2003, WS 2008, WS 2012, CENTOS, XP';
const OP = 'OPERATING';

/* Diseño por defecto: todo sale de la tabla «Situación x S.O» de obs_análisis
   (KPIs = sus totales; gráficos = su fila Total, su columna Total y sus columnas de estado). */
const DEFAULT_WIDGETS = () => [
  { tipo: 'kpi', titulo: 'Servidores', ancho: 1, tono: 'oscuro', filtro: {}, formato: 'numero', sub: 'Total de la tabla' },
  { tipo: 'kpi', titulo: 'Operating', ancho: 1, filtro: { estado: OP }, formato: 'numero' },
  { tipo: 'kpi', titulo: 'Build', ancho: 1, filtro: { estado: 'BUILD' }, formato: 'numero' },
  { tipo: 'kpi', titulo: 'Sunset', ancho: 1, filtro: { estado: 'SUNSET' }, formato: 'numero' },
  { tipo: 'kpi', titulo: 'Operating con situación', ancho: 1, filtro: { estado: OP, conds: [{ campo: 'situacion', op: 'no_vacio', valor: '' }] }, formato: 'pct', base: { estado: OP } },
  { tipo: 'kpi', titulo: 'Operating sin situación', ancho: 1, tono: 'alerta', filtro: { estado: OP, conds: [{ campo: 'situacion', op: 'vacio', valor: '' }] }, formato: 'numero', sub: 'Servidores OPERATING con el campo Situación vacío' },
  { tipo: 'tabla', titulo: 'Situación x S.O', ancho: 6, filtro: {}, filas: 'so_grupo', columnas: ['situacion'], columnasEstado: true, calor: true, mostrarVacias: true, totales: true },
  { tipo: 'barras', titulo: 'OPERATING por situación', ancho: 2, filtro: { estado: OP }, dim: 'situacion', top: 12 },
  { tipo: 'barras', titulo: 'Servidores por S.O', ancho: 2, filtro: {}, dim: 'so_grupo', top: 12 },
  { tipo: 'donut', titulo: 'Servidores por estado', ancho: 2, filtro: {}, dim: 'status', top: 3 },
  { tipo: 'evolucion', titulo: 'Evolución de la obsolescencia', ancho: 6, vista: 'legacy' },
];

const WTYPES = {
  kpi: { label: 'Indicador', icon: 'hash' }, tabla: { label: 'Tabla cruzada', icon: 'table' }, barras: { label: 'Barras', icon: 'bars' },
  donut: { label: 'Reparto circular', icon: 'donut' }, evolucion: { label: 'Evolución', icon: 'chart' }, lista: { label: 'Lista de servidores', icon: 'list' },
  excel: { label: 'Tabla Excel', icon: 'sheet' },
};
const ANCHOS = { 1: 'Pequeño · 1 de 6', 2: 'Un tercio', 3: 'Media pantalla', 4: 'Dos tercios', 5: 'Casi completo', 6: 'Ancho completo' };
const BLOCK_HELP = { kpi: 'Una cifra o porcentaje para seguir un objetivo.', tabla: 'Cruza dos campos, por ejemplo S.O y situación.', barras: 'Compara cantidades por un campo.', donut: 'Muestra cómo se reparte el total.', evolucion: 'Consulta los cambios a lo largo del tiempo.', lista: 'Elige las columnas y los servidores que quieres ver.', excel: 'Muestra una tabla importada del Excel.' };
const BLOCK_DEFAULTS = {
  kpi: { ancho: 1, formato: 'numero' },
  tabla: { ancho: 6, filas: 'so_grupo', columnas: ['situacion'], columnasEstado: true, calor: true, mostrarVacias: true, totales: true },
  barras: { dim: 'situacion', top: 10 }, donut: { dim: 'entorno', top: 6 },
  evolucion: { vista: 'legacy', ancho: 6 },
  lista: { campos: ['hostname', 'so', 'status', 'situacion'], orden: 'hostname', limite: 200 },
  excel: { tabla: 'crowdstrike' },
};
const TONOS = { normal: 'Normal', oscuro: 'Oscuro', info: 'Azul', alerta: 'Rojo', ok: 'Verde' };
const EXCEL_TABLAS = { crowdstrike: 'Crowdstrike (obs_análisis)' };

const Cuadro = {
  f: {},           // filtros globales
  widgets: null,   // configuración guardada
  work: null,      // copia en edición
  edit: false,
  sel: -1,
  hviews: {},      // vista de evolución elegida por widget
  LEGACY: LEGACY_LIST.split(',').map((s) => s.trim()),
  HVIEWS: {
    legacy: { label: 'Windows legacy', keys: [['2003', 'WS 2003'], ['2008', 'WS 2008'], ['2012', 'WS 2012']] },
    actual: { label: 'Windows actuales', keys: [['2016', 'WS 2016'], ['2019', 'WS 2019'], ['2022', 'WS 2022']] },
    linux: { label: 'Linux', keys: [['RHL', 'RHL'], ['Centos', 'CentOS'], ['Others', 'Otros']] },
    total: { label: 'Totales', keys: [['Total CMDB', 'Total CMDB'], ['Total AD', 'Total AD']] },
    dec: { label: 'Decomisionados', keys: [['dec.', 'Decomisionados']] },
  },
  FILTERS: [
    { k: 'customer', label: 'Cliente' }, { k: 'entorno', label: 'Entorno' }, { k: 'managedby', label: 'Gestionado por' },
    { k: 'classdesc', label: 'Clase' }, { k: 'seccion_resp', label: 'Sección' },
  ],

  async render(view) {
    for (const f of App.meta.fields) if (!DIMS[f.key]) DIMS[f.key] = { label: f.label, get: (s) => s[f.key] == null ? '' : String(s[f.key]) };
    const [, , dash] = await Promise.all([loadServidores(), loadHistorico(), api('/api/dashboard')]);
    this.widgets = dash.widgets || DEFAULT_WIDGETS();
    this.edit = false; this.work = null; this.sel = -1;
    App.isDirty = () => this.edit && JSON.stringify(this.work) !== JSON.stringify(this.widgets);
    view.innerHTML = `
      <div class="page-head">
        <div><h1>Cuadro de mando</h1><p id="c-sub">Situación de la obsolescencia de servidores por sistema operativo</p></div>
        <div class="toolbar"><button class="btn ghost" id="c-help">Cómo usarlo</button><button class="btn ghost" id="c-refresh">${ico('reset')} Actualizar datos</button><div class="toolbar" id="c-actions"></div></div>
      </div>
      <div class="panel filters" id="c-filters" style="margin-bottom:16px"></div>
      <div id="c-banner"></div>
      <div class="dashboard-context" id="c-context" aria-live="polite"></div>
      <div class="wgrid" id="c-grid"></div>`;
    $('#c-help').onclick = () => this.showGuide();
    $('#c-refresh').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await Promise.all([loadServidores(true), loadHistorico(true), loadMeta()]); this.renderFilters(); this.renderGrid(); toast('Datos actualizados'); }
      catch (error) { toast(error.message, true); } finally { b.disabled = false; }
    };
    if (!App.servidores.length) {
      $('#c-grid').innerHTML = '<div class="panel w6"><div class="empty">No hay datos. Carga el Excel desde la pestaña Obsolescencia.</div></div>';
      return;
    }
    this.renderFilters();
    this.renderActions();
    this.renderGrid();
    window.onresize = () => { if (App.route === 'cuadro') this.renderGrid(); };
  },

  list() { return this.edit ? this.work : this.widgets; },

  showGuide() {
    const m = openModal({ title: 'Tu cuadro, paso a paso', body: `<div class="dashboard-guide">
      <p><b>1. Elige qué quieres consultar.</b> Usa los filtros de la parte superior. «Elegir filtros» permite decidir qué campos tener a mano; esta elección se guarda para tu usuario.</p>
      <p><b>2. Pasa de una cifra a sus servidores.</b> Pulsa un indicador, una barra o una cifra de la tabla para abrir el listado filtrado.</p>
      ${can.write() ? '<p><b>3. Adapta el cuadro a tu trabajo.</b> En «Personalizar cuadro», añade un bloque preparado o elige un formato. Pulsa un bloque para cambiar campos, filtros y tamaño; usa las flechas para ordenarlo.</p><p><b>4. Cambia los nombres sobre la tabla.</b> Pulsa una cabecera o el nombre de una fila. Enter aplica y Esc cancela. Los nombres son solo de presentación.</p><p><b>5. Guarda al terminar.</b> «Guardar cuadro» comparte el diseño con todos los usuarios. «Cancelar» descarta la edición. Los datos originales de los servidores se editan desde Obsolescencia, según tus permisos.</p>' : '<p>Tu perfil permite consultar datos y elegir tus filtros. Para cambiar el diseño o editar servidores necesitas un perfil con escritura.</p>'}
      <p class="hint">Los indicadores y las tablas se calculan con los registros actuales. La evolución y las tablas copiadas del Excel no cambian al aplicar filtros. «Actualizar datos» consulta de nuevo la aplicación; para incorporar otro fichero usa «Cargar Excel» en Obsolescencia.</p></div>`, foot: '<button class="btn primary" id="guide-close">Entendido</button>' });
    $('#guide-close', m).onclick = closeModal;
  },

  chooseFilters() {
    const current = App.user.preferencias?.dashboardFilters || this.FILTERS.map(f => f.k);
    const m = openModal({ title: '¿Qué filtros quieres tener a mano?', sub: 'Esta elección se guarda solo para tu usuario. Puedes elegir hasta ocho campos.', body: `<div class="chkgrid">${App.meta.fields.map(f => `<label class="chk"><input type="checkbox" data-global-field="${f.key}" ${current.includes(f.key) ? 'checked' : ''}>${esc(f.label)}</label>`).join('')}</div><div class="alert crit hidden" id="filter-error" style="margin-top:12px"></div>`, foot: '<button class="btn" id="filters-default">Filtros iniciales</button><button class="btn primary" id="filters-save">Aplicar filtros</button>' });
    $('#filters-default', m).onclick = () => $$('[data-global-field]', m).forEach(input => input.checked = this.FILTERS.some(f => f.k === input.dataset.globalField));
    $('#filters-save', m).onclick = async e => {
      const button = e.currentTarget;
      const selected = $$('[data-global-field]:checked', m).map(input => input.dataset.globalField);
      const error = $('#filter-error', m);
      if (selected.length > 8) { error.textContent = 'Elige como máximo ocho filtros para mantener el cuadro manejable.'; error.classList.remove('hidden'); return; }
      button.disabled = true;
      try {
        await api('/api/me/preferencias', { method: 'PATCH', body: { dashboardFilters: selected } });
        App.user.preferencias ||= {}; App.user.preferencias.dashboardFilters = selected;
        Object.keys(this.f).forEach(key => { if (!selected.includes(key)) delete this.f[key]; });
        closeModal(); this.renderFilters(); this.renderGrid();
      } catch (err) { error.textContent = err.message; error.classList.remove('hidden'); button.disabled = false; }
    };
  },

  renderActions() {
    const el = $('#c-actions');
    if (!can.write()) { el.innerHTML = ''; return; }
    el.innerHTML = this.edit
      ? `<button class="btn" id="ca-add">${ico('plus')} Añadir bloque</button>
         <button class="btn ghost" id="ca-reset">${ico('reset')} Restablecer</button>
         <button class="btn" id="ca-cancel">Cancelar</button>
         <button class="btn primary" id="ca-save">${ico('check')} Guardar cuadro</button>`
      : `<button class="btn" id="ca-edit">${ico('edit')} Personalizar cuadro</button>`;
    $('#c-banner').innerHTML = this.edit
      ? `<div class="alert info" style="display:flex;align-items:center;gap:8px">${ico('edit')} Pulsa un bloque para cambiar su título, campos o filtros. Usa las flechas para ordenarlo. La vista previa se actualiza al editar; pulsa <b>Guardar cuadro</b> para conservar los cambios.</div>` : '';
    $('#ca-edit')?.addEventListener('click', () => { this.edit = true; this.work = JSON.parse(JSON.stringify(this.widgets)); this.renderActions(); this.renderGrid(); });
    $('#ca-cancel')?.addEventListener('click', () => { if (!App.isDirty?.() || confirm('¿Descartar los cambios del cuadro de mando?')) this.exitEdit(); });
    $('#ca-add')?.addEventListener('click', () => {
      const presets = [
        { tipo: 'lista', titulo: 'Operating pendientes de clasificar', ancho: 6, campos: ['hostname', 'so', 'responsable', 'situacion'], limite: 200, filtro: { estado: OP, conds: [{ campo: 'situacion', op: 'vacio', valor: '' }] } },
        { tipo: 'tabla', titulo: 'Situación por sistema operativo', ...BLOCK_DEFAULTS.tabla, filtro: {} },
        { tipo: 'evolucion', titulo: 'Evolución de la obsolescencia', ancho: 6, vista: 'legacy', filtro: {} },
      ];
      const m = openModal({ title: '¿Qué quieres añadir?', sub: 'Empieza con un bloque preparado o elige tu propio formato.', body: `<div class="ed-sec">Preparados para usar</div><div class="preset-list">${presets.map((p, index) => `<button class="btn" data-preset="${index}">${ico('plus')}${esc(p.titulo)}</button>`).join('')}</div><div class="ed-sec">Crear a tu medida</div><div class="block-gallery">${Object.entries(WTYPES).map(([k, t]) => `<button class="block-choice" data-new="${k}">${ico(t.icon)}<strong>${esc(t.label)}</strong><span>${esc(BLOCK_HELP[k])}</span></button>`).join('')}</div>`, foot: '<button class="btn" id="block-cancel">Cancelar</button>' });
      $$('[data-preset]', m).forEach(b => b.onclick = () => { this.work.push(JSON.parse(JSON.stringify(presets[Number(b.dataset.preset)]))); closeModal(); this.renderGrid(); this.openEditor(this.work.length - 1); });
      $('#block-cancel', m).onclick = closeModal;
      $$('[data-new]', m).forEach((b) => b.onclick = () => {
        const tipo = b.dataset.new;
        this.work.push({ tipo, titulo: WTYPES[tipo].label, ancho: 3, filtro: {}, ...JSON.parse(JSON.stringify(BLOCK_DEFAULTS[tipo])) });
        closeModal(); this.renderGrid(); this.openEditor(this.work.length - 1);
      });
    });
    $('#ca-reset')?.addEventListener('click', async () => {
      if (!await confirmDialog('Restablecer cuadro', 'Se sustituirá el diseño en edición por el diseño original (tablas de obs_análisis). No se guarda hasta pulsar «Guardar cuadro».', 'Restablecer')) return;
      this.work = DEFAULT_WIDGETS(); closeDrawer(); this.renderGrid();
    });
    $('#ca-save')?.addEventListener('click', async () => {
      try {
        await this.saveDashboard();
      } catch (e) { toast(e.message, true); }
    });
  },

  async saveDashboard() {
    if (this._saving) return;
    this._saving = true;
    const snapshot = JSON.parse(JSON.stringify(this.work));
    const buttons = $$('#ca-save, #ed-save'); buttons.forEach(b => b.disabled = true);
    try {
      await api('/api/dashboard', { method: 'PUT', body: { widgets: snapshot } });
      this.widgets = snapshot;
      if (JSON.stringify(this.work) === JSON.stringify(snapshot)) this.exitEdit();
      toast('Cuadro de mando guardado');
    } finally { this._saving = false; buttons.forEach(b => b.disabled = false); }
  },

  exitEdit() { this.edit = false; this.work = null; this.sel = -1; document.body.classList.remove('dashboard-editor-open'); closeDrawer(); this.renderActions(); this.renderGrid(); },

  renderFilters() {
    const keys = App.user.preferencias?.dashboardFilters;
    const filters = Array.isArray(keys) ? keys.map(k => fieldByKey(k)).filter(Boolean).map(f => ({ k: f.key, label: f.label })) : this.FILTERS;
    $('#c-filters').innerHTML = `<span class="subtle" style="font-size:12.5px;display:inline-flex;align-items:center;gap:6px">${ico('filter')} Filtros globales</span>` + filters.map((F) => {
      const vals = [...new Set(App.servidores.map((s) => s[F.k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
      return `<select class="input" data-f="${F.k}" aria-label="${F.label}">
        <option value="">${F.label}: todos</option>${vals.map((v) => `<option ${this.f[F.k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
    }).join('') + `<button class="btn ghost sm" id="c-clear">${ico('reset')} Limpiar</button><button class="btn ghost sm" id="c-filter-fields">Elegir filtros</button>`;
    $('#c-filter-fields').onclick = () => this.chooseFilters();
    $$('#c-filters select').forEach((s) => s.onchange = () => { if (s.value) this.f[s.dataset.f] = s.value; else delete this.f[s.dataset.f]; this.renderGrid(); });
    $('#c-clear').onclick = () => { this.f = {}; this.renderFilters(); this.renderGrid(); };
  },

  data() { return App.servidores.filter((s) => Object.entries(this.f).every(([k, v]) => s[k] === v)); },

  drill(filtro, extra = {}) {
    if (this.edit) return;
    App.pendingFilter = { ...this.f, ...(filtro && (filtro.estado || filtro.conds?.length) ? { wf: JSON.stringify(filtro) } : {}), ...extra };
    location.hash = '#/obsolescencia';
  },

  /* ---------- Rejilla ---------- */
  renderGrid() {
    const D = this.data();
    const grid = $('#c-grid'); if (!grid) return;
    const context = $('#c-context');
    if (context) context.innerHTML = `<span><b>${fmtN(D.length)}</b> de ${fmtN(App.servidores.length)} servidores${Object.keys(this.f).length ? ' · filtros activos' : ''}</span><span>${App.meta.ultimaCarga ? 'Última carga: ' + fmtDateTime(App.meta.ultimaCarga.fecha) : 'Sin cargas registradas'}</span>${this.edit ? '<span class="pill">Personalizando · guarda para aplicar</span>' : '<span>Pulsa una cifra para ver sus servidores</span>'}`;
    grid.classList.toggle('editing', this.edit);
    const L = this.list();
    grid.innerHTML = L.map((w, i) => `
      <div class="w w${Math.min(6, Math.max(1, +w.ancho || 2))} ${w.tipo === 'kpi' ? 'w-kpi' : ''} ${this.sel === i && this.edit ? 'w-sel' : ''}" data-i="${i}">
        ${this.edit ? `<div class="w-tools"><span class="w-type">${esc(WTYPES[w.tipo]?.label || w.tipo)}</span>
          <button class="btn ghost icon" data-a="up" title="Subir" ${i === 0 ? 'disabled' : ''}>${ico('up')}</button>
          <button class="btn ghost icon" data-a="down" title="Bajar" ${i === L.length - 1 ? 'disabled' : ''}>${ico('down')}</button>
          <button class="btn ghost icon" data-a="edit" title="Editar">${ico('edit')}</button>
          <button class="btn ghost icon" data-a="del" title="Eliminar">${ico('trash')}</button></div>` : ''}
      <div class="w-body"></div></div>`).join('') || `<div class="panel w6"><div class="empty">No hay bloques configurados.${this.edit ? ' Pulsa «Añadir bloque».' : ''}</div></div>`;
    $$('#c-grid .w').forEach((el) => {
      const i = +el.dataset.i; const w = L[i];
      try { this.renderWidget(el.querySelector('.w-body'), w, D, i); } catch (e) { el.querySelector('.w-body').innerHTML = `<div class="panel"><div class="alert crit" style="margin:12px">Error en el widget: ${esc(e.message)}</div></div>`; }
      if (!this.edit) return;
      el.querySelector('.w-body').addEventListener('click', (e) => { if (e.target.closest('[data-table-name], .table-name-input')) return; e.preventDefault(); e.stopPropagation(); this.openEditor(i); }, true);
      el.querySelectorAll('.w-tools [data-a]').forEach((b) => b.onclick = async (e) => {
        e.stopPropagation();
        const a = b.dataset.a;
        if (a === 'edit') return this.openEditor(i);
        if (a === 'up' || a === 'down') {
          closeDrawer();
          const j = a === 'up' ? i - 1 : i + 1;
          [this.work[i], this.work[j]] = [this.work[j], this.work[i]];
          if (this.sel === i) this.sel = j; else if (this.sel === j) this.sel = i;
          return this.renderGrid();
        }
        if (a === 'del') {
          if (!await confirmDialog('Eliminar bloque', `Se quitará «${esc(w.titulo || '')}» del cuadro.`, 'Eliminar', true)) return;
          this.work.splice(i, 1); this.sel = -1; closeDrawer(); this.renderGrid();
        }
      });
    });
  },

  panel(w, inner, hint = '') {
    return `<div class="panel w-panel"><div class="panel-h"><h2>${esc(w.titulo || '')}</h2>${hint ? `<span class="hint">${hint}</span>` : ''}</div><div class="panel-b">${inner}</div></div>`;
  },

  renderWidget(el, w, D, i) {
    const rows = w.filtro ? D.filter((s) => matchFiltro(s, w.filtro)) : D;
    switch (w.tipo) {
      case 'kpi': return this.wKpi(el, w, D, rows);
      case 'tabla': return this.wTabla(el, w, D, rows);
      case 'barras': {
        el.innerHTML = this.panel(w, '<div class="wb"></div>', fmtN(rows.length));
        const items = this.groupTop(rows, w.dim, w.top || 10);
        Charts.bars(el.querySelector('.wb'), items.map(([k, v]) => ({ label: k === '__otros' ? 'Otros' : dimLabel(k, w.dim), value: v,
          onClick: k === '__otros' ? null : () => this.drill(w.filtro, { ['dim:' + w.dim]: k }) })), { total: rows.length });
        return;
      }
      case 'donut': {
        el.innerHTML = this.panel(w, '<div class="wb"></div>');
        const items = this.groupTop(rows, w.dim, w.top || 6);
        Charts.donut(el.querySelector('.wb'), items.map(([k, v]) => ({ label: k === '__otros' ? 'Otros' : dimLabel(k, w.dim), value: v, color: k === '__otros' ? '#b8b0a3' : undefined,
          onClick: k === '__otros' ? null : () => this.drill(w.filtro, { ['dim:' + w.dim]: k }) })));
        return;
      }
      case 'evolucion': return this.wEvolucion(el, w, i);
      case 'lista': return this.wLista(el, w, rows);
      case 'excel': return this.wExcel(el, w);
      default: el.innerHTML = this.panel(w, '<div class="empty">Tipo de widget desconocido</div>');
    }
  },

  groupTop(rows, dim, top) {
    const d = DIMS[dim] || DIMS.situacion;
    const m = new Map();
    for (const s of rows) { const v = d.get(s); m.set(v, (m.get(v) || 0) + 1); }
    let arr = [...m.entries()].sort((a, b) => b[1] - a[1]);
    if (top && arr.length > top) { const rest = arr.slice(top - 1).reduce((n, e) => n + e[1], 0); arr = [...arr.slice(0, top - 1), ['__otros', rest]]; }
    return arr;
  },

  wKpi(el, w, D, rows) {
    const n = rows.length;
    let val = fmtN(n), foot = w.sub ? esc(w.sub) : '', meter = '';
    if (w.formato === 'pct') {
      const base = D.filter((s) => matchFiltro(s, w.base || {})).length;
      const p = base ? (n / base) * 100 : 0;
      val = fmtPct(p); meter = `<div class="meter"><i style="width:${Math.min(100, p)}%"></i></div>`;
      foot = w.sub ? esc(w.sub) : `${fmtN(n)} de ${fmtN(base)}`;
    } else if (!w.sub) foot = `${fmtPct(D.length ? (n / D.length) * 100 : 0)} del total`;
    let aviso = '';
    if (w.aviso?.cond?.campo) {
      const a = rows.filter((s) => matchCond(s, w.aviso.cond)).length;
      aviso = a ? `<span class="kpi-warn">${fmtN(a)} ${esc(w.aviso.texto || '')}</span>` : `<span>Ninguno ${esc(w.aviso.texto || '')}</span>`;
    }
    const filt = Object.keys(this.f).length && w.tono === 'oscuro' ? '<span class="pill" style="margin-left:6px">filtrado</span>' : '';
    el.innerHTML = `<div class="panel kpi tone-${w.tono || 'normal'} click" role="button" tabindex="0" title="${esc(describeFiltro(w.filtro) || 'Ver todos los servidores de este indicador')}">
      <div class="lbl">${esc(w.titulo || '')}${filt}</div><div class="val num">${val}</div>${meter}<div class="foot">${aviso || foot}</div></div>`;
    el.querySelector('.kpi').onclick = () => this.drill(w.filtro);
    el.querySelector('.kpi').onkeydown = event => { if (!this.edit && ['Enter', ' '].includes(event.key)) { event.preventDefault(); this.drill(w.filtro); } };
  },

  /* Tabla cruzada genérica: filas x (0..2 dimensiones de columna) + columnas por estado opcionales */
  tableValues(w, axis, values) {
    const config = w.tableLayout?.[axis] || {};
    const order = config.order || [];
    return [...new Set([...order.filter(v => values.includes(v)), ...values])].filter(v => !(config.hidden || []).includes(v));
  },

  tableLabel(w, axis, value, fallback) {
    return w.tableLayout?.[axis]?.labels?.[value] || fallback;
  },

  wTabla(el, w, D, rowsIn) {
    const names = [];
    const name = (label, save) => {
      if (!this.edit) return esc(label);
      names.push({ label, save });
      return `<button type="button" class="table-name" data-table-name="${names.length - 1}" title="Cambiar nombre" aria-label="Cambiar nombre: ${esc(label)}">${esc(label)}${ico('edit')}</button>`;
    };
    const saveLabel = (axis, value, label) => {
      w.tableLayout ||= {}; w.tableLayout[axis] ||= {}; w.tableLayout[axis].labels ||= {};
      w.tableLayout[axis].labels[value] = label;
    };
    const fd = DIMS[w.filas] || DIMS.so_grupo;
    const colDims = (w.columnas || []).filter((c) => DIMS[c]);
    // Con columnas por estado, las celdas cuentan solo OPERATING y a la derecha se añaden Total operating/Build/Sunset/Total
    const rowAxis = 'row:' + w.filas;
    const all = rowsIn.filter(s => !(w.tableLayout?.[rowAxis]?.hidden || []).includes(fd.get(s)));
    const cellRows = w.columnasEstado ? all.filter((s) => s.status === OP) : all;
    const tableFiltro = { ...(w.filtro || {}), conds: [...(w.filtro?.conds || []), ...(w.tableLayout?.[rowAxis]?.hidden || []).map(value => ({ campo: w.filas, op: 'no_es', valor: value }))] };
    const cellFiltro = w.columnasEstado ? { ...tableFiltro, estado: OP } : tableFiltro;
    let rowVals = w.mostrarVacias && fd.order ? [...fd.order(), ...dimValues(w.filas, all).filter((v) => !fd.order().includes(v))] : dimValues(w.filas, all);
    if (w.filas === 'situacion' && !w.mostrarVacias) rowVals = dimValues('situacion', all);
    rowVals = this.tableValues(w, rowAxis, rowVals);
    const groups = colDims.map((c) => {
      const d = DIMS[c];
      let vals = w.mostrarVacias && d.order ? [...new Set([...d.order(), ...dimValues(c, cellRows)])] : dimValues(c, cellRows);
      if (w.columnasEstado) vals = vals.filter((v) => !['OPERATING', 'BUILD', 'SUNSET'].includes(String(v).toUpperCase()));
      vals = this.tableValues(w, 'col:' + c, vals);
      return { c, d, vals };
    });
    const count = (set, fn) => set.reduce((n, s) => n + (fn(s) ? 1 : 0), 0);
    let max = 0;
    const body = rowVals.map((rv) => {
      const rset = cellRows.filter((s) => fd.get(s) === rv);
      const aset = all.filter((s) => fd.get(s) === rv);
      const cells = groups.map((g) => g.vals.map((cv) => { const v = count(rset, (s) => g.d.get(s) === cv); if (v > max) max = v; return { v, ex: { ['dim:' + w.filas]: rv, ['dim:' + g.c]: cv }, f: cellFiltro }; }));
      return { rv, rset, aset, cells };
    });
    const showTot = w.totales !== false;
    const totalRow = { cells: groups.map((g, gi) => g.vals.map((cv, ci) => ({ v: body.reduce((n, r) => n + r.cells[gi][ci].v, 0), ex: { ['dim:' + g.c]: cv }, f: cellFiltro }))) };
    const est = (set) => ({ op: count(set, (s) => s.status === OP), b: count(set, (s) => s.status === 'BUILD'), su: count(set, (s) => s.status === 'SUNSET'), t: set.length });
    const drills = [];
    const td = (c, cls = '', heat = false) => {
      if (!c.v) return `<td class="r zero ${cls}">·</td>`;
      drills.push(c);
      let st = '';
      if (heat && w.calor) { const h = Charts.heat(c.v, max); st = `style="background:${h.bg};color:${h.fg}"`; cls += ' heat'; }
      return `<td class="r cell ${cls}" ${st} data-d="${drills.length - 1}">${fmtN(c.v)}</td>`;
    };
    const estCells = (set, ex) => {
      const e = est(set); const f0 = { ...tableFiltro }; delete f0.estado;
      return [td({ v: e.op, ex, f: { ...f0, estado: OP } }, 'sep tot'), td({ v: e.b, ex, f: { ...f0, estado: 'BUILD' } }, 'tot'), td({ v: e.su, ex, f: { ...f0, estado: 'SUNSET' } }, 'tot'), td({ v: e.t, ex, f: f0 }, 'tot')].join('');
    };
    const totalName = (key, fallback) => name(w.totalNames?.[key] || fallback, label => { w.totalNames ||= {}; w.totalNames[key] = label; });
    const head = `<tr><th>${name(w.rowTitle || fd.short || fd.label, label => { w.rowTitle = label; })}</th>${groups.map((g, gi) => g.vals.map((v, vi) => `<th class="r ${gi > 0 && vi === 0 ? 'sep' : ''}" title="${esc(g.d.label)}">${name(this.tableLabel(w, 'col:' + g.c, v, v === '' ? (g.c === 'situacion' ? 'Sin situación' : 'Sin valor') : v), label => saveLabel('col:' + g.c, v, label))}</th>`).join('')).join('')}
      ${w.columnasEstado ? ['op', 'build', 'sunset', 'total'].map((key, index) => `<th class="r ${index === 0 ? 'sep' : ''}">${totalName(key, ['Total oper.', 'Build', 'Sunset', 'Total'][index])}</th>`).join('') : showTot ? `<th class="r sep">${totalName('total', 'Total')}</th>` : ''}</tr>`;
    const rowHtml = (label, r, isTotal) => `<tr class="${isTotal ? 'total' : ''}"><td class="lbl">${isTotal ? totalName('total', 'Total') : name(label, next => saveLabel(rowAxis, r.rv, next))}</td>
      ${r.cells.map((gc, gi) => gc.map((c, ci) => td(c, gi > 0 && ci === 0 ? 'sep' : '', !isTotal)).join('')).join('')}
      ${w.columnasEstado ? estCells(r.aset, r.ex) : showTot ? td({ v: r.cellsTotal, ex: r.ex, f: cellFiltro }, 'sep tot') : ''}</tr>`;
    for (const r of body) { r.ex = { ['dim:' + w.filas]: r.rv }; r.cellsTotal = r.rset.length; }
    totalRow.aset = all; totalRow.ex = {}; totalRow.cellsTotal = cellRows.length;
    const visible = body.filter((r) => w.mostrarVacias || r.aset.length);
    const table = visible.length ? `<div class="tbl-wrap"><table class="mini ${w.calor ? 'heatmap' : ''}"><thead>${head}</thead><tbody>
      ${visible.map((r) => rowHtml(this.tableLabel(w, rowAxis, r.rv, r.rv === '' ? 'Sin valor' : r.rv), r, false)).join('')}
      ${showTot ? rowHtml(w.totalNames?.total || 'Total', totalRow, true) : ''}</tbody></table></div>` : '<div class="empty" style="padding:24px">Sin datos</div>';
    const legend = w.calor ? `<div class="legend-ramp"><span>0</span><span class="ramp" style="background:linear-gradient(90deg,${Charts.RAMP.join(',')})"></span><span>más</span></div>` : '';
    el.innerHTML = this.panel(w, table + (w.columnasEstado ? '<p class="subtle" style="font-size:11.5px;margin:10px 0 0">Celdas: servidores OPERATING. — = sin valor. Pulsa una cifra para ver el detalle.</p>' : ''), legend);
    if (this.edit) el.insertAdjacentHTML('beforeend', '<p class="table-name-hint">Pulsa el nombre de una fila o columna para cambiarlo. Enter aplica · Esc cancela · Guardar cuadro conserva los cambios.</p>');
    el.querySelectorAll('[data-table-name]').forEach(button => button.onclick = e => {
      e.stopPropagation(); closeDrawer();
      const entry = names[Number(button.dataset.tableName)];
      const input = document.createElement('input'); input.className = 'input table-name-input'; input.value = entry.label; input.setAttribute('aria-label', 'Nuevo nombre');
      button.replaceWith(input); input.focus(); input.select();
      let done = false;
      const finish = apply => {
        if (done) return; done = true;
        if (apply) entry.save(input.value.trim());
        const scroll = el.querySelector('.tbl-wrap')?.scrollLeft || 0;
        this.wTabla(el, w, D, rowsIn);
        const wrap = el.querySelector('.tbl-wrap'); if (wrap) wrap.scrollLeft = scroll;
      };
      input.onkeydown = event => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); finish(event.key === 'Enter'); } };
      input.onblur = () => finish(true);
    });
    el.querySelectorAll('td[data-d]').forEach((t) => t.onclick = () => { const c = drills[+t.dataset.d]; this.drill(c.f, c.ex); });
  },

  wEvolucion(el, w, i) {
    const vista = this.hviews[i] || w.vista || 'legacy';
    el.innerHTML = this.panel(w, `<div class="seg" style="margin-bottom:10px">${Object.entries(this.HVIEWS).map(([k, v]) => `<button data-v="${k}" class="${vista === k ? 'on' : ''}">${v.label}</button>`).join('')}</div>
      <div class="legend hleg" style="margin-bottom:8px"></div><div class="hist"></div>
      <p class="subtle" style="font-size:11.5px;margin:6px 0 0">Fuente: tabla Resumen de obs_análisis. No le afectan los filtros.</p>`);
    el.querySelectorAll('.seg button').forEach((b) => b.onclick = (e) => { if (this.edit) return; e.stopPropagation(); this.hviews[i] = b.dataset.v; this.wEvolucion(el, w, i); });
    const H = App.historico || [];
    const box = el.querySelector('.hist');
    if (!H.length) { box.innerHTML = '<div class="empty">Sin histórico</div>'; return; }
    const V = this.HVIEWS[vista] || this.HVIEWS.legacy;
    const mes = (d) => { const [y, m] = d.split('-'); return ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][+m - 1] + ' ' + y.slice(2); };
    const HEX = ['#257de0', '#f47230', '#00b894'];
    const series = V.keys.map(([k, name], j) => ({ name, color: HEX[j], values: H.map((h) => Number(h[k])) }));
    el.querySelector('.hleg').innerHTML = series.length > 1 ? series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('') : '';
    requestAnimationFrame(() => Charts.line(box, { labels: H.map((h) => mes(h.fecha)), xs: H.map((h) => Date.parse(h.fecha)), tipLabels: H.map((h) => fmtDate(h.fecha)), series, height: 250 }));
  },

  wLista(el, w, rows) {
    const campos = (w.campos?.length ? w.campos : ['hostname', 'so', 'status', 'situacion']).map((k) => fieldByKey(k)).filter(Boolean);
    const o = w.orden && fieldByKey(w.orden) ? w.orden : 'hostname';
    const sorted = [...rows].sort((a, b) => String(a[o] ?? '￿').localeCompare(String(b[o] ?? '￿'), 'es', { numeric: true }) || a.hostname.localeCompare(b.hostname));
    const lim = sorted.slice(0, w.limite || 200);
    const cell = (s, f) => f.key === 'hostname' ? `<td class="host">${esc(s.hostname)}</td>` : f.key === 'situacion' ? `<td>${badgeSituacion(s.situacion)}</td>`
      : f.key === 'status' ? `<td>${badgeStatus(s.status)}</td>` : f.type === 'date' ? `<td>${fmtDate(s[f.key])}</td>` : `<td class="trunc" title="${esc(s[f.key])}">${esc(s[f.key] ?? '')}</td>`;
    el.innerHTML = this.panel(w, lim.length ? `<div class="tbl-wrap" style="max-height:420px"><table class="tbl compact"><thead><tr>${campos.map((f) => `<th>${esc(f.label)}</th>`).join('')}</tr></thead>
      <tbody>${lim.map((s) => `<tr class="click" data-h="${esc(s.hostname)}">${campos.map((f) => cell(s, f)).join('')}</tr>`).join('')}</tbody></table></div>
      ${sorted.length > lim.length ? `<p class="subtle" style="font-size:12px">Mostrando ${lim.length} de ${sorted.length}</p>` : ''}`
      : '<div class="empty" style="padding:24px">Ningún servidor cumple el filtro</div>', `${fmtN(rows.length)} servidores`);
    el.querySelectorAll('tr.click').forEach((tr) => tr.onclick = () => { if (!this.edit) location.hash = '#/obsolescencia/' + encodeURIComponent(tr.dataset.h); });
  },

  wExcel(el, w) {
    const t = App.tablasExcel?.[w.tabla || 'crowdstrike'];
    el.innerHTML = this.panel(w, t ? `<table class="mini"><thead><tr><th></th>${t.columnas.map((c) => `<th class="r">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${t.filas.map((f) => `<tr class="${f.label === 'Total' ? 'total' : ''}"><td class="lbl">${esc(f.label)}</td>${f.valores.map((v) => `<td class="r">${v == null ? '·' : fmtN(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="subtle" style="font-size:11.5px;margin:8px 0 0">Copiada de obs_análisis en cada carga. No le afectan los filtros.</p>`
      : '<div class="empty" style="padding:24px">Esta tabla no está en el Excel cargado</div>');
  },

  changeBlockType(w, tipo) {
    this._typeLayouts ||= new WeakMap();
    const saved = this._typeLayouts.get(w) || {};
    saved[w.tipo] = JSON.parse(JSON.stringify(w));
    this._typeLayouts.set(w, saved);
    const keep = { titulo: w.titulo, ancho: w.ancho, filtro: w.filtro || {} };
    const layout = JSON.parse(JSON.stringify(saved[tipo] || BLOCK_DEFAULTS[tipo]));
    Object.keys(w).forEach((key) => delete w[key]);
    Object.assign(w, layout, keep, { tipo });
  },

  /* ---------- Editor de widget ---------- */
  openEditor(i) {
    this.sel = i;
    $$('#c-grid .w').forEach((x) => x.classList.toggle('w-sel', +x.dataset.i === i));
    const w = this.work[i];
    if (w.tipo === 'lista' && !w.campos?.length) w.campos = [...BLOCK_DEFAULTS.lista.campos];
    closeDrawer();
    document.body.classList.add('dashboard-editor-open');
    const d = document.createElement('aside'); d.className = 'drawer editor'; d.id = 'drawer';
    document.body.append(d);
    const dimOpts = (sel, allowNone) => (allowNone ? '<option value="">— Ninguna —</option>' : '') + Object.entries(DIMS).map(([k, v]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
    const estOpts = (sel) => ['', OP, 'BUILD', 'SUNSET'].map((v) => `<option value="${v}" ${sel === v ? 'selected' : ''}>${v || 'Todos'}</option>`).join('');
    const condRow = (c, j) => `<div class="cond" data-j="${j}">
      <label class="field"><span>Campo</span><select class="input" data-c="campo">${dimOpts(c.campo)}</select></label>
      <label class="field"><span>Condición</span><select class="input" data-c="op">${Object.entries(OPS).map(([k, l]) => `<option value="${k}" ${c.op === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Valor</span><input class="input" data-c="valor" value="${esc(c.valor ?? '')}" list="dl-${j}" ${['vacio', 'no_vacio'].includes(c.op) ? 'disabled' : ''}></label>
      <datalist id="dl-${j}">${(DIMS[c.campo] ? dimValues(c.campo) : []).filter(Boolean).slice(0, 300).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
      <button class="btn ghost icon" data-c="del" title="Quitar">${ico('x')}</button></div>`;
    const usesFiltro = ['kpi', 'tabla', 'barras', 'donut', 'lista'].includes(w.tipo);
    const F = w.filtro || (w.filtro = {});
    const axisEditor = (axis, dim, title) => {
      const dimension = DIMS[dim]; if (!dimension) return '';
      const values = [...new Set([...(dimension.order?.() || []), ...dimValues(dim)])];
      const config = w.tableLayout?.[axis] || {};
      const ordered = [...new Set([...(config.order || []).filter(v => values.includes(v)), ...values])];
      return `<details class="editor-advanced" open><summary>${esc(title)}</summary><div class="axis-list">${ordered.map((value, index) => `<div class="axis-item" data-axis="${esc(axis)}" data-value="${esc(value)}">
        <input type="checkbox" data-axis-show aria-label="Mostrar ${esc(value || 'Sin valor')}" ${(config.hidden || []).includes(value) ? '' : 'checked'}>
        <label><span>${esc(value || 'Sin valor')}</span><input class="input" data-axis-label aria-label="Nombre visible" placeholder="${esc(value || 'Sin valor')}" value="${esc(config.labels?.[value] || '')}"></label>
        <button class="btn ghost icon" data-axis-move="-1" title="Subir" ${index === 0 ? 'disabled' : ''}>${ico('up')}</button><button class="btn ghost icon" data-axis-move="1" title="Bajar" ${index === ordered.length - 1 ? 'disabled' : ''}>${ico('down')}</button></div>`).join('')}</div><button class="btn sm" data-axis-reset="${esc(axis)}">Mostrar todo y recuperar nombres y orden</button></details>`;
    };
    const specific = {
      kpi: () => `
        <div class="form2"><label class="field"><span>Formato</span><select class="input" data-k="formato"><option value="numero">Número</option><option value="pct" ${w.formato === 'pct' ? 'selected' : ''}>Porcentaje</option></select></label>
        <label class="field"><span>Color</span><select class="input" data-k="tono">${Object.entries(TONOS).map(([k, l]) => `<option value="${k}" ${(w.tono || 'normal') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
        ${w.formato === 'pct' ? `<label class="field"><span>Porcentaje sobre (estado)</span><select class="input" data-k="base.estado">${estOpts(w.base?.estado || '')}</select><small>El valor es: servidores del filtro / servidores con este estado.</small></label>` : ''}
        <label class="field"><span>Texto inferior</span><input class="input" data-k="sub" value="${esc(w.sub || '')}" placeholder="Automático"></label>
        <details class="editor-advanced"><summary>Aviso condicional (opcional)</summary>
        <div class="form2"><label class="field"><span>Campo</span><select class="input" data-k="aviso.cond.campo">${dimOpts(w.aviso?.cond?.campo || '', true)}</select></label>
        <label class="field"><span>Condición</span><select class="input" data-k="aviso.cond.op">${Object.entries(OPS).map(([k, l]) => `<option value="${k}" ${(w.aviso?.cond?.op || 'vacio') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Valor</span><input class="input" data-k="aviso.cond.valor" value="${esc(w.aviso?.cond?.valor || '')}"></label>
        <label class="field"><span>Texto</span><input class="input" data-k="aviso.texto" value="${esc(w.aviso?.texto || '')}" placeholder="p. ej. sin situación"></label></div></details>`,
      tabla: () => `
        <label class="field"><span>Agrupar las filas por</span><select class="input" data-k="filas">${dimOpts(w.filas)}</select></label>
        <label class="field"><span>Nombre de la primera columna</span><input class="input" data-k="rowTitle" placeholder="${esc(DIMS[w.filas]?.short || DIMS[w.filas]?.label || '')}" value="${esc(w.rowTitle || '')}"></label>
        <div class="form2"><label class="field"><span>Columnas</span><select class="input" data-k="columnas.0">${dimOpts((w.columnas || [])[0] || '', true)}</select></label>
        <label class="field"><span>Columnas (2º grupo)</span><select class="input" data-k="columnas.1">${dimOpts((w.columnas || [])[1] || '', true)}</select></label></div>
        <label class="chk"><input type="checkbox" data-k="calor" ${w.calor ? 'checked' : ''}> Mapa de calor</label>
        <label class="chk"><input type="checkbox" data-k="columnasEstado" ${w.columnasEstado ? 'checked' : ''}> Columnas por estado (Total operating, Build, Sunset, Total) — las celdas cuentan solo OPERATING</label>
        <label class="chk"><input type="checkbox" data-k="totales" ${w.totales !== false ? 'checked' : ''}> Fila y columna de totales</label>
        <label class="chk"><input type="checkbox" data-k="mostrarVacias" ${w.mostrarVacias ? 'checked' : ''}> Mostrar filas/columnas sin datos (según el orden de los combos)</label>
        <p class="hint">Marca lo que quieres ver, escribe su nombre y usa las flechas para ordenar. Los nombres solo cambian en este bloque. Los totales incluyen las columnas ocultas; las filas ocultas se excluyen.</p>
        ${axisEditor('row:' + w.filas, w.filas, 'Filas: nombres, visibilidad y orden')}
        ${(w.columnas || []).map(c => axisEditor('col:' + c, c, 'Columnas de ' + (DIMS[c]?.label || c))).join('')}
        <details class="editor-advanced"><summary>Nombres de los totales</summary>${(w.columnasEstado ? [['op', 'Total oper.'], ['build', 'Build'], ['sunset', 'Sunset'], ['total', 'Total']] : [['total', 'Total']]).map(([key, label]) => `<label class="field"><span>${label}</span><input class="input" data-k="totalNames.${key}" placeholder="${label}" value="${esc(w.totalNames?.[key] || '')}"></label>`).join('')}</details>`,
      barras: () => `<div class="form2"><label class="field"><span>Agrupar por</span><select class="input" data-k="dim">${dimOpts(w.dim)}</select></label>
        <label class="field"><span>Máx. barras</span><input class="input" type="number" min="2" max="50" data-k="top" value="${w.top || 10}"></label></div>`,
      donut: () => `<div class="form2"><label class="field"><span>Agrupar por</span><select class="input" data-k="dim">${dimOpts(w.dim)}</select></label>
        <label class="field"><span>Máx. sectores</span><input class="input" type="number" min="2" max="7" data-k="top" value="${w.top || 6}"></label></div>`,
      evolucion: () => `<label class="field"><span>Vista inicial</span><select class="input" data-k="vista">${Object.entries(this.HVIEWS).map(([k, v]) => `<option value="${k}" ${w.vista === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>`,
      lista: () => `<div class="field"><span>Columnas</span><div class="chkgrid">${App.meta.fields.map((f) => `<label class="chk"><input type="checkbox" data-campo="${f.key}" ${(w.campos || []).includes(f.key) ? 'checked' : ''}> ${esc(f.label)}</label>`).join('')}</div></div>
        <div class="form2"><label class="field"><span>Ordenar por</span><select class="input" data-k="orden">${App.meta.fields.map((f) => `<option value="${f.key}" ${w.orden === f.key ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}</select></label>
        <label class="field"><span>Máx. filas</span><input class="input" type="number" min="5" max="2000" data-k="limite" value="${w.limite || 200}"></label></div>`,
      excel: () => `<label class="field"><span>Tabla</span><select class="input" data-k="tabla">${Object.entries(EXCEL_TABLAS).map(([k, l]) => `<option value="${k}" ${w.tabla === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
    };
    d.innerHTML = `
      <div class="drawer-h"><div><div class="subtle" style="font-size:12px">Bloque ${i + 1} de ${this.work.length} · Vista previa al editar</div><h3>Personalizar bloque</h3></div>
        <button class="btn ghost icon" id="d-x" aria-label="Cerrar">${ico('x')}</button></div>
      <div class="drawer-b">
        <p class="editor-intro">${esc(BLOCK_HELP[w.tipo] || '')}</p>
        <div class="field"><span>¿Cómo quieres mostrar los datos?</span><div class="typegrid">${Object.entries(WTYPES).map(([k, t]) => `<button type="button" data-t="${k}" title="${esc(BLOCK_HELP[k])}" class="${w.tipo === k ? 'on' : ''}">${ico(t.icon)} ${esc(t.label)}</button>`).join('')}</div></div>
        <div class="form2"><label class="field"><span>Título</span><input class="input" data-k="titulo" value="${esc(w.titulo || '')}"></label>
        <label class="field"><span>Espacio en el cuadro</span><select class="input" data-k="ancho">${Object.entries(ANCHOS).map(([k, l]) => `<option value="${k}" ${+w.ancho === +k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
        <div class="ed-sec">Qué datos mostrar</div>
        ${specific[w.tipo] ? specific[w.tipo]() : ''}
        ${usesFiltro ? `<div class="ed-sec">Filtro de datos</div>
          <label class="field"><span>Estado</span><select class="input" data-k="filtro.estado">${estOpts(F.estado || '')}</select></label>
          <div id="conds">${(F.conds || []).map(condRow).join('')}</div>
          <button class="btn sm" id="c-addcond">${ico('plus')} Añadir condición</button>
          <p class="subtle" style="font-size:12px;margin-top:10px">${esc(describeFiltro(F)) || 'Sin filtro: todos los servidores'}</p>` : ''}
      </div>
      <div class="drawer-f"><button class="btn ghost" id="ed-ok">Volver al cuadro</button><button class="btn primary" id="ed-save">${ico('check')} Guardar cuadro</button></div>`;
    const set = (path, val) => {
      const ks = path.split('.'); let o = w;
      for (let j = 0; j < ks.length - 1; j++) { const k = /^\d+$/.test(ks[j + 1]) ? ks[j] : ks[j]; o[k] = o[k] ?? (/^\d+$/.test(ks[j + 1]) ? [] : {}); o = o[k]; }
      o[ks[ks.length - 1]] = val;
    };
    const rerender = () => {
      if (Array.isArray(w.columnas)) w.columnas = w.columnas.filter(Boolean);
      if (w.filtro && !w.filtro.estado) delete w.filtro.estado;
      if (w.aviso && !w.aviso.cond?.campo) delete w.aviso;
      if (w.base && !w.base.estado) w.base = {};
      this.renderGrid();
    };
    d.querySelectorAll('[data-k]').forEach((inp) => {
      const ev = inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input';
      inp.addEventListener(ev, () => {
        let v = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (['ancho', 'top', 'limite'].includes(inp.dataset.k)) v = parseInt(v, 10) || 0;
        set(inp.dataset.k, v);
        rerender();
        if (['formato', 'filas', 'columnas.0', 'columnas.1'].includes(inp.dataset.k) || inp.dataset.k === 'aviso.cond.campo') this.openEditor(i);
      });
    });
    d.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => {
      const t = b.dataset.t; if (t === w.tipo) return;
      this.changeBlockType(w, t);
      rerender(); this.openEditor(i);
    });
    d.querySelectorAll('[data-campo]').forEach((c) => c.onchange = () => {
      const selected = $$('[data-campo]', d).filter((x) => x.checked).map((x) => x.dataset.campo);
      if (!selected.length) { c.checked = true; toast('Selecciona al menos una columna', true); return; }
      w.campos = selected; rerender();
    });
    d.querySelectorAll('.axis-item').forEach(row => {
      const axis = row.dataset.axis, value = row.dataset.value;
      const config = () => { w.tableLayout ||= {}; return w.tableLayout[axis] ||= { hidden: [], labels: {} }; };
      row.querySelector('[data-axis-show]').onchange = e => {
        const c = config(); c.hidden = (c.hidden || []).filter(v => v !== value); if (!e.target.checked) c.hidden.push(value); rerender();
      };
      row.querySelector('[data-axis-label]').oninput = e => { const c = config(); c.labels ||= {}; c.labels[value] = e.target.value; rerender(); };
      row.querySelectorAll('[data-axis-move]').forEach(button => button.onclick = () => {
        const order = [...row.parentElement.querySelectorAll('.axis-item')].map(el => el.dataset.value);
        const from = order.indexOf(value), to = from + Number(button.dataset.axisMove);
        if (to < 0 || to >= order.length) return;
        [order[from], order[to]] = [order[to], order[from]]; config().order = order; rerender(); this.openEditor(i);
      });
    });
    d.querySelectorAll('[data-axis-reset]').forEach(button => button.onclick = () => { if (w.tableLayout) delete w.tableLayout[button.dataset.axisReset]; rerender(); this.openEditor(i); });
    d.querySelectorAll('.cond').forEach((row) => {
      const j = +row.dataset.j; const c = F.conds[j];
      row.querySelectorAll('[data-c]').forEach((inp) => {
        if (inp.dataset.c === 'del') { inp.onclick = () => { F.conds.splice(j, 1); rerender(); this.openEditor(i); }; return; }
        inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
          c[inp.dataset.c] = inp.value; rerender();
          if (inp.tagName === 'SELECT') this.openEditor(i);
        });
      });
    });
    $('#c-addcond', d)?.addEventListener('click', () => { (F.conds = F.conds || []).push({ campo: 'situacion', op: 'es', valor: '' }); rerender(); this.openEditor(i); });
    const done = () => { document.body.classList.remove('dashboard-editor-open'); closeDrawer(); this.sel = -1; this.renderGrid(); };
    $('#d-x', d).onclick = done;
    $('#ed-ok', d).onclick = done;
    $('#ed-save', d).onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await this.saveDashboard(); } catch (error) { b.disabled = false; toast(error.message, true); }
    };
  },
};
