// Solo fixture local por socket. Una transacción revierte el DDL y todos los ejemplos.
const fs=require("node:fs"), assert=require("node:assert/strict");
const {Client}=require("pg"), {chromium}=require("playwright");
assert(process.env.PGHOST?.startsWith("/")&&/^etapa4\d*$/.test(process.env.PGDATABASE)&&!process.env.DATABASE_URL);
const db=new Client({host:process.env.PGHOST});
const sql=(q,args)=>db.query(q,args), uid=i=>String(i).padStart(32,"0");
const historia=uid(101), cap=i=>uid(200+i);
const rpc=async(h,c=null,p=null,u=null)=>(await sql("select fanfic_lector($1,$2,$3,$4) r",[h,c,p,u])).rows[0].r;
const doc={tipo:"Capítulo",inicio:"Una carta de despedida, muchos años después.",fin:"Gracias por leer.",ops:[
  {insert:"El último tren",attributes:{bold:true}},
  {insert:" ya había partido cuando Eva llegó al andén. A lo lejos, el reloj de la estación marcaba las once.\n"},
  {insert:"—Pensé que no ibas a venir.",attributes:{italic:true}},
  {insert:"\nAna sonrió y le tendió el sobre que había guardado durante aquel verano.\n"},
  {insert:{escena:true}},
  {insert:"El eco de la lluvia acompañaba sus pasos. Habían pasado tres años desde su último viaje juntas.\n".repeat(64)},
  {insert:"<img src=x onerror=alert(1)>",attributes:{link:"javascript:alert(1)"}},
  {insert:{image:"https://invalid.example/a.png"},attributes:{alt:"prueba"}},
  {insert:"\n"}
]};
async function setup(){
  await sql("begin");
  assert((await sql("select inet_server_addr() is null and pg_get_functiondef('auth.uid()'::regprocedure) like '%test.uid%' ok")).rows[0].ok);
  for(const name of ["20261214225000_fanfic_catalogo","20261215212000_fanfic_lector"]){
    const src=fs.readFileSync("supabase/migrations/"+name+".sql","utf8").replace(/^begin;$/m,"").replace(/commit;\s*$/i,"");
    assert(!/\bcommit\b/i.test(src));
    await sql(src);
  }
  await sql(`
    update fanfic_historias set visibilidad='borrador' where visibilidad='publicada';
    insert into fanfic_escritores(user_id) values ('${uid(1)}') on conflict do nothing;
    insert into fanfic_historias(id,autor_id,titulo,visibilidad,publicada_el,ficha,fandom,sinopsis)
    select lpad((100+i)::text,32,'0')::uuid,'${uid(1)}','La estación de las violetas',
      (array['publicada','pendiente','retirada','borrador','publicada'])[i],now(),
      '{"derivada":true,"avisos":"Duelo","edad":"16+","parejas":"Ana y Eva","generos":"Romance"}',
      'Estación Azul','Dos mujeres se reencuentran en un andén.' from generate_series(1,5) i;
    insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido,estado,moderado,publicado_el)
    select lpad((200+i)::text,32,'0')::uuid,'${historia}',
      case i when 1 then 'Cartas de verano' else 'Parte '||i end,i,
      'Contenido '||i,case when i=2 then 'borrador' else 'publicado' end,
      i=3,case when i=4 then now()+interval '1 day' else now() end
    from generate_series(1,36) i;
    update fanfic_historias set destino='${cap(5)}',programada=now()+interval '1 day' where id='${historia}';
    insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido,estado)
    select lpad((300+i)::text,32,'0')::uuid,lpad((100+i)::text,32,'0')::uuid,'Otro',1,'Secreto','publicado'
    from generate_series(2,5) i;
  `);
  await sql("update fanfic_capitulos set documento=$1 where id=$2",[doc,cap(1)]);
  for(const [role,i] of [["anon",1],["authenticated",3]]){
    await sql("savepoint prueba;set local role "+role+";set local test.uid='"+uid(i)+"'");
    await assert.rejects(rpc(historia,cap(1)),{code:"42501"});
    await sql("rollback to prueba");
  }
  await sql("set local role authenticated;set local test.uid='"+uid(1)+"'");
  const inicio=performance.now();
  const r=await rpc(historia,cap(1));
  console.log("RPC local",Math.round((performance.now()-inicio)*100)/100,"ms",Buffer.byteLength(JSON.stringify(r)),"bytes");
  assert.equal(r.total,32);
  assert.equal(r.indice.length,30);
  assert.equal(r.capitulo.siguiente.replaceAll("-",""),cap(6));
  assert.deepEqual(r.capitulo.documento,doc);
  assert(!/Contenido 6|autor_id|version|moderado|destino|clave|Secreto/.test(JSON.stringify(r)));
  const sig=await rpc(historia,cap(1),1);
  assert.equal(sig.indice.length,2);
  assert(!sig.capitulo);
  for(const i of [2,3,4,5,105])assert.equal(await rpc(historia,cap(i)),null);
  for(const i of [2,3,4])assert.equal(await rpc(uid(100+i),uid(300+i)),null);
  assert.equal((await rpc(historia,null,0,cap(2))).ultimo,null);
  console.log("Permisos, exclusiones, cruce de historias e índice OK");
}
async function ui(browser){
  let usuario=1;
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  page.setDefaultTimeout(4500);
  const errores=[],consultas=[];
  page.on("pageerror",e=>{errores.push(e.message);console.log(e.message);});
  await page.exposeFunction("consultaLocal",async(k,a)=>{
    if(k==="es_administrador")return usuario!==3;
    if(k==="fanfic_biblioteca_consultar")return {items:[{}],sincronizar:false,historial:false};
    consultas.push(k);
    if(k==="fanfic_lector")return rpc(a.p_historia,a.p_capitulo,a.p_pagina,a.p_ultimo);
    if(k==="fanfic_catalogo")return (await sql("select fanfic_catalogo($1) r",[a.p])).rows[0].r;
    throw Error(k);
  });
  await page.route("**/*",route=>{
    const u=new URL(route.request().url()),path=u.pathname.slice(1);
    if(u.hostname!=="localhost")return route.abort();
    if(path==="js/supabase.js")return route.fulfill({contentType:"application/javascript",body:`
      const supabaseClient={
        auth:{getSession:async()=>({data:{session:{user:{id:'${uid(usuario)}'}}}})},
        rpc:async(k,args)=>({data:await consultaLocal(k,args)})
      };`});
    if(!/^(fanfiction\.html|(?:js|css)\/[\w./-]+)$/.test(path)||!fs.existsSync(path))return route.abort();
    return route.fulfill({path});
  });
  const url="http://localhost/fanfiction.html", root=page.locator("#lector");
  const boton=name=>root.getByRole("button",{name,exact:true}).click();
  const ver=txt=>root.getByText(txt,{exact:true}).first().waitFor();
  const texto=root.locator(".ff6-scroll");
  const posicion=()=>texto.evaluate(e=>e.scrollTop/(e.scrollHeight-e.clientHeight));
  const ajustar=(label,v)=>root.getByRole("combobox",{name:new RegExp("^"+label)}).selectOption(v);
  const titulo="Cartas de verano";
  await page.goto(url+"#catalogo?orden=az");
  await page.locator("#catalogoFF article button").first().click();
  await page.locator("#vista").getByRole("link",{name:titulo}).click();
  await ver(titulo);
  const directo=page.url();
  assert.deepEqual(consultas,["fanfic_catalogo","fanfic_lector","fanfic_lector"]);
  assert.equal(await root.locator("strong").last().innerText(),"El último tren");
  assert.equal(await root.locator("em, i").count(),1);
  assert.equal(await root.locator("hr").count(),1);
  assert.equal(await root.locator(".notaCap").count(),3);
  assert.equal(await root.locator(".lecturaCap img,.lecturaCap a,script").count(),0);
  assert((await root.innerText()).includes("<img src=x"));
  const dir=process.env.CAPTURAS||"capturas-lector";
  fs.mkdirSync(dir,{recursive:true});
  for(const width of [360,390,430,1280]){
    await page.setViewportSize({width,height:width<600?844:900});
    for(const tema of ["Claro","Oscuro","Sepia"]){
      await boton("Ajustes");await ajustar("Tema",tema);await boton("Ajustes");
      assert.equal(await root.getAttribute("data-papel"),tema);
      assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
      assert(await texto.evaluate(e=>e.scrollWidth<=e.clientWidth));
      await page.screenshot({path:dir+"/"+width+"-"+tema+".png"});
    }
    console.log("Tres temas OK",width);
  }
  await boton("Ajustes");
  for(const [k,v] of [["Tipografía","Sistema"],["Tamaño","24"],["Interlineado","2"],["Ancho","58"],["Márgenes","28"],["Alineación","Justificada"]])await ajustar(k,v);
  await boton("Ajustes");
  await boton("Enfoque");await texto.evaluate(e=>{
    e.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));
    e.scrollTop=(e.scrollHeight-e.clientHeight)*.47;
  });
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  console.log("Posición y barra", await posicion(),await root.locator("progress").evaluate(e=>e.value));
  await page.waitForFunction(()=>document.querySelector("#lector progress").value>.45);
  assert.equal(consultas.length,3);
  await page.keyboard.press("ArrowRight");await ver("Parte 6");await ver("Contenido 6");
  await page.keyboard.press("ArrowLeft");await ver(titulo);
  assert(Math.abs(await posicion()-.47)<.02);
  await page.reload();await ver(titulo);
  assert(Math.abs(await posicion()-.47)<.02);
  assert.equal(await root.getAttribute("data-papel"),"Sepia");
  await boton("Marcar como leído");await boton("Índice");
  await root.getByText("✓ Leído").first().waitFor();
  await boton("Página siguiente");await ver("Parte 36");await boton("Índice");
  await boton("Marcar como no leído");
  await boton("Ficha");await page.locator("#vista").getByText("Continuar leyendo").waitFor();
  await page.keyboard.press("Escape");
  await boton("Catálogo");await page.locator("#catalogoFF article").first().waitFor();
  assert(page.url().endsWith("#catalogo?orden=az"));
  await page.locator("#catalogoFF article button").first().click();
  await page.getByText("Continuar leyendo").click();await ver(titulo);
  usuario=2;await page.reload();await ver(titulo);
  assert.equal(await root.getAttribute("data-papel"),"Claro");assert.equal(await posicion(),0);
  usuario=1;await page.reload();await ver(titulo);
  await boton("Ajustes");await boton("Restablecer preferencias");
  assert.equal(await root.getAttribute("data-papel"),"Claro");
  page.once("dialog",d=>d.accept());await boton("Reiniciar progreso de esta historia");
  assert.equal(await posicion(),0);
  await sql("reset role");
  await sql("update fanfic_capitulos set moderado=true where id=$1",[cap(1)]);
  await sql("set local role authenticated");
  await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await ver("Este capítulo no está disponible.");
  assert.equal(await texto.count(),0);
  await page.goto(directo.replace(/\/[^/]+\?/,"/"+cap(2).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,"$1-$2-$3-$4-$5")+"?"));
  await ver("Este capítulo no está disponible.");
  await page.reload();await ver("Este capítulo no está disponible.");
  usuario=3;await page.reload();await page.getByText("Acceso reservado a administradores.").waitFor();
  assert(!await root.isVisible());
  assert.deepEqual(errores,[]);
  console.log("Chromium OK · progreso, controles, catálogo, usuarios y acceso directo");
}
(async()=>{
  await db.connect();
  let browser;
  try{
    await setup();
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
    await ui(browser);
  }finally{
    await sql("rollback");
    await db.end();
    await browser?.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
