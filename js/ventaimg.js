/* DAYMARSV · Imagen de una venta para copiar o compartir (mismo estilo que el recordatorio de pago, pedido del dueño 28 dic 2026).
   Se dibuja directo en un canvas (sin html2canvas): funciona igual en iPhone, Android y computadora. */
(()=>{
"use strict";
const $$=n=>"$"+(Math.round((+n||0)*100)/100).toFixed(2);
const nom=t=>(window.DAY&&DAY.nom?DAY.nom(t):t)||"";
const itName=i=>i.nombre||(i.productos&&i.productos.nombre)||"Producto";
const itImg=i=>(i.productos&&i.productos.foto_url)||i.foto_url||"";
const itCode=i=>i.codigo||(i.productos&&i.productos.codigo)||"";
const numPed=c=>String(c||"").replace(/^DY-?(\d{6})$/i,"$1");
const pagoTxt=v=>v&&v.metodo_pago==="Mixto"&&v.pagos?Object.keys(v.pagos).map(k=>k+" "+$$(v.pagos[k])).join(" + "):(v&&v.metodo_pago)||"";
const fecha=v=>new Date(v.created_at).toLocaleString("es-SV",{dateStyle:"medium",timeStyle:"short"});

async function png(v){
 const L=v.venta_items||[],W=640,K=2,P=22,fam='"DM Sans",Arial,sans-serif';
 const cargar=u=>new Promise(ok=>{if(!u)return ok(null);const im=new Image();im.crossOrigin="anonymous";const t=setTimeout(()=>ok(null),4000);im.onload=()=>{clearTimeout(t);ok(im)};im.onerror=()=>{clearTimeout(t);ok(null)};im.src=u});
 const imgs=await Promise.all(L.map(i=>cargar(itImg(i))));
 const extra=Math.round((+v.total-+v.subtotal)*100)/100,dsc=+v.descuento_pct||0,linea=dsc||Math.abs(extra)>0.004;
 const H=P*2+34+L.length*84+(linea?28:0)+18+176+34,c=document.createElement("canvas");c.width=W*K;c.height=H*K;const x=c.getContext("2d");x.scale(K,K);
 x.fillStyle="#fff";x.fillRect(0,0,W,H);
 const rr=(a,b,w,h,r,f)=>{x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath();x.fillStyle=f;x.fill()};
 const cut=(t,mw)=>{t=String(t);if(x.measureText(t).width<=mw)return t;while(t.length>1&&x.measureText(t+"…").width>mw)t=t.slice(0,-1);return t+"…"};
 let y=P;x.textBaseline="alphabetic";
 x.fillStyle="#6B2D3E";x.font="700 20px "+fam;x.fillText("Detalle de compra",P,y+20);
 x.textAlign="right";x.fillStyle="#C9973F";x.font="700 14px "+fam;x.fillText("DAYMARSV",W-P,y+19);x.textAlign="left";y+=34;
 L.forEach((i,k)=>{const top=y;rr(P,top,W-P*2,72,12,"#f6f1f2");
  const im=imgs[k];if(im){x.save();x.beginPath();x.rect(P+8,top+8,56,56);x.clip();const r=Math.max(56/im.width,56/im.height);x.drawImage(im,P+8+(56-im.width*r)/2,top+8+(56-im.height*r)/2,im.width*r,im.height*r);x.restore()}
  else{rr(P+8,top+8,56,56,10,"#8a3a4f");x.fillStyle="#fff";x.font="700 24px "+fam;x.textAlign="center";x.fillText(String(itName(i)).trim().charAt(0).toUpperCase(),P+36,top+46);x.textAlign="left"}
  const tx=P+76,mw=W-P*2-76-120;
  x.fillStyle="#222";x.font="700 15px "+fam;x.fillText(cut(itName(i),mw),tx,top+30);
  x.fillStyle="#777";x.font="400 12px "+fam;x.fillText(cut(itCode(i),mw),tx,top+50);
  x.textAlign="right";x.fillStyle="#222";x.font="700 15px "+fam;x.fillText($$(i.cantidad*i.precio_unit),W-P-12,top+30);
  x.fillStyle="#777";x.font="400 12px "+fam;x.fillText(i.cantidad+" × "+$$(i.precio_unit),W-P-12,top+50);x.textAlign="left";y+=84});
 if(linea){x.fillStyle="#666";x.font="400 13px "+fam;const t=dsc?"Descuento "+dsc+"%":"Envío, comisión u otros";x.fillText("Subtotal "+$$(v.subtotal)+" · "+t,P,y+12);
  if(!dsc){x.textAlign="right";x.fillText((extra>0?"+":"−")+$$(Math.abs(extra)),W-P-12,y+12);x.textAlign="left"}y+=28}
 y+=6;const bw=(W-P*2-12)/2,bh=78,caja=(a,b,t,val,col,bg,fs)=>{rr(a,b,bw,bh,12,bg);x.fillStyle="#777";x.font="400 12px "+fam;x.fillText(t,a+14,b+24);x.fillStyle=col;x.font="700 "+(fs||20)+"px "+fam;x.fillText(cut(val,bw-28),a+14,b+55)};
 const pago=pagoTxt(v)||"—";
 caja(P,y,"Cliente",nom(v.cliente_nombre)||"Cliente","#222","#f6f1f2");caja(P+bw+12,y,"Pedido",(v.codigo?numPed(v.codigo):"#"+(v.numero||"")),"#222","#f6f1f2");
 caja(P,y+bh+10,"Forma de pago",pago,"#222","#f6f1f2",pago.length>18?15:20);caja(P+bw+12,y+bh+10,"Total pagado",$$(v.total),"#1f8a4c","#eef7f1");
 y+=bh*2+10+26;x.fillStyle="#666";x.font="400 12px "+fam;x.fillText("Fecha: "+fecha(v),P,y);
 x.textAlign="right";x.fillText("¡Gracias por tu compra!",W-P,y);x.textAlign="left";
 return new Promise(ok=>c.toBlob(ok,"image/png"))}

/* Copiar la imagen; si el teléfono no deja, compartir o descargar */
async function copiar(v){
 const toast=(window.DAY&&DAY.toast)||(t=>console.log(t));
 const gen=(async()=>{const b=await png(v);if(!b)throw new Error("No se pudo generar la imagen");return b})();gen.catch(()=>{});
 const nombre="compra-"+(v.codigo?numPed(v.codigo):v.numero||"venta")+".png";
 let copiado=false;
 if(navigator.clipboard&&window.ClipboardItem&&isSecureContext){
  try{await Promise.race([navigator.clipboard.write([new ClipboardItem({"image/png":gen})]),new Promise((_,ko)=>setTimeout(()=>ko(new Error("tiempo")),10000))]);copiado=true}catch(e){console.warn("copiar imagen:",e)}}
 if(copiado){toast("Imagen de la venta copiada");return}
 let b;try{b=await gen}catch(e){toast("No se pudo generar la imagen. Intenta de nuevo.");return}
 const f=new File([b],nombre,{type:"image/png"});
 try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f]});toast("Imagen lista para compartir");return}}catch(e){if(e&&e.name==="AbortError")return}
 const a=document.createElement("a");a.download=nombre;a.href=URL.createObjectURL(b);document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast("La imagen fue descargada; puedes compartirla")}

window.VentaImg={png,copiar};
})();
