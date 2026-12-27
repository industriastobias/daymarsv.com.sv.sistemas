/* DAYMARSV · Guías de envío: todas las guías creadas (Boxful), con su estado, lo que se envió y sus botones.
   Diseño «A · lista con filtros», elegido por el dueño el 28 dic 2026. */
(async()=>{
"use strict";
const {db,esc,toast,mountSide,requireSession}=DAY;
const nom=DAY.nom||(x=>x||"");
const $=i=>document.getElementById(i);
const me=await requireSession();if(!me)return;if(me.rol!=="admin"){location.replace("menu.html");return}
mountSide($("side"),"guias",me.rol);$("app").classList.remove("hidden");
const $$=n=>"$"+(+n||0).toFixed(2);
const fdate=v=>{if(!v)return"—";return new Date(v).toLocaleDateString("es-SV",{day:"2-digit",month:"2-digit",year:"numeric"})};
const ftime=v=>v?new Date(v).toLocaleTimeString("es-SV",{hour:"2-digit",minute:"2-digit"}):"";
const MES=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const dia=d=>{const x=new Date(d);return x.getFullYear()*10000+x.getMonth()*100+x.getDate()};
const cuando=d=>{const k=dia(d);if(k===dia(Date.now()))return "hoy";if(k===dia(Date.now()-864e5))return "ayer";const x=new Date(d);return x.getDate()+" "+MES[x.getMonth()]};
const rpc=async(fn,args)=>{const {data,error}=await db.rpc(fn,args);if(error)throw new Error(error.message);return data};
const espera=async(fn,txt)=>{const o=$("ov"),casa=o.parentNode;const dl=[...document.querySelectorAll("dialog[open]")].pop();
 $("ovT").textContent=txt||"Procesando…";if(dl){dl.appendChild(o);o.classList.add("endlg")}o.classList.add("on");
 try{return await fn()}catch(e){console.error(e);toast(/failed to fetch|networkerror|load failed/i.test(e&&e.message||"")?"Se perdió la conexión con el sistema. Revisa tu internet e intenta de nuevo.":(e.message||"Ocurrió un error"));return undefined}
 finally{o.classList.remove("on","endlg");if(o.parentNode!==casa)casa.appendChild(o)}};
function modal(title,html,o){o=o||{};
 const d=document.createElement("dialog");d.tabIndex=-1;
 d.innerHTML=`<div class="dh"><h2>${title}</h2><button class="x" type="button" data-x aria-label="Cerrar">×</button></div><div class="db">${html}</div>${o.foot?`<div class="df">${o.foot}</div>`:""}`;
 document.body.appendChild(d);
 if(o.foot&&/data-x[^>]*>\s*Cerrar\s*</.test(o.foot)){const x=d.querySelector(".dh .x");if(x)x.remove()}
 const api={el:d,q:s=>d.querySelector(s),close:()=>{try{d.close()}catch(e){}d.remove();o.onclose&&o.onclose()}};
 d.addEventListener("click",e=>{if(e.target.closest("[data-x]")){api.close();return}
  if(e.target===d&&!o.fijo){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)api.close()}});
 d.addEventListener("cancel",e=>{e.preventDefault();api.close()});
 d.showModal();try{d.focus({preventScroll:true})}catch(e){}return api}
const BX=window.BOXFUL?window.BOXFUL({modal,espera,rpc,toast,esc,$$,db,nom,fdate,ftime}):null;
const ESTADO=(BX&&BX.ESTADO)||{};

/* Grupos de estado de Boxful: 4 entregado · 5 cancelada · 6-10 problema · lo demás en camino */
const grupo=e=>{const c=+e.estado_codigo;return c===4?"ent":c===5?"can":[6,7,8,9,10].includes(c)?"pro":"cam"};
const clsEst=e=>({ent:"ge4",can:"ge5",pro:"ge8"})[grupo(e)]||([2,3].includes(+e.estado_codigo)?"ge2":"ge1");
const FIL=[["todas","Todas"],["cam","En camino"],["ent","Entregadas"],["pro","Con problema"],["can","Canceladas"]];
const COL=["#ff4f1f","#1f2a44","#f04e23","#0f6b3c","#7b3fa0","#16203f","#c0392b","#2563c9"];
const color=t=>{let h=0;for(const ch of String(t||"B"))h=(h*31+ch.charCodeAt(0))>>>0;return COL[h%COL.length]};
const S={rows:[],f:"todas",q:"",lim:150};

async function cargar(){
 const {data,error}=await db.from("envios").select("*,ventas(codigo,numero,total,venta_items(cantidad,precio_unit,nombre,codigo,foto_url,productos(nombre,codigo,foto_url)))").order("created_at",{ascending:false}).limit(2000);
 if(error){$("gL").innerHTML=`<div class="gvac">No se pudieron cargar las guías: ${esc(error.message)}</div>`;return}
 S.rows=data||[];pintar();
 if(BX&&await BX.cargarLogos(S.rows))pintar()}

const norm=t=>String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const numPed=c=>String(c||"").replace(/^DY-?(\d{6})$/i,"$1");
function pintar(){
 const R=S.rows,reales=R.filter(e=>e.entorno!=="prueba"&&grupo(e)!=="can");
 $("gK").innerHTML=`<div><span>Guías</span><b>${R.length}</b></div><div><span>Gastado envío</span><b>${$$(reales.reduce((s,e)=>s+(+e.costo||0),0))}</b></div><div><span>Por cobrar</span><b>${$$(reales.filter(e=>e.cod&&grupo(e)!=="ent").reduce((s,e)=>s+(+e.cod_monto||0),0))}</b></div>`;
 const n={todas:R.length};R.forEach(e=>{const g=grupo(e);n[g]=(n[g]||0)+1});
 $("gF").innerHTML=FIL.filter(([k])=>k==="todas"||k==="cam"||k==="ent"||k==="can"||n[k]).map(([k,t])=>`<button type="button" role="tab" data-f="${k}" class="${S.f===k?"on":""}" aria-selected="${S.f===k}">${t} <span>${n[k]||0}</span></button>`).join("");
 const q=norm(S.q.trim());
 const L=R.filter(e=>(S.f==="todas"||grupo(e)===S.f)&&(!q||norm([e.cliente_nombre,e.guia,e.courier,e.destino,e.ventas&&e.ventas.codigo,e.ventas&&numPed(e.ventas.codigo)].join(" ")).includes(q)));
 if(!L.length){$("gL").innerHTML=`<div class="glst"><div class="gvac">${R.length?"No hay guías con ese filtro.":"Todavía no hay guías. Se crean en Pendientes → Opciones → «Crear guía Boxful»."}</div></div>`;return}
 const tb=innerWidth>=800;
 $("gL").innerHTML=(tb?tabla(L.slice(0,S.lim)):`<div class="glst">${L.slice(0,S.lim).map(fila).join("")}</div>`)+(L.length>S.lim?`<button class="btn g gmas" type="button" id="gMas">Ver más (${L.length-S.lim})</button>`:"")}
const logo=(e,c)=>(lg=>lg?`<img class="glg gim" src="${esc(lg)}" alt="${esc(c)}" loading="lazy">`:`<span class="glg" style="background:${color(c)}">${esc(c.trim()[0]||"B").toUpperCase()}</span>`)(BX&&BX.logoDe(e));
/* Computadora y tablet (>=800 px): tabla tipo Excel a todo el ancho, mismo estilo que Historial (pedido del dueño, 28 dic 2026) */
function tabla(L){
 return `<div class="gtb"><div class="gth"><span>Paquetería</span><span>Cliente</span><span>Guía</span><span class="gcp">Pedido</span><span class="gcd">Destino</span><span>Fecha</span><span class="gcc">Cobra</span><span class="gr">Costo</span><span>Estado</span></div>`+
 L.map(e=>{const c=e.courier||"Boxful",sn=e.datos&&e.datos.sin_numero,v=e.ventas;
  return `<div class="gtr" role="button" tabindex="0" data-id="${esc(e.id)}"><span class="gpq">${logo(e,c)}<b>${esc(c)}</b></span>
  <span class="gcl">${esc(nom(e.cliente_nombre)||"Cliente")}${e.entorno==="prueba"?`<span class="gpr">prueba</span>`:""}</span>
  <span>${sn?"sin número aún":esc(e.guia)}</span><span class="gcp">${v&&v.codigo?esc(numPed(v.codigo)):"—"}</span>
  <span class="gcd">${esc(e.destino||"—")}</span><span>${fdate(e.created_at)}</span>
  <span class="gcc">${e.cod&&+e.cod_monto?$$(e.cod_monto):"—"}</span><span class="gr"><b>${e.costo!=null?$$(e.costo):"—"}</b></span>
  <span class="${clsEst(e)} gst">${esc(e.estado||ESTADO[e.estado_codigo]||"Creado en sistema")}</span></div>`}).join("")+`</div>`}
function fila(e){
 const c=e.courier||"Boxful",sn=e.datos&&e.datos.sin_numero;
 return `<button type="button" class="grw" data-id="${esc(e.id)}">${(lg=>lg?`<img class="glg gim" src="${esc(lg)}" alt="${esc(c)}" loading="lazy">`:`<span class="glg" style="background:${color(c)}">${esc(c.trim()[0]||"B").toUpperCase()}</span>`)(BX&&BX.logoDe(e))}
 <span class="gtx"><b>${esc(nom(e.cliente_nombre)||"Cliente")}${e.entorno==="prueba"?`<span class="gpr">prueba</span>`:""}</b><small>${esc(c)} · ${sn?"sin número aún":esc(e.guia)} · ${cuando(e.created_at)}${e.cod&&+e.cod_monto?" · cobra "+$$(e.cod_monto):""}</small></span>
 <span class="grt"><b>${e.costo!=null?$$(e.costo):"—"}</b><span class="${clsEst(e)}">${esc(e.estado||ESTADO[e.estado_codigo]||"Creado en sistema")}</span></span></button>`}

function extra(e){
 const v=e.ventas,its=(v&&v.venta_items)||[];
 const it=i=>{const p=i.productos||{},img=p.foto_url||i.foto_url||"",n=i.nombre||p.nombre||"Producto",cod=i.codigo||p.codigo||"";
  return `<div class="git">${img?`<img src="${esc(img)}" alt="" loading="lazy">`:"<i></i>"}<span>${esc(n)}<small>${cod?esc(cod)+" · ":""}${+i.cantidad||1} u.</small></span><b>${$$((+i.precio_unit||0)*(+i.cantidad||1))}</b></div>`};
 return `<div class="bxsec">Qué se envió${v&&v.codigo?" · Pedido "+esc(numPed(v.codigo)):""}</div>`+
  (its.length?`<div class="gits">${its.map(it).join("")}</div>`:`<p class="hint">${e.venta_id?"No se encontraron los productos de este pedido.":"Esta guía no está ligada a un pedido."}</p>`)+
  `<div class="bxsec">Envío</div><div class="gkv"><div>Cliente<b>${esc(nom(e.cliente_nombre)||"—")}</b></div><div>Destino<b>${esc(e.destino||"—")}</b></div><div>Te costó<b>${e.costo!=null?$$(e.costo):"—"}</b></div><div>Creada<b>${fdate(e.created_at)} ${ftime(e.created_at)}</b></div>${e.datos&&e.datos.dir?`<div style="grid-column:span 2">Dirección<b>${esc(e.datos.dir)}${e.datos.ref?" · "+esc(e.datos.ref):""}</b></div>`:""}</div>`}

$("gF").onclick=ev=>{const b=ev.target.closest("[data-f]");if(!b)return;S.f=b.dataset.f;S.lim=150;pintar()};
$("gQ").oninput=ev=>{S.q=ev.target.value;S.lim=150;pintar()};
$("gL").onclick=ev=>{if(ev.target.closest("#gMas")){S.lim+=150;pintar();return}
 const b=ev.target.closest("[data-id]");if(!b)return;const e=S.rows.find(x=>String(x.id)===b.dataset.id);if(!e)return;
 if(!BX){toast("Falta cargar el módulo de envíos. Recarga la página.");return}
 BX.ver(e,{tel:e.datos&&e.datos.tel,admin:true,extra:extra(e),onChange:cargar}).then(()=>pintar()).catch(()=>{})};
let anchoTb=innerWidth>=800;addEventListener("resize",()=>{const t=innerWidth>=800;if(t!==anchoTb){anchoTb=t;pintar()}});
$("gL").addEventListener("keydown",ev=>{if(ev.key==="Enter"&&ev.target.classList.contains("gtr"))ev.target.click()});
cargar();
})();
