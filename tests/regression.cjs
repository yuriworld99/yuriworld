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
// Exercise the shared UI and compare its implementation with both legacy fallbacks.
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
