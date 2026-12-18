'use strict';
/* Pestaña Administración (solo perfil admin) */
const Admin = {
  sub: 'usuarios',
  cat: 'situacion',

  async render(view) {
    if (!can.admin()) this.sub = 'combos';
    view.innerHTML = `
      <div class="page-head"><div><h1>Configuración</h1><p>${can.admin() ? 'Usuarios, listas de valores, cargas y copias de seguridad' : 'Listas de valores para editar servidores y ordenar el cuadro'}</p></div></div>
      <div class="subnav">${(can.admin() ? [['usuarios', 'Usuarios'], ['combos', 'Combos'], ['cargas', 'Historial de cargas'], ['backups', 'Copias de seguridad']] : [['combos', 'Combos']])
        .map(([k, l]) => `<button data-s="${k}" class="${this.sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="a-body"></div>`;
    $$('.subnav button').forEach((b) => b.onclick = () => { this.sub = b.dataset.s; this.render(view); });
    if (this.sub === 'usuarios') await this.usuarios();
    else if (this.sub === 'combos') await this.combos();
    else if (this.sub === 'backups') await this.backups();
    else await this.cargas();
  },

  /* ---------- Copias de seguridad ---------- */
  async backups() {
    const { copias, config: c, carpeta } = await api('/api/backups');
    const TIPOS = { manual: ['Manual', 'dark'], auto: ['Automática', 'info'], precarga: ['Antes de carga', 'med'], prerestaurar: ['Antes de restaurar', 'crit'] };
    const size = (b) => b > 1048576 ? (b / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' MB' : Math.round(b / 1024) + ' KB';
    $('#a-body').innerHTML = `
      <div class="grid g-32">
        <div class="panel">
          <div class="panel-h" style="padding-bottom:14px"><h2>Copias disponibles <span class="subtle" style="font-weight:500">(${copias.length})</span></h2>
            <button class="btn primary sm" id="b-new">${ico('plus')} Crear copia ahora</button></div>
          <div class="tbl-wrap" style="max-height:calc(100vh - 320px)"><table class="tbl">
            <thead><tr><th>Fecha</th><th>Tipo</th><th class="r">Tamaño</th><th></th></tr></thead>
            <tbody>${copias.length ? copias.map((b) => `<tr>
              <td class="num">${fmtDateTime(b.fecha)}<div class="subtle" style="font-size:11.5px">${esc(b.nombre)}</div></td>
              <td><span class="badge ${TIPOS[b.tipo]?.[1] || ''}">${TIPOS[b.tipo]?.[0] || esc(b.tipo)}</span></td>
              <td class="r num">${size(b.bytes)}</td>
              <td class="r" style="white-space:nowrap">
                <a class="btn ghost sm" href="${window.APP_BASE_PATH || ''}/api/backups/${encodeURIComponent(b.nombre)}" download>${ico('download')} Descargar</a>
                <button class="btn ghost sm" data-r="${esc(b.nombre)}">${ico('reset')} Restaurar</button>
                <button class="btn ghost sm" data-d="${esc(b.nombre)}" title="Eliminar">${ico('trash')}</button></td></tr>`).join('')
              : '<tr><td colspan="4"><div class="empty">Todavía no hay copias</div></td></tr>'}</tbody></table></div>
        </div>
        <div>
          <div class="panel"><div class="panel-h"><h2>Copia automática diaria</h2></div><div class="panel-b">
            <label class="chk"><input type="checkbox" id="b-act" ${c.activo ? 'checked' : ''}> Activar copia automática diaria</label>
            <div class="form2" style="margin-top:10px">
              <label class="field"><span>Hora</span><input class="input" type="time" id="b-hora" value="${esc(c.hora)}"></label>
              <label class="field"><span>Copias a conservar</span><input class="input" type="number" min="1" max="365" id="b-keep" value="${c.conservar}"><small>Por tipo (automáticas y previas a carga/restauración). Las manuales no se borran solas.</small></label>
            </div>
            <button class="btn primary" id="b-save">${ico('check')} Guardar</button>
          </div></div>
          <div class="panel" style="margin-top:16px"><div class="panel-b" style="font-size:13px;line-height:1.55">
            <p style="margin:0 0 8px"><b>Cómo funciona</b></p>
            <ul class="muted" style="margin:0;padding-left:18px">
              <li>Se crea una copia automática cada día a partir de la hora indicada, mientras la aplicación esté arrancada.</li>
              <li>Antes de cada carga de Excel se guarda una copia «Antes de carga».</li>
              <li>Al restaurar se guarda primero una copia del estado actual, por si hay que deshacer.</li>
              <li>Carpeta: <code style="font-size:12px">${esc(carpeta)}</code></li>
            </ul></div></div>
        </div>
      </div>`;
    $('#b-new').onclick = async () => {
      const b = $('#b-new'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Creando…';
      try { await api('/api/backups', { method: 'POST' }); toast('Copia creada'); } catch (e) { toast(e.message, true); }
      this.backups();
    };
    $('#b-save').onclick = async () => {
      try {
        await api('/api/backups/config', { method: 'PUT', body: { activo: $('#b-act').checked, hora: $('#b-hora').value, conservar: $('#b-keep').value } });
        toast('Configuración guardada'); this.backups();
      } catch (e) { toast(e.message, true); }
    };
    $$('[data-d]').forEach((b) => b.onclick = async () => {
      if (!await confirmDialog('Eliminar copia', `Se eliminará la copia <b>${esc(b.dataset.d)}</b>. No se puede deshacer.`, 'Eliminar', true)) return;
      try { await api('/api/backups/' + encodeURIComponent(b.dataset.d), { method: 'DELETE' }); toast('Copia eliminada'); } catch (e) { toast(e.message, true); }
      this.backups();
    });
    $$('[data-r]').forEach((b) => b.onclick = async () => {
      if (!await confirmDialog('Restaurar copia', `Se sustituirán todos los datos actuales (servidores, usuarios, combos, histórico y configuración) por los de <b>${esc(b.dataset.r)}</b>. Antes se guardará automáticamente una copia del estado actual.`, 'Restaurar', true)) return;
      try {
        const r = await api('/api/backups/' + encodeURIComponent(b.dataset.r) + '/restaurar', { method: 'POST' });
        toast('Copia restaurada. Estado anterior guardado en ' + r.previa);
        await Promise.all([loadServidores(true), loadMeta(), loadHistorico(true)]);
        this.backups();
      } catch (e) { toast(e.message, true); }
    });
  },

  /* ---------- Usuarios ---------- */
  async usuarios() {
    const { usuarios } = await api('/api/usuarios');
    const R = App.meta.roles;
    $('#a-body').innerHTML = `
      <div class="panel">
        <div class="panel-h" style="padding-bottom:14px"><h2>Usuarios <span class="subtle" style="font-weight:500">(${usuarios.length})</span></h2>
          <button class="btn primary sm" id="u-new">${ico('plus')} Nuevo usuario</button></div>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Usuario</th><th>Nombre</th><th>Perfil</th><th>Estado</th><th>Último acceso</th><th>Alta</th><th></th></tr></thead>
          <tbody>${usuarios.map((u) => `<tr>
            <td class="host">${esc(u.username)}</td><td>${esc(u.nombre || '')}</td>
            <td><span class="badge ${u.rol === 'admin' ? 'dark' : u.rol === 'editor' ? 'info' : ''}">${esc(R[u.rol])}</span></td>
            <td>${u.activo ? '<span class="badge ok">Activo</span>' : '<span class="badge crit">Desactivado</span>'}${u.debe_cambiar ? ' <span class="badge med" title="Debe cambiar la contraseña en el próximo acceso">Cambio pendiente</span>' : ''}</td>
            <td class="muted">${fmtDateTime(u.ultimo_acceso) || '—'}</td><td class="muted">${fmtDateTime(u.creado)}</td>
            <td class="r" style="white-space:nowrap"><button class="btn ghost sm" data-e="${u.id}">${ico('edit')} Editar</button>
              ${u.id !== App.user.id ? `<button class="btn ghost sm" data-d="${u.id}" title="Eliminar">${ico('trash')}</button>` : ''}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="grid g-3" style="margin-top:16px">
        ${[['admin', 'Todo lo anterior más usuarios, combos y copias de seguridad.'], ['editor', 'Carga el Excel, edita la gestión de los servidores y diseña el cuadro de mando.'], ['lector', 'Consulta el listado y el cuadro de mando. No puede modificar nada.']]
          .map(([r, d]) => `<div class="panel" style="padding:14px 16px"><div style="font-weight:600;font-size:13.5px">${esc(R[r])}</div><div class="muted" style="font-size:12.5px;margin-top:4px">${d}</div></div>`).join('')}
      </div>`;
    $('#u-new').onclick = () => this.userForm(null);
    $$('[data-e]').forEach((b) => b.onclick = () => this.userForm(usuarios.find((u) => u.id === +b.dataset.e)));
    $$('[data-d]').forEach((b) => b.onclick = async () => {
      const u = usuarios.find((x) => x.id === +b.dataset.d);
      if (!await confirmDialog('Eliminar usuario', `Se eliminará el usuario <b>${esc(u.username)}</b>. Esta acción no se puede deshacer.`, 'Eliminar', true)) return;
      try { await api('/api/usuarios/' + u.id, { method: 'DELETE' }); toast('Usuario eliminado'); this.usuarios(); } catch (e) { toast(e.message, true); }
    });
  },

  userForm(u) {
    const R = App.meta.roles;
    const m = openModal({
      title: u ? `Editar ${u.username}` : 'Nuevo usuario',
      body: `<div id="uf-err" class="alert crit hidden"></div>
        <div class="form2">
        <label class="field"><span>Usuario</span><input class="input" id="uf-user" value="${esc(u?.username || '')}" ${u ? 'disabled' : ''} autocomplete="off"></label>
        <label class="field"><span>Nombre</span><input class="input" id="uf-name" value="${esc(u?.nombre || '')}"></label>
        <label class="field"><span>Perfil</span><select class="input" id="uf-rol">${Object.entries(R).map(([k, l]) => `<option value="${k}" ${(u?.rol || 'lector') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="field"><span>Estado</span><select class="input" id="uf-act"><option value="1">Activo</option><option value="0" ${u && !u.activo ? 'selected' : ''}>Desactivado</option></select></label>
        <label class="field full"><span>${u ? 'Nueva contraseña' : 'Contraseña inicial'}</span><input class="input" type="text" id="uf-pass" autocomplete="new-password" placeholder="${u ? 'Déjalo vacío para no cambiarla' : ''}">
          <small>Mínimo 6 caracteres. El usuario deberá cambiarla en su primer acceso.</small></label>
        </div>`,
      foot: '<button class="btn" data-a="no">Cancelar</button><button class="btn primary" data-a="ok">Guardar</button>',
    });
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=ok]').onclick = async () => {
      const body = { username: $('#uf-user').value.trim(), nombre: $('#uf-name').value, rol: $('#uf-rol').value, activo: $('#uf-act').value === '1', password: $('#uf-pass').value };
      try {
        if (u) await api('/api/usuarios/' + u.id, { method: 'PUT', body });
        else await api('/api/usuarios', { method: 'POST', body });
        closeModal(); toast(u ? 'Usuario actualizado' : 'Usuario creado'); this.usuarios();
      } catch (e) { $('#uf-err').textContent = e.message; $('#uf-err').classList.remove('hidden'); }
    };
  },

  /* ---------- Combos ---------- */
  async combos() {
    const [{ uso }] = await Promise.all([api('/api/combos/uso'), loadMeta()]);
    const C = App.meta.comboCategories;
    if (!C[this.cat]) this.cat = Object.keys(C)[0];
    const vals = App.meta.combos.filter((c) => c.categoria === this.cat).sort((a, b) => a.valor.localeCompare(b.valor, 'es', { numeric: true, sensitivity: 'base' }));
    const u = uso[this.cat] || {};
    const notInCombo = Object.keys(u).filter((v) => !vals.some((c) => c.valor === v));
    const desc = {
      situacion: 'Valores del desplegable «Situación», ordenados alfabéticamente también en la matriz Situación x S.O.',
      so_cuadro: 'S.O que aparecen como fila en la matriz Situación x S.O, ordenados alfabéticamente. El resto se agrupa en OTHERS.',
    }[this.cat] || 'Valores ordenados alfabéticamente en el desplegable al editar un servidor.';
    $('#a-body').innerHTML = `
      <div class="combo-layout">
        <div class="panel catlist"><div class="combo-sidebar-head"><strong>Campos con combo</strong><button class="btn primary sm" id="cb-create">${ico('plus')} Crear combo</button></div><input class="input" id="cb-find" placeholder="Buscar campo…" aria-label="Buscar campo con combo">${Object.entries(C).sort((a,b) => a[1].localeCompare(b[1],'es',{sensitivity:'base'})).map(([k, l]) => `<button data-c="${k}" class="${k === this.cat ? 'on' : ''}">${esc(l)}
          <span>${App.meta.combos.filter((c) => c.categoria === k).length}</span></button>`).join('')}</div>
        <div class="panel">
          <div class="panel-h"><div><h2>${esc(C[this.cat])}</h2><div class="muted" style="font-size:12.5px;margin-top:4px">${desc}</div></div>${App.meta.comboCandidates.some(f => f.key === this.cat) && !['situacion','responsable','seccion_resp','iniciativa'].includes(this.cat) ? '<button class="btn ghost sm" id="cb-remove">Quitar combo</button>' : ''}</div>
          <div class="panel-b">
            <form id="cb-add" class="toolbar" style="margin-bottom:12px;flex-wrap:nowrap"><input class="input" id="cb-new" placeholder="Nuevo valor…" maxlength="200">
              <button class="btn primary">${ico('plus')} Añadir</button></form>
            <div style="border:1px solid var(--b-700);border-radius:10px">
            ${vals.length ? vals.map((c) => `<div class="vrow" data-id="${c.id}">
              <span class="vname">${esc(c.valor)}</span>
              <span class="uso">${u[c.valor] ? fmtN(u[c.valor]) + (u[c.valor] === 1 ? ' servidor' : ' servidores') : 'sin uso'}</span>
              <button class="btn ghost sm" data-ren>${ico('edit')}</button>
              <button class="btn ghost sm" data-del title="Eliminar">${ico('trash')}</button></div>`).join('') : '<div class="empty">Sin valores</div>'}
            </div>
            ${notInCombo.length && this.cat !== 'so_cuadro' ? `<div class="alert info" style="margin-top:14px">Valores usados en servidores que no están en el combo: ${notInCombo.map((v) => `<b>${esc(v)}</b> (${u[v]})`).join(', ')}</div>` : ''}
            ${this.cat === 'so_cuadro' ? `<p class="subtle" style="font-size:12px;margin-top:12px">S.O presentes en los datos: ${Object.entries(u).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} (${n})`).join(', ')}</p>` : ''}
          </div>
        </div>
      </div>`;
    $$('.catlist [data-c]').forEach((b) => b.onclick = () => { this.cat = b.dataset.c; this.combos(); });
    $('#cb-find').oninput = e => $$('.catlist [data-c]').forEach(b => b.classList.toggle('hidden', !norm(b.textContent).includes(norm(e.target.value))));
    $('#cb-create').onclick = () => {
      const active = new Set(Object.keys(C));
      const candidates = App.meta.comboCandidates.filter(f => !active.has(f.key) && f.distintos <= 500).sort((a,b) => a.distintos - b.distintos);
      const m = openModal({ title: 'Crear un combo', sub: 'Elige una columna de texto del Excel. Se cargarán sus valores actuales y luego podrás añadir, renombrar o reordenar opciones.', body: candidates.length ? `<label class="field"><span>Campo del servidor</span><select class="input" id="cb-field">${candidates.map(f => `<option value="${esc(f.key)}">${esc(f.label)} · ${esc(f.header)} (${fmtN(f.distintos)} valores)</option>`).join('')}</select></label><p class="hint">Los campos con más de 500 valores distintos se mantienen como texto libre.</p><div class="alert crit hidden" id="cb-error"></div>` : '<p>No quedan campos adecuados para crear un combo.</p>', foot: candidates.length ? '<button class="btn" data-a="no">Cancelar</button><button class="btn primary" data-a="ok">Crear combo</button>' : '<button class="btn" data-a="no">Cerrar</button>' });
      m.querySelector('[data-a=no]').onclick = closeModal;
      m.querySelector('[data-a=ok]')?.addEventListener('click', async e => {
        const button = e.currentTarget; button.disabled = true;
        try { const field = $('#cb-field').value; await api('/api/combos/campos', { method: 'POST', body: { campo: field } }); closeModal(); this.cat = field; toast('Combo creado con los valores actuales'); this.combos(); }
        catch (error) { $('#cb-error').textContent = error.message; $('#cb-error').classList.remove('hidden'); button.disabled = false; }
      });
    };
    $('#cb-remove')?.addEventListener('click', async () => {
      if (!await confirmDialog('Quitar combo', 'El campo volverá a ser de texto libre. Los valores ya guardados en servidores se conservarán.', 'Quitar')) return;
      try { await api('/api/combos/campos/' + encodeURIComponent(this.cat), { method: 'DELETE' }); this.cat = 'situacion'; toast('Combo quitado'); this.combos(); }
      catch (error) { toast(error.message, true); }
    });
    $('#cb-add').onsubmit = async (e) => {
      e.preventDefault();
      const v = $('#cb-new').value.trim(); if (!v) return;
      try { await api('/api/combos', { method: 'POST', body: { categoria: this.cat, valor: v } }); toast('Valor añadido'); this.combos(); } catch (err) { toast(err.message, true); }
    };
    $$('.vrow').forEach((r) => {
      const id = +r.dataset.id; const c = vals.find((x) => x.id === id);
      r.querySelector('[data-del]').onclick = async () => {
        const n = u[c.valor] || 0;
        if (!await confirmDialog('Eliminar valor', `Se eliminará <b>${esc(c.valor)}</b> del combo.${n ? ` Hay <b>${n}</b> servidores que lo usan: conservarán el valor, pero ya no se podrá elegir.` : ''}`, 'Eliminar', true)) return;
        await api('/api/combos/' + id, { method: 'DELETE' }); toast('Valor eliminado'); this.combos();
      };
      r.querySelector('[data-ren]').onclick = () => {
        const n = u[c.valor] || 0;
        const m = openModal({
          title: 'Renombrar valor',
          body: `<label class="field"><span>Valor</span><input class="input" id="rn-v" value="${esc(c.valor)}" maxlength="200"></label>
            ${n && this.cat !== 'so_cuadro' ? `<label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="rn-p" checked> Actualizar también los ${n} servidores que usan este valor</label>` : ''}`,
          foot: '<button class="btn" data-a="no">Cancelar</button><button class="btn primary" data-a="ok">Guardar</button>',
        });
        m.querySelector('[data-a=no]').onclick = closeModal;
        m.querySelector('[data-a=ok]').onclick = async () => {
          try {
            const r2 = await api('/api/combos/' + id, { method: 'PUT', body: { valor: $('#rn-v').value, propagar: !!$('#rn-p')?.checked } });
            closeModal(); toast(r2.afectados ? `Renombrado. ${r2.afectados} servidores actualizados` : 'Renombrado');
            if (r2.afectados) await loadServidores(true);
            this.combos();
          } catch (e) { toast(e.message, true); }
        };
      };
    });
  },

  /* ---------- Cargas ---------- */
  async cargas() {
    const { cargas } = await api('/api/cargas');
    $('#a-body').innerHTML = `<div class="panel"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Fecha</th><th>Usuario</th><th>Fichero</th><th class="r">En Excel</th><th class="r">Nuevos</th><th class="r">Actualizados</th><th class="r">Sin cambios</th><th class="r">Histórico</th></tr></thead>
      <tbody>${cargas.length ? cargas.map((c) => `<tr><td>${fmtDateTime(c.fecha)}</td><td>${esc(c.usuario)}</td><td class="muted">${esc(c.fichero || '')}</td>
        <td class="r num">${fmtN(c.total)}</td><td class="r num">${fmtN(c.nuevos)}</td><td class="r num">${fmtN(c.actualizados)}</td><td class="r num">${fmtN(c.sin_cambios)}</td><td class="r num">${fmtN(c.historico)}</td></tr>`).join('')
        : '<tr><td colspan="8"><div class="empty">No se ha realizado ninguna carga</div></td></tr>'}</tbody></table></div></div>`;
  },
};
