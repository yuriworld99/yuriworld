  // Chromium añade un perfil ICC. Conservar únicamente el fotograma VP8 del lienzo.
  function fotograma(base64) {
    const raw=atob(base64);
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const view=new DataView(bytes.buffer);
    for (let i=12;i+8<=raw.length;) {
      const tam=view.getUint32(i+4,true);
      const fin=i+8+tam+(tam%2);
      if (raw.slice(i,i+4)==="VP8 " && fin<=raw.length) {
        const n=fin-i+4;
        return btoa("RIFF"+String.fromCharCode(n&255,(n>>8)&255,(n>>16)&255,0)+"WEBP"+raw.slice(i,fin));
      }
      i=fin;
    }
    throw Error("El navegador no pudo codificar la portada.");
  }

// Nunca insertar XML o HTML del documento. Solo extraer texto y marcas conocidas.
async function importarCapitulo(file) {
  if (!file.size || file.size>5242880) throw Error("Archivo vacío o mayor de 5 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const utf8=new TextDecoder("utf-8",{fatal:true});
  if (/\.txt$/i.test(file.name)) {
    const texto=utf8.decode(bytes).replace(/\r\n?/g,"\n");
    if (texto.includes("\0") || texto.length>250000 || !texto.trim()) throw Error("TXT vacío, binario o demasiado largo.");
    return [{insert:texto}];
  }
  if (!/\.docx$/i.test(file.name)) throw Error("Elegí un TXT en UTF-8 o un DOCX.");
  const zip=new DataView(bytes.buffer);
  const u16=i=>zip.getUint16(i,true), u32=i=>zip.getUint32(i,true);
  const fallo=()=>{throw Error("DOCX dañado, protegido o incompatible.");};
  if (bytes.length<22 || u32(0)!==0x04034b50) fallo();
  let end=bytes.length-22;
  while(end>=0 && end>=bytes.length-65557 && u32(end)!==0x06054b50) end--;
  if(end<0 || u32(end)!==0x06054b50 || u16(end+10)>1500) fallo();
  let xml, tipos=false, pos=u32(end+16);
  for(let i=0;i<u16(end+10);i++){
    if(u32(pos)!==0x02014b50) fallo();
    const nombre=utf8.decode(bytes.subarray(pos+46,pos+46+u16(pos+28)));
    if(nombre==="[Content_Types].xml") tipos=true;
    if(/vbaProject|embeddings\//i.test(nombre)) fallo();
    if(nombre==="word/document.xml"){
      const local=u32(pos+42), metodo=u16(pos+10), largo=u32(pos+24);
      if(xml || u32(local)!==0x04034b50 || u16(pos+8)&1 || ![0,8].includes(metodo) || largo>3000000) fallo();
      const inicio=local+30+u16(local+26)+u16(local+28);
      let stream=new Blob([bytes.subarray(inicio,inicio+u32(pos+20))]).stream();
      if(metodo===8) stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const reader=stream.getReader(), out=new Uint8Array(largo);
      let n=0;
      for(;;){
        const {value,done}=await reader.read();
        if(done) break;
        if(n+value.length>largo){await reader.cancel();fallo();}
        out.set(value,n); n+=value.length;
      }
      let crc=-1;
      for(const byte of out){
        crc^=byte;
        for(let j=0;j<8;j++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      if(n!==largo || (~crc>>>0)!==u32(pos+16)) fallo();
      xml=utf8.decode(out);
    }
    pos+=46+u16(pos+28)+u16(pos+30)+u16(pos+32);
  }
  if(!tipos || !xml || /<!DOCTYPE|<!ENTITY/i.test(xml)) fallo();
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  if(doc.documentElement.namespaceURI!==ns || doc.documentElement.localName!=="document" || doc.querySelector("parsererror")) fallo();
  const ops=[];
  let caracteres=0;
  for(const p of doc.getElementsByTagNameNS(ns,"p")){
    for(const r of p.getElementsByTagNameNS(ns,"r")){
      const attributes={};
      for(const [nombre,marca] of Object.entries({b:"bold",i:"italic",u:"underline",strike:"strike"})){
        const tag=r.getElementsByTagNameNS(ns,nombre)[0];
        if(tag && !["0","false","none"].includes(tag.getAttributeNS(ns,"val"))) attributes[marca]=true;
      }
      for(const t of r.children){
        const insert=t.localName==="t"?t.textContent:t.localName==="tab"?"\t":t.localName==="br"?"\n":"";
        if(insert){ops.push({insert,attributes});caracteres+=insert.length;}
        if(ops.length>12000 || caracteres>250000) fallo();
      }
    }
    ops.push({insert:"\n"}); caracteres++;
    if(ops.length>12000 || caracteres>250000) fallo();
  }
  if(!ops.some(o=>o.insert.trim())) fallo();
  return ops;
}

async function imagenCapitulo(file) {
  if(!["image/png","image/webp","image/jpeg"].includes(file.type) || file.size>5242880)
    throw Error("Usá JPG, PNG o WebP de hasta 5 MB.");
  const firma=Array.from(new Uint8Array(await file.slice(0,12).arrayBuffer()),n=>n.toString(16).padStart(2,"0")).join("");
  if(!/^(ffd8ff|89504e470d0a1a0a|52494646.{8}57454250)/.test(firma)) throw Error("Imagen no válida.");
  const img=await createImageBitmap(file);
  try {
    if(img.width*img.height>24000000) throw Error("Máximo 24 megapíxeles.");
    const canvas=document.createElement("canvas");
    for(const limite of [1280,960,720,480]) {
      const escala=Math.min(1,limite/Math.max(img.width,img.height));
      canvas.width=Math.max(1,Math.round(img.width*escala));
      canvas.height=Math.max(1,Math.round(img.height*escala));
      const ctx=canvas.getContext("2d",{alpha:false});
      ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL("image/webp",.78);
      if(url.startsWith("data:image/webp;base64,") && url.length<200023)
        return "data:image/webp;base64,"+fotograma(url.split(",")[1]);
    }
    throw Error("No se pudo optimizar la imagen.");
  } finally {img.close();}
}
