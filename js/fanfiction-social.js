// Un componente por ficha, panel de lectura o cola administrativa.
// Al cerrar el panel se descarta el árbol completo, incluidas respuestas tardías.
function fanficSocial(parent,h=null,c=null,hiloFicha=false) {
  const comments=!!c||hiloFicha;
  const emojis=["❤️","😍","🥹","😂","😮","😢"];
  function el(p,tag,txt="",cls=""){
    const x=document.createElement(tag);
    x.className=cls;x.textContent=txt;p.append(x);return x;
  }
  const root=el(parent,"section","","ff7");
  if(c){const close=el(root,"button","Cerrar","bib-btn");close.type="button";close.style.float="right";close.onclick=()=>parent.parentElement.querySelector(".ff6-barra [aria-expanded=true]")?.click();}
  const title=hiloFicha?null:el(root,"h3",!h?"Denuncias sociales pendientes":c?"Comunidad":"Reseñas");
  const status=el(root,"div");status.role="status";
  const info=el(root,"div"),list=el(root,"div");
  const fila=p=>el(p,"div","","ff7-fila");
  let busy=false,state={},page=0;
  async function run(fn){
    if(busy)return;
    busy=true;root.setAttribute("aria-busy","true");status.textContent="";
    try{await fn();}
    catch(e){
      status.textContent=e.message?.startsWith("Límite")?e.message:
        "No se pudo completar. Revisá tu conexión, sesión o si el contenido cambió.";
      button(status,"Actualizar",init);
      status.scrollIntoView({block:"nearest"});
    }finally{busy=false;root.removeAttribute("aria-busy");}
  }
  function button(p,text,fn,pressed){
    const b=el(p,"button",text,"bib-btn");b.type="button";
    b.onclick=()=>run(fn);
    if(pressed!==undefined)b.setAttribute("aria-pressed",String(pressed));
    return b;
  }
  async function rpc(accion,args={}){
    const {data,error}=await supabaseClient.rpc("fanfic_social",{accion,h,c,...args});
    if(error)throw error;
    return data;
  }
  function editor(p,action,done,row={},parentId=null){
    const review=action==="resenar";
    const box=el(p,"div","","ff7-editor");
    let rating;
    if(review){
      rating=el(box,"select");
      rating.setAttribute("aria-label","Valoración");
      rating.add(new Option("Elegí una valoración",""));
      for(let n=5;n;n--)rating.add(new Option("★".repeat(n),n));
      rating.value=row.estrellas||"";
    }
    const input=el(box,"textarea");
    input.maxLength=review?2000:1000;input.rows=3;
    input.placeholder=review?"Escribí tu reseña…":parentId?"Escribí una respuesta…":"Escribí un comentario…";
    input.setAttribute("aria-label",input.placeholder);
    input.value=row.texto||"";
    const bar=fila(box);
    button(bar,row.id?"Guardar cambios":review?"Publicar reseña":parentId?"Enviar respuesta":"Comentar",async()=>{
      if(!input.value.trim()){input.focus();return;}
      if(review&&!rating.value){rating.focus();return;}
      const result=await rpc(action,{objeto:row.id||parentId,valor:input.value.trim(),
        numero:review?Number(rating.value):null,revision:row.version});
      box.remove();await done(result);
    });
    if(row.id||parentId){
      button(bar,"Cancelar",()=>box.remove());input.focus();
    }
  }
  function summary(extra={}){
    const draft=info.querySelector("textarea")?.value;
    Object.assign(state,extra);info.replaceChildren();
    const s=state;
    if(!s.propia){
      const follow=fila(info);
      for(const k of ["historia","escritor"]){
        const label=k==="historia"?"historia":"escritor";
        button(follow,(s[k]?"Dejar de seguir ":"Seguir ")+label,
          async()=>summary(await rpc(k,{numero:s[k]?0:1})),s[k]);
      }
    }
    if(c){
      const votes=fila(info);
      const label=s.votos+(s.votos===1?" voto":" votos");
      if(s.propia)el(votes,"strong",label);
      else button(votes,(s.voto?"♥ ":"♡ ")+label,async()=>summary(await rpc("votar",{numero:s.voto?0:1})),s.voto);
      for(const emoji of emojis){
        const text=emoji+" "+(s.emojis[emoji]||0);
        if(s.propia)el(votes,"span",text);
        else button(votes,text,async()=>summary(await rpc("reaccionar",{valor:s.reaccion===emoji?null:emoji})),s.reaccion===emoji);
      }
      editor(info,"comentar",async()=>{summary();await load(0);});
      if(draft)info.querySelector("textarea").value=draft;
    }else{
      title.textContent=s.total?"Reseñas · ★ "+Number(s.promedio).toFixed(1)+" de 5 ("+s.total+")":"Todavía no hay reseñas";
      if(!s.propia){
        if(s.mia)actions(info,s.mia,()=>load(page),true);
        else editor(info,"resenar",async()=>load(0));
      }
    }
  }
  function actions(p,row,reload,review=false){
    const bar=fila(p),tools=el(p,"div");
    if(row.propio||review){
      button(bar,"Editar",()=>{
        tools.replaceChildren();editor(tools,review?"resenar":"editar",reload,row);
      });
      button(bar,"Eliminar",async()=>{
        if(!confirm("¿Eliminar tu "+(review?"reseña":"comentario")+"?"))return;
        await rpc(review?"borrar_resena":"eliminar",{objeto:row.id,revision:row.version});
        await reload();
      });
    }else{
      button(bar,"Denunciar",()=>{
        tools.replaceChildren();
        const select=el(tools,"select");select.setAttribute("aria-label","Motivo");
        for(const [k,v] of Object.entries({spam:"Spam",acoso:"Acoso",contenido_inapropiado:"Contenido inapropiado"}))select.add(new Option(v,k));
        button(tools,"Enviar denuncia",async()=>{
          await rpc(comments?"denunciar_comentario":"denunciar",{objeto:row.id,valor:select.value});
          tools.textContent="Denuncia enviada.";
        });
      });
    }
    return bar;
  }
  async function load(n=0,target=list,parentId=null){
    const result=await rpc(!h?"pendientes":comments?"comentarios":"resenas",{objeto:parentId,pagina:n});
    const rows=result.items;
    if(!rows.length&&n)return load(n-1,target,parentId);
    if(target===list)page=n;
    if(h&&!comments)summary(result);
    target.replaceChildren();
    const reload=()=>load(n,target,parentId);
    if(!rows.length&&(!h||comments))el(target,"p",h?"Todavía no hay comentarios.":"Sin denuncias pendientes.");
    for(const row of rows.slice(0,20)){
      const block=el(target,"div","","ff7-item");
      if(!h){
        el(block,"strong",(row.tipo==="fanfic_resena"?"Reseña":"Comentario")+" · "+row.motivo);
        el(block,"p",row.texto);
        for(const [action,label] of [["moderar","Retirar contenido"],["descartar","Descartar"]]){
          button(block,label,async()=>{
            if(!confirm(label+"?"))return;
            await rpc(action,{objeto:row.id,revision:row.version});await reload();
          });
        }
        continue;
      }
      const deleted=row.estado==="eliminado";
      el(block,"strong",deleted?"Comentario eliminado":(row.nombre||"Sin firma")+(row.editado?" · Editado":""));
      if(row.es_autor)el(block,"strong"," · Escritor","ff7-autor");
      if(row.estrellas)el(block,"span"," ★".repeat(row.estrellas));
      if(!deleted)el(block,"p",row.texto);
      const bar=deleted||(!comments&&row.propio)?fila(block):actions(block,row,reload);
      if(comments&&!deleted){
        const reactions=el(block,"details");
        const total=Object.values(row.emojis||{}).reduce((n,x)=>n+x,0);
        el(reactions,"summary",(row.reaccion||"Reacciones")+" · "+total);
        const choices=fila(reactions);
        for(const emoji of emojis){
          const label=emoji+" "+(row.emojis?.[emoji]||0);
          if(row.propio)el(choices,"span",label);
          else button(choices,label,async()=>{
            await rpc("reaccion_comentario",{objeto:row.id,valor:row.reaccion===emoji?null:emoji});
            await reload();
          },row.reaccion===emoji);
        }
      }
      if(comments&&!parentId){
        const form=el(block,"div"),thread=el(block,"div","","ff7-hilo");
        if(!deleted)button(bar,"Responder",()=>{
          form.replaceChildren();editor(form,"comentar",()=>load(0,thread,row.id),{},row.id);
        });
        if(row.respuestas)button(bar,"Respuestas",()=>thread.childElementCount?thread.replaceChildren():load(0,thread,row.id));
      }
    }
    const nav=fila(target);
    if(n)button(nav,"Anterior",()=>load(n-1,target,parentId));
    if(rows.length>20)button(nav,"Siguiente",()=>load(n+1,target,parentId));
  }
  async function init(){
    if(!h)return load();
    if(hiloFicha){
      const compose=()=>editor(info,"comentar",async()=>{compose();await load();});
      if(!info.childElementCount)compose();
      return load();
    }
    if(c)summary(await rpc("resumen"));
    else await load();
    if(c)button(list,"Ver comentarios",()=>load());
  }
  run(init);
}
