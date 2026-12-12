const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const cp=require('node:child_process');
const baseline='e09e8b8f59ecb6ae6b3a39c175a44ec604698a0a';
const root=process.cwd();
const files=fs.readdirSync(root).filter(f=>f.endsWith('.html'));
const css=fs.readdirSync('css').filter(f=>f.endsWith('.css'));
const old=new Map();
for(const f of [...files,...css.map(f=>'css/'+f)]) old.set(f,cp.execFileSync('git',['show',baseline+':'+f]));
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({javaScriptEnabled:false});
 let before=true;
 await page.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.hostname!=='yuri.test')return route.abort();
 const f=decodeURIComponent(u.pathname.slice(1));
 if(!f||f.split('/').includes('..')||/\.js$/i.test(f))return route.abort();
 const local=path.join(root,f);
 if(!fs.existsSync(local)||!fs.statSync(local).isFile())return route.abort();
 let body=before&&old.has(f)?old.get(f):fs.readFileSync(local);
 const type=f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':undefined;
 if(type==='text/html')body=Buffer.from(body.toString().replace(/<html\b([^>]*)>/i,(_,attrs)=>'<html '+attrs.replace(/data-theme=["'][^"']*["']/gi,'')+' data-theme="'+theme+'">'));
 await route.fulfill({body,contentType:type||undefined,path:type?undefined:local});
 });
 let theme='light';
 const differences=[];
 for(const width of [390,768,1280])for(theme of ['light','dark']){
 await page.setViewportSize({width,height:900});
 for(const file of files){
 const shots=[];
 for(before of [true,false]){
 await page.goto('https://yuri.test/'+file,{waitUntil:'load'});
 shots.push(await page.screenshot({animations:'disabled',caret:'hide'}));
 }
 if(!shots[0].equals(shots[1])){differences.push({file,width,theme});fs.mkdirSync('visual-diffs',{recursive:true});for(let i=0;i<2;i++)fs.writeFileSync('visual-diffs/'+file+'-'+width+'-'+theme+'-'+i+'.png',shots[i]);}
 }
 }
 console.log('Static visual comparisons:',files.length*6,'differences:',JSON.stringify(differences));
 const audit=await browser.newPage();
 for(const file of css){
 const source=fs.readFileSync('css/'+file,'utf8');
 const duplicates=await audit.evaluate(source=>{const s=new CSSStyleSheet();s.replaceSync(source);const out=[];function walk(rules,scope){let prev='';for(const r of rules){if(r.type===1&&r.cssText===prev)out.push(scope+' '+r.selectorText);prev=r.cssText;if(r.cssRules)walk(r.cssRules,scope+' '+r.conditionText);}}walk(s.cssRules,'');return out;},source);
 console.log('CSS audit:',file,JSON.stringify(duplicates));
 }
 assert.equal(differences.length,0,'Static visual differences detected; inspect artifacts');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
