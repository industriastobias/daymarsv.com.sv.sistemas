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
 actualizar();
 if(BX&&await BX.cargarLogos(S.rows))pintar()}

/* Al entrar a Guías se revisa en Boxful el estado de las que siguen en camino (recolectada, en ruta, entregada…), sin abrir cada una
   (pedido del dueño, 28 dic 2026). Finales que ya no cambian: 4 entregado, 5 cancelada, 7 finalizada con problemas, 9 devuelta. */
let revisando=false;
async function actualizar(){
 if(!BX||!BX.rastrear||revisando)return;revisando=true;
 try{
  const lim=Date.now()-60*864e5;
  const L=S.rows.filter(e=>e.entorno==="real"&&![4,5,7,9].includes(+e.estado_codigo)&&!(e.datos&&e.datos.sin_numero)&&!(e.shipment_id&&e.guia===e.shipment_id)&&new Date(e.created_at).getTime()>lim).slice(0,40);
  if(!L.length)return;
  let cambio=false;
  for(let i=0;i<L.length;i+=4){
   await Promise.all(L.slice(i,i+4).map(async e=>{
    try{const r=await BX.rastrear(e.guia),sh=r&&r.shipment;if(!sh||sh.status==null)return;
     const c=+sh.status;if(!isFinite(c)||c===+e.estado_codigo)return;
     const d=ESTADO[c]||((sh.statusHistory||[]).slice(-1)[0]||{}).statusDescription||e.estado;
     await rpc("envio_estado",{p_id:e.id,p_estado:d,p_codigo:c});e.estado=d;e.estado_codigo=c;cambio=true}catch(x){}}))}
  if(cambio)pintar()
 }finally{revisando=false}}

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
  <span class="${clsEst(e)} gst">${esc(e.estado||ESTADO[e.estado_codigo]||"Creado en sistema")}${borrable(e)?`<button type="button" class="gdl" data-del="${esc(e.id)}" title="Eliminar guía" aria-label="Eliminar guía">🗑</button>`:""}</span></div>`}).join("")+`</div>`}
const borrable=e=>+e.estado_codigo===5||e.entorno==="prueba";
function fila(e){const h=fila0(e);return borrable(e)?`<div class="gsw" data-sw="${esc(e.id)}"><button type="button" class="gdel" data-del="${esc(e.id)}" tabindex="-1">🗑<span>Eliminar</span></button>${h}</div>`:h}
function fila0(e){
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
 const dl=ev.target.closest("[data-del]");if(dl){ev.stopPropagation();eliminar(dl.dataset.del);return}
 const ab=ev.target.closest(".gsw.op");if(ab){cerrarSw();return}
 const b=ev.target.closest("[data-id]");if(!b)return;const e=S.rows.find(x=>String(x.id)===b.dataset.id);if(!e)return;
 if(!BX){toast("Falta cargar el módulo de envíos. Recarga la página.");return}
 BX.ver(e,{tel:e.datos&&e.datos.tel,admin:true,extra:extra(e),onChange:cargar}).then(()=>pintar()).catch(()=>{})};
/* Agregar una guía creada directamente en app.goboxful.com (pedido del dueño, 28 dic 2026).
   Boxful no tiene opción para listar las guías de la cuenta: se trae por su número con el rastreo y se guarda con guardar_envio. */
$("gAdd").onclick=()=>{
 if(!BX||!BX.rastrear){toast("Falta cargar el módulo de envíos. Recarga la página.");return}
 const m=modal("Agregar guía de Boxful",`<p class="hint" style="margin-top:0">Para guías que creaste en app.goboxful.com. Escribe o pega el número de guía.</p>
  <div style="display:flex;gap:8px"><input id="giN" inputmode="numeric" autocomplete="off" placeholder="Número de guía (ej. 8352943)" maxlength="40" style="flex:1;min-width:0"><button class="btn" type="button" id="giB">Buscar</button></div>
  <div id="giR"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="giOk" disabled>Agregar</button>`});
 let G=null,V=null;const n=m.q("#giN");setTimeout(()=>n.focus(),50);
 const buscar=async()=>{const g=n.value.replace(/\s+/g,"");G=null;m.q("#giOk").disabled=true;
  if(!/^[A-Za-z0-9_-]{3,40}$/.test(g)){toast("Escribe el número de guía.");return}
  const ya=S.rows.find(e=>String(e.guia)===g&&+e.estado_codigo!==5);
  if(ya){m.close();toast("Esa guía ya está en el sistema");BX.ver(ya,{tel:ya.datos&&ya.datos.tel,admin:true,extra:extra(ya),onChange:cargar}).catch(()=>{});return}
  let r;try{r=await espera(()=>BX.rastrear(g).catch(()=>null),"Buscando la guía en Boxful…")}catch(e){r=undefined}
  const s=r&&r.shipment;
  if(!s){m.q("#giR").innerHTML=`<p class="err2" style="display:block">No se encontró esa guía en Boxful. Revisa el número.</p>`;return}
  const st=(s.states||[])[0]||{},ci=(st.Cities||st.cities||[])[0]||{};
  const cod=+s.status,est=ESTADO[cod]||((s.statusHistory||[]).slice(-1)[0]||{}).statusDescription||"Registrado";
  G={guia:String(s.shipmentNumber||g),courier:s.courier||"Boxful",cliente:s.customerName||"",dir:s.customerAddress||"",destino:[ci.name,st.name].filter(Boolean).join(", "),
   fecha:s.createdAt||"",cod:!!s.cod&&+s.codAmount>0,codm:+s.codAmount||0,est,codigo:isFinite(cod)?cod:1,url:s.trackingUrl||"",logo:s.courierLogo||""};
  m.q("#giR").innerHTML=`<div class="bxok" style="margin-top:10px">${G.logo?`<img class="bxl" src="${esc(G.logo)}" alt="" loading="lazy">`:""}<small>${esc(G.courier)}</small><b class="bxgn">${esc(G.guia)}</b><span class="${clsEst({estado_codigo:G.codigo})} gst">${esc(est)}</span></div>
   <div class="gkv"><div>Cliente<b>${esc(nom(G.cliente)||"—")}</b></div><div>Destino<b>${esc(G.destino||"—")}</b></div><div>Creada<b>${fdate(G.fecha)}</b></div><div>Cobra al entregar<b>${G.cod?$$(G.codm):"No"}</b></div>${G.dir?`<div style="grid-column:span 2">Dirección<b>${esc(G.dir)}</b></div>`:""}</div>
   <div class="fg" style="margin-top:12px"><div><label for="giC">¿Cuánto te costó? <small>(opcional)</small></label><input id="giC" type="number" min="0" step="0.01" inputmode="decimal" placeholder="$0.00"></div>
   <div><label for="giP">N.º de pedido o venta <small>(opcional)</small></label><input id="giP" inputmode="numeric" maxlength="12" placeholder="Ej. 123456 o 70"></div></div>
   <p class="hint" id="giPv" style="margin:4px 0 0"></p>`;
  m.q("#giOk").disabled=false;
  const pi=m.q("#giP");let tt;pi.oninput=()=>{clearTimeout(tt);V=null;m.q("#giPv").textContent="";tt=setTimeout(async()=>{const x=pi.value.replace(/\D/g,"");if(!x)return;
   const q=x.length===6?db.from("ventas").select("id,codigo,numero,cliente_nombre,total").eq("codigo","DY-"+x):db.from("ventas").select("id,codigo,numero,cliente_nombre,total").eq("numero",+x);
   const {data}=await q.limit(1);if(pi.value.replace(/\D/g,"")!==x)return;const v=data&&data[0];V=v||null;
   m.q("#giPv").innerHTML=v?`✓ Venta #${esc(v.numero)} · ${esc(nom(v.cliente_nombre)||"Sin cliente")} · ${$$(v.total)}`:`<span style="color:var(--bad)">No se encontró ese pedido.</span>`},400)}};
 m.q("#giB").onclick=buscar;n.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();buscar()}});
 m.q("#giOk").onclick=async()=>{if(!G)return;
  const pi=m.q("#giP");if(pi&&pi.value.trim()&&!V){toast("No se encontró ese pedido. Déjalo vacío o revisa el número.");return}
  const c=m.q("#giC").value;
  const ok=await espera(()=>rpc("guardar_envio",{p_venta:V?V.id:null,p:{guia:G.guia,entorno:"real",courier:G.courier,costo:c===""?null:String(Math.max(0,+c)),cod:G.cod,cod_monto:G.codm,
   tracking_url:G.url,estado:G.est,estado_codigo:G.codigo,cliente_nombre:G.cliente?nom(G.cliente):"",destino:G.destino||G.dir.slice(0,120),fecha:G.fecha,datos:{importada:true,dir:G.dir,logo:G.logo||undefined}}}),"Guardando…");
  if(ok===undefined)return;m.close();toast("Guía agregada");cargar()}};
/* Eliminar guías canceladas o de prueba (pedido del dueño, 28 dic 2026): en celular se desliza la fila a la izquierda como en el correo; en computadora 🗑 junto al estado */
async function eliminar(id){
 const e=S.rows.find(x=>String(x.id)===String(id));if(!e)return;
 const A=DAY.ask?DAY.ask:(t=>Promise.resolve(confirm(t)));
 if(!await A(`¿Eliminar la guía ${e.guia} de ${nom(e.cliente_nombre)||"este cliente"}? Ya no aparecerá en Guías.`,{titulo:"Eliminar guía",ok:"Eliminar",no:"Cancelar",peligro:true})){cerrarSw();return}
 const ok=await espera(()=>rpc("eliminar_envio",{p_id:e.id}),"Eliminando…");
 if(ok===undefined){cerrarSw();return}
 S.rows=S.rows.filter(x=>x!==e);toast("Guía eliminada");pintar()}
const cerrarSw=x=>document.querySelectorAll(".gsw.op").forEach(w=>{if(w!==x){w.classList.remove("op");const r=w.querySelector(".grw");if(r)r.style.transform=""}});
(()=>{let w=null,r=null,x0=0,y0=0,dx=0,eje=null;const ANCHO=96;
 const L=$("gL");
 L.addEventListener("touchstart",ev=>{const g=ev.target.closest(".gsw");if(!g||ev.target.closest("[data-del]"))return;cerrarSw(g);w=g;r=g.querySelector(".grw");const t=ev.touches[0];x0=t.clientX;y0=t.clientY;dx=g.classList.contains("op")?-ANCHO:0;eje=null;r.style.transition="none"},{passive:true});
 L.addEventListener("touchmove",ev=>{if(!w)return;const t=ev.touches[0],mx=t.clientX-x0,my=t.clientY-y0;
  if(!eje){if(Math.abs(mx)<8&&Math.abs(my)<8)return;eje=Math.abs(mx)>Math.abs(my)?"x":"y"}
  if(eje!=="x")return;ev.preventDefault();const base=w.classList.contains("op")?-ANCHO:0;dx=Math.max(-w.offsetWidth,Math.min(0,base+mx));r.style.transform=`translateX(${dx}px)`},{passive:false});
 const fin=()=>{if(!w)return;r.style.transition="";
  if(eje==="x"){const lejos=-dx>w.offsetWidth*.6;
   if(lejos){r.style.transform=`translateX(${-w.offsetWidth}px)`;const id=w.dataset.sw;w=null;setTimeout(()=>eliminar(id),180);return}
   if(-dx>ANCHO/2){w.classList.add("op");r.style.transform=`translateX(${-ANCHO}px)`}else{w.classList.remove("op");r.style.transform=""}
   const g=w;g.dataset.mov="1";setTimeout(()=>{delete g.dataset.mov},350)}
  w=null};
 L.addEventListener("touchend",fin);L.addEventListener("touchcancel",fin);
 /* que el deslizamiento no abra la guía */
 L.addEventListener("click",ev=>{const g=ev.target.closest(".gsw");if(g&&g.dataset.mov){ev.stopPropagation();ev.preventDefault()}},true)})();
let anchoTb=innerWidth>=800;addEventListener("resize",()=>{const t=innerWidth>=800;if(t!==anchoTb){anchoTb=t;pintar()}});
$("gL").addEventListener("keydown",ev=>{if(ev.key==="Enter"&&ev.target.classList.contains("gtr"))ev.target.click()});
cargar();
})();
