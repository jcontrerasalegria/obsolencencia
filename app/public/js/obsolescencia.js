'use strict';
/* Pestaña Obsolescencia: listado de servidores + ficha a página completa */

const Obs = {
  st: { q: '', f: {}, sort: { k: 'hostname', dir: 1 }, page: 1, size: 50 },
  FILTERS: [
    { k: 'so', label: 'S.O' },
    { k: 'situacion', label: 'Situación', sinAsignar: true },
    { k: 'status', label: 'Estado' },
    { k: 'entorno', label: 'Entorno' },
    { k: 'responsable', label: 'Responsable', sinAsignar: true },
    { k: 'seccion_resp', label: 'Sección', sinAsignar: true },
    { k: 'managedby', label: 'Gestionado por' },
  ],
  // Columnas por defecto del listado (el usuario puede cambiarlas con el botón «Columnas»)
  DEFAULT_COLS: ['hostname', 'so', 'ver_so', 'funcionalidad', 'status', 'situacion', 'responsable', 'seccion_resp', 'entorno', 'fecha', 'notas'],
  WIDTHS: { hostname: 170, so: 110, ver_so: 120, funcionalidad: 200, status: 125, situacion: 150, responsable: 120, seccion_resp: 140,
    entorno: 90, fecha: 100, notas: 320, description: 220, my_description: 220, managedby: 130, customer: 130 },

  // Catálogo de columnas: todos los campos del Excel/BD
  colDef(k) {
    const f = fieldByKey(k); if (!f) return null;
    const short = { ver_so: 'Versión', seccion_resp: 'Sección', status: 'Estado' }[k];
    let render = null;
    if (k === 'hostname') render = (s) => esc(s.hostname);
    else if (k === 'status') render = (s) => badgeStatus(s.status);
    else if (k === 'situacion') render = (s) => badgeSituacion(s.situacion);
    else if (f.type === 'date') render = (s) => fmtDate(s[k]);
    else if (f.type === 'num') render = (s) => (s[k] == null ? '' : Number(s[k]).toLocaleString('es-ES', { maximumFractionDigits: 2 }));
    else if (f.type === 'flag') render = (s) => (s[k] === '1' ? 'Sí' : s[k] === '0' ? 'No' : esc(s[k] ?? ''));
    return { k, label: short || f.label, full: f.label, cls: k === 'hostname' ? 'host' : k === 'notas' ? 'muted' : f.type === 'num' ? 'r' : '', render };
  },
  prefs() { return App.user?.preferencias || (App.user.preferencias = {}); },
  colKeys() {
    const p = this.prefs().columnas;
    const keys = Array.isArray(p) ? p.filter((k) => fieldByKey(k)) : [];
    return keys.length ? keys : [...this.DEFAULT_COLS];
  },
  get COLS() { return this.colKeys().map((k) => this.colDef(k)).filter(Boolean); },
  width(k) { return this.prefs().anchos?.[k] || this.WIDTHS[k] || 130; },
  savePrefs(patch) {
    Object.assign(this.prefs(), patch);
    for (const [k, v] of Object.entries(patch)) if (v === null) delete this.prefs()[k];
    clearTimeout(this._pt);
    this._pt = setTimeout(() => api('/api/me/preferencias', { method: 'PATCH', body: patch }).catch(() => {}), 600);
  },
  // Filtros que no tienen desplegable (llegan desde el cuadro de mando) y se muestran como etiquetas
  CHIP: { customer: 'Cliente', classdesc: 'Clase' },

  async render(view, host) {
    await loadServidores();
    if (host) return this.renderDetail(view, host, false);
    this._editCell = null;
    App.isDirty = () => {
      const input = $('#o-tbl .inline-active [name]');
      if (!input || !this._editCell) return false;
      const row = App.servidores.find(s => s.hostname === this._editCell.host);
      return input.value !== String(row?.[input.name] ?? '');
    };
    if (App.pendingFilter) { this.st.f = { ...App.pendingFilter }; this.st.q = ''; this.st.page = 1; App.pendingFilter = null; }
    const u = App.meta.ultimaCarga;
    view.innerHTML = `
      <div class="page-head">
        <div><h1>Obsolescencia</h1>
          <p>${fmtN(App.servidores.length)} servidores · ${u ? `última carga ${fmtDateTime(u.fecha)} por ${esc(u.usuario)}` : 'aún no se ha cargado ningún Excel'}</p></div>
        <div class="toolbar">
          <button class="btn" id="o-csv">${ico('download')} Exportar CSV</button>
          ${can.write() ? `<button class="btn primary" id="o-imp">${ico('upload')} Cargar Excel</button>` : ''}
        </div>
      </div>
      <div class="panel">
        <div class="filters" id="o-filters"></div>
        <div id="o-chips" class="toolbar" style="padding:0 12px 10px"></div>
        <div class="tbl-wrap" style="max-height:calc(100vh - 300px)"><table class="tbl" id="o-tbl"></table></div>
        <div class="pager" id="o-pager"></div>
      </div>`;
    $('#o-imp')?.addEventListener('click', () => importDialog(() => this.render(view)));
    $('#o-csv').onclick = () => this.exportCsv();
    if (!App.servidores.length) {
      $('#o-tbl').innerHTML = `<tbody><tr><td><div class="empty">No hay datos todavía.${can.write() ? ' Usa <b>Cargar Excel</b>.' : ''}</div></td></tr></tbody>`;
      return;
    }
    this.renderFilters();
    this.renderTable();
  },

  distinct(k) {
    const m = new Map();
    for (const s of App.servidores) { const v = s[k] ?? ''; m.set(v, (m.get(v) || 0) + 1); }
    return [...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es'));
  },

  discardCell() {
    if (App.isDirty?.() && !confirm('Hay una celda con cambios sin guardar. ¿Descartarlos?')) return false;
    this._editCell = null; return true;
  },

  renderFilters() {
    const st = this.st;
    $('#o-filters').innerHTML = `
      <div class="search">${ico('search')}<input class="input" id="o-q" placeholder="Buscar hostname, funcionalidad, notas…" value="${esc(st.q)}"></div>
      ${this.FILTERS.map((F) => `<select class="input" data-f="${F.k}" aria-label="${F.label}">
          <option value="">${F.label}: todos</option>
          ${this.distinct(F.k).map(([v, n]) => { const val = v === '' ? '__none' : v; return `<option value="${esc(val)}" ${String(st.f[F.k] ?? '') === String(val) ? 'selected' : ''}>${esc(v === '' ? (F.sinAsignar ? '— Sin asignar' : '— Vacío') : v)} (${n})</option>`; }).join('')}
        </select>`).join('')}
      <button class="btn ghost sm" id="o-clear">${ico('reset')} Restablecer filtros</button>
      <span style="flex:1"></span>
      <div class="colmenu-wrap"><button class="btn sm" id="o-cols">${ico('columns')} Columnas</button></div>`;
    $('#o-cols').onclick = (e) => { e.stopPropagation(); this.toggleColMenu(); };
    let t;
    $('#o-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { if (!this.discardCell()) { e.target.value = st.q; return; } st.q = e.target.value; st.page = 1; this.renderTable(); }, 150); };
    $$('#o-filters select').forEach((s) => s.onchange = () => {
      if (!this.discardCell()) { this.renderFilters(); return; }
      if (s.value) st.f[s.dataset.f] = s.value; else delete st.f[s.dataset.f];
      st.page = 1; this.renderTable();
    });
    $('#o-clear').onclick = () => { if (!this.discardCell()) return; st.q = ''; st.f = {}; st.page = 1; this.renderFilters(); this.renderTable(); };
  },

  filtered() {
    const { q, f } = this.st;
    const qq = norm(q.trim());
    const wf = f.wf ? JSON.parse(f.wf) : null;
    return App.servidores.filter((s) => {
      if (wf && !matchFiltro(s, wf)) return false;
      for (const [k, v] of Object.entries(f)) {
        if (k === 'wf') continue;
        if (k.startsWith('dim:')) { const d = DIMS[k.slice(4)]; if (d && String(d.get(s)) !== v) return false; continue; }
        if (v === '__none') { if (s[k]) return false; } else if (String(s[k] ?? '') !== v) return false;
      }
      if (qq) {
        const hay = norm([s.hostname, s.funcionalidad, s.description, s.notas, s.my_description, s.su, s.sr, s.responsable, s.ver_so].join(' '));
        if (!qq.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  },

  chips() {
    const out = [];
    for (const [k, v] of Object.entries(this.st.f)) {
      if (k === 'wf') out.push({ k, txt: describeFiltro(JSON.parse(v)) });
      else if (k.startsWith('dim:')) out.push({ k, txt: `${DIMS[k.slice(4)]?.label || k.slice(4)}: ${v === '' ? 'Sin valor' : v}` });
      else if (this.CHIP[k]) out.push({ k, txt: `${this.CHIP[k]}: ${v}` });
    }
    return out;
  },

  renderTable() {
    const st = this.st;
    const chips = this.chips();
    $('#o-chips').innerHTML = chips.length ? `<span class="subtle" style="font-size:12px">Desde el cuadro de mando:</span>` + chips.map((c) => `<span class="chip-x">${esc(c.txt)}<button data-k="${esc(c.k)}" aria-label="Quitar">×</button></span>`).join('') : '';
    $('#o-chips').classList.toggle('hidden', !chips.length);
    $$('#o-chips button').forEach((b) => b.onclick = () => { if (!this.discardCell()) return; delete st.f[b.dataset.k]; st.page = 1; this.renderTable(); });

    const rows = this.filtered();
    const { k, dir } = st.sort;
    rows.sort((a, b) => {
      const va = a[k] ?? '', vb = b[k] ?? '';
      if (va === '' && vb !== '') return 1; if (vb === '' && va !== '') return -1;
      return String(va).localeCompare(String(vb), 'es', { numeric: true }) * dir;
    });
    this._rows = rows;
    const pages = Math.max(1, Math.ceil(rows.length / st.size));
    if (st.page > pages) st.page = pages;
    const slice = rows.slice((st.page - 1) * st.size, st.page * st.size);
    const COLS = this.COLS;
    const tblW = COLS.reduce((n, c) => n + this.width(c.k), 0);
    $('#o-tbl').style.width = tblW + 'px';
    $('#o-tbl').innerHTML = `
      <colgroup>${COLS.map((c) => `<col style="width:${this.width(c.k)}px">`).join('')}</colgroup>
      <thead><tr>${COLS.map((c) => `<th class="sortable" draggable="true" data-k="${c.k}" title="${esc(c.full)} · arrastra para reordenar">
        <span class="th-l">${esc(c.label)}${c.k === k ? (dir > 0 ? ' ↑' : ' ↓') : ''}</span><span class="th-rs" title="Arrastra para ajustar el ancho"></span></th>`).join('')}</tr></thead>
      <tbody>${slice.length ? slice.map((s) => `<tr class="click" data-h="${esc(s.hostname)}">
        ${COLS.map((c) => { const f = fieldByKey(c.k); const editing = this._editCell?.host === s.hostname && this._editCell?.key === c.k;
          const txt = editing ? (f.combo || f.choices ? `<select class="input" name="${f.key}"><option value="">— Sin asignar —</option>${[...new Set([...(f.choices || comboValues(f.combo)), s[f.key]].filter(Boolean))].sort((a,b) => a.localeCompare(b,'es',{numeric:true,sensitivity:'base'})).map((v) => `<option value="${esc(v)}" ${v === s[f.key] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : f.type === 'textarea' ? `<textarea class="input" name="${f.key}" rows="3">${esc(s[f.key] ?? '')}</textarea>` : `<input class="input" name="${f.key}" ${f.type === 'date' ? 'type="date"' : ''} value="${esc(s[f.key] ?? '')}">`) : c.render ? c.render(s) : esc(s[c.k] ?? '');
          return `<td class="cellx ${c.cls || ''} ${f?.editable && can.write() ? 'inline-editable' : ''} ${editing ? 'inline-active' : ''}" data-k="${c.k}" title="${editing || c.k === 'status' || c.k === 'situacion' ? '' : esc(s[c.k] ?? '')}"><div class="inline-value">${txt}</div>${editing ? '<div class="inline-tools"><button class="btn sm" data-a="save" title="Guardar">Guardar</button><button class="btn ghost sm" data-a="cancel" title="Cancelar">Cancelar</button></div>' : f?.editable && can.write() ? `<button class="inline-pencil" data-a="edit" title="Editar ${esc(f.label)}" aria-label="Editar ${esc(f.label)}">${ico('edit')}</button>` : ''}</td>`; }).join('')}</tr>`).join('')
        : `<tr><td colspan="${COLS.length}"><div class="empty">Ningún servidor coincide con los filtros.</div></td></tr>`}</tbody>`;
    this.bindHeader();
    $$('#o-tbl tbody tr[data-h]').forEach((tr) => {
      tr.onclick = (e) => { if (!e.target.closest('button,input,select,textarea')) location.hash = '#/obsolescencia/' + encodeURIComponent(tr.dataset.h); };
      tr.querySelectorAll('[data-a=edit]').forEach((button) => button.addEventListener('click', () => { if (App.isDirty?.() && !confirm('¿Descartar el cambio de la celda anterior?')) return; this._editCell = { host: tr.dataset.h, key: button.closest('td').dataset.k }; this.renderTable(); const input = $('#o-tbl .inline-active [name]'); input?.focus(); input?.select?.(); }));
      tr.querySelector('[data-a=cancel]')?.addEventListener('click', () => { this._editCell = null; this.renderTable(); });
      tr.querySelector('[data-a=save]')?.addEventListener('click', async (e) => {
        const row = App.servidores.find((x) => x.hostname === tr.dataset.h);
        const body = { _actualizado: row.actualizado };
        const el = tr.querySelector('.inline-active [name]'); body[el.name] = el.value;
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const result = await api('/api/servidores/' + encodeURIComponent(row.hostname), { method: 'PUT', body });
          Object.assign(row, result.servidor);
          this._editCell = null; this.renderFilters(); this.renderTable();
          toast(result.sinCambios ? 'No había cambios que guardar' : 'Servidor actualizado');
        } catch (error) { btn.disabled = false; toast(error.message, true); }
      });
      tr.querySelector('.inline-active [name]')?.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); tr.querySelector('[data-a=cancel]').click(); }
        else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); tr.querySelector('[data-a=save]').click(); }
      });
    });
    $('#o-pager').innerHTML = `<span>${fmtN(rows.length)} de ${fmtN(App.servidores.length)} servidores</span>
      <span class="toolbar"><button class="btn sm" id="pg-p" ${st.page <= 1 ? 'disabled' : ''}>Anterior</button>
      <span class="num">Página ${st.page} de ${pages}</span>
      <button class="btn sm" id="pg-n" ${st.page >= pages ? 'disabled' : ''}>Siguiente</button></span>`;
    $('#pg-p').onclick = () => { if (!this.discardCell()) return; st.page--; this.renderTable(); };
    $('#pg-n').onclick = () => { if (!this.discardCell()) return; st.page++; this.renderTable(); };
  },

  /* Cabeceras: ordenar (clic), reordenar (arrastrar) y redimensionar (borde derecho) */
  bindHeader() {
    const st = this.st;
    $$('#o-tbl th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        if (this._noClick) return;
        if (!this.discardCell()) return;
        st.sort = { k: th.dataset.k, dir: st.sort.k === th.dataset.k ? -st.sort.dir : 1 }; this.renderTable();
      });
      th.addEventListener('dragstart', (e) => { this._dragK = th.dataset.k; th.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', th.dataset.k); });
      th.addEventListener('dragend', () => { th.classList.remove('dragging'); $$('#o-tbl th').forEach((x) => x.classList.remove('drop-l', 'drop-r')); });
      th.addEventListener('dragover', (e) => {
        if (!this._dragK || this._dragK === th.dataset.k) return;
        e.preventDefault();
        const r = th.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2;
        $$('#o-tbl th').forEach((x) => x.classList.remove('drop-l', 'drop-r'));
        th.classList.add(right ? 'drop-r' : 'drop-l');
      });
      th.addEventListener('drop', (e) => {
        e.preventDefault();
        const from = this._dragK; this._dragK = null;
        if (!from || from === th.dataset.k) return;
        const r = th.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2;
        const keys = this.colKeys().filter((x) => x !== from);
        let at = keys.indexOf(th.dataset.k) + (right ? 1 : 0);
        keys.splice(at, 0, from);
        this.savePrefs({ columnas: keys }); this.renderTable();
      });
      // Redimensionar
      const rs = th.querySelector('.th-rs');
      rs.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        th.draggable = false;
        const k = th.dataset.k; const idx = this.colKeys().indexOf(k);
        const col = $$('#o-tbl col')[idx]; const tbl = $('#o-tbl');
        const startX = e.clientX, startW = this.width(k), startT = tbl.offsetWidth;
        let w = startW;
        document.body.classList.add('resizing');
        const move = (ev) => { w = Math.max(60, Math.min(900, Math.round(startW + ev.clientX - startX))); col.style.width = w + 'px'; tbl.style.width = (startT + w - startW) + 'px'; };
        const up = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
          document.body.classList.remove('resizing'); th.draggable = true;
          this._noClick = true; setTimeout(() => { this._noClick = false; }, 50);
          this.savePrefs({ anchos: { ...(this.prefs().anchos || {}), [k]: w } });
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      });
      rs.addEventListener('click', (e) => e.stopPropagation());
      rs.addEventListener('dblclick', (e) => { // doble clic: ancho por defecto
        e.stopPropagation();
        const a = { ...(this.prefs().anchos || {}) }; delete a[th.dataset.k];
        this.savePrefs({ anchos: a }); this.renderTable();
      });
    });
  },

  /* Menú «Columnas visibles» */
  toggleColMenu() {
    if (!this.discardCell()) return;
    this.renderTable();
    const old = $('#colmenu'); if (old) { old.remove(); return; }
    const wrap = $('.colmenu-wrap');
    const m = document.createElement('div'); m.className = 'colmenu panel'; m.id = 'colmenu';
    wrap.appendChild(m);
    const G = App.meta.groups;
    const draw = () => {
      const vis = this.colKeys();
      const hidden = App.meta.fields.filter((f) => !vis.includes(f.key));
      const row = (f, on) => `<div class="cm-row ${on ? 'on' : ''}" ${on ? 'draggable="true"' : ''} data-k="${f.key}">
        <span class="cm-grip" title="${on ? 'Arrastra para reordenar' : ''}">${on ? '⋮⋮' : ''}</span>
        <label><input type="checkbox" ${on ? 'checked' : ''} ${on && vis.length === 1 ? 'disabled' : ''}> ${esc(f.label)}</label>
        <span class="cm-g">${esc(G[f.group] || '')}</span></div>`;
      m.innerHTML = `<div class="cm-h"><b>Columnas visibles</b><span class="subtle">${vis.length} de ${App.meta.fields.length}</span></div>
        <div class="cm-hint">Marca las columnas a mostrar y arrástralas para ordenarlas. También puedes arrastrar las cabeceras de la tabla y su borde para ajustar el ancho.</div>
        <div class="cm-list">${vis.map((k) => row(fieldByKey(k), true)).join('')}
          ${hidden.length ? `<div class="cm-sep">Ocultas</div>${hidden.map((f) => row(f, false)).join('')}` : ''}</div>
        <div class="cm-f"><button class="btn ghost sm" id="cm-reset">${ico('reset')} Restablecer columnas</button><button class="btn primary sm" id="cm-ok">Hecho</button></div>`;
      m.querySelectorAll('.cm-row input').forEach((cb) => cb.onchange = () => {
        const k = cb.closest('.cm-row').dataset.k;
        let keys = this.colKeys();
        keys = cb.checked ? [...keys, k] : keys.filter((x) => x !== k);
        this.savePrefs({ columnas: keys }); this.renderTable(); draw();
      });
      let dragK = null;
      m.querySelectorAll('.cm-row.on').forEach((r) => {
        r.addEventListener('dragstart', (e) => { dragK = r.dataset.k; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragK); });
        r.addEventListener('dragend', () => { r.classList.remove('dragging'); m.querySelectorAll('.cm-row').forEach((x) => x.classList.remove('drop-t', 'drop-b')); });
        r.addEventListener('dragover', (e) => {
          if (!dragK || dragK === r.dataset.k) return; e.preventDefault();
          const b = r.getBoundingClientRect(); const below = e.clientY > b.top + b.height / 2;
          m.querySelectorAll('.cm-row').forEach((x) => x.classList.remove('drop-t', 'drop-b')); r.classList.add(below ? 'drop-b' : 'drop-t');
        });
        r.addEventListener('drop', (e) => {
          e.preventDefault(); if (!dragK || dragK === r.dataset.k) return;
          const b = r.getBoundingClientRect(); const below = e.clientY > b.top + b.height / 2;
          const keys = this.colKeys().filter((x) => x !== dragK);
          keys.splice(keys.indexOf(r.dataset.k) + (below ? 1 : 0), 0, dragK);
          dragK = null; this.savePrefs({ columnas: keys }); this.renderTable(); draw();
        });
      });
      $('#cm-reset', m).onclick = () => { this.savePrefs({ columnas: null, anchos: null }); this.renderTable(); draw(); };
      $('#cm-ok', m).onclick = () => m.remove();
    };
    draw();
    m.addEventListener('click', (e) => e.stopPropagation());
    setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
  },

  exportCsv() {
    const rows = this._rows || App.servidores;
    const fs = App.meta.fields;
    downloadCSV(`obsolescencia_${new Date().toISOString().slice(0, 10)}.csv`, fs.map((f) => f.label),
      rows.map((s) => fs.map((f) => f.type === 'date' ? fmtDate(s[f.key]) : s[f.key])));
  },

  /* ---------- Ficha a página completa ---------- */
  async renderDetail(view, host, editing, focusKey = null) {
    let data;
    try { data = await api('/api/servidores/' + encodeURIComponent(host)); }
    catch (e) { view.innerHTML = `<button class="backlink" onclick="location.hash='#/obsolescencia'">← Volver al listado</button><div class="alert crit" style="margin-top:16px">${esc(e.message)}</div>`; return; }
    const { servidor: s, cambios } = data;
    const F = App.meta.fields, G = App.meta.groups;
    // Navegación anterior / siguiente dentro del listado filtrado
    const list = this._rows || App.servidores;
    const idx = list.findIndex((x) => x.hostname === s.hostname);
    const prev = idx > 0 ? list[idx - 1].hostname : null, next = idx >= 0 && idx < list.length - 1 ? list[idx + 1].hostname : null;
    const val = (f) => {
      const v = s[f.key];
      if (v === null || v === undefined || v === '') return '<span class="subtle">—</span>';
      if (f.key === 'situacion') return badgeSituacion(v);
      if (f.key === 'status') return badgeStatus(v);
      if (f.type === 'date') return fmtDate(v);
      if (f.type === 'num') return Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2 });
      if (f.type === 'flag') return v === '1' ? 'Sí' : v === '0' ? 'No' : esc(v);
      return esc(v);
    };
    const wide = (f) => f.type === 'textarea' || ['description', 'my_description', 'funcionalidad'].includes(f.key);
    const kv = (g, cls = '') => `<div class="kv ${cls}">${F.filter((f) => f.group === g && f.key !== 'hostname').map((f) => `<div class="${wide(f) ? 'full' : ''}">
      <div class="k">${esc(f.label)}${can.write() && f.editable && !editing ? `<button class="detail-pencil" data-edit-field="${f.key}" title="Editar ${esc(f.label)}" aria-label="Editar ${esc(f.label)}">${ico('edit')}</button>` : ''}</div><div class="v ${f.type === 'textarea' ? 'pre' : ''}">${val(f)}</div></div>`).join('')}</div>`;
    const editForm = () => `<div id="d-err" class="alert crit hidden"></div><form id="d-form" class="form2">${F.filter((f) => f.editable).map((f) => {
      let inp;
      if (f.combo || f.choices) {
        const opts = [...(f.choices || comboValues(f.combo))];
        if (s[f.key] && !opts.includes(s[f.key])) opts.push(s[f.key]);
        opts.sort((a,b) => a.localeCompare(b,'es',{numeric:true,sensitivity:'base'}));
        inp = `<select class="input" name="${f.key}"><option value="">— Sin asignar —</option>${opts.map((o) => `<option ${o === s[f.key] ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
      } else if (f.type === 'textarea') inp = `<textarea class="input" name="${f.key}" rows="6">${esc(s[f.key])}</textarea>`;
      else if (f.type === 'date') inp = `<input class="input" type="date" name="${f.key}" value="${esc(s[f.key] || '')}">`;
      else inp = `<input class="input" name="${f.key}" value="${esc(s[f.key])}" maxlength="4000">`;
      return `<label class="field ${wide(f) ? 'full' : ''}"><span>${esc(f.header)}</span>${inp}</label>`;
    }).join('')}</form>`;

    view.innerHTML = `
      <div class="det-head">
        <div>
          <button class="backlink" id="d-back">← Volver al listado</button>
          <h1>${esc(s.hostname)}</h1>
          <div class="toolbar">${badgeStatus(s.status)} ${badgeSituacion(s.situacion)}
            ${s.en_ultima_carga ? '' : '<span class="badge crit" title="Este hostname no venía en el último Excel cargado">No presente en última carga</span>'}
            <span class="muted" style="font-size:13.5px">${esc([s.so, s.ver_so].filter(Boolean).join(' · '))}${s.funcionalidad ? ' — ' + esc(s.funcionalidad) : ''}</span></div>
        </div>
        <div class="toolbar">
          ${idx >= 0 ? `<span class="subtle num" style="font-size:12.5px">${idx + 1} de ${fmtN(list.length)}</span>` : ''}
          <button class="btn sm" id="d-prev" ${prev ? '' : 'disabled'}>${ico('up')} Anterior</button>
          <button class="btn sm" id="d-next" ${next ? '' : 'disabled'}>Siguiente ${ico('down')}</button>
        </div>
      </div>
      <div class="det-grid">
        <div>
          <div class="panel"><div class="panel-h"><h2>${esc(G.id)}</h2></div><div class="panel-b">${kv('id')}</div></div>
          <div class="panel"><div class="panel-h"><h2>${esc(G.cmdb)}</h2></div><div class="panel-b">${kv('cmdb', 'k3')}</div></div>
          <div class="panel"><div class="panel-h"><h2>${esc(G.tec)}</h2></div><div class="panel-b">${kv('tec', 'k3')}</div></div>
        </div>
        <div>
          <div class="panel"><div class="panel-h"><h2>${editing ? 'Campos editables de obs_resumen' : esc(G.gestion)}</h2>
            ${can.write() && !editing ? `<button class="btn primary sm" id="d-edit">${ico('edit')} Editar</button>` : ''}</div>
            <div class="panel-b">${editing ? '<p class="hint">Puedes editar las columnas de obs_resumen que empiezan por minúscula. c_imagen (hostname) es fijo.</p>' + editForm() : kv('gestion')}</div>
            ${editing ? `<div class="drawer-f" style="border-radius:0 0 12px 12px"><button class="btn" id="d-cancel">Cancelar</button><button class="btn primary" id="d-save">${ico('check')} Guardar cambios</button></div>` : ''}
          </div>
          <div class="panel"><div class="panel-h"><h2>Historial de cambios</h2><span class="hint">${cambios.length}</span></div><div class="panel-b">
            ${cambios.length ? `<div class="timeline">${cambios.map((c) => `<div class="it ${c.origen === 'edicion' ? 'ed' : ''}">
              <div>${c.campo ? `<b>${esc(c.campo)}</b>: ${c.antes ? `<del>${esc(c.antes)}</del> → ` : ''}${esc(c.despues ?? '(vacío)')}` : esc(c.despues)}</div>
              <div class="meta">${fmtDateTime(c.fecha)} · ${esc(c.usuario || '')} · ${c.origen === 'edicion' ? 'edición manual' : 'carga Excel'}</div></div>`).join('')}</div>`
            : '<p class="subtle" style="font-size:13px;margin:0">Sin cambios registrados.</p>'}
            <p class="subtle" style="font-size:12px;margin:10px 0 0">Alta: ${fmtDateTime(s.creado)} · Última modificación: ${fmtDateTime(s.actualizado)} (${esc(s.actualizado_por || '')})</p>
          </div></div>
        </div>
      </div>`;
    const dirty = () => editing && $$('#d-form [name]').some((el) => (el.value || '') !== (s[el.name] ?? ''));
    App.isDirty = dirty;
    const leave = (fn) => fn();
    $('#d-back').onclick = () => leave(() => { location.hash = '#/obsolescencia'; });
    $('#d-prev').onclick = () => leave(() => { location.hash = '#/obsolescencia/' + encodeURIComponent(prev); });
    $('#d-next').onclick = () => leave(() => { location.hash = '#/obsolescencia/' + encodeURIComponent(next); });
    $('#d-edit')?.addEventListener('click', () => this.renderDetail(view, host, true));
    $$('[data-edit-field]', view).forEach((button) => button.addEventListener('click', () => this.renderDetail(view, host, true, button.dataset.editField)));
    if (editing && focusKey) {
      const input = [...$$('#d-form [name]')].find((el) => el.name === focusKey);
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input?.focus({ preventScroll: true });
    }
    $('#d-cancel')?.addEventListener('click', () => this.renderDetail(view, host, false));
    $('#d-save')?.addEventListener('click', async () => {
      const body = { _actualizado: s.actualizado };
      for (const el of $$('#d-form [name]')) body[el.name] = el.value;
      const b = $('#d-save'); b.disabled = true;
      try {
        const r = await api('/api/servidores/' + encodeURIComponent(host), { method: 'PUT', body });
        const i = App.servidores.findIndex((x) => x.hostname === s.hostname);
        if (i >= 0) App.servidores[i] = r.servidor;
        toast(r.sinCambios ? 'No había cambios que guardar' : 'Servidor actualizado');
        this.renderDetail(view, host, false);
      } catch (e) { $('#d-err').textContent = e.message; $('#d-err').classList.remove('hidden'); b.disabled = false; }
    });
  },
};

// Panel lateral (lo usa el editor de widgets del cuadro de mando)
function closeDrawer() { document.body.classList.remove('dashboard-editor-open'); $('#drawer')?.remove(); $('#drawer-bd')?.remove(); }
