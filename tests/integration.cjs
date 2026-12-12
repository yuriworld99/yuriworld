const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd();
const server=http.createServer((req,res)=>{
 const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
 if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
 res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();
 try{
 const context=await browser.newContext();
 await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const page=await context.newPage();
 // Static navigation with scripts disabled via a separate context.
 const nav=await browser.newContext({javaScriptEnabled:false});
 await nav.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const p=await nav.newPage();
 for(const file of fs.readdirSync(root).filter(f=>f.endsWith('.html'))){
 const response=await p.goto(origin+'/'+file);
 assert.equal(response.status(),200,file);
 assert.ok(await p.locator('body').count(),file);
 }
 await nav.close();
 // Use an isolated document to exercise the real service worker without backend calls.
 await page.route(origin+'/pwa-test',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>PWA test</title>'}));
 await page.goto(origin+'/pwa-test');
 await page.evaluate(async()=>{await caches.open('unrelated-cache');await caches.open('yuriworld-v1');await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const keys=await page.evaluate(()=>caches.keys());
 assert.ok(keys.includes('unrelated-cache'));assert.ok(!keys.includes('yuriworld-v1'));
 const online=await page.evaluate(async()=>{const r=await fetch('/manifest.json');return r.json();});
 assert.equal(online.name,'YuriWorld');
 await page.evaluate(async()=>{await fetch('/index.html');});
 // Stop the origin itself: Chromium offline emulation may not cover service-worker fetches.
 await new Promise((resolve,reject)=>{server.close(err=>err?reject(err):resolve());server.closeAllConnections();});
 await context.setOffline(true);
 const offline=await page.evaluate(async()=>{const r=await fetch('/manifest.json');return r.json();});
 assert.deepEqual(offline,online);
 const fallback=await page.goto(origin+'/offline-missing.html');
 assert.equal(fallback.status(),200,'offline navigation must use cached index.html');
 assert.ok((await page.content()).includes('<html'));
 console.log('PWA cache isolation, offline cached resource and navigation fallback passed');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
