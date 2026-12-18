const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { db, hashPassword } = require('../app/lib/db');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsolescencia-review-'));
const target = path.join(temp, 'app.db');
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
const copy = new DatabaseSync(target);
copy.prepare("UPDATE usuarios SET pass_hash=?,debe_cambiar=0 WHERE username='admin'").run(hashPassword('Review-1234567'));
copy.close();
const base = 'http://127.0.0.1:3100';
const server = spawn(process.execPath, ['app/server.js'], { cwd: root, windowsHide: true, env: { ...process.env, PORT: '3100', DB_DIR: temp }, stdio: 'pipe' });
const browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9333', '--user-data-dir=' + path.join(temp, 'browser'), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let ws;
async function eventually(fn, label) { for (let i=0;i<100;i++) { try { const result=await fn(); if(result) return result; } catch {} await pause(100); } throw Error('Timeout: '+label); }
const pending = new Map(); let id = 0;
function cdp(method, params={}) { return new Promise((resolve,reject) => { const key=++id; pending.set(key,{resolve,reject}); ws.send(JSON.stringify({id:key,method,params})); }); }
async function evaluate(expression) { const result=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true}); if(result.exceptionDetails) throw Error(result.exceptionDetails.text+' '+JSON.stringify(result.exceptionDetails.exception)); return result.result.value; }
const errors=[];
let acceptDialog=false;
async function waitFor(expression) { return eventually(()=>evaluate(expression),expression); }
async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); }
async function login(username,password) {
  await cdp('Page.navigate',{url:base}); await waitFor('!!document.querySelector("#l-form")');
  await evaluate(`document.querySelector('[name=username]').value=${JSON.stringify(username)};document.querySelector('[name=password]').value=${JSON.stringify(password)};document.querySelector('#l-form').requestSubmit()`);
  await waitFor('!!document.querySelector("#o-tbl tbody tr[data-h]")');
}
async function api(url, method='GET', body) {
  return evaluate(`(async()=>{const r=await fetch(${JSON.stringify(url)},{method:${JSON.stringify(method)},headers:{'X-Requested-With':'obs','Content-Type':'application/json'},body:${body===undefined?'undefined':JSON.stringify(JSON.stringify(body))}});return {status:r.status,data:await r.json()}})()`);
}
async function run() {
  await eventually(async()=>{ const r=await fetch(base);return r.ok; },'server');
  const targets=await eventually(async()=>{const r=await fetch('http://127.0.0.1:9333/json/list');return (await r.json()).find(t=>t.type==='page');},'browser');
  ws=new WebSocket(targets.webSocketDebuggerUrl); await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);if(m.method==='Page.javascriptDialogOpening') cdp('Page.handleJavaScriptDialog',{accept:acceptDialog}).catch(()=>{});});
  await cdp('Runtime.enable');await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await login('escritura','1234567');
  console.log('PASS login editor, listado');
  const meta=(await api('/api/meta')).data;
  const editable=meta.fields.filter(f=>f.editable);assert.equal(editable.length,20);assert(!editable.some(f=>f.key==='hostname'));
  await click('#o-tbl [data-a=edit]');await waitFor('!!document.querySelector(".inline-active input")');
  const changed=await evaluate(`(()=>{const el=document.querySelector('.inline-active input');el.value+=' review';return {key:el.name,value:el.value,host:el.closest('tr').dataset.h}})()`);
  await click('#o-tbl [data-a=save]');await waitFor('!document.querySelector(".inline-active")');
  assert.equal((await api('/api/servidores/'+encodeURIComponent(changed.host))).data.servidor[changed.key],changed.value);
  console.log('PASS edición celda y persistencia');
  await click('#o-tbl [data-a=edit]');await evaluate("document.querySelector('.inline-active input').value+=' pending'");
  await evaluate("location.hash='#/cuadro'");await pause(400);assert(await evaluate('!!document.querySelector(".inline-active")'));assert.equal(await evaluate('App.route'),'obsolescencia');
  await click('#pg-n');assert(await evaluate('!!document.querySelector(".inline-active")'));await click('[data-a=cancel]');
  console.log('PASS cambios sin guardar protegidos al navegar y paginar');
  await evaluate(`location.hash='#/obsolescencia/'+encodeURIComponent(${JSON.stringify(changed.host)})`);await waitFor('!!document.querySelector("#d-edit")');await click('#d-edit');await waitFor('!!document.querySelector("#d-form")');
  assert.equal(await evaluate('document.querySelectorAll("#d-form [name]").length'),20);await click('#d-cancel');
  console.log('PASS detalle: 20 campos editables');
  await evaluate("location.hash='#/cuadro'");await waitFor('!!document.querySelector("#ca-edit")');assert.equal(await evaluate('document.querySelectorAll("#c-grid .alert.crit").length'),0);
  await click('#c-help');assert(await evaluate('document.querySelector("#m-box").textContent.includes("paso a paso")'));await click('#guide-close');
  await click('#c-filter-fields');await evaluate(`document.querySelectorAll('[data-global-field]').forEach(e=>e.checked=['so','status'].includes(e.dataset.globalField))`);await click('#filters-save');await waitFor('!document.querySelector("#m-box")');
  assert.equal(await evaluate('document.querySelectorAll("#c-filters select").length'),2);
  assert.deepEqual((await api('/api/me')).data.user.preferencias.dashboardFilters,['so','status']);
  console.log('PASS guía integrada y filtros configurables por usuario');
  await click('#ca-edit');await waitFor('!!document.querySelector("[data-table-name]")');
  await click('[data-table-name]');await waitFor('!!document.querySelector(".table-name-input")');
  await evaluate(`const nameInput=document.querySelector('.table-name-input');nameInput.value='Nombre de prueba';nameInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
  assert(await evaluate('document.querySelector("#c-grid").textContent.includes("Nombre de prueba")'));
  await click('#ca-save');await waitFor('!!document.querySelector("#ca-edit")');assert((await api('/api/dashboard')).data.widgets.some(w=>w.rowTitle==='Nombre de prueba'));
  console.log('PASS renombrar tabla directamente y guardar');
  await click('#ca-edit');await click('#ca-reset');await pause(100);assert.equal(await evaluate('!!document.querySelector("#m-box")'),true);await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");await pause(100);assert.equal(await evaluate('!!document.querySelector("#m-box")'),false);assert(await evaluate('Cuadro.work.some(w=>w.rowTitle==="Nombre de prueba")'));
  await click('#ca-cancel');
  console.log('PASS cerrar confirmación con Escape conserva el cuadro');
  await click('#ca-edit');await click('#ca-add');await click('[data-new=tabla]');await waitFor('!!document.querySelector("#ed-save")');
  assert.equal(await evaluate('document.querySelectorAll("#c-grid .alert.crit").length'),0);
  await click('#ed-save');await waitFor('!!document.querySelector("#ca-edit")');
  console.log('PASS añadir tabla, panel de campos, guardar');
  await click('#ca-edit');await click('#c-grid .w:last-child [data-a=edit]');
  await click('[data-axis="row:so_grupo"][data-value="RHL"] [data-axis-show]');await click('#ed-save');await waitFor('!!document.querySelector("#ca-edit")');
  const expectedRows=await evaluate('App.servidores.filter(s=>soGrupo(s.so)!=="RHL").length');
  await click('#c-grid .w:last-child tr.total td:last-child');await waitFor('!!document.querySelector("#o-pager")');
  assert.equal(await evaluate('Obs._rows.length'),expectedRows);
  await evaluate("location.hash='#/cuadro'");await waitFor('!!document.querySelector("#ca-edit")');
  console.log('PASS totales de tabla con filas ocultas coinciden con detalle');
  await click('#ca-edit');await click('#ca-add');await click('[data-preset="0"]');await waitFor('!!document.querySelector("#ed-save")');await click('#ed-save');await waitFor('!!document.querySelector("#ca-edit")');
  assert(await evaluate('document.querySelector("#c-grid .w:last-child").textContent.includes("Operating pendientes de clasificar")'));
  console.log('PASS bloque preparado listo para usar y guardado');
  const loaded = new Promise(resolve => { const listener = e => { if (JSON.parse(e.data).method === 'Page.loadEventFired') { ws.removeEventListener('message', listener); resolve(); } }; ws.addEventListener('message', listener); });
  await cdp('Page.reload');await loaded;await waitFor('!!document.querySelector("#ca-edit")');assert(await evaluate('document.querySelector("#c-grid").textContent.includes("Nombre de prueba")'));
  fs.mkdirSync(path.join(root,'tests/artifacts'),{recursive:true});
  const desktop=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(root,'tests/artifacts/desktop.png'),Buffer.from(desktop.data,'base64'));
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await pause(300);
  const overflow=await evaluate('({page:document.documentElement.scrollWidth,viewport:innerWidth})');if(overflow.page>391)console.log(await evaluate('Array.from(document.querySelectorAll("body *")).filter(e=>e.getBoundingClientRect().right>391 && !e.closest(".tbl-wrap")).slice(0,20).map(e=>({tag:e.tagName,cls:e.className,w:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right}))'));console.log('Móvil:',JSON.stringify(overflow));
  const shot=await cdp('Page.captureScreenshot',{format:'png'});fs.mkdirSync(path.join(root,'tests/artifacts'),{recursive:true});fs.writeFileSync(path.join(root,'tests/artifacts/mobile.png'),Buffer.from(shot.data,'base64'));
  assert(overflow.page<=391,JSON.stringify(overflow));
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await click('#b-out');await login('lectura','1234567');assert.equal(await evaluate('document.querySelectorAll(".inline-pencil").length'),0);
  assert.equal((await api('/api/servidores/'+encodeURIComponent(changed.host),'PUT',{so:'test'})).status,403);
  console.log('PASS solo lectura: sin lápices y escritura rechazada');
  assert.equal((await api('/api/dashboard','PUT',{widgets:[]})).status,403);
  await click('#b-out');await login('admin','Review-1234567');await evaluate("location.hash='#/admin'");await waitFor('!!document.querySelector(".subnav")');
  for(const tab of ['usuarios','combos','cargas','backups']) {await click(`[data-s=${tab}]`);await waitFor('document.querySelector("#a-body").innerHTML.length>100');console.log('PASS administración '+tab);}
  const data=await api('/api/servidores');assert.equal(data.data.servidores.length,1362);
  const before=JSON.stringify(data.data.servidores.map(s=>s.hostname).sort());
  assert.equal((await api('/api/dashboard','PUT',{widgets:[{tipo:'tabla',ancho:6,filas:'no_existe',columnas:[]}]})).status,400);
  assert.equal((await api('/api/servidores/'+encodeURIComponent(changed.host),'PUT',{hostname:'otro'})).status,400);
  assert.equal((await api('/api/servidores/'+encodeURIComponent(changed.host),'PUT',{status:'no_existe'})).status,400);
  const current=(await api('/api/servidores/'+encodeURIComponent(changed.host))).data.servidor;
  const updated=await api('/api/servidores/'+encodeURIComponent(changed.host),'PUT',{_actualizado:current.actualizado,my_description:'Review concurrency'});assert.equal(updated.status,200);
  assert.equal((await api('/api/servidores/'+encodeURIComponent(changed.host),'PUT',{_actualizado:current.actualizado,my_description:'Stale write'})).status,409);
  assert.equal((await fetch(base+'/%ZZ')).status,400);assert.equal((await fetch(base+'/js/missing.js')).status,404);assert.equal((await fetch(base)).status,200);
  console.log('PASS validación, hostname fijo, concurrencia, URL inválida y servidor disponible');
  const file=fs.readFileSync(path.join(root,'cuadro_mando_sinUsuario.xlsm'));
  const result=await evaluate(`(async()=>{const r=await fetch('/api/importar',{method:'POST',headers:{'X-Requested-With':'obs','X-Filename':'revision.xlsm'},body:Uint8Array.from(atob(${JSON.stringify(file.toString('base64'))}),c=>c.charCodeAt(0))});return {status:r.status,data:await r.json()}})()`);
  assert.equal(result.status,200);assert.equal(result.data.total,1362);
  assert.equal(JSON.stringify((await api('/api/servidores')).data.servidores.map(s=>s.hostname).sort()),before);
  console.log('PASS importación Excel: 1362 registros, sin duplicados');
  assert.equal(errors.length,0,JSON.stringify(errors));console.log('PASS sin errores JavaScript');console.log('Datos originales intactos. Pruebas sobre copia temporal: '+temp);
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{ws?.close();browser.kill();server.kill();});
