// Desde la raíz. Sólo socket local y fixture de la etapa 4. Todo queda en rollback.
const assert=require("node:assert/strict"), fs=require("node:fs");
const {chromium}=require("playwright"),{Client}=require("pg");
assert(/^etapa4\d*$/.test(process.env.PGDATABASE));
assert(process.env.PGHOST?.startsWith("/") && !process.env.DATABASE_URL);
const db=new Client({host:process.env.PGHOST});
const sql=(q,args)=>db.query(q,args);
const rpc=async p=>(await sql("select public.fanfic_catalogo($1) r",[p])).rows[0].r;
const lista=p=>rpc({...p,modo:"lista"});
const uid=i=>String(i).padStart(32,"0");

async function permisos(role,i){
  await sql("savepoint prueba");
  await sql("set local role "+role+"; set local test.uid='"+uid(i)+"'");
  await assert.rejects(rpc({}),{code:"42501"});
  await sql("rollback to prueba");
}
async function preparar(){
  await sql("begin");
  assert((await sql("select inet_server_addr() is null and pg_get_functiondef('auth.uid()'::regprocedure) like '%test.uid%' as local")).rows[0].local);
  const m=fs.readFileSync("supabase/migrations/20261214225000_fanfic_catalogo.sql","utf8");
  assert(!/commit/i.test(m.replace(/commit;\s*$/i,"")));
  await sql(m.replace(/^begin;$/m,"").replace(/commit;\s*$/i,""));
  const lector=fs.readFileSync("supabase/migrations/20261215212000_fanfic_lector.sql","utf8");
  assert(!/commit/i.test(lector.replace(/commit;\s*$/i,"")));
  await sql(lector.replace(/^begin;$/m,"").replace(/commit;\s*$/i,""));
  await permisos("anon",1);
  await permisos("authenticated",3);
  await sql(`
    update fanfic_historias set visibilidad='borrador' where visibilidad='publicada';
    insert into fanfic_escritores(user_id) values ('${uid(1)}') on conflict do nothing;
    insert into fanfic_historias(id,autor_id,titulo,sinopsis,fandom,estado_obra,visibilidad,publicada_el,ficha,etiquetas)
    select md5('obra'||i)::uuid,'${uid(1)}','Órbita '||lpad(i::text,2,'0'),
      'Una astrónoma vuelve a encontrarse con su primer amor.', 'Estación Azul',
      case when i%2=0 then 'completada' else 'en_curso' end,
      case i when 13 then 'pendiente' when 14 then 'retirada' when 15 then 'borrador' else 'publicada' end,
      now()-i*interval '1 day',
      '{"derivada":true,"edad":"16+","generos":"Drama, Romance","idioma":"Español","parejas":"Ana y Eva","personajes":"Ana, Eva, Inés","avisos":"Duelo","formato":"Serie","au":true,"crossover":false}',
      array['reencuentro'] from generate_series(1,16) i;
    insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado,publicado_el,moderado)
    select md5('obra'||i)::uuid,'Episodio '||j,j,'Texto reservado','publicado',
      now()-(17-i)*interval '1 hour',i=16
    from generate_series(1,16) i cross join lateral generate_series(1,i) j;
    insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado,publicado_el)
    values (md5('obra1')::uuid,'Futuro',32,'Prueba','publicado',now()+interval '1 day'),
           (md5('obra1')::uuid,'Borrador',33,'Prueba','borrador',null);
    set local role authenticated;
    set local test.uid='${uid(1)}';
  `);
  const inicio=await rpc({});
  assert.equal(Object.keys(inicio.inicio).length,4);
  assert.equal(Object.keys(inicio.explorar).length,3);
  const a=await lista({}),b=await lista({pagina:1});
  assert(a.mas&&!b.mas&&a.lista.length===9&&b.lista.length===3);
  assert.equal(new Set([...a.lista,...b.lista]).size,12);
  const id=a.lista[0], detalle=await rpc({modo:"ficha",id});
  assert.deepEqual(detalle.capitulos,["Episodio 1"]);
  assert(detalle.afines.length===3&&!detalle.afines.includes(id));
  assert(!/Texto reservado|autor_id|version|moderado|programada|destino/.test(JSON.stringify(detalle)));
  for(const q of ["orbita","LUNA","estacion","ines","ana y eva","DRAMA","reencuentro","astronoma"])
    assert.equal((await lista({q})).lista.length,9,q);
  const combinado={fandom:"estacion azul",generos:"romance",parejas:"Ana y Eva",idioma:"espanol",
    edad:"16+",estado:"completada",formato:"Serie",au:true,crossover:false,avisos:"duelo",min:2,max:3};
  assert.deepEqual((await lista(combinado)).lista,[a.lista[1]]);
  assert.equal((await lista({...combinado,au:false})).lista,null);
  for(const orden of ["az","za","mas","menos","publicada","actualizada"]){
    const r=await lista({orden});
    assert.equal(r.obras[r.lista[0]].cantidad,["az","menos","publicada"].includes(orden)?1:12);
  }
  console.log("PostgreSQL OK · bytes inicio",Buffer.byteLength(JSON.stringify(inicio)));
}

async function navegador(browser,width){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errores=[];
  page.on("pageerror",e=>errores.push(e.message));
  page.setDefaultTimeout(5000);
  let consultas=0;
  await page.exposeFunction("consultaLocal",p=>{consultas++;return rpc(p);});
  await page.exposeFunction("indiceLocal",async a=>{
    consultas++;
    return (await sql("select fanfic_lector($1,$2,$3,$4) r",
      [a.p_historia,a.p_capitulo,a.p_pagina,a.p_ultimo])).rows[0].r;
  });
  await page.route("**/*",route=>{
    const u=new URL(route.request().url()),path=u.pathname.slice(1);
    if(u.hostname!=="localhost")return route.abort();
    if(path==="js/supabase.js")return route.fulfill({contentType:"application/javascript",body:`
      const supabaseClient={
        auth:{getSession:async()=>({data:{session:{user:{id:'${uid(1)}'}}}})},
        rpc:async(k,args)=>({data:k==="es_administrador"?true:k==="fanfic_lector"?await indiceLocal(args):await consultaLocal(args.p)})
      };`});
    if(!/^(fanfiction\.html|(?:js|css)\/[\w./-]+)$/.test(path)||!fs.existsSync(path))return route.abort();
    return route.fulfill({path});
  });
  await page.goto("http://localhost/fanfiction.html#catalogo");
  const root=page.locator("#catalogoFF");
  await root.locator("article").first().waitFor();
  assert.equal(consultas,1);
  for(const theme of ["light","dark"]){
    if(await page.locator("html").getAttribute("data-theme")!==theme)await page.click("#btn-tema");
    assert.equal(await page.locator("html").getAttribute("data-theme"),theme);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:"capturas-catalogo/"+width+"-"+theme+".png"});
  }
  await root.getByText("Ver lista",{exact:true}).click();
  await root.locator("[name=q]").fill("orbita");
  assert.equal(consultas,1);
  await root.getByText("Buscar",{exact:true}).click();
  await root.getByText("Siguiente",{exact:true}).click();
  await root.getByText("Página 2").waitFor();
  assert.equal(await root.locator("article").count(),3);
  await root.locator("article button").first().click();
  await page.getByText("Historias relacionadas",{exact:true}).waitFor();
  await page.keyboard.press("Escape");
  await page.goBack();
  await root.getByText("Página 1").waitFor();
  assert.equal(await root.locator("[name=q]").inputValue(),"orbita");
  assert.deepEqual(errores,[]);
  console.log("Chromium OK",width);
  await page.close();
}
(async()=>{
  await db.connect();
  let browser;
  try{
    await preparar();
    fs.mkdirSync("capturas-catalogo",{recursive:true});
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
    for(const width of [360,390,430,1280])await navegador(browser,width);
  }finally{
    await sql("rollback");
    await db.end();
    await browser?.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
