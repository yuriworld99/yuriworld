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
console.log('Local references checked:',checked);
for (const error of errors) console.error(error);
process.exitCode = errors.length ? 1 : 0;
