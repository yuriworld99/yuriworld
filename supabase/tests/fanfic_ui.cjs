// Desde la raíz del repositorio con jsdom instalado. Sin red.
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function run(admin){
  const {window:w}=new JSDOM(fs.readFileSync('fanfiction.html','utf8'),{runScripts:'outside-only'});
  const el=id=>w.document.getElementById(id);
  const calls=[];
  const story={id:'h',autor_id:'a',version:3,visibilidad:'publicada',titulo:'<img src=x>',
    fanfic_capitulos:[{id:'c',estado:'borrador',orden:2,titulo:'Dos',contenido:'texto'}]};
  w.confirm=()=>true;
  w.supabaseClient={
    auth:{getSession:async()=>({data:{session:{user:{id:'a'}}}})},
    rpc:async(name,args)=>{
      if(name==='es_administrador') return {data:admin};
      if(name==='fanfic_operar'){calls.push(args);return {};}
      return {error:{message:name==='fanfic_enviar_revision'?'Historia no elegible':'Historia no pendiente'}};
    },
    from:()=>({select:()=>({order:()=>({data:[story]}),data:[{user_id:'a',bloqueado:true}]})})
  };
  w.eval(fs.readFileSync('js/fanfiction-piloto.js','utf8'));
  await tick();
  assert.equal(el('piloto').hidden,!admin);
  assert.equal(el('editor').hidden,!admin);
  if(!admin) return;
  assert.equal(el('lista').querySelector('img'),null);
  const button=label=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label);
  assert(button('Publicar capítulo').disabled);
  button('Editar capítulo').click();
  const form=el('borrador');
  assert.equal(form.elements.texto.value,'texto');
  form.requestSubmit();
  assert.equal(calls.length,0);
  form.querySelector('[type=checkbox]').click();
  form.requestSubmit();
  await tick();
  assert.equal(calls[0].p_accion,'guardar');
  assert.equal(calls[0].p_version,3);
  el('comprobar').click();
  button('Ejecutar pruebas de permisos').click();
  await tick();
  assert.match(el('resultado').textContent,/correctamente/);
  assert.match(el('piloto').textContent,/superada/);
}
run(false).then(()=>run(true)).then(()=>console.log('OK interfaz simulada'));
