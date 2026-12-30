/* DAYMARSV · Kardex: entradas, salidas, ventas y devoluciones de cada producto */
(async()=>{
"use strict";
const {db,esc,toast,mountSide,requireSession}=DAY;
const $=i=>document.getElementById(i);
const me=await requireSession();if(!me)return;if(me.rol!=="admin"){location.replace("menu.html");return}
mountSide($("side"),"almacenamiento",me.rol);$("app").classList.remove("hidden");
const TIPO={entrada:["Entrada","ok"],salida:["Salida","b"],venta:["Venta","w"],devolucion:["Devolución","ok"]};
const dia=d=>{const x=new Date(d);return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0")};
const fh=d=>{const x=new Date(d);return dia(x)+" "+String(x.getHours()).padStart(2,"0")+":"+String(x.getMinutes()).padStart(2,"0")};
const hm=d=>{const x=new Date(d);return String(x.getHours()).padStart(2,"0")+":"+String(x.getMinutes()).padStart(2,"0")};
const MES=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"],SEM=["dom","lun","mar","mié","jue","vie","sáb"];
const corta=k=>{const x=new Date(k+"T12:00:00");return x.getDate()+" "+MES[x.getMonth()]};
const diaTxt=k=>{if(k===dia(Date.now()))return "Hoy";if(k===dia(Date.now()-864e5))return "Ayer";const x=new Date(k+"T12:00:00");return SEM[x.getDay()]+" "+x.getDate()+" "+MES[x.getMonth()]};
const F={q:"",pid:"",pn:"",tipo:"",per:"30",d:dia(Date.now()-29*864e5),h:dia(Date.now())};
let rows=[],ids=null,VER=null,MAX=false;
const LIM=20000;

async function idsProducto(){
 const q=F.q.trim();if(!q)return null;
 const t=q.replace(/[%,()]/g," ");
 const {data}=await db.from("productos").select("id").or(`nombre.ilike.%${t}%,codigo.ilike.%${t}%,codigo_barras.ilike.%${t}%`).limit(200);
 return (data||[]).map(x=>x.id)}
function consulta(conTipo){
 let c=db.from("movimientos_stock").select("id,tipo,cantidad,stock_resultante,nota,created_at,producto_id,productos(nombre,codigo,codigo_barras,stock,foto_url),profiles(nombre)")
  .gte("created_at",new Date(F.d+"T00:00:00").toISOString()).lt("created_at",new Date(new Date(F.h+"T00:00:00").getTime()+864e5).toISOString()).order("created_at",{ascending:false});
 if(conTipo&&F.tipo)c=c.eq("tipo",F.tipo);if(ids)c=c.in("producto_id",ids.length?ids:["00000000-0000-0000-0000-000000000000"]);return c}
/* Se trae todo el periodo (todos los tipos) y se agrupa en el navegador: así los botones muestran el número de cada tipo */
async function cargar(){
 ids=await idsProducto();rows=[];MAX=false;
 for(let f=0;f<LIM;f+=1000){const {data,error}=await consulta(false).range(f,f+999);if(error)throw new Error(error.message);rows=rows.concat(data||[]);if((data||[]).length<1000)break;if(f+1000>=LIM)MAX=true}}
const nombre=r=>r.productos?r.productos.nombre:"(producto eliminado)";
const cod=r=>r.productos?(r.productos.codigo_barras||r.productos.codigo||""):"";
const uds=L=>L.reduce((a,r)=>a+Math.abs(+r.cantidad||0),0);
const ICO={entrada:["+","e"],salida:["−","s"],venta:["−","v"],devolucion:["↺","d"]};

/* Kardex «C · por producto» (elegido por el dueño, 28 dic 2026) */
function pintar(){
 const T=["entrada","salida","venta","devolucion"],N={};T.forEach(t=>N[t]=uds(rows.filter(r=>r.tipo===t)));
 $("kTp").innerHTML=[["","Todos",uds(rows)],["entrada","Entradas",N.entrada],["salida","Salidas",N.salida],["venta","Ventas",N.venta],["devolucion","Devol.",N.devolucion]].map(([k,t,n])=>`<button type="button" data-t="${k}" class="${F.tipo===k?"on":""}">${t}<span>${n.toLocaleString("en-US")}</span></button>`).join("");
 const L=rows.filter(r=>!F.tipo||r.tipo===F.tipo);
 $("kPer").textContent=F.per==="hoy"?"Hoy":F.per==="7"?"Últimos 7 días":F.per==="30"?"Últimos 30 días":F.per==="mes"?"Este mes":corta(F.d)+" → "+corta(F.h);
 const aviso=MAX?'<p class="hint">Son muchos movimientos: se muestran los más recientes. Elige menos días para ver todo.</p>':"";
 if(VER){
  const M=L.filter(r=>r.producto_id===VER.id),p=(M[0]||rows.find(r=>r.producto_id===VER.id)||{}).productos||{};
  const net=M.reduce((a,r)=>a+(+r.cantidad||0),0);
  const g={};M.forEach(r=>{const k=dia(r.created_at);(g[k]=g[k]||[]).push(r)});
  $("kL").innerHTML=`<button type="button" class="btn g kvol" id="kVol">‹ Todos los productos</button>
  <div class="kpc kpd">${p.foto_url?`<img src="${esc(p.foto_url)}" alt="" loading="lazy">`:'<i></i>'}<span class="tx"><b>${esc(VER.n)}</b><small>${esc(VER.c||"")}${VER.c?" · ":""}${M.length} movimiento${M.length===1?"":"s"} · <span>neto</span> <b class="${net<0?"mm":"mp"}">${net>0?"+":""}${net}</b></small></span><em>${p.stock??"—"}<small>en stock</small></em></div>`+aviso+
  (Object.keys(g).map(k=>`<div class="kdh"><span>${diaTxt(k)}</span><span>${g[k].length}</span></div><div class="klst">${g[k].map(r=>{const t=TIPO[r.tipo]||[r.tipo,""],ic=ICO[r.tipo]||["·","s"],c=+r.cantidad;
   return `<div class="kmv"><span class="kic ${ic[1]}">${ic[0]}</span><span class="tx"><b><span>${r.tipo==="salida"?"Salida de inventario":t[0]}</span>${r.nota?" · "+esc(r.nota):""}</b><small>${hm(r.created_at)}${r.profiles&&r.profiles.nombre?" · "+esc(r.profiles.nombre):""}</small></span><span class="kq ${c>0?"mp":"mm"}">${c>0?"+":""}${c}<small>quedan ${r.stock_resultante}</small></span></div>`}).join("")}</div>`).join("")||'<div class="nod">Sin movimientos con estos filtros</div>');
  $("kVol").onclick=()=>{VER=null;pintar();scrollTo(0,0)};return}
 const P={};L.forEach(r=>{const k=r.producto_id||"x";(P[k]=P[k]||{id:r.producto_id,n:nombre(r),c:cod(r),p:r.productos||{},L:[]}).L.push(r)});
 const G=Object.values(P).sort((a,b)=>new Date(b.L[0].created_at)-new Date(a.L[0].created_at));
 $("kL").innerHTML=`<p class="hint">${G.length} producto${G.length===1?"":"s"} con movimientos · toca uno para ver todos sus movimientos</p>`+aviso+'<div class="kgr">'+(G.map(x=>{const net=x.L.reduce((a,r)=>a+(+r.cantidad||0),0),u=x.L[0];
  return `<button type="button" class="kpc" data-p="${x.id||""}" data-n="${esc(x.n)}" data-c="${esc(x.c)}">${x.p.foto_url?`<img src="${esc(x.p.foto_url)}" alt="" loading="lazy">`:'<i></i>'}<span class="tx"><b>${esc(x.n)}</b><small>${esc(x.c)}${x.c?" · ":""}${x.L.length} mov. · último ${diaTxt(dia(u.created_at)).toLowerCase()} ${hm(u.created_at)}</small></span><span class="kn ${net<0?"mm":"mp"}">${net>0?"+":""}${net}</span><em>${x.p.stock??"—"}<small>en stock</small></em></button>`}).join("")||'<div class="nod">Sin movimientos con estos filtros</div>')+'</div>'}

async function buscar(){
 $("kL").innerHTML='<div class="nod">Cargando…</div>';
 try{await cargar();pintar()}catch(e){$("kL").innerHTML='<div class="nod">No se pudo cargar: '+esc(e.message||e)+'</div>'}}

$("dash").innerHTML=`<div class="kbus"><input id="kQ" type="search" placeholder="Producto (nombre o código)" autocomplete="off"></div>
<div class="ktp" id="kTp"></div>
<div class="kfe"><label class="kpr">📅 <span id="kPer">Últimos 30 días</span> ▾<select id="kSel" data-nosb aria-label="Periodo"><option value="hoy">Hoy</option><option value="7">Últimos 7 días</option><option value="30" selected>Últimos 30 días</option><option value="mes">Este mes</option><option value="otro">Elegir fechas…</option></select></label><span class="kdd hidden" id="kDD"><input type="date" id="kD" value="${F.d}"><input type="date" id="kH" value="${F.h}"></span></div>
<div id="kL"></div>`;
let tm=0;$("kQ").oninput=e=>{F.q=e.target.value;VER=null;clearTimeout(tm);tm=setTimeout(buscar,350)};
$("kTp").onclick=e=>{const b=e.target.closest("[data-t]");if(!b)return;F.tipo=b.dataset.t;pintar()};
$("kSel").onchange=e=>{const v=e.target.value;F.per=v;const h=dia(Date.now());$("kDD").classList.toggle("hidden",v!=="otro");
 if(v==="otro"){F.d=$("kD").value||F.d;F.h=$("kH").value||F.h;pintar();return}
 F.h=h;F.d=v==="hoy"?h:v==="7"?dia(Date.now()-6*864e5):v==="30"?dia(Date.now()-29*864e5):h.slice(0,8)+"01";$("kD").value=F.d;$("kH").value=F.h;buscar()};
$("kD").onchange=e=>{F.d=e.target.value||F.d;buscar()};$("kH").onchange=e=>{F.h=e.target.value||F.h;buscar()};
$("kL").addEventListener("click",e=>{const a=e.target.closest(".kpc[data-p]");if(!a)return;VER={id:a.dataset.p||null,n:a.dataset.n,c:a.dataset.c};pintar();scrollTo(0,0)});
$("bCsv").onclick=async()=>{try{toast("Preparando archivo…");let all=[];for(let f=0;f<50000;f+=1000){let c=consulta(true);if(VER&&VER.id)c=c.eq("producto_id",VER.id);const {data,error}=await c.range(f,f+999);if(error)throw new Error(error.message);all=all.concat(data);if(data.length<1000)break}
 const q=v=>{let s=String(v??"");/* sin fórmulas de Excel (seguridad) */if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'},L=[["Fecha","Código","Producto","Tipo","Cantidad","Stock resultante","Nota","Usuario"].map(q).join(",")].concat(all.map(r=>[fh(r.created_at),cod(r),nombre(r),(TIPO[r.tipo]||[r.tipo])[0],r.cantidad,r.stock_resultante,r.nota||"",r.profiles?r.profiles.nombre:""].map(q).join(",")));
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+L.join("\n")],{type:"text/csv;charset=utf-8"}));a.download="kardex-"+F.d+"_a_"+F.h+".csv";document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(e){toast("No se pudo exportar: "+(e.message||e))}};
buscar();
})();
