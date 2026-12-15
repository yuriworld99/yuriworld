// Prueba unitaria de rutas. Sin conexión a Supabase ni dependencia de Chromium.
const probar=async (src)=>{
class Node{
 constructor(tag,text=""){this.tagName=tag.toUpperCase();this.textContent=text;this.children=[];this.classList={toggle:()=>{}}}
 add(x){this.children.push(x)}
 addEventListener(){}
 close(){this.open=false}
 replaceChildren(){this.children=[]}
 get firstElementChild(){return this.children[0]}
}
const el=(p,t,s)=>{let n=new Node(t,s);p.add(n);return n}, nodes={}, id=k=>nodes[k]??=new Node("div");
for(let hash of ["#catalogo","#historias"])el(id("rutasFF"),"a").hash=hash;
let requests=[], editor=0, loc={hash:"#catalogo"}, data={obras:{}};
const make=new Function("window","location","Option","URLSearchParams","supabaseClient",src+";return iniciarCatalogo");
const start=make({addEventListener(){},removeEventListener(){}},loc,Node,class{constructor(q){this.q=q}*[Symbol.iterator](){if(this.q)for(let a of this.q.split("&"))yield a.split("=")}},{rpc:async(k,{p})=>{requests.push(p);return {data}}});
let c=start(id,el,{secciones:{}},()=>editor++,()=>{});
const content=()=>id("catalogoFF").children.map(x=>x.textContent).join();
await c.ruta();if(!content().includes("Todavía")||requests.length!==1)throw Error(content());
loc.hash="#catalogo?q=Eva&pagina=1";await c.ruta();
if(!content().includes("Sin resultados")||requests[1].q!=="Eva"||requests[1].pagina!==1)throw Error();
data=null;await c.ruta();if(!content().includes("Reintentar"))throw Error();
loc.hash="#historias";await c.ruta();if(editor!==1||!id("catalogoFF").hidden)throw Error();
c.cerrar();await c.ruta();if(!id("rutasFF").hidden||editor!==1)throw Error();
return "OK"
};
probar(require("node:fs").readFileSync("js/fanfiction-catalogo.js","utf8"))
  .then(console.log).catch(e=>{console.error(e);process.exitCode=1});
