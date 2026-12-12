// Run: node tests/regression.cjs (Node 18+, no dependencies or network).
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const errors = [];
let checked = 0;
function walk(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e =>
    e.name.startsWith('.') || ['node_modules','tests'].includes(e.name) ? [] :
    e.isDirectory() ? walk(path.join(dir,e.name)) : [path.join(dir,e.name)]);
}
function checkRef(file, ref) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return;
  const clean = ref.split(/[?#]/)[0];
  if (!clean) return;
  checked++;
  const target = clean.startsWith('/') ? path.join(root,clean.slice(1)) : path.resolve(path.dirname(file),clean);
  if (!fs.existsSync(target)) errors.push(path.relative(root,file)+': missing '+ref);
}
for (const file of walk(root)) {
  const source = /\.(html|js|css)$/.test(file) ? fs.readFileSync(file,'utf8') : '';
  if (file.endsWith('.js')) {
    const result = spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
    if (result.status !== 0) errors.push(path.relative(root,file)+': '+(result.stderr || result.error || 'syntax check failed'));
  }
  if (file.endsWith('.html')) {
    for (const m of source.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)) checkRef(file,m[1]);
  }
  if (file.endsWith('.css')) {
    for (const m of source.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/gi)) checkRef(file,m[1]);
  }
  if (['supabase.js','modulos.js'].includes(path.basename(file))) {
    for (const m of source.matchAll(/["'](js\/[^"']+\.js(?:\?[^"']*)?)["']/g)) checkRef(path.join(root,'index.html'),m[1]);
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
for (const icon of manifest.icons || []) checkRef(path.join(root,'manifest.json'),icon.src);
// Exercise the shared UI and check delegation from both pages.
try {
  const assert = require('node:assert/strict');
  const vm = require('node:vm');
  const read = p => fs.readFileSync(path.join(root,p),'utf8');
  const shared = read('js/social-ui.js');
  const span = {};
  const button = {setAttribute(k,v){this[k]=v;},querySelector(s){assert.equal(s,'.accion-num');return span;}};
  const context = {window:{},document:{createElement(tag){assert.equal(tag,'button');return button;}}};
  vm.runInNewContext(shared,context);
  const ui = context.window.YW_SOCIAL_UI;
  assert.match(ui.icono('<path/>'), /<path\/><\/svg>$/);
  assert.equal(ui.colorDe(''), '#e0529a');
  assert.equal(ui.colorDe('Yuri'),ui.colorDe('Yuri'));
  assert.equal(ui.fechaRelativa(new Date().toISOString()),'ahora');
  assert.equal(ui.fechaRelativa(new Date(Date.now()-120000).toISOString()),'hace 2 min');
  assert.equal(ui.crearBotonAccion('like','<svg/>',3,'Me gusta'),button);
  assert.equal(button.className,'accion like');
  assert.equal(button['aria-label'],'Me gusta');
  assert.equal(span.textContent,3);
  for (const [html,script] of [['foro.html','muro'],['perfil.html','perfil']]) {
    const page = read(html);
    assert.ok(page.indexOf('js/social-ui.js') >= 0 && page.indexOf('js/social-ui.js') < page.indexOf('js/'+script+'.js'));
    const source = read('js/'+script+'.js');
    for (const name of ['icono','colorDe','fechaRelativa','crearBotonAccion']) {
      assert.ok(source.includes('return window.YW_SOCIAL_UI.'+name+'('));
    }
  }
  console.log('Shared social UI smoke tests passed (mock DOM).');
} catch (error) { errors.push('Social UI: '+error.stack); }
console.log('Local references checked:',checked);
for (const error of errors) console.error(error);
process.exitCode = errors.length ? 1 : 0;

async function testSocialInteractions() {
  const assert = require('node:assert/strict');
  const vm = require('node:vm');
  const menus = [{hidden:false},{hidden:false}];
  let timer, copied, click, session = null;
  const notices = [], calls = [];
  const context = {window:{location:{href:'https://example.test/foro.html'}}, URL,
    navigator:{clipboard:{async writeText(v){copied=v;}}},
    document:{querySelectorAll(){return menus;}},
    clearTimeout(id){calls.push(['clear',id]);},
    setTimeout(fn,ms){assert.equal(ms,3000);timer=fn;return 7;}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'js/social-ui.js'),'utf8'),context);
  const ui=context.window.YW_SOCIAL_UI;
  const toast={hidden:true};
  assert.equal(ui.avisar('hola',toast,4),7);
  assert.equal(toast.textContent,'hola'); assert.equal(toast.hidden,false);
  timer(); assert.equal(toast.hidden,true);
  ui.cerrarMenus(); assert.ok(menus.every(m=>m.hidden));
  await ui.compartirPublicacion('a b',v=>notices.push(v));
  assert.equal(copied,'https://example.test/publicacion.html?id=a%20b');
  assert.equal(notices.pop(),'Enlace copiado.');
  const client={storage:{from(bucket){return {async remove(paths){calls.push([bucket,...paths]);}}}},
    from(table){assert.equal(table,'me_gusta');return {
      async insert(data){calls.push(['insert',data.publicacion_id]);return {error:null};},
      delete(){return {eq(k,v){calls.push([k,v]);return this;},then(resolve){resolve({error:null});}};}
    };}};
  await ui.borrarArchivo('media','https://example.test/media/a%20b.png',client);
  assert.equal(calls.at(-1).join('|'),'media|a b.png');
  const before=calls.length;
  await ui.borrarArchivo('media','https://example.test/other/a.png',client);
  assert.equal(calls.length,before);
  const number={};
  const button={classList:{toggle(k,v){this.active=v;}},setAttribute(k,v){this[k]=v;},
    querySelector(){return number;},addEventListener(k,fn){click=fn;}};
  ui.configurarMeGusta(button,{id:3,me_gusta:2},{megusta:new Set()},()=>session,client,v=>notices.push(v));
  await click(); assert.equal(calls.length,before); assert.match(notices.pop(),/sesión/);
  session={user:{id:'u'}};
  await click(); assert.equal(number.textContent,3); assert.equal(button['aria-pressed'],'true');
  await click(); assert.equal(number.textContent,2); assert.equal(button['aria-pressed'],'false');
  assert.equal(calls.at(-1).join('|'),'user_id|u');
  console.log('Five shared social interaction tests passed (mock dependencies).');
}
testSocialInteractions().catch(error=>{console.error(error);process.exitCode=1;});

 // Audit legacy root script references before retirement.
 function auditLegacyLibrary(dir) {
   for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
     if (entry.name.startsWith('.') || ['node_modules','tests'].includes(entry.name)) continue;
     const full=path.join(dir,entry.name);
     if(entry.isDirectory()) {auditLegacyLibrary(full);continue;}
     if(!/\.(html|js|json|css|webmanifest)$/i.test(entry.name)) continue;
     if(full===path.join(root,'biblioteca-boton.js')) continue;
     const source=fs.readFileSync(full,'utf8');
     if(/(?:^|[^\w/.-])(?:\.\/|\/)?biblioteca-boton\.js\b/m.test(source)) throw new Error('Legacy library script reference: '+full);
   }
 }
 auditLegacyLibrary(root);
 console.log('No direct references to legacy root library script.');

for (const file of walk(root)) {
 if (!/\.(html|js|json|css|webmanifest)$/i.test(file) || file===path.join(root,'comentarios-reaccion.js')) continue;
 if (/(?:^|[^\w/.-])(?:\.\/|\/)?comentarios-reaccion\.js\b/m.test(fs.readFileSync(file,'utf8'))) throw Error('Legacy comment script reference: '+file);
}
console.log('No direct references to legacy root comment script.');
