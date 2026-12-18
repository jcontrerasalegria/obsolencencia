'use strict';
/* Login, layout, router, carga de Excel */

function renderLogin(msg = '') {
  closeModal(); closeDrawer?.();
  $('#app').innerHTML = `
  <div class="login-wrap">
    <div class="login-card">
      <div class="login-brand">
        <div class="logo">Ob</div>
        <h1>Obsolescencia V${window.APP_VERSION}</h1>
        <p>Cuadro de mando de servidores</p>
      </div>
      <div class="panel" style="padding:24px;box-shadow:var(--shadow-md)">
        <div id="l-err" class="alert crit ${msg ? '' : 'hidden'}">${esc(msg)}</div>
        <form id="l-form" autocomplete="on">
          <label class="field"><span>Usuario</span><input class="input" name="username" autocomplete="username" required autofocus></label>
          <label class="field"><span>Contraseña</span>
            <div class="pw"><input class="input" type="password" name="password" autocomplete="current-password" required>
            <button type="button" id="l-eye" aria-label="Mostrar contraseña">${ico('eye')}</button></div></label>
          <button class="btn primary" style="width:100%;margin-top:6px;height:40px" id="l-btn">Entrar</button>
        </form>
      </div>
      <p class="subtle" style="text-align:center;font-size:12px;margin-top:16px">Acceso restringido · perfiles: administrador, lectura y escritura, solo lectura</p>
    </div>
  </div>`;
  $('#l-eye').onclick = () => { const i = $('#l-form [name=password]'); i.type = i.type === 'password' ? 'text' : 'password'; };
  $('#l-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $('#l-btn'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Entrando…';
    try {
      const r = await api('/api/login', { method: 'POST', body: { username: fd.get('username'), password: fd.get('password') } });
      App.user = r.user;
      await startApp();
    } catch (err) {
      $('#l-err').textContent = err.message; $('#l-err').classList.remove('hidden');
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  };
}

const TABS = [
  { id: 'obsolescencia', label: 'Obsolescencia', icon: 'table' },
  { id: 'cuadro', label: 'Cuadro de mando', icon: 'chart' },
  { id: 'admin', label: 'Configuración', icon: 'shield' },
];

function renderShell() {
  const u = App.user;
  $('#app').innerHTML = `
  <header class="topbar"><div class="topbar-in">
    <div class="left">
      <div class="brand"><div class="logo">Ob</div>
        <div><span class="brand-name">Obsolescencia V${window.APP_VERSION}</span><span class="brand-sub">Cuadro de mando</span></div></div>
      <nav class="nav">${TABS.filter((t) => t.id !== 'admin' || can.write()).map((t) =>
        `<a href="#/${t.id}" data-tab="${t.id}">${ico(t.icon)}<span>${t.label}</span></a>`).join('')}</nav>
    </div>
    <div class="userbox">
      <div class="userinfo">${ico('user')}<span class="name">${esc(u.nombre || u.username)}</span><span class="pill">${esc(u.rolNombre)}</span></div>
      <button class="btn ghost sm" id="b-pass" title="Cambiar contraseña">${ico('key')}</button>
      <button class="btn ghost sm" id="b-out">${ico('logout')}<span>Salir</span></button>
    </div>
  </div></header>
  <main id="view"></main>`;
  $('#b-out').onclick = async () => {
    if (App.isDirty?.() && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
    await api('/api/logout', { method: 'POST' }).catch(() => {});
    App.isDirty = null; closeDrawer(); closeModal(); App.user = null; App.servidores = null; App.historico = null; App.tablasExcel = null; renderLogin();
  };
  $('#b-pass').onclick = () => passwordDialog(false);
}

function passwordDialog(forced) {
  const m = openModal({
    title: forced ? 'Cambia tu contraseña' : 'Cambiar contraseña',
    sub: forced ? 'Es tu primer acceso o un administrador ha restablecido tu contraseña. Elige una nueva para continuar.' : '',
    body: `<div id="p-err" class="alert crit hidden"></div>
      <label class="field"><span>Contraseña actual</span><input class="input" type="password" id="p-a" autocomplete="current-password"></label>
      <label class="field"><span>Nueva contraseña</span><input class="input" type="password" id="p-n" autocomplete="new-password"><small>Mínimo 6 caracteres.</small></label>
      <label class="field"><span>Repite la nueva contraseña</span><input class="input" type="password" id="p-r" autocomplete="new-password"></label>`,
    foot: `${forced ? '' : '<button class="btn" data-a="no">Cancelar</button>'}<button class="btn primary" data-a="ok">Guardar</button>`,
  });
  if (forced) m.dataset.locked = '1';
  m.querySelector('[data-a=no]')?.addEventListener('click', closeModal);
  m.querySelector('[data-a=ok]').onclick = async () => {
    const err = $('#p-err');
    if ($('#p-n').value !== $('#p-r').value) { err.textContent = 'Las contraseñas no coinciden'; err.classList.remove('hidden'); return; }
    try {
      await api('/api/me/password', { method: 'POST', body: { actual: $('#p-a').value, nueva: $('#p-n').value } });
      App.user.debe_cambiar = false; delete m.dataset.locked; closeModal(); toast('Contraseña actualizada');
    } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
  };
}

/* ---------- Carga incremental del Excel ---------- */
function importDialog(onDone) {
  const m = openModal({
    title: 'Cargar Excel',
    sub: 'Se lee la hoja <b>obs_resumen</b> (tabla tb_resumen) y el histórico de <b>obs_análisis</b>. La carga es incremental: se añaden los hostnames nuevos y se actualizan los existentes solo con los datos que hayan cambiado. Las celdas vacías del Excel no borran datos.',
    body: `<label class="field"><span>Fichero (.xlsx / .xlsm)</span><input class="input" type="file" id="i-file" accept=".xlsx,.xlsm" style="padding:6px 8px;height:auto"></label>
      <div id="i-res"></div>`,
    foot: '<button class="btn" data-a="no">Cerrar</button><button class="btn primary" data-a="ok">' + ico('upload') + ' Cargar</button>',
  });
  m.querySelector('[data-a=no]').onclick = closeModal;
  const ok = m.querySelector('[data-a=ok]');
  ok.onclick = async () => {
    const f = $('#i-file').files[0];
    if (!f) return toast('Selecciona un fichero', true);
    ok.disabled = true; ok.innerHTML = '<span class="spin"></span> Procesando…'; m.dataset.locked = '1';
    $('#i-res').innerHTML = '<div class="alert info">Leyendo el Excel… puede tardar unos segundos con ficheros grandes.</div>';
    try {
      const r = await api('/api/importar', { method: 'POST', body: f, headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(f.name) } });
      $('#i-res').innerHTML = `
        <div class="alert ok">Carga completada en ${(r.ms / 1000).toFixed(1)} s.</div>
        <div class="stats">
          <div class="stat"><b>${fmtN(r.total)}</b><span>En el Excel</span></div>
          <div class="stat"><b>${fmtN(r.nuevos)}</b><span>Nuevos</span></div>
          <div class="stat"><b>${fmtN(r.actualizados)}</b><span>Actualizados</span></div>
          <div class="stat"><b>${fmtN(r.sin_cambios)}</b><span>Sin cambios</span></div>
        </div>
        ${r.historico ? `<p class="muted" style="font-size:13px">Histórico de evolución: ${r.historico} fecha(s) añadidas o actualizadas.</p>` : ''}
        ${r.listaNuevos.length ? `<p style="font-size:13px;font-weight:600;margin:10px 0 6px">Nuevos hostnames</p><div class="listbox">${r.listaNuevos.slice(0, 500).map(esc).join('<br>')}${r.listaNuevos.length > 500 ? '<br>…' : ''}</div>` : ''}
        ${r.listaActualizados.length ? `<p style="font-size:13px;font-weight:600;margin:10px 0 6px">Actualizados</p><div class="listbox">${r.listaActualizados.slice(0, 500).map((x) => `<b>${esc(x.hostname)}</b> <span class="muted">· ${esc(x.campos.join(', '))}</span>`).join('<br>')}</div>` : ''}`;
      ok.classList.add('hidden');
      await Promise.all([loadServidores(true), loadMeta(), loadHistorico(true)]);
      onDone?.();
    } catch (e) {
      $('#i-res').innerHTML = `<div class="alert crit">${esc(e.message)}</div>`;
      ok.disabled = false; ok.innerHTML = ico('upload') + ' Cargar';
    } finally { delete m.dataset.locked; }
  };
}

/* ---------- Router ---------- */
async function router() {
  if (!App.user) return;
  if (App.restoringHash === location.hash) { App.restoringHash = null; return; }
  if (App.isDirty?.() && !confirm('Hay cambios sin guardar. ¿Cambiar de pantalla y descartarlos?')) {
    App.restoringHash = App.lastHash || '#/obsolescencia'; location.hash = App.restoringHash; return;
  }
  App.lastHash = location.hash; App.isDirty = null;
  const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  let id = parts[0] || 'obsolescencia';
  const sub = parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : null;
  const tab = TABS.find((t) => t.id === id);
  if (!tab || (id === 'admin' && !can.write())) { location.hash = '#/obsolescencia'; return; }
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === id));
  closeDrawer?.();
  window.scrollTo(0, 0);
  const view = $('#view');
  App.route = id;
  view.innerHTML = '<div class="empty"><span class="spin"></span></div>';
  try {
    if (id === 'obsolescencia') await Obs.render(view, sub);
    else if (id === 'cuadro') await Cuadro.render(view);
    else if (id === 'admin') await Admin.render(view);
  } catch (e) {
    view.innerHTML = `<div class="alert crit">${esc(e.message)}</div>`;
  }
}

async function startApp() {
  await loadMeta();
  renderShell();
  window.onhashchange = router;
  await router();
  if (App.user.debe_cambiar) passwordDialog(true);
}

(async function init() {
  try {
    const r = await api('/api/me');
    App.user = r.user;
    await startApp();
  } catch { renderLogin(); }
})();
