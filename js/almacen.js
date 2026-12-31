/* DAYMAR-SHOP · Almacenamiento (punto de venta) · conectado a Supabase */
(async()=>{
"use strict";
const nom=DAY.nom||(x=>x||"");
const {db,esc,$$,ymd,toast,toggleTheme,mountSide,logout,requireSession}=DAY;
const $=id=>document.getElementById(id);
const me=await requireSession();if(!me)return;
const ADM=me.rol==="admin";
let EMAIL="";try{EMAIL=(await db.auth.getSession()).data.session.user.email}catch(e){}
const SOLO=/pendientes(\.html)?$/.test(location.pathname);
mountSide($("side"),SOLO?"pendientes":"almacenamiento",me.rol);
$("app").classList.remove("hidden");

/* ---------- utilidades ---------- */
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
const r2=x=>Math.round((Number(x)+Number.EPSILON)*100)/100;
const cents=x=>Math.round((Number(x)+Number.EPSILON)*100);
const fin=p=>r2(p.precio_venta*(1-(p.descuento_pct||0)/100));
const ic=d=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC={box:'<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4"/>',
 rec:'<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
 fac:'<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>',
 scan:'<path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16"/>'};
const norm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
const lev=(a,b)=>{const m=[];for(let i=0;i<=b.length;i++)m[i]=[i];for(let j=0;j<=a.length;j++)m[0][j]=j;
 for(let i=1;i<=b.length;i++)for(let j=1;j<=a.length;j++)m[i][j]=b[i-1]===a[j-1]?m[i-1][j-1]:Math.min(m[i-1][j-1]+1,m[i][j-1]+1,m[i-1][j]+1);return m[b.length][a.length]};
const fuzzy=(text,q)=>{if(!text||!q)return false;text=norm(text);q=norm(q);if(text.includes(q))return true;
 const tw=text.split(/\s+/);return q.split(/\s+/).every(qw=>tw.some(w=>lev(qw,w)<=Math.max(1,Math.floor(qw.length*.3))))};
const hl=(t,q)=>{t=String(t||"");if(!q)return esc(t);const re=new RegExp("("+q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+")","gi");
 return t.split(re).map((x,i)=>i%2?"<mark>"+esc(x)+"</mark>":esc(x)).join("")};
const dkey=v=>{const d=new Date(v);return isNaN(d)?"":ymd(d)};
const fdate=v=>{if(!v)return"—";const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v);if(m)return m[3]+"/"+m[2]+"/"+m[1];return new Date(v).toLocaleDateString("es-SV",{day:"2-digit",month:"2-digit",year:"numeric"})};
const ftime=v=>v?new Date(v).toLocaleTimeString("es-SV",{hour:"2-digit",minute:"2-digit"}):"";
const inicial=n=>esc((String(n||"?").trim()[0]||"?").toUpperCase());
const TIPO={inmediata:["Inmediata",""],cod:["Contra entrega","wa"],entrega_pendiente:["Pend. entrega","pu"],cobro_pendiente:["Pend. pago","or"]};
/* Venta «Pend. pago» ya pagada: se muestra «Cobrado ✓» (pedido del dueño, 28 dic 2026) */
const cobrada=v=>v&&v.tipo==="cobro_pendiente"&&v.estado==="completada"&&!(+v.pendiente_monto>0.004);
const tipoBdV=v=>cobrada(v)?`<span class="bd ok">Cobrado ✓</span>`:tipoBd(v.tipo);
const tipoBd=t=>`<span class="bd ${(TIPO[t]||TIPO.inmediata)[1]}">${(TIPO[t]||TIPO.inmediata)[0]}</span>`;
const pagoBd=m=>`<span class="bd ${m==="Transferencia"?"pu":m==="Tarjeta"?"bl2":m==="Mixto"?"wa":"ok"}">${esc(m==="Mixto"?"Varios pagos":m||"Efectivo")}</span>`;
/* Pago dividido (migración 106): «Efectivo $15.00 + Tarjeta $25.00» */
const pagoTxt=v=>v&&v.metodo_pago==="Mixto"&&v.pagos?Object.keys(v.pagos).map(k=>k+" "+$$(v.pagos[k])).join(" + "):(v&&v.metodo_pago)||"";
const pagoBdV=v=>v&&v.metodo_pago==="Mixto"&&v.pagos?`<span class="bd wa">${esc(pagoTxt(v))}</span>`:pagoBd(v&&v.metodo_pago);
/* reparte el total de una venta por forma de pago: [["ef",monto],…] */
const porForma=v=>{const k=m=>m==="Transferencia"?"tr":m==="Tarjeta"?"tj":"ef";return v.metodo_pago==="Mixto"&&v.pagos?Object.keys(v.pagos).map(m=>[k(m),+v.pagos[m]]):[[k(v.metodo_pago),+v.total]]};

/* ---------- sonidos (opcionales, nunca bloquean) ---------- */
let AC=null;
const snd=k=>{try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();const seq={beep:[[800,.08]],ok:[[600,.12],[800,.12]],err:[[220,.18],[180,.18]]}[k]||[];let t=AC.currentTime;
 seq.forEach(([f,d])=>{const o=AC.createOscillator(),g=AC.createGain();o.frequency.value=f;o.type="sine";o.connect(g);g.connect(AC.destination);g.gain.setValueAtTime(.25,t);g.gain.exponentialRampToValueAtTime(.01,t+d);o.start(t);o.stop(t+d);t+=d})}catch(e){}};

/* ---------- códigos de barras ---------- */
const bcc=new Map();
const bcUrl=code=>{if(!code)return"";if(bcc.has(code))return bcc.get(code);let u="";
 try{const c=document.createElement("canvas");JsBarcode(c,String(code),{format:"CODE128",width:2,height:40,displayValue:false});u=c.toDataURL("image/png")}catch(e){}
 if(bcc.size>500)bcc.delete(bcc.keys().next().value);bcc.set(code,u);return u};

/* ---------- acceso a datos ---------- */
const fetchAll=async mk=>{let out=[],from=0;for(;;){const {data,error}=await mk().range(from,from+999);if(error)throw error;out=out.concat(data);if(data.length<1000)break;from+=1000}return out};
const rpc=async(fn,args)=>{const {data,error}=await db.rpc(fn,args);if(error)throw new Error(error.message);return data};
const espera=async(fn,txt)=>{const o=$("ov"),casa=o.parentNode,sig=o.nextSibling;
 /* si hay una ventana abierta, el círculo de espera va dentro de ella (si no, queda escondido detrás) */
 const dl=[...document.querySelectorAll("dialog[open]")].pop();
 $("ovT").textContent=txt||"Procesando…";if(dl){dl.appendChild(o);o.classList.add("endlg")}o.classList.add("on");
 const soltar=()=>{o.classList.remove("on","endlg");if(dl&&o.parentNode!==casa)casa.insertBefore(o,sig&&sig.parentNode===casa?sig:null)};
 /* si algo tarda demasiado, la pantalla de espera se quita sola para que la app no quede bloqueada */
 const guardia=setTimeout(()=>{soltar();toast("Está tardando más de lo normal. Revisa tu conexión e intenta de nuevo.")},35000);
 try{return await fn()}catch(e){console.error(e);toast(/abort/i.test(e&&e.name||"")||/abort/i.test(e&&e.message||"")?"La conexión tardó demasiado. Intenta de nuevo.":/failed to fetch|networkerror|load failed/i.test(e&&e.message||"")?"Se perdió la conexión con el sistema. Revisa tu internet, recarga y mira si quedó guardado antes de intentar de nuevo.":(e.message||"Ocurrió un error"));snd("err");return undefined}finally{clearTimeout(guardia);soltar()}};
const lib=url=>lib.c[url]||(lib.c[url]=new Promise((ok,ko)=>{const s=document.createElement("script");s.src=url;s.onload=ok;s.onerror=()=>ko(new Error("No se pudo cargar una librería. Revisa tu conexión."));document.head.appendChild(s)}));lib.c={};

const S={prods:[],byId:new Map(),filt:[],page:1,size:1000,view:LS("dms_vw")||(matchMedia("(min-width:800px)").matches?"table":"cards"),
 multi:false,sel:new Map(),usb:false,tab:"inv",pt:"cod",pend:[],ventas:[],vShown:100,stamp:0,hist:[]};
try{S.hist=JSON.parse(LS("dms_hist2")||"[]")}catch(e){}

async function cargarProductos(){
 S.sv=await DAY.catsSinValor(true);
 const rows=await fetchAll(()=>db.from("productos").select("id,codigo,nombre,precio_venta,precio_costo,descuento_pct,stock,stock_minimo,foto_url,codigo_barras,descripcion,fecha_compra,created_at,publicar_tienda,categorias(nombre)").eq("activo",true).order("nombre"));
 let vs=[];try{vs=await fetchAll(()=>db.from("producto_variantes").select("*").order("orden").order("nombre"))}catch(e){}
 const VB={};vs.forEach(v=>(VB[v.producto_id]=VB[v.producto_id]||[]).push(v));
 const PVM={};try{const pr=await db.from("productos").select("id,preventa_llega").eq("preventa",true).eq("activo",true);(pr.data||[]).forEach(x=>PVM[x.id]=x)}catch(e){}
 if(ADM&&UR)await UR.cargarMapa();
 const RP={},RV={};try{const rr=await db.rpc("reservas_pedidos_linea");(rr.data||[]).forEach(r=>{RP[r.producto_id]=(RP[r.producto_id]||0)+r.cant;if(r.variante_id)RV[r.variante_id]=r.cant})}catch(e){}
 S.prods=[];S.all=[];S.byId=new Map();rows.forEach(p=>{p.res=RP[p.id]||0;if(PVM[p.id]){p.preventa=true;p.preventa_llega=PVM[p.id].preventa_llega}p.cat=p.categorias?p.categorias.nombre:"";p.fin=fin(p);p.dia=p.fecha_compra||dkey(p.created_at);
  S.prods.push(p);S.byId.set(p.id,p);const L=VB[p.id];if(!L){S.all.push(p);return}
  /* un producto con colores es UNO solo en la lista; al vender se elige el color */
  p.vars=[];let suma=0;
  L.forEach(v=>{suma+=v.stock;const e=Object.assign({},p,{id:p.id+"~"+v.id,real:p.id,vid:v.id,vnom:v.nombre,base:p,vars:null,res:RV[v.id]||0,nombre:p.nombre+" – "+v.nombre,stock:v.stock,codigo_barras:v.codigo_barras||p.codigo_barras,foto_url:v.foto_url||p.foto_url});p.vars.push(e);S.byId.set(e.id,e);S.all.push(e)});
  if(p.stock>suma){const e=Object.assign({},p,{id:p.id+"~0",real:p.id,vnom:"Sin color",base:p,vars:null,res:0,nombre:p.nombre+" – sin color",stock:p.stock-suma});p.vars.push(e);S.byId.set(e.id,e);S.all.push(e)}
  S.all.push(p)});
 S.stamp=Date.now();S.imgs=null;setTimeout(cargarImgs,800);
 const cats=[...new Set(S.prods.map(p=>p.cat).filter(Boolean))].sort(),cur=$("fCat").value;
 $("fCat").innerHTML='<option value="">Todas</option>'+(S.prods.some(p=>p.preventa)?'<option value="__pv">Preventa</option>':'')+cats.map(c=>`<option>${esc(c)}</option>`).join("");$("fCat").value=cur;
 stats()}
function stats(){
 const L=S.filtrado&&S.filt?S.filt:S.prods,lb=document.querySelector("#bEye")&&document.querySelector("#bEye").previousSibling;
 if(lb&&lb.nodeType===3)lb.textContent=S.filtrado?"Valor de lo filtrado":"Valor del inventario";
 const v=L.reduce((s,p)=>s+(S.sv&&S.sv.has((p.cat||"").trim().toLowerCase())?0:p.fin*(p.stock||0)),0);$("totalAmount").textContent=$$(v);
 $("nTotal").textContent=new Set(S.prods.map(p=>p.real||p.id)).size}
const SEL_ITEMS="id,cantidad,precio_unit,precio_original,descuento_pct,nombre,codigo,codigo_barras,producto_id,es_libre,foto_url,productos(foto_url,nombre,codigo,codigo_barras)";
async function cargarPend(){
 S.pend=await fetchAll(()=>db.from("ventas").select(`*,profiles!usuario_id(nombre),venta_items(${SEL_ITEMS})`)
  .or("estado.eq.pendiente,and(estado.eq.completada,tipo.in.(entrega_pendiente,cobro_pendiente),oculto_pendientes.eq.false)").order("created_at",{ascending:false}));
 S.env={};try{const ids=S.pend.filter(v=>v.tipo!=="cobro_pendiente").map(v=>v.id).slice(0,150);if(ids.length){const {data}=await db.from("envios").select("*").in("venta_id",ids).order("created_at",{ascending:false});(data||[]).forEach(e=>{if(!S.env[e.venta_id])S.env[e.venta_id]=e})}}catch(e){}
 badges();if(DAY.refrescarBadges)DAY.refrescarBadges()}
async function badges(){
 const pe=S.pend.filter(v=>v.estado==="pendiente");
 const n=t=>pe.filter(v=>v.tipo===t).length;
 $("nCod").textContent=n("cod");$("nEnt").textContent=n("entrega_pendiente");$("nCob").textContent=n("cobro_pendiente");
 const d0=new Date();d0.setHours(0,0,0,0);
 const {count}=await db.from("ventas").select("id",{count:"exact",head:true}).eq("estado","completada").gte("created_at",d0.toISOString());
 navBadge("pend",pe.length);navBadge("hoy",count||0)}
function navBadge(k,n){const b=document.querySelector(`#bnav [data-p="${k}"] .nb`);if(!b)return;b.textContent=n;b.classList.toggle("hidden",!n)}

/* ---------- diálogos ---------- */
function modal(title,html,o){o=o||{};
 const d=document.createElement("dialog");if(o.big)d.className="big";d.tabIndex=-1;
 d.innerHTML=`<div class="dh"><h2>${title}</h2><button class="x" type="button" data-x aria-label="Cerrar">×</button></div><div class="db">${html}</div>${o.foot?`<div class="df">${o.foot}</div>`:""}`;
 document.body.appendChild(d);
 if(o.foot&&/data-x[^>]*>\s*Cerrar\s*</.test(o.foot)){const x=d.querySelector(".dh .x");if(x)x.remove()}
 const api={el:d,q:s=>d.querySelector(s),close:()=>{try{d.close()}catch(e){}d.remove();o.onclose&&o.onclose()}};
 let sucio=false;
 d.addEventListener("input",()=>{sucio=true});d.addEventListener("change",()=>{sucio=true});
 /* tocar fuera de la ventana la cierra, salvo que ya hayas escrito o cambiado algo (para no perderlo por accidente) */
 d.addEventListener("click",e=>{if(e.target.closest("[data-x]")){api.close();return}
  if(e.target===d&&!sucio&&!o.fijo){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)api.close()}});
 d.addEventListener("cancel",e=>{e.preventDefault();api.close()});
 d.showModal();try{const fa=document.activeElement;if(fa&&fa!==d&&d.contains(fa)&&fa.matches("button,a"))d.focus({preventScroll:true})}catch(e){}return api}
function confirmar(texto,o){o=o||{};return new Promise(ok=>{let r=false;
 const m=modal(esc(o.titulo||"Confirmar"),`<div>${texto}</div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn ${o.peligro?"dg":""}" id="cfOk">${esc(o.ok||"Confirmar")}</button>`,onclose:()=>ok(r)});
 m.q("#cfOk").onclick=()=>{r=true;m.close()};setTimeout(()=>m.q("#cfOk").focus(),50)})}
/* Pide la contraseña de la cuenta (protege precios, stock y borrados) */
function pedirClave(motivo){/* El dueño y los principales no ponen contraseña (pedido del dueño 29 dic 2026) */if(window.DAY&&(DAY.principal||DAY.dueno))return Promise.resolve(true);return new Promise(ok=>{let r=false;
 const m=modal("Acceso restringido",`<p class="pw">${esc(motivo)} Ingresa tu contraseña para continuar:</p><input id="pwI" type="password" autocomplete="current-password" placeholder="Contraseña"><div class="err2" id="pwE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="pwOk">Continuar</button>`,onclose:()=>ok(r)});
 const go=async()=>{const b=m.q("#pwOk");b.disabled=true;m.q("#pwE").textContent="";
  const {error}=await db.auth.signInWithPassword({email:EMAIL,password:m.q("#pwI").value});b.disabled=false;
  if(error){m.q("#pwE").textContent="Contraseña incorrecta.";m.q("#pwI").value="";snd("err");return}r=true;m.close()};
 m.q("#pwOk").onclick=go;m.q("#pwI").addEventListener("keydown",e=>{if(e.key==="Enter")go()});setTimeout(()=>m.q("#pwI").focus(),50)})}
const soloAdmin=()=>{if(ADM)return true;toast("Esta acción es solo para el administrador.");return false};
function verImagen(src){if(!src)return;const m=modal("Imagen",`<img class="big2" src="${esc(src)}" alt="">`,{foot:""})}
function verBarras(code){const u=bcUrl(code);if(!u)return;modal("Código de barras",`<img class="bcbig" src="${u}" alt=""><p style="text-align:center;font:700 20px monospace;letter-spacing:2px">${esc(code)}</p>`,{foot:""})}

/* ---------- inventario: filtros y lista ---------- */
function addHist(q){q=q.trim();if(q.length<2)return;S.hist=[q].concat(S.hist.filter(h=>h!==q)).slice(0,8);LS("dms_hist2",JSON.stringify(S.hist));drawHist()}
function drawHist(){const h=$("hist");if(!S.hist.length){h.classList.remove("on");h.innerHTML="";return}
 h.classList.add("on");h.innerHTML="<span>Historial:</span>"+S.hist.map(x=>`<button type="button" data-h="${esc(x)}">${esc(x)}</button>`).join("")+'<button type="button" class="clr" data-clr>Limpiar</button>'}
function filtrar(keep){
 const q=$("fSearch").value.trim(),cat=$("fCat").value,mn=parseFloat($("fMin").value)||0,mx=parseFloat($("fMax").value)||Infinity,
  bc=$("fBar").value.trim().toLowerCase(),dt=$("fDate").value,low=$("fLow").checked,ql=norm(q),
  sh=ADM&&$("fShop")?$("fShop").value:"",ub=ADM&&UR&&$("fUrb")?$("fUrb").value:"";
 S.filt=S.prods.filter(p=>(!q||fuzzy(p.nombre,q)||norm(p.codigo).includes(ql)||(p.codigo_barras||"").toLowerCase().includes(q.toLowerCase()))&&(!cat||(cat==="__pv"?!!p.preventa:p.cat===cat))&&p.fin>=mn&&p.fin<=mx&&
  (!bc||(p.codigo_barras||"").toLowerCase().includes(bc))&&(!dt||p.dia===dt)&&(!low||p.stock<=0)
  &&(!sh||(sh==="si")===(p.publicar_tienda!==false))&&(!ub||(ub==="si")===!!UR.enUrbby(p.real||p.id)));
 if(cat==="__pv")S.filt.sort((a,b)=>String(a.preventa_llega||"9").localeCompare(String(b.preventa_llega||"9"))||a.nombre.localeCompare(b.nombre));
 /* Joyería fina al final, justo antes de los agotados (pedido del dueño, 28 dic 2026; igual que en la tienda) */
 else{const fina=p=>/^joyer[ií]a[\s-]+fina$/i.test(String(p.cat||"").trim()),nivel=p=>(p.stock>0||p.preventa)?(fina(p)?1:0):2;
  S.filt.sort((a,b)=>(nivel(a)-nivel(b))||String(b.created_at||"").localeCompare(String(a.created_at||""))||a.nombre.localeCompare(b.nombre))}
 if(!keep)S.page=1;
 const nf=[cat,mn,mx<Infinity,bc,dt,low,sh,ub].filter(Boolean).length;
 /* el valor del inventario se ajusta a lo que se ve con la búsqueda y los filtros (pedido del dueño 28 dic 2026) */
 S.filtrado=!!(q||nf);stats();$("fTog").textContent=nf?"Filtros ("+nf+")":"Filtros";$("fTog").classList.toggle("on",nf>0);
 pintarInv()}
const sIcon=p=>p.stock<=0?"zero":"";
const pvTxt=p=>{if(!p.preventa)return"";let f="";try{f=p.preventa_llega?" · llega "+new Date(p.preventa_llega+"T12:00:00").toLocaleDateString("es-SV",{day:"numeric",month:"short"}):""}catch(e){}return `<span class="rsv pvr">⏳ Preventa${esc(f)}</span>`};
const resTxt=p=>{const r=p.res||0;if(p.preventa)return pvTxt(p);if(r<1)return"";return r>=p.stock?`<a class="rsv" href="pedidos.html">Mira tus pedidos en línea</a>`:`<span class="rsv">Reservado: ${r} (pedidos en línea)</span>`};
const imgG=u=>`src="${esc(DAY.grande(u))}" data-fb="${esc(u)}" onerror="this.onerror=null;this.src=this.dataset.fb"`;
const thumb=(p,cls)=>p.foto_url?`<img class="${cls||"im"}" src="${esc(p.foto_url)}" alt="" loading="lazy" decoding="async" data-img="${esc(p.foto_url)}">`:`<div class="ph ${cls==="im"?"s":""}">${inicial(p.nombre)}</div>`;
/* variantes: miniaturas de sus fotos + «N variantes» (al vender se elige cuál, con su foto) */
const cols=p=>{if(!p.vars)return"";const L=p.vars.filter(v=>v.vnom!=="Sin color"),n=L.length||p.vars.length,ph=[...new Set((L.length?L:p.vars).map(v=>v.foto_url).filter(Boolean))].slice(0,5);
 return `<div class="colv" title="${esc(p.vars.map(v=>v.vnom+": "+v.stock).join(" · "))}">${ph.map(u=>`<img src="${esc(u)}" alt="" loading="lazy" decoding="async">`).join("")}<span>${n} variante${n===1?"":"s"}</span></div>`};
const selQ=p=>p.vars?p.vars.reduce((s,v)=>s+(S.sel.get(v.id)||0),0):(S.sel.get(p.id)||0);
function chk(p){return S.multi?`<label class="mchk"><input type="checkbox" data-a="sel" data-id="${p.id}" ${selQ(p)?"checked":""} ${p.stock<1?"disabled":""}> Vender${selQ(p)?` <b data-qs="${p.id}" class="qb">×${selQ(p)}</b>`:""}</label>`:""}
async function togTienda(p){const rid=p.real||p.id,nv=p.publicar_tienda===false;
 const {error}=await db.from("productos").update({publicar_tienda:nv}).eq("id",rid);
 if(error){toast(error.message.includes("publicar_tienda")?"Falta aplicar la migración 057 (se aplica sola desde GitHub).":error.message);return}
 [...S.all,...S.prods,...S.byId.values()].forEach(x=>{if((x.real||x.id)===rid)x.publicar_tienda=nv});filtrar(true);toast(nv?"Ahora se muestra en la tienda":"Oculto en la tienda")}
function chips(p){if(!ADM)return"";const t=p.publicar_tienda!==false,u=UR&&UR.enUrbby(p.real||p.id);return `<div class="pchp"><button class="chp ${t?"on":""}" data-a="shop" data-id="${p.id}" title="${t?"En la tienda en línea · tocar para ocultar":"Oculto en la tienda · tocar para mostrar"}" aria-label="Tienda"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 8V7a5 5 0 0 1 10 0v1h2.2a1 1 0 0 1 1 .9l1 11A2 2 0 0 1 19.2 22H4.8a2 2 0 0 1-2-2.1l1-11a1 1 0 0 1 1-.9zm2 0h6V7a3 3 0 0 0-6 0z"/></svg></button>${UR?`<button class="chp u ${u?"on":""}" data-a="urb" data-id="${p.id}" title="${u?"Publicado en Urbby · tocar para quitar":"No está en Urbby · tocar para publicar"}" aria-label="Urbby">Ü</button>`:""}</div>`}
function btnsCard(p){return `<button class="btn sm" data-a="sell" data-id="${p.id}" title="Vender">Vender</button>`+(ADM?`<button class="btn g sm aic" data-a="price" data-id="${p.id}" title="Editar precio" aria-label="Editar precio"><b>$</b></button><button class="btn g sm aic" data-a="stock" data-id="${p.id}" title="Editar stock" aria-label="Editar stock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg></button>`:"")}
function btns(p){return `<button class="btn sm" data-a="sell" data-id="${p.id}" title="Vender">Vender</button>`+(ADM?`<button class="btn g sm" data-a="price" data-id="${p.id}" title="Editar precio">Precio</button><button class="btn g sm" data-a="stock" data-id="${p.id}" title="Editar stock">Stock</button><button class="btn g sm tgt ${p.publicar_tienda===false?"shop-off":"shop-on"}" data-a="shop" data-id="${p.id}" title="Mostrar u ocultar este producto en la tienda en línea">${p.publicar_tienda===false?"Oculto":"Tienda"}</button>`+(UR?(u=>`<button class="btn g sm ubtn${u?" on":""}" data-a="urb" data-id="${p.id}" title="Publicar o quitar este producto de Urbby">Urbby${u?" ✓":""}</button>`)(UR.enUrbby(p.real||p.id)):""):"")}
function pintarInv(){
 const q=$("fSearch").value.trim(),tot=Math.max(1,Math.ceil(S.filt.length/S.size));if(S.page>tot)S.page=tot;
 const a=(S.page-1)*S.size,items=S.filt.slice(a,a+S.size);
 $("nShown").textContent=S.filt.length;
 document.querySelectorAll("#vt button").forEach(b=>b.classList.toggle("on",b.dataset.v===S.view));
 if(!items.length){$("invList").innerHTML=`<div class="empty card">${S.prods.length?"No hay productos con esos filtros.":"Aún no hay productos. Regístralos en Compra."}</div>`}
 else if(S.view==="table"){
  $("invList").innerHTML=`<div class="tw"><table class="tbl"><thead><tr><th>#</th><th>Imagen</th><th>Producto</th><th>Barras</th><th>Precio</th><th>Desc.</th><th>Final</th><th>Fecha</th><th>Stock</th><th>Categoría</th><th></th></tr></thead><tbody>`+
  items.map((p,i)=>`<tr data-id="${p.id}" id="row-${a+i+1}"><td>${chk(p)}${a+i+1}</td><td>${thumb(p,"im")}</td><td>${hl(p.nombre,q)}<br><small style="color:var(--mute)">${esc(p.codigo||"")}</small>${cols(p)}</td>
   <td>${p.codigo_barras?`<img class="bc" src="${bcUrl(p.codigo_barras)}" alt="" data-bar="${esc(p.codigo_barras)}">`:"—"}</td>
   <td>${$$(p.precio_venta)}</td><td>${p.descuento_pct>0?`<span class="dsc">${p.descuento_pct}%</span>`:"—"}</td><td><b>${$$(p.fin)}</b></td><td>${fdate(p.dia)}</td>
   <td class="${sIcon(p)}">${p.stock}${resTxt(p)?`<br>${resTxt(p)}`:""}</td><td>${esc(p.cat||"—")}</td><td><div class="ac">${btns(p)}</div></td></tr>`).join("")+`</tbody></table></div>`}
 else{
  $("invList").innerHTML=`<div class="pg">`+items.map((p,i)=>`<div class="pc" data-id="${p.id}" id="card-${a+i+1}">${thumb(p,"ph")}
   <div class="pb">${chk(p)}<b class="n">${hl(p.nombre,q)}</b>${cols(p)}
   <div class="mt"><small class="${sIcon(p)}">Stock: ${p.stock}</small>${resTxt(p)}</div>
   <div class="prl"><div class="pr">${$$(p.fin)}</div>${chips(p)}</div><div class="ac acb">${btnsCard(p)}</div></div></div>`).join("")+`</div>`;
}
 const pgH=tot>1?`<button class="btn g sm" data-pg="-1" ${S.page<=1?"disabled":""}>‹ Anterior</button><span>Página ${S.page} de ${tot}</span><button class="btn g sm" data-pg="1" ${S.page>=tot?"disabled":""}>Siguiente ›</button>`:"";$("pagerTop").innerHTML=pgH;
 $("pager").innerHTML=tot>1?`<button class="btn g sm" data-pg="-1" ${S.page<=1?"disabled":""}>‹ Anterior</button><span>Página ${S.page} de ${tot}</span><button class="btn g sm" data-pg="1" ${S.page>=tot?"disabled":""}>Siguiente ›</button>`:"";
 resumenMulti()}

/* ---------- detalle del producto ---------- */
/* Fotos de todos los productos, pedidas una vez en segundo plano para que la ventana del producto abra al instante y completa */
async function cargarImgs(){
 if(S.imgs)return S.imgs;if(cargarImgs.p)return cargarImgs.p;
 cargarImgs.p=fetchAll(()=>db.from("producto_imagenes").select("producto_id,url,thumb_url,orden").order("orden")).then(L=>{const M=new Map();L.forEach(i=>{const a=M.get(i.producto_id)||[];a.push(i);M.set(i.producto_id,a)});S.imgs=M;return M}).catch(()=>null).finally(()=>{cargarImgs.p=null});
 return cargarImgs.p}
function detalle(p){
 /* Ventana del producto compacta (pedido del dueño, 27 dic 2026): foto en la esquina, datos al lado y el resto en recuadros pequeños.
    Abre al instante (28 dic 2026): usa las fotos ya guardadas (S.imgs); si aún no llegan, deja reservado el espacio de las miniaturas para que no brinque */
 const pid=p.real||p.id;let fotos=S.imgs?(S.imgs.get(pid)||[]):null;
 const dsc=+p.descuento_pct||0,cel=(l,v,c)=>`<div${c?` class="${c}"`:""}><span>${esc(l)}</span><b>${v}</b></div>`;
 const thumbs=F=>F&&F.length>1?F.map((i,k)=>`<img src="${esc(i.thumb_url||i.url)}" data-full="${esc(i.url)}" alt=""${k?"":' class="on"'}>`).join(""):"";
 const f0=fotos&&fotos[0],src0=p.foto_url||(f0?(f0.thumb_url||f0.url):"");
 const mainH=src0?`<img class="main" id="dgM" src="${esc(src0)}"${f0?` data-full="${esc(f0.url)}"`:""} alt="">`:`<div class="main ph" id="dgM">${inicial(p.nombre)}</div>`;
 const m=modal(esc(p.nombre),`<div class="dx"><div class="dxf">${mainH}<div class="th" id="dgT"${fotos?"":' style="min-height:39px"'}>${thumbs(fotos)}</div></div>
  <div class="dxi"><small>SKU: ${esc(p.codigo||"")}</small><div class="dxp"><b>${$$(p.fin)}</b>${dsc>0?`<s>${$$(p.precio_venta)}</s><span class="dtag">−${dsc}%</span>`:""}</div>
  <div class="dxs ${p.stock_minimo&&p.stock<=p.stock_minimo?"low":""}">Stock: ${p.stock} unid.${p.stock_minimo?` (mínimo ${p.stock_minimo})`:""}</div><div class="dxc">${esc(p.cat||"N/A")}</div></div></div>
  <div class="dxg">${cel("Precio",$$(p.precio_venta))}${cel("Descuento",dsc+"%")}${cel("Valor del stock (precio final)",$$(p.fin*p.stock))}${cel("Fecha",esc(fdate(p.dia)))}
  ${cel("Código de barras",esc(p.codigo_barras||"N/A")+(p.codigo_barras?`<img class="bcs" src="${bcUrl(p.codigo_barras)}" alt="" data-bar="${esc(p.codigo_barras)}">`:""),"w")}</div>
  <p class="dxd">${esc(p.descripcion||"Sin descripción disponible.")}</p>`,
  {foot:`<button class="btn g" data-x>Cerrar</button><button class="btn" id="dgSell">Vender</button>`});
 m.el.classList.add("dxm");
 m.q("#dgSell").onclick=()=>{m.close();abrirVenta(p)};
 m.el.addEventListener("click",e=>{const b=e.target.closest("[data-bar]");if(b)verBarras(b.dataset.bar);if(e.target.id==="dgM"&&e.target.tagName==="IMG")verImagen(e.target.dataset.full||e.target.src)});
 m.q("#dgT").addEventListener("click",e=>{const i=e.target.closest("img");if(!i)return;const M=m.q("#dgM");if(M.tagName!=="IMG")return;M.src=i.src;M.dataset.full=i.dataset.full;m.q("#dgT").querySelectorAll("img").forEach(x=>x.classList.toggle("on",x===i))});
 /* si las fotos aún no habían llegado, se completan solo las miniaturas (la foto grande ya está puesta y no se vuelve a cargar) */
 if(!fotos)(async()=>{let F=null;const M0=await cargarImgs();if(M0)F=M0.get(pid)||[];
  else{try{const {data}=await db.from("producto_imagenes").select("url,thumb_url").eq("producto_id",pid).order("orden");F=data||[]}catch(e){F=[]}}
  if(!m.el.isConnected)return;const T=m.q("#dgT"),M=m.q("#dgM"),g=F[0];T.innerHTML=thumbs(F);T.style.minHeight="";
  if(g){if(M.tagName==="IMG")M.dataset.full=g.url;else{const im=Object.assign(document.createElement("img"),{className:"main",id:"dgM",src:g.thumb_url||g.url,alt:""});im.dataset.full=g.url;M.replaceWith(im)}}})()}

/* ---------- editar precio / stock (administrador + contraseña) ---------- */
async function editarPrecio(p){
 if(!soloAdmin())return;if(!await pedirClave("Vas a cambiar el precio de este producto."))return;
 const m=modal("Editar precio",`<label>Producto</label><input value="${esc(p.nombre)}" readonly><label>Precio actual</label><input value="${$$(p.precio_venta)}" readonly>
  <label for="npP">Nuevo precio de venta</label><div class="ig"><span>$</span><input id="npP" type="number" step="0.01" min="0" value="${p.precio_venta}"></div>
  ${p.descuento_pct>0?`<small class="h" style="color:var(--mute)">El descuento de ${p.descuento_pct}% se aplica sobre este precio.</small>`:""}<div class="err2" id="npE"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="npOk">Guardar</button>`});
 m.q("#npOk").onclick=async()=>{const v=parseFloat(m.q("#npP").value);if(isNaN(v)||v<0){m.q("#npE").textContent="Precio inválido";return}
  const ok=await espera(async()=>{const {error}=await db.from("productos").update({precio_venta:r2(v)}).eq("id",p.real||p.id);if(error)throw error;return true});
  if(ok){S.all.forEach(x=>{if((x.real||x.id)===(p.real||p.id)){x.precio_venta=r2(v);x.fin=fin(x)}});m.close();filtrar(true);stats();toast("Precio actualizado");snd("ok")}}}
async function editarStock(p){
 if(p.vars){toast("Este producto tiene colores: edita el stock de cada color en Compra → Inventario → Editar.");return}
 if(!soloAdmin())return;if(!await pedirClave("Vas a cambiar la cantidad en stock de este producto."))return;
 const m=modal("Editar stock",`<label>Producto</label><input value="${esc(p.nombre)}" readonly><label>Stock actual</label><input value="${p.stock}" readonly>
  <label for="nsS">Nuevo stock</label><input id="nsS" type="number" min="0" step="1" value="${p.stock}"><div class="err2" id="nsE"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="nsOk">Guardar</button>`});
 m.q("#nsOk").onclick=async()=>{const v=parseInt(m.q("#nsS").value,10);if(isNaN(v)||v<0){m.q("#nsE").textContent="Stock inválido";return}
  const ok=await espera(async()=>{await ajustarStock(p,v,"Ajuste manual desde Almacenamiento");return true});
  if(ok){m.close();filtrar(true);stats();toast("Stock actualizado");snd("ok")}}}
async function ajustarStock(p,nuevo,nota){const d=nuevo-p.stock;if(!d)return;
 await rpc("registrar_movimiento",{p_producto:p.real||p.id,p_tipo:d>0?"entrada":"salida",p_cantidad:Math.abs(d),p_nota:nota});
 if(p.vid){const {error}=await db.from("producto_variantes").update({stock:nuevo}).eq("id",p.vid);if(error)throw new Error(error.message)}p.stock=nuevo}

/* clientes guardados para autocompletar */
(async()=>{try{const{data}=await DAY.db.from("clientes").select("nombre").order("nombre").limit(500);
 if(data&&data.length){const d=document.createElement("datalist");d.id="dlCli";d.innerHTML=data.map(c=>`<option value="${esc(c.nombre)}">`).join("");document.body.appendChild(d)}}catch(e){}})();
/* ---------- formulario de tipo de venta (compartido por venta, rápida y múltiple) ---------- */
const INP=(n,ph,extra)=>`<div class="ig"><span>$</span><input name="${n}" type="number" min="0" step="0.01" placeholder="${ph||"0.00"}" ${extra||""}></div>`;
/* íconos de los menús desplegables de la venta */
const VI={inmediata:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
 cod:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 6h13v10H1zM14 10h4l3 3v3h-7"/><circle cx="5" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
 entrega_pendiente:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>',
 cobro_pendiente:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
 Efectivo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
 Transferencia:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10 12 4l9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18"/></svg>',
 Tarjeta:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>',
 Mixto:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h11M4 7l3-3M4 7l3 3M20 17H9M20 17l-3-3M20 17l-3 3"/></svg>',
 bar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5v14M8 5v14M11 5v14M15 5v14M18 5v14M20 5v14"/></svg>'};
function optHTML(){return `
 <div class="vsel">
  <div class="vdd" data-dd="ty"><button type="button" class="vdt" data-ddt aria-haspopup="listbox" aria-expanded="false"><span class="vdi" data-ddi>${VI.inmediata}</span><span class="vdx"><small>Tipo de venta</small><b data-ddv>Inmediata</b></span><em aria-hidden="true">▾</em></button>
   <div class="vpop" role="listbox">${[["inmediata","Inmediata","Se lo lleva ya"],["cod","Contra entrega","Paga al recibir"],["entrega_pendiente","Pend. entrega","Pagó, falta entregar"],["cobro_pendiente","Pend. pago","Se lo lleva y debe"]].map(([k,t,d],i)=>`<button type="button" data-ty="${k}"${i?"":' class="on"'}><span class="vdi">${VI[k]}</span><span class="vdx"><b>${t}</b><small>${d}</small></span></button>`).join("")}</div></div>
  <div class="vdd" data-dd="pm"><button type="button" class="vdt" data-ddt aria-haspopup="listbox" aria-expanded="false"><span class="vdi" data-ddi>${VI.Transferencia}</span><span class="vdx"><small>Pago</small><b data-ddv>Transferencia</b></span><em aria-hidden="true">▾</em></button>
   <div class="vpop" role="listbox">${[["Efectivo"],["Transferencia"],["Tarjeta"],["Mixto","Varios pagos","Parte y parte (ej. efectivo + tarjeta)"]].map(([k,t,d],i)=>`<button type="button" data-pm="${k}"${k==="Transferencia"?' class="on"':""}><span class="vdi">${VI[k]}</span><span class="vdx"><b>${t||k}</b>${d?`<small>${d}</small>`:""}</span></button>`).join("")}</div></div>
 </div>
 <div data-dnw></div>
 <div class="cfg hidden" data-cfg="cash"><input type="hidden" name="recibe" value=""><button type="button" class="cashb" data-cashb><span data-cashs>Cambio</span></button></div>
 <div class="cfg hidden" data-cfg="mix"><label>Pagos</label><div class="pgl" data-pgl></div><button type="button" class="pga" data-pgadd>+ Agregar otro pago</button><div class="pgs" data-pgs></div></div>
 <div class="cfg hidden" data-cfg="cod"><div class="fg">
  <div class="full"><label>¿Quién paga la comisión?</label><div class="tp"><button type="button" data-who="client" class="on">El cliente</button><button type="button" data-who="we">Nosotros</button></div></div>
  <div><label>Envío</label>${INP("envio")}</div><div><label>Seguro</label>${INP("seguro")}</div>
  <div><label>Tipo de comisión</label><select name="ctipo"><option value="percentage">Porcentaje (%)</option><option value="fixed">Monto fijo ($)</option></select></div>
  <div><label data-clab>Comisión (%)</label><input name="cval" type="number" min="0" step="0.01" placeholder="0"></div></div></div>
 <div class="cfg hidden" data-cfg="entrega_pendiente"><div class="fg"><div><label>Envío</label>${INP("envio2")}</div><div><label>Comisión (%)</label><input name="cval2" type="number" min="0" max="100" step="0.01" placeholder="0"></div></div></div>
 <div class="cfg hidden" data-cfg="cobro_pendiente"><div class="fg"><div class="full"><label>Monto abonado</label>${INP("abono")}</div></div></div>
 <div class="cli0" data-cli><button type="button" class="btn g sm" data-addcli>+ Agregar cliente</button><span data-clichip class="cchw"></span><button type="button" class="btn g sm hidden" data-vdb title="A quién se le cuenta la venta">Venta de: <b data-vdn>Tú</b></button></div><div data-clifac></div>
 <div class="calc" data-calc></div><div class="err2" data-err role="alert"></div>`}

/* elegir o crear cliente desde la venta */
/* «Clientes varios» (migración 105): cliente general para ventas a personas no registradas */
let _varios=null;
async function clienteVarios(){try{const {data}=await DAY.db.from("clientes").select("id,nombre,telefono,correo,documento,direccion").eq("generico",true).limit(1).maybeSingle();if(data)_varios={id:data.id,nombre:data.nombre,telefono:data.telefono,correo:data.correo,documento:data.documento,direccion:data.direccion,generico:true}}catch(e){}return _varios?Object.assign({},_varios):null}
/* «Venta de» como ventana con buscador (pedido del dueño 29 dic 2026): nombre o ID de 4 dígitos */
function elegirVendedor(act){return new Promise(async res=>{const L=await equipoVend();let hecho=false;const fin=v=>{if(hecho)return;hecho=true;res(v)};
 const me=DAY.me||{};
 const m=modal("Venta de",`<p class="hint" style="margin:0 0 8px">¿A quién se le cuenta esta venta? Suma a su meta y sale a su nombre.</p><input id="evQ" type="search" placeholder="Buscar por nombre o ID…" autocomplete="off"><div class="ecl" id="evL"></div>`,{onclose:()=>fin(null)});
 const pint=()=>{const t=norm(m.q("#evQ").value);const R=L.filter(u=>!t||norm((u.nombre||"")+" "+(u.codigo||"")).includes(t));
  m.q("#evL").innerHTML=R.length?R.map(u=>`<button type="button" class="eco${u.id===act?" on":""}" data-u="${u.id}"><b>${esc(nom(u.nombre||"Sin nombre"))}${u.id===act?" ✓":""}</b><small>${[u.id===me.id?"Tú":"",u.codigo?"ID "+esc(u.codigo):"",u.rol==="admin"?"Administrador":u.rol==="vendedor"?"Vendedor":""].filter(Boolean).join(" · ")}</small></button>`).join(""):'<p class="hint">Sin resultados.</p>'};
 pint();m.q("#evQ").addEventListener("input",pint);
 m.el.addEventListener("click",e=>{const b=e.target.closest("[data-u]");if(b){const u=L.find(x=>x.id===b.dataset.u);if(u){fin(u);m.close()}}})})}
function elegirCliente(){return new Promise(async res=>{
 let L=[];try{const {data}=await DAY.db.from("clientes").select("id,nombre,telefono,codigo,correo,documento,direccion,generico").order("nombre").limit(1000);L=(data||[]).sort((a,b)=>(b.generico?1:0)-(a.generico?1:0))}catch(e){}
 let hecho=false;const fin=v=>{if(hecho)return;hecho=true;res(v)};
 const m=modal("Cliente",`<input id="ecQ" type="search" placeholder="Buscar cliente…" autocomplete="off"><div class="ecl" id="ecL"></div>
  <details class="ecn"><summary>+ Nuevo cliente</summary>${DAY.hayContactos&&DAY.hayContactos()?'<button type="button" class="btn g sm" id="enCt" style="margin:8px 0 0">📇 Desde mis contactos</button>':""}<div class="fg"><div class="full"><label>Nombre *</label><input id="enN" maxlength="100" autocomplete="off"></div><div><label>Teléfono</label><input id="enT" type="tel" maxlength="30" inputmode="tel"></div><div><label>Correo</label><input id="enC" type="email" maxlength="100"></div></div><div class="err2" id="enE" role="alert"></div><button class="btn" id="enOk" type="button" style="margin-top:8px">Guardar cliente</button></details>`,{onclose:()=>fin(null)});
 const pint=()=>{const t=norm(m.q("#ecQ").value);const R=L.filter(c=>!t||norm(c.nombre+" "+(c.telefono||"")+" "+(c.codigo||"")).includes(t)).slice(0,30);
  m.q("#ecL").innerHTML=R.length?R.map(c=>`<button type="button" class="eco${c.generico?" gen":""}" data-i="${c.id}"><b>${c.generico?"👥 ":""}${esc(nom(c.nombre))}</b><small>${c.generico?"Cuando el cliente no está registrado":esc([c.codigo,c.telefono].filter(Boolean).join(" · "))}</small></button>`).join(""):'<p class="hint">Sin resultados. Crea uno nuevo abajo.</p>'};
 pint();m.q("#ecQ").addEventListener("input",pint);
 m.el.addEventListener("click",e=>{const b=e.target.closest("[data-i]");if(b){const c=L.find(x=>x.id===b.dataset.i);if(c){fin({id:c.id,nombre:c.nombre,telefono:c.telefono,correo:c.correo,documento:c.documento,direccion:c.direccion,generico:!!c.generico});m.close()}}});
 if(m.q("#enCt"))m.q("#enCt").onclick=async()=>{const R=await DAY.elegirContactos(false);if(!R||!R[0])return;const k=R[0];
  if(k.nombre)m.q("#enN").value=k.nombre;if(k.telefono)m.q("#enT").value=k.telefono;if(k.correo)m.q("#enC").value=k.correo;m.q("#enE").textContent=""};
 m.q("#enOk").onclick=async()=>{const n=nom(m.q("#enN").value.trim());if(!n){m.q("#enE").textContent="Escribe el nombre del cliente.";return}
  const dg=t=>String(t||"").replace(/\D/g,"").slice(-8),tn=dg(m.q("#enT").value);
  const dup=L.find(x=>norm(x.nombre)===norm(n)||(tn.length===8&&dg(x.telefono)===tn));if(dup){m.q("#enE").textContent="Ya existe «"+dup.nombre+"». Elígelo de la lista.";return}
  const {data,error}=await DAY.db.from("clientes").insert({nombre:n,telefono:m.q("#enT").value.trim()||null,correo:m.q("#enC").value.trim()||null}).select("id,nombre,telefono,correo").single();
  if(error){m.q("#enE").textContent=error.message;return}
  const nc=Array.isArray(data)?data[0]:data;if(!nc||!nc.id){m.q("#enE").textContent="No se pudo guardar el cliente. Intenta de nuevo.";return}
  toast("Cliente guardado");fin({id:nc.id,nombre:nc.nombre||n,telefono:nc.telefono,correo:nc.correo});m.close()}})}
let _equipo=null;
async function equipoVend(){if(_equipo)return _equipo;try{const {data,error}=await DAY.db.rpc("equipo_vendedores");if(!error&&Array.isArray(data))_equipo=data}catch(e){}return _equipo||[]}
function optForm(root,getSub,onChange){
 const st={ty:"inmediata",pm:"Transferencia",who:"client",cli:null,vd:null,pagos:[{m:"Efectivo",v:"",a:false},{m:"Tarjeta",v:"",a:true}]},q=s=>root.querySelector(s);
 const val=n=>{const v=q(`[name=${n}]`).value.trim(),x=v===""?0:Number(v);if(!isFinite(x)||x<0)throw new Error("Revisa los importes: deben ser números válidos y no negativos.");return x};
 function read(){
  const o={tipo:st.ty,metodo:st.pm,envio:0,comision_tipo:"percentage",comision_valor:0,quien_paga:"client",seguro:0,cliente:"",cliente_id:null,abonado:0};
  if(st.ty==="cod"){o.envio=val("envio");o.seguro=val("seguro");o.comision_tipo=q("[name=ctipo]").value;o.comision_valor=val("cval");o.quien_paga=st.who}
  else if(st.ty==="entrega_pendiente"){o.envio=val("envio2");o.comision_valor=val("cval2")}
  else if(st.ty==="cobro_pendiente"){o.abonado=val("abono")}
  if(st.cli){o.cliente=st.cli.nombre;o.cliente_id=st.cli.id}
  if(st.vd&&st.vd!==me.id)o.vendedor_id=st.vd;
  /* a dónde entró el dinero (migración 144) */
  if(st.ty!=="cod"&&window.DIN){const d=DIN.leer(q("[data-dnw]"));if(DIN.hay(d))o.destino=d}
  if(st.ty==="inmediata"&&st.pm==="Mixto"){o.metodo="Mixto";o.pagos=st.pagos.map(x=>({metodo:x.m,monto:r2(+x.v||0)}))}
  if(o.comision_tipo==="percentage"&&o.comision_valor>100)throw new Error("La comisión porcentual no puede superar el 100%.");
  return o}
 const tot=(subC,o)=>{const env=cents(o.envio),seg=cents(o.seguro);let com=0;
  if(o.tipo==="cod"||o.tipo==="entrega_pendiente")com=o.comision_tipo==="fixed"?cents(o.comision_valor):Math.round(subC*o.comision_valor/100);
  let total=subC;if(o.tipo==="cod")total=subC+env+seg+(o.quien_paga==="we"?-com:com);else if(o.tipo==="entrega_pendiente")total=subC+env+com;
  return {env,seg,com,total,paid:cents(o.abonado),pend:Math.max(0,subC-cents(o.abonado))}};
 function check(){const o=read(),s=getSub(),t=tot(s,o);
  if(t.total<0)throw new Error("La comisión no puede producir un total negativo.");
  if(o.metodo==="Mixto"){if(o.pagos.length<2)throw new Error("Agrega al menos dos pagos.");if(o.pagos.some(x=>!(x.monto>0)))throw new Error("Escribe el monto de cada pago.");
   const sp=o.pagos.reduce((a,x)=>a+cents(x.monto),0);if(sp!==t.total)throw new Error(sp<t.total?"Faltan "+$$((t.total-sp)/100)+" por pagar.":"Los pagos pasan del total por "+$$((sp-t.total)/100)+".")}
  if(o.tipo==="cobro_pendiente"){if(!o.cliente)throw new Error("Agrega el cliente que debe el saldo.");if(st.cli&&st.cli.generico)throw new Error("Una deuda no puede quedar a «Clientes varios»: elige o crea al cliente que debe.");if(t.paid>=s)throw new Error("El abono debe ser mayor o igual a cero y menor que el total.")}
  return {o,t}}
 function calc(){const box=q("[data-calc]"),er=q("[data-err]");
  try{const o=read(),s=getSub(),t=tot(s,o),m=c=>$$(c/100),rows=[["Subtotal",m(s)]];
   if(o.tipo==="cod"||o.tipo==="entrega_pendiente"){rows.push(["Envío",m(t.env)]);rows.push(["Comisión"+(o.tipo==="cod"&&o.quien_paga==="we"?" (se descuenta)":""),m(t.com)])}
   if(o.tipo==="cod")rows.push(["Seguro",m(t.seg)]);
   if(o.tipo==="cobro_pendiente"){rows.push(["Abonado",m(t.paid)]);rows.push(["Pendiente por cobrar",m(t.pend)])}
   const lab=o.tipo==="cod"||o.tipo==="entrega_pendiente"?"Total a cobrar":"Total";
   box.innerHTML=rows.map(r=>`<div><span>${r[0]}</span><span>${r[1]}</span></div>`).join("")+`<div class="t"><span>${lab}</span><b>${m(t.total)}</b></div>`;er.textContent="";
   const cs=q("[data-cashs]");if(cs){const rc=cents(+q("[name=recibe]").value||0);cs.innerHTML=rc>0?(rc>=t.total?`Cambio <b style="color:var(--ok)">${m(rc-t.total)}</b>`:`<b style="color:var(--bad,#b3261e)">Faltan ${m(t.total-rc)}</b>`):"Cambio"}
   const cb=q("[data-cambio]");if(cb){const rc=cents(+q("[name=recibe]").value||0);cb.innerHTML=o.tipo==="inmediata"&&o.metodo==="Efectivo"&&rc>0?(rc>=t.total?`Cambio a devolver: <b style="color:var(--ok)">${m(rc-t.total)}</b>`:`<b style="color:var(--bad,#b3261e)">Faltan ${m(t.total-rc)}</b>`):""}
   q("[data-clab]").textContent=o.comision_tipo==="fixed"?"Comisión ($)":"Comisión (%)";
   if(o.metodo==="Mixto")estPg();
   onChange&&onChange(t,o,true);return {o,t}}
  catch(e){er.textContent=e.message;box.innerHTML="";onChange&&onChange(null,null,false);return null}}
 /* menú «Lo recibió / Entró a» según el pago (opción B, migración 144) */
 const pintDn=()=>{const w=q("[data-dnw]");if(!w||!window.DIN)return;const k=st.ty==="cod"?"":(st.ty==="inmediata"&&st.pm==="Mixto"?"Mixto":st.pm==="Mixto"?"Efectivo":st.pm);if(w.dataset.k===k&&w.innerHTML)return;w.dataset.k=k;w.innerHTML=k?DIN.html(k):""};
 if(window.DIN)DIN.cargar().then(pintDn);
 const cfgVis=()=>{pintDn();const BV=q("[data-varios]");if(BV)BV.classList.toggle("hidden",!!st.cli||st.ty==="cobro_pendiente");const B=q("[data-addcli]");if(B&&!st.cli)B.textContent=st.ty==="cobro_pendiente"?"+ Agregar cliente (obligatorio)":"+ Agregar cliente";if(st.pm==="Mixto"&&st.ty!=="inmediata"){const e=q('[data-pm="Efectivo"]');if(e){e.click();return}}
  const om=q('.vpop [data-pm="Mixto"]');if(om)om.classList.toggle("hidden",st.ty!=="inmediata");
  root.querySelectorAll("[data-cfg]").forEach(c=>c.classList.toggle("hidden",c.dataset.cfg==="cash"?!(st.ty==="inmediata"&&st.pm==="Efectivo"):c.dataset.cfg==="mix"?!(st.ty==="inmediata"&&st.pm==="Mixto"):c.dataset.cfg!==st.ty));if(st.ty==="inmediata"&&st.pm==="Mixto")pintPg()};
 /* lista de pagos (pago dividido) */
 const FP=["Efectivo","Transferencia","Tarjeta"];
 const pintPg=()=>{const L=q("[data-pgl]");if(!L)return;L.innerHTML=st.pagos.map((x,i)=>`<div class="pgr" data-i="${i}"><select data-pgm aria-label="Forma de pago">${FP.map(f=>`<option${f===x.m?" selected":""}>${f}</option>`).join("")}</select><div class="ig"><span>$</span><input data-pgv type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${x.v}"></div><button type="button" class="pgx" data-pgx aria-label="Quitar pago"${st.pagos.length<=2?" disabled":""}>✕</button></div>`).join("");q("[data-pgadd]").classList.toggle("hidden",st.pagos.length>=4);estPg()};
 const estPg=()=>{const s=q("[data-pgs]");if(!s)return;let tot=0;try{tot=tot2()}catch(e){}const sp=st.pagos.reduce((a,x)=>a+cents(+x.v||0),0);
  s.innerHTML=tot?`<span>Pagado ${$$(sp/100)} de ${$$(tot/100)}</span>${sp===tot?'<b class="ok">Completo ✓</b>':sp<tot?`<b class="no">Faltan ${$$((tot-sp)/100)}</b>`:`<b class="no">Sobran ${$$((sp-tot)/100)}</b>`}`:""};
 const tot2=()=>{const o=read();o.metodo="Efectivo";return tot(getSub(),o).total};
 /* con dos pagos, al escribir uno el otro se completa solo con lo que falta */
 const autoResto=i=>{if(st.pagos.length!==2)return;const j=1-i,o=st.pagos[j];if(!o.a&&o.v!=="")return;let t=0;try{t=tot2()}catch(e){return}const r=t-cents(+st.pagos[i].v||0);o.v=r>0?(r/100).toFixed(2):"";o.a=true;const inp=root.querySelector(`.pgr[data-i="${j}"] [data-pgv]`);if(inp)inp.value=o.v};
 root.addEventListener("input",e=>{const v=e.target.closest("[data-pgv]");if(!v)return;const i=+v.closest(".pgr").dataset.i;st.pagos[i].v=v.value;st.pagos[i].a=false;autoResto(i);estPg()},true);
 root.addEventListener("change",e=>{const m=e.target.closest("[data-pgm]");if(m){st.pagos[+m.closest(".pgr").dataset.i].m=m.value;estPg()}},true);
 root.addEventListener("click",e=>{if(e.target.closest("[data-pgadd]")){if(st.pagos.length<4){const usados=st.pagos.map(x=>x.m);st.pagos.push({m:FP.find(f=>!usados.includes(f))||"Efectivo",v:"",a:false});pintPg();calc()}return}
  const x=e.target.closest("[data-pgx]");if(x&&st.pagos.length>2){st.pagos.splice(+x.closest(".pgr").dataset.i,1);pintPg();calc()}});
 root.addEventListener("click",e=>{
  const qc=e.target.closest("[data-qc]");
  /* «Efectivo recibido» en ventana aparte (pedido del dueño 29 dic 2026) */
  if(e.target.closest("[data-cashb]")){const r0=calc();const tot=r0?r0.t.total:0,inp=q("[name=recibe]"),mm=v=>"$"+(v/100).toFixed(2);
   const w=modal("Efectivo recibido",`<p class="hint" style="margin:0 0 8px">Total: <b>${mm(tot)}</b></p><div class="ig"><span>$</span><input id="crI" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(inp.value)}"></div>
    <div class="qc" style="margin-top:10px"><button type="button" data-q="x">Exacto</button><button type="button" data-q="5">$5</button><button type="button" data-q="10">$10</button><button type="button" data-q="20">$20</button><button type="button" data-q="50">$50</button><button type="button" data-q="100">$100</button></div>
    <div class="cambio" id="crC" style="margin-top:10px;min-height:22px"></div>`,{foot:`<button class="btn g" type="button" id="crQ">Quitar</button><button class="btn" type="button" id="crOk">Listo</button>`});
   const I=w.q("#crI"),pc=()=>{const rc=Math.round((+I.value||0)*100);w.q("#crC").innerHTML=rc>0?(rc>=tot?`Cambio a devolver: <b style="color:var(--ok)">${mm(rc-tot)}</b>`:`<b style="color:var(--bad,#b3261e)">Faltan ${mm(tot-rc)}</b>`):""};
   I.addEventListener("input",pc);pc();
   w.el.addEventListener("click",ev=>{const b=ev.target.closest("[data-q]");if(!b)return;I.value=b.dataset.q==="x"?(tot/100).toFixed(2):b.dataset.q;pc()});
   const fin=v=>{inp.value=v;calc();w.close()};w.q("#crOk").onclick=()=>fin(+I.value>0?(+I.value).toFixed(2):"");w.q("#crQ").onclick=()=>fin("");
   setTimeout(()=>{try{I.focus()}catch(x){}},150);return}
  if(qc){const inp=q("[name=recibe]");if(qc.dataset.qc==="x"){const r=calc();if(r)inp.value=(r.t.total/100).toFixed(2)}else inp.value=qc.dataset.qc;calc();return}
  const ty=e.target.closest("[data-ty]"),pm=e.target.closest("[data-pm]"),wh=e.target.closest("[data-who]");
  if(ty){st.ty=ty.dataset.ty;root.querySelectorAll("[data-ty]").forEach(b=>b.classList.toggle("on",b===ty));
   cfgVis();calc()}
  if(pm){st.pm=pm.dataset.pm;root.querySelectorAll("[data-pm]").forEach(b=>b.classList.toggle("on",b===pm));cfgVis();calc()}
  if(wh){st.who=wh.dataset.who;wh.parentNode.querySelectorAll("[data-who]").forEach(b=>b.classList.toggle("on",b===wh));calc()}});
 /* menús desplegables «Tipo de venta» y «Pago» */
 const ddCerrar=x=>root.querySelectorAll(".vdd.op:not(.dnd)").forEach(d=>{if(d!==x){d.classList.remove("op");d.querySelector("[data-ddt]").setAttribute("aria-expanded","false")}});
 const ddPintar=()=>root.querySelectorAll(".vdd:not(.dnd)").forEach(d=>{const on=d.querySelector(".vpop .on");if(!on)return;d.querySelector("[data-ddv]").textContent=on.querySelector(".vdx b").textContent;const di=d.querySelector("[data-ddi]"),oi=on.querySelector(".vdi");if(di&&oi)di.innerHTML=oi.innerHTML});
 root.addEventListener("click",e=>{const t=e.target.closest("[data-ddt]");
  if(t){const d=t.closest(".vdd"),abre=!d.classList.contains("op");ddCerrar(d);d.classList.toggle("op",abre);t.setAttribute("aria-expanded",String(abre));return}
  if(e.target.closest(".vpop [data-ty],.vpop [data-pm]")){ddPintar();ddCerrar(null);return}
  if(!e.target.closest(".vdd"))ddCerrar(null)});
 root.addEventListener("keydown",e=>{if(e.key==="Escape"&&root.querySelector(".vdd.op")){e.stopPropagation();ddCerrar(null)}});
 const chip=()=>{const c=q("[data-clichip]"),B=q("[data-addcli]"),BV=q("[data-varios]");if(!c)return;B.classList.toggle("hidden",!!st.cli);if(BV)BV.classList.toggle("hidden",!!st.cli||st.ty==="cobro_pendiente");c.innerHTML=st.cli?`<span class="btn g sm ccb"><span data-chcli title="Cambiar cliente">👤 ${esc(nom(st.cli.nombre||""))}</span><button type="button" data-delcli aria-label="Quitar cliente">×</button></span>`:"";
  const fc=q("[data-clifac]");if(fc)fc.innerHTML=st.cli?(st.cli.correo?`<label class="autof afc"><input type="checkbox" data-autofac checked><span>Emitir factura y enviarla a <b>${esc(st.cli.correo)}</b></span></label>`:`<small class="afc afn">Este cliente no tiene correo guardado: no se enviará factura.</small>`):"";cfgVis()};
 root.addEventListener("click",async e=>{if(e.target.closest("[data-delcli]")){st.cli=null;chip();calc();return}
  if(e.target.closest("[data-addcli],[data-chcli]")){const c=await elegirCliente();if(c){st.cli=c;chip();calc()}}
  if(e.target.closest("[data-vdb]")){const u=await elegirVendedor(st.vd);if(u){st.vd=u.id;vdPinta()}return}
  if(e.target.closest("[data-varios]")){const c=await clienteVarios();if(c){st.cli=c;chip();calc()}else toast("No se encontró «Clientes varios»")}});
 root.addEventListener("input",calc);root.addEventListener("change",calc);
 /* «Venta de»: a quién se le cuenta la venta (migración 126) */
 const vdPinta=()=>{const b=q("[data-vdn]");if(!b)return;const u=(_equipo||[]).find(x=>x.id===st.vd);b.textContent=u&&u.codigo?"ID "+u.codigo:(!u||u.id===me.id?"Tú":nom(u.nombre||"Sin nombre"));q("[data-vdb]").classList.toggle("vdon",!!u&&u.id!==me.id)};
 equipoVend().then(L=>{const b=q("[data-vdb]");if(!b||L.length<2)return;st.vd=me.id;b.classList.remove("hidden");vdPinta()});
 /* cliente elegido desde su ficha en Clientes («Vender») */
 try{const c=JSON.parse(sessionStorage.getItem("dms_cli_sel")||"null");if(c&&c.id){sessionStorage.removeItem("dms_cli_sel");st.cli=c;chip()}}catch(e){}
 cfgVis();calc();return {read,check,calc,st,setCli:c=>{st.cli=c;chip();calc()},setTy:t=>{const b=root.querySelector(`[data-ty="${t}"]`);if(b)b.click()},facOff:()=>{const k=q("[data-autofac]");return !!(k&&!k.checked)},autoFac:()=>{const k=q("[data-autofac]");return !!(st.cli&&st.cli.correo&&k&&k.checked&&st.ty==="inmediata")?st.cli:null}}}
const MSG=(o,t,extra)=>o.tipo==="cod"?"Pedido contra entrega guardado. Total a cobrar: "+$$(t.total/100):
 o.tipo==="entrega_pendiente"?"Venta pendiente de entrega registrada. Total: "+$$(t.total/100):
 o.tipo==="cobro_pendiente"?`Venta pendiente de pago registrada. Cliente: ${o.cliente}. Abonado: ${$$(t.paid/100)}. Debe: ${$$(t.pend/100)}`:
 `Venta registrada (${o.metodo})`+(extra||"");
/* ---------- ticket de venta ---------- */
/* Ticket en PDF dibujado con texto (rápido y nítido; no usa capturas de pantalla, por eso funciona bien en iPhone) */
async function ticketPdfBlob(v,cf){
 await lib("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");
 const {jsPDF}=window.jspdf,d=ticketData(v,cf),W=80,M=4,AN=W-2*M,FS=9,LH=4.1;
 const lim=s=>String(s==null?"":s).replace(/[^\u0020-\u00FF\u20AC]/g,"");
 const mk=h=>new jsPDF({unit:"mm",format:[W,h],orientation:h>=W?"p":"l"}),tmp=mk(300);tmp.setFont("courier","normal");tmp.setFontSize(FS);
 const cw=s=>tmp.getTextWidth(s),partir=(s,w)=>tmp.splitTextToSize(lim(s),w);
 const ops=[];let y=M+3;
 const centro=(s,sz,bold)=>{tmp.setFont("courier",bold?"bold":"normal");tmp.setFontSize(sz||FS);partir(s,AN).forEach(l=>{ops.push({t:"c",s:l,y,sz:sz||FS,b:bold});y+=(sz||FS)*0.46});tmp.setFont("courier","normal");tmp.setFontSize(FS)};
 const raya=()=>{y+=0.5;ops.push({t:"r",y});y+=4.6};
 centro(d.neg,12,true);if(d.tel)centro(d.tel);centro("Ticket de venta #"+v.numero);centro(d.fh);raya();
 d.L.forEach(i=>{const pr=$$(i.q*i.p),izq=lim(i.q+"\u00D7 "+i.n),ls=partir(izq,AN-cw(pr)-2);
  ls.forEach((l,k)=>{ops.push({t:"l",s:l,y});if(k===0)ops.push({t:"d",s:pr,y});y+=LH});
  if(i.q>1){ops.push({t:"l",s:"  "+$$(i.p)+" c/u",y,sz:7.5,g:true});y+=3.4}});
 raya();ops.push({t:"l",s:"TOTAL",y,sz:11,b:true});ops.push({t:"d",s:$$(v.total),y,sz:11,b:true});y+=5.4;
 const L2=[("Pago: "+pagoTxt(v)+(d.tipo?" \u00B7 "+d.tipo:"")),v.cliente_nombre?"Cliente: "+v.cliente_nombre:"",v.profiles?"Atendi\u00F3: "+v.profiles.nombre:""].filter(Boolean);
 L2.forEach(s=>partir(s,AN).forEach(l=>{ops.push({t:"l",s:l,y});y+=LH}));
 y+=2;centro(d.pie);y+=M;
 const p=mk(Math.max(40,Math.ceil(y)));p.setFont("courier","normal");
 ops.forEach(o=>{p.setFont("courier",o.b?"bold":"normal");p.setFontSize(o.sz||FS);p.setTextColor(o.g?100:20);
  if(o.t==="c")p.text(o.s,W/2,o.y,{align:"center"});
  else if(o.t==="l")p.text(o.s,M,o.y);
  else if(o.t==="d")p.text(o.s,W-M,o.y,{align:"right"});
  else if(o.t==="r"){p.setDrawColor(150);p.setLineDashPattern([1,1],0);p.line(M,o.y,W-M,o.y);p.setLineDashPattern([],0)}});
 return p.output("blob")}
const TK_SEL="*,profiles!usuario_id(nombre),venta_items(cantidad,precio_unit,nombre,productos(nombre))";
function ticketData(v,cf){const L=(v.venta_items||[]).map(i=>({q:i.cantidad,n:itName(i),p:+i.precio_unit}));
 const f=new Date(v.created_at),fh=f.toLocaleDateString("es-SV")+" "+f.toLocaleTimeString("es-SV",{hour:"2-digit",minute:"2-digit"});
 const tipo={cod:"Contra entrega",entrega_pendiente:"Pendiente de entrega",cobro_pendiente:"Pendiente de pago"}[v.tipo]||"";
 return {L,fh,tipo,neg:cf.nombre||"DAYMARSV",pie:cf.pie||"¡Gracias por tu compra!",tel:cf.telefono||""}}
function ticketHTML(v,cf){const d=ticketData(v,cf);
 return `<div class="tkt" style="font-family:'Courier New',monospace;background:#fff;color:#111;width:300px;max-width:100%;margin:0 auto;padding:16px 14px;font-size:13px;line-height:1.4">
 <div style="text-align:center"><b style="font-size:16px">${esc(d.neg)}</b>${d.tel?`<br>${esc(d.tel)}`:""}<br>Ticket de venta #${v.numero}<br>${esc(d.fh)}</div>
 <hr style="border:0;border-top:1px dashed #999;margin:10px 0">
 ${d.L.map(i=>`<div style="display:flex;justify-content:space-between;gap:8px"><span>${i.q}× ${esc(i.n)}</span><span>${$$(i.q*i.p)}</span></div>${i.q>1?`<div style="color:#666;font-size:11px">&nbsp;&nbsp;${$$(i.p)} c/u</div>`:""}`).join("")}
 <hr style="border:0;border-top:1px dashed #999;margin:10px 0">
 <div style="display:flex;justify-content:space-between;font-size:16px"><b>TOTAL</b><b>${$$(v.total)}</b></div>
 <div style="margin-top:4px">Pago: ${esc(pagoTxt(v))}${d.tipo?" · "+d.tipo:""}</div>
 ${v.cliente_nombre?`<div>Cliente: ${esc(nom(v.cliente_nombre))}</div>`:""}${v.profiles?`<div>Atendió: ${esc(v.profiles.nombre)}</div>`:""}
 <div style="text-align:center;margin-top:12px">${esc(d.pie)}</div></div>`}
function ticketTexto(v,cf){const d=ticketData(v,cf);
 return [d.neg,"Ticket de venta #"+v.numero,d.fh,"",...d.L.map(i=>`${i.q}× ${i.n} — ${$$(i.q*i.p)}`),"",`TOTAL: ${$$(v.total)}`,`Pago: ${pagoTxt(v)}${d.tipo?" ("+d.tipo+")":""}`,"",d.pie].join("\n")}
async function abrirTicket(v,nuevo){
 const cf=await ensureCfg(),html=ticketHTML(v,cf);
 const m=modal(nuevo?"Venta registrada · #"+v.numero:"Ticket · venta #"+v.numero,`<div id="tkB" style="background:#eee;border-radius:12px;padding:10px">${html}</div>
  <label class="chk" style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:13px"><input type="checkbox" id="tkPref" ${LS("dms_ticket")!=="0"?"checked":""} style="width:18px;height:18px"> Mostrar el ticket al terminar cada venta</label>`,
  {foot:`<button class="btn g" data-x>Cerrar</button><button class="btn g" id="tkP">Imprimir</button>${ADM?'<button class="btn g" id="tkE">Factura electrónica</button>':""}<button class="btn" id="tkW">Enviar PDF por WhatsApp</button>`});
 if(m.q("#tkE"))m.q("#tkE").onclick=()=>{location.href="dte.html?v="+encodeURIComponent(v.id)};
 m.q("#tkPref").onchange=e=>LS("dms_ticket",e.target.checked?"1":"0");
 m.q("#tkP").onclick=()=>espera(async()=>{await entregarPdf(await ticketPdfBlob(v,cf),"ticket-"+v.numero+".pdf","imprimir")},"Generando PDF…");
 m.q("#tkW").onclick=async()=>{
  let cli=null;try{const {data}=await db.from("clientes").select("nombre,telefono");const n=norm(v.cliente_nombre||"").trim();cli=n?(data||[]).find(x=>norm(x.nombre).trim()===n):null}catch(e){}
  const t=await DAY.input("Número de WhatsApp del cliente (8 dígitos de El Salvador o con código de país):",(cli&&cli.telefono)||"");if(t===null)return;
  const dig=t.replace(/\D/g,""),tel=dig.length===8?"503"+dig:dig;if(tel.length<10||tel.length>15){await DAY.say("Ese número no es válido.");return}
  const f=await espera(async()=>new File([await ticketPdfBlob(v,cf)],"ticket-"+v.numero+".pdf",{type:"application/pdf"}),"Preparando PDF…");
  if(!f)return;
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f],title:"Ticket #"+v.numero,text:"Ticket de tu compra en "+(cf.nombre||"DAYMARSV")});return}catch(e){if(e&&e.name==="AbortError")return}}
  const a=document.createElement("a");a.download=f.name;a.href=URL.createObjectURL(f);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  window.open("https://wa.me/"+tel+"?text="+encodeURIComponent("Hola, te comparto el ticket de tu compra en DAYMARSV (venta #"+v.numero+"). Adjunto el PDF."),"_blank");
  toast("PDF descargado: adjúntalo en el chat de WhatsApp")}}
async function ticketUltima(){if(LS("dms_ticket")==="0")return;
 try{const {data}=await db.from("ventas").select(TK_SEL).eq("usuario_id",me.id).order("created_at",{ascending:false}).limit(1);if(data&&data[0])abrirTicket(data[0],true)}catch(e){}}
/* registra la venta; con «Varios pagos» guarda también cuánto fue en cada forma (migración 106) */
const regVenta=async(items,o)=>{const vd=o.vendedor_id,dn=o.destino,oo=Object.assign({},o);delete oo.vendedor_id;delete oo.destino;
 const id=await (oo.metodo==="Mixto"?rpc("registrar_pedido_pagos",{p_items:items,p_opts:Object.assign({},oo,{metodo:"Efectivo",pagos:undefined}),p_pagos:oo.pagos}):rpc("registrar_pedido",{p_items:items,p_opts:oo}));
 if(id&&dn){try{await rpc("venta_destino",{p_venta:id,p_recibio:dn.recibio_id||null,p_cuenta:dn.cuenta||null})}catch(e){toast("La venta se guardó, pero no se pudo anotar a dónde entró el dinero: "+(e.message||e))}}
 if(id&&vd){try{await rpc("asignar_vendedor_venta",{p_venta:id,p_usuario:vd})}catch(e){toast("La venta se guardó, pero no se pudo pasar al vendedor elegido: "+(e.message||e))}}
 return id};
async function tras(o,t,lines){ /* refresco local tras una venta */
 (lines||[]).forEach(l=>{const p=S.byId.get(l.id);if(p){p.stock-=l.q;if(p.base)p.base.stock-=l.q}});
 filtrar(true);stats();toast(MSG(o,t));snd("ok");
 if(o.tipo!=="inmediata")cargarPend().catch(()=>{});else badges().catch(()=>{});
 await ticketUltima();
 if(o.tipo!=="inmediata")codigoUltima()}
/* Tras registrar una venta a distancia (Instagram, WhatsApp, contra entrega...) se muestra el número de seguimiento para pasárselo al cliente */
async function codigoUltima(){
 try{const {data}=await db.from("ventas").select("id,codigo,cliente_nombre").eq("usuario_id",me.id).order("created_at",{ascending:false}).limit(1);
  const v=data&&data[0];if(!v||!v.codigo)return;
  const m=modal("Número de seguimiento",`<p class="pw" style="margin-top:0">Pásale este número al cliente: con él puede ver cómo va su pedido en la tienda, en el botón «Mi pedido».</p><div style="text-align:center;font:800 26px monospace;letter-spacing:1px;margin:12px 0;padding:14px;border:2px dashed var(--line);border-radius:14px">${esc(numPed(v.codigo))}</div><p class="pw" style="font-size:13px">Después puedes ir marcando En preparación, Listo para retirar o En camino desde Pendientes.</p>`,
   {foot:`<button class="btn g" data-x>Cerrar</button><button class="btn g" id="cvC">Copiar número</button><a class="btn" id="cvW" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msgSeg(v))}">Enviar por WhatsApp</a>`});
  m.q("#cvC").onclick=async()=>{try{await navigator.clipboard.writeText(numPed(v.codigo));toast("Número copiado: "+numPed(v.codigo))}catch(e){await DAY.input("Copia este número",numPed(v.codigo),{titulo:"Número de pedido"})}}}catch(e){}}

/* factura automática al vender a un cliente registrado con correo */
/* Busca el correo del cliente de una venta en todos los lugares donde pudo quedar guardado */
async function correoDeVenta(v,cli,ef){
 if(ef&&ef.cliente_correo)return ef.cliente_correo;
 if(cli&&cli.correo)return cli.correo;
 try{const r=await db.from("pedidos_linea").select("cliente_correo").eq("venta_id",v.id).not("cliente_correo","is",null).limit(1);if(r.data&&r.data[0]&&r.data[0].cliente_correo)return r.data[0].cliente_correo}catch(e){}
 let nom=v.cliente_nombre,tel=cli&&cli.telefono;
 if(ef&&ef.id){try{const r=await db.from("facturas").select("cliente_nombre,cliente_telefono,cliente_correo").eq("id",ef.id).maybeSingle();if(r.data){if(r.data.cliente_correo)return r.data.cliente_correo;nom=nom||r.data.cliente_nombre;tel=tel||r.data.cliente_telefono}}catch(e){}}
 return (await correoDeCliente(v.cliente_id,nom,tel))||""}
async function autoFactura(ventaId,cli,opt){opt=opt||{};
 if(!ventaId)return;
 try{
  const {data:v,error}=await db.from("ventas").select("*,venta_items(*,productos(nombre))").eq("id",ventaId).single();if(error)throw new Error(error.message);
  if(!cli&&v.cliente_id){const r=await db.from("clientes").select("id,nombre,telefono,correo,documento,direccion").eq("id",v.cliente_id).maybeSingle();cli=r.data||null}
  if(!cli&&v.cliente_nombre)cli={nombre:v.cliente_nombre};
  const ya=await db.from("facturas").select("id,cliente_correo,correo_enviado_en").contains("venta_ids",[ventaId]).eq("estado","emitida").limit(1);
  if(ya.data&&ya.data.length){ /* ya está facturada: si todavía no se envió por correo, se envía ahora */
   const ef=ya.data[0];if(ef.correo_enviado_en)return;
   let mail=await correoDeVenta(v,cli,ef);
   if(!mail&&opt.preguntar)mail=await pedirCorreo("Enviar la factura","La factura de esta venta aún no se ha enviado por correo y no encontré un correo guardado"+(v.cliente_nombre?" para "+esc(nom(v.cliente_nombre)):"")+" (busqué en la factura, el cliente de la venta, el pedido en línea y la lista de Clientes). Escribe el correo para enviársela ahora, o cancela.","","Enviar factura");
   if(!mail)return;
   const CL0=await correoListo();if(!CL0)return;
   const f0=await cargarFactura(ef.id);
   const ok0=await conProgreso("Enviando factura…",()=>enviarFacturaCorreo(f0,mail),"Factura enviada a "+mail);if(ok0){snd("ok");try{await rpc("factura_guardar_correo",{p_id:ef.id,p_correo:mail})}catch(e){}if(S.tab==="fac")pintarFacturas()}
   return}
  if(cli&&!cli.correo){const m0=await correoDeVenta(v,cli,null);if(m0)cli.correo=m0}
  else if(!cli){const m0=await correoDeVenta(v,null,null);if(m0)cli={nombre:v.cliente_nombre||"Consumidor final",correo:m0}}
  if(opt.preguntar&&(!cli||!cli.correo)){
   const mail=await pedirCorreo("Emitir y enviar la factura","No encontré un correo guardado"+(v.cliente_nombre?" para "+esc(nom(v.cliente_nombre)):" (la venta no tiene cliente)")+" (busqué en el cliente de la venta, el pedido en línea y la lista de Clientes). Escribe el correo para emitir la factura y enviársela ahora, o cancela para no emitirla.","","Emitir y enviar");
   if(!mail)return;cli=Object.assign({nombre:v.cliente_nombre||"Consumidor final"},cli||{},{correo:mail})}
  if(!cli||(opt.soloConCorreo&&!cli.correo))return;
  let CL=null;try{CL=await rpc("config_correo_estado")}catch(e){}
  const x=fromVentas([v]);
  const id=await rpc("crear_factura",{p_items:x.items,p_opts:{cliente_nombre:cli.nombre||"",cliente_doc:cli.documento||"",cliente_direccion:cli.direccion||"",cliente_telefono:cli.telefono||"",metodo:v.metodo_pago||"Efectivo",iva_modo:LS("dms_iva")||"ninguno",descuento_tipo:"pct",descuento_valor:0,envio:+x.envio||0,efectivo:null,nota:"",venta_ids:[ventaId]}});
  if(cli.correo&&!opt.soloTienda){try{await rpc("factura_guardar_correo",{p_id:id,p_correo:cli.correo})}catch(e){}}
  const f=await cargarFactura(id);if(S.tab==="fac")pintarFacturas();
  if(opt.soloTienda){ /* casilla sin marcar: la factura va solo al correo de la tienda, nunca al cliente (pedido del dueño) */
   if(CL&&CL.listo&&CL.copia){const ok=await conProgreso("Enviando factura a la tienda…",()=>enviarFacturaCorreo(f,null,true),"Factura enviada solo a la tienda ("+CL.copia+")");if(ok)snd("ok")}
   else toast("Factura "+fnum(f.numero)+" emitida (no se envió al cliente)");return}
  if(cli.correo&&CL&&CL.listo){const ok=await conProgreso("Enviando factura…",()=>enviarFacturaCorreo(f,cli.correo),"Factura enviada a "+cli.correo);if(ok)snd("ok")}
  else toast("Factura "+fnum(f.numero)+" emitida"+(cli.correo?"":" (el cliente no tiene correo)"))
 }catch(e){toast("No se pudo emitir/enviar la factura: "+e.message);snd("err")}}
/* ---------- venta de un producto ---------- */
function elegirColor(p,cb){
 const m=modal("Elige el color",`<p style="margin:0 0 8px"><b>${esc(p.nombre)}</b></p><div id="clL">${p.vars.map((v,i)=>`<button type="button" class="sv" data-c="${i}" ${v.stock<1?"disabled":""} style="width:100%;text-align:left;cursor:pointer;display:flex;gap:10px;align-items:center;${v.stock<1?"opacity:.5":""}">${v.foto_url&&v.foto_url!==p.foto_url?`<img src="${esc(v.foto_url)}" alt="" style="width:46px;height:46px;border-radius:10px;object-fit:cover;flex:none">`:""}<div class="ti"><b>${DAY.colorDot(v.vnom)}${esc(v.vnom)}</b><small>${v.stock<1?"Agotado":"Disponibles: "+v.stock}</small></div></button>`).join("")}</div>`,{foot:`<button class="btn g" data-x>Cancelar</button>`});
 m.q("#clL").addEventListener("click",e=>{const b=e.target.closest("[data-c]");if(!b||b.disabled)return;const v=p.vars[+b.dataset.c];m.close();cb(v)})}
function abrirVenta(p){if(!S.multi&&cajaBloqueada()){pedirCaja();return}if(p.vars){elegirColor(p,abrirVenta);return}
 if(S.multi){addSel(p.id);return}
 snd("beep");let unl=false;
 const m=modal("Vender producto",`
  <div class="sp sp2">${p.foto_url?`<img class="sim" ${imgG(p.foto_url)} alt="" data-img="${esc(p.foto_url)}">`:`<div class="ph">${inicial(p.nombre)}</div>`}
   <div class="spn"><b>${esc(p.nombre)}</b><small>${esc(p.codigo||"")}${p.codigo_barras?` <button type="button" class="bcb" data-bar="${esc(p.codigo_barras)}" title="Ver código de barras" aria-label="Ver código de barras">${VI.bar}</button>`:""}</small><small>Stock: <b id="sSt">${p.stock}</b></small></div>
   <div class="spz">${p.descuento_pct>0?`<span class="dtag">−${p.descuento_pct}%</span>`:""}<b id="sPr">${$$(p.fin)}</b>${p.descuento_pct>0?`<s>${$$(p.precio_venta)}</s>`:""}</div></div>
  <div class="fg"><div><label>Cantidad</label><div class="stp"><button type="button" data-d="-1" aria-label="Menos">−</button><input id="sQty" class="lk" type="number" min="1" step="1" value="1" readonly><button type="button" data-d="1" aria-label="Más">+</button></div></div>
   <div><label>Precio de venta</label><div class="ig"><span>$</span><input id="sPrice" class="lk" type="number" min="0" step="0.01" value="${p.fin.toFixed(2)}" readonly></div></div>
   <div class="full hidden" id="sStockRow"><label>Stock en inventario (editable)</label><input id="sStock" type="number" min="0" step="1" value="${p.stock}"></div></div>
  ${ADM?`<button type="button" class="lockbtn" id="sLock" title="Desbloquear precio, cantidad y stock">Desbloquear</button>`:""}
  <div id="sOpts">${optHTML()}</div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><span id="sFt1"><button class="btn" id="sGo">Vender</button></span><span id="sFt2" class="hidden" style="display:flex;gap:8px"><button class="btn g" id="sSave">Guardar cambios sin vender</button><button class="btn" id="sGo2">Vender</button></span>`});
 const qty=()=>parseInt(m.q("#sQty").value,10)||0,price=()=>parseFloat(m.q("#sPrice").value),stockEf=()=>unl?(parseInt(m.q("#sStock").value,10)):p.stock;
 const _cerrar=m.close;m.close=()=>{S.venta=null;_cerrar()};
 S.venta={p,inc:()=>{const n=qty()+1;if(n>stockEf()){snd("err");toast("Ya tienes todo el stock de "+p.nombre);return}m.q("#sQty").value=n;syncBtns();snd("beep");toast("Cantidad: "+n+" · "+p.nombre)}};
 {const so=m.q("#sOpts"),rw=document.createElement("div");rw.className="srow";const lk=m.q("#sLock");if(lk)rw.appendChild(lk);const cg=so.querySelector('[data-cfg="cash"]');if(cg)rw.appendChild(cg);so.prepend(rw)}
 const of=optForm(m.q("#sOpts"),()=>cents(isNaN(price())?0:price())*Math.max(0,qty()),null);
 const syncBtns=()=>{const q=qty(),mx=stockEf();m.q('[data-d="-1"]').disabled=q<=1;m.q('[data-d="1"]').disabled=!(q<mx);m.q("#sSt").textContent=isNaN(mx)?"—":mx;of.calc()};
 m.el.addEventListener("click",e=>{const d=e.target.closest("[data-d]");if(d){const n=Math.min(Math.max(1,qty()+(+d.dataset.d)),Math.max(1,stockEf()));m.q("#sQty").value=n;syncBtns()}
  if(e.target.closest("[data-bar]"))verBarras(e.target.closest("[data-bar]").dataset.bar);if(e.target.closest("[data-img]"))verImagen(e.target.closest("[data-img]").dataset.img)});
 ["#sQty","#sPrice","#sStock"].forEach(s=>m.q(s).addEventListener("input",()=>{if(s==="#sPrice"){const v=price();if(!isNaN(v)&&v>=0)m.q("#sPr").textContent=$$(v)}syncBtns()}));
 if(ADM)m.q("#sLock").onclick=async()=>{if(!await pedirClave("Vas a poder editar el precio, la cantidad y el stock de esta venta."))return;
  unl=true;["#sQty","#sPrice"].forEach(s=>{m.q(s).readOnly=false;m.q(s).classList.remove("lk")});m.q("#sStockRow").classList.remove("hidden");
  m.q("#sLock").remove();m.q("#sFt1").classList.add("hidden");m.q("#sFt2").classList.remove("hidden");toast("Campos desbloqueados");syncBtns()};
 syncBtns();
 const aplicarCambios=async()=>{ /* stock y precio editados se guardan en el inventario (como en la página original) */
  const ns=parseInt(m.q("#sStock").value,10);if(isNaN(ns)||ns<0)throw new Error("Stock inválido");
  await ajustarStock(p,ns,"Ajuste manual desde la venta");
  const np=price();if(isNaN(np)||np<0)throw new Error("Precio inválido");
  if(Math.abs(np-p.fin)>.004){const base=p.descuento_pct>=100?np:np/(1-p.descuento_pct/100);
   const {error}=await db.from("productos").update({precio_venta:r2(base)}).eq("id",p.real||p.id);if(error)throw error;S.all.forEach(x=>{if((x.real||x.id)===(p.real||p.id)){x.precio_venta=r2(base);x.fin=fin(x)}})}};
 m.q("#sSave").onclick=async()=>{const ok=await espera(async()=>{await aplicarCambios();return true});if(ok){m.close();filtrar(true);stats();toast("Cambios guardados en el inventario (sin venta)");snd("ok")}};
 const vender=async()=>{
  const q=qty(),pr=price();let r;
  try{if(!Number.isInteger(q)||q<1)throw new Error("La cantidad debe ser un entero mayor o igual a 1.");if(isNaN(pr)||pr<0)throw new Error("Precio inválido.");
   if(q>stockEf())throw new Error("Stock insuficiente");r=of.check()}catch(e){m.q("[data-err]").textContent=e.message;snd("err");return}
  const ac=of.autoFac(),fo=of.facOff();const ok=await espera(async()=>{
   if(unl)await aplicarCambios();
   const it={producto_id:p.real||p.id,cantidad:q};if(p.vid)it.variante_id=p.vid;if(unl)it.precio=pr;
   return await regVenta([it],r.o)},"Registrando venta…");
  if(ok){m.close();await tras(r.o,r.t,[{id:p.id,q}]);autoFactura(ok,ac,{soloConCorreo:true,soloTienda:fo})}else await cargarProductos().then(()=>filtrar(true)).catch(()=>{})};
 m.q("#sGo").onclick=vender;m.q("#sGo2").onclick=vender;
 m.el.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.tagName==="INPUT"&&e.target.id==="sQty"&&!unl)vender()})}

/* ---------- venta rápida (producto que no está en el inventario) ---------- */
async function comprimirFoto(file,max,q){
 let src,w,h;const bmp=await createImageBitmap(file).catch(()=>null);
 if(bmp){src=bmp;w=bmp.width;h=bmp.height}else{src=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=URL.createObjectURL(file)});w=src.width;h=src.height}
 const k=Math.min(1,max/Math.max(w,h)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
 const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(src,0,0,c.width,c.height);
 return new Promise(r=>c.toBlob(r,"image/jpeg",q))}
function ventaRapida(){
 /* con Venta múltiple activa, ⚡ agrega el producto a esa misma cuenta (pedido del dueño 30 dic 2026) */
 if(S.multi){formLibre(x=>{S.lb.push(x);guardaLb();resumenMulti();if(S.mlDraw)S.mlDraw();toast("Agregado a la venta: "+x.nombre)});return}
 if(cajaBloqueada()){pedirCaja();return}
 const m=modal("Venta rápida",`
  <div class="fg"><div class="full"><label>Nombre del producto *</label><input id="fqN" maxlength="120" placeholder="Ej: Pulsera sin registrar"></div>
   <div><label>Precio unitario *</label><div class="ig"><span>$</span><input id="fqP" type="number" min="0" step="0.01" placeholder="0.00"></div></div>
   <div><label>Cantidad *</label><input id="fqQ" type="number" min="1" step="1" value="1"></div>
   <div><label>Categoría</label><input id="fqC" placeholder="Venta rápida"></div>
   <div><label>Código de barras</label><div class="bcg"><input id="fqB" placeholder="Opcional"><button type="button" class="btn g" id="fqG">Generar</button></div></div>
   <div class="full"><label>Descripción</label><textarea id="fqD" rows="2" maxlength="300"></textarea></div>
   <div class="full"><label>Foto del producto <small>(opcional)</small></label><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><img id="fqPv" class="hidden" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:10px;border:1px solid var(--line,#e5ddd8)"><button type="button" class="btn g" id="fqCam">Tomar foto</button><button type="button" class="btn g" id="fqGal">Galería</button><button type="button" class="btn g hidden" id="fqQuit">Quitar</button></div><input type="file" id="fqF1" accept="image/*" capture="environment" hidden><input type="file" id="fqF2" accept="image/*" hidden></div></div>
  <div id="fqO">${optHTML()}</div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="fqGo">Registrar venta</button>`});
 const sub=()=>cents(parseFloat(m.q("#fqP").value)||0)*(parseInt(m.q("#fqQ").value,10)||0);
 const of=optForm(m.q("#fqO"),sub,null);
 ["#fqP","#fqQ"].forEach(s=>m.q(s).addEventListener("input",of.calc));
 m.q("#fqG").onclick=()=>{m.q("#fqB").value=String(Math.floor(1e7+Math.random()*9e7))};
 let fblob=null,fprev="";
 const fpon=async f=>{if(!f)return;try{fblob=await comprimirFoto(f,1000,.78);if(fprev)URL.revokeObjectURL(fprev);fprev=URL.createObjectURL(fblob);const pv=m.q("#fqPv");pv.src=fprev;pv.classList.remove("hidden");m.q("#fqQuit").classList.remove("hidden");m.q("#fqCam").textContent="Cambiar foto"}catch(e){toast("No se pudo leer la foto");fblob=null}};
 m.q("#fqCam").onclick=()=>m.q("#fqF1").click();m.q("#fqGal").onclick=()=>m.q("#fqF2").click();
 ["#fqF1","#fqF2"].forEach(sl=>m.q(sl).addEventListener("change",e=>{fpon(e.target.files&&e.target.files[0]);e.target.value=""}));
 m.q("#fqQuit").onclick=()=>{fblob=null;if(fprev)URL.revokeObjectURL(fprev);fprev="";m.q("#fqPv").classList.add("hidden");m.q("#fqQuit").classList.add("hidden");m.q("#fqCam").textContent="Tomar foto"};
 m.q("#fqGo").onclick=async()=>{
  const n=m.q("#fqN").value.trim(),pr=parseFloat(m.q("#fqP").value),q=parseInt(m.q("#fqQ").value,10);let r;
  try{if(!n)throw new Error("El nombre del producto es obligatorio.");if(!(pr>0))throw new Error("El precio debe ser mayor a cero.");if(!Number.isInteger(q)||q<1)throw new Error("La cantidad debe ser un entero mayor o igual a 1.");r=of.check()}
  catch(e){m.q("[data-err]").textContent=e.message;snd("err");return}
  const ac=of.autoFac(),fo=of.facOff();const ok=await espera(async()=>{let fu=null;if(fblob){try{fu=await DAY.fotosAlm.subir("ventas/"+crypto.randomUUID()+".jpg",fblob)}catch(e){toast("La foto no se pudo subir; la venta se registra sin foto")}}return await regVenta([{libre:true,nombre:n,precio:pr,cantidad:q,categoria:m.q("#fqC").value,descripcion:m.q("#fqD").value,codigo_barras:m.q("#fqB").value,foto_url:fu}],r.o)},"Registrando venta…");
  if(ok){m.close();await tras(r.o,r.t,[]);autoFactura(ok,ac,{soloConCorreo:true,soloTienda:fo})}}}

/* ---------- venta múltiple ---------- */
S.lb=(()=>{try{return JSON.parse(sessionStorage.getItem("dms_cart_lb")||"[]").filter(x=>x&&x.nombre&&x.precio>0&&x.q>0)}catch(e){return []}})();
function guardaLb(){try{if(S.lb.length)sessionStorage.setItem("dms_cart_lb",JSON.stringify(S.lb));else sessionStorage.removeItem("dms_cart_lb")}catch(e){}}
function formLibre(ok){const f=modal("Producto que no está en el sistema",`<div class="fg"><div class="full"><label>Nombre del producto *</label><input id="lbN" maxlength="120" placeholder="Ej: Pulsera sin registrar"></div>
   <div><label>Precio unitario *</label><div class="ig"><span>$</span><input id="lbP" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></div></div>
   <div><label>Cantidad *</label><input id="lbQ" type="number" min="1" step="1" value="1" inputmode="numeric"></div></div><p class="hint">Se vende en esta misma cuenta. No cambia el inventario.</p><div class="err2" id="lbE" role="alert"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="lbOk">Agregar a la venta</button>`});
  setTimeout(()=>{try{f.q("#lbN").focus()}catch(e){}},80);
  f.q("#lbOk").onclick=()=>{const n=f.q("#lbN").value.trim(),pr=r2(parseFloat(f.q("#lbP").value)||0),q=parseInt(f.q("#lbQ").value,10);
   if(!n){f.q("#lbE").textContent="Escribe el nombre del producto.";return}if(!(pr>0)){f.q("#lbE").textContent="El precio debe ser mayor a cero.";return}if(!Number.isInteger(q)||q<1){f.q("#lbE").textContent="La cantidad debe ser 1 o más.";return}
   f.close();ok({nombre:n,precio:pr,q})}}
function addSel(id,n){const p=S.byId.get(id);if(!p)return;if(p.vars){elegirColor(p,e=>addSel(e.id,n));return}if(p.stock<1){toast("Sin stock: "+p.nombre);snd("err");return}
 const c=S.sel.get(id)||0;if(c>=p.stock){toast("Ya tienes todo el stock de "+p.nombre);snd("err");return}
 S.sel.set(id,c+(n||1));snd("beep");toast((c?"+1 ":"Agregado: ")+p.nombre);
 document.querySelectorAll(`[data-a="sel"][data-id="${id}"]`).forEach(c=>c.checked=true);resumenMulti();if(S.mlDraw)S.mlDraw();
 pintarInv()}
function togSel(id,on){const p=S.byId.get(id);if(!p)return;if(p.vars){if(on)elegirColor(p,e=>{addSel(e.id)});else{p.vars.forEach(v=>S.sel.delete(v.id));resumenMulti();pintarInv()}return}if(on&&p.stock>=1){if(!S.sel.has(id))S.sel.set(id,1)}else S.sel.delete(id);
 document.querySelectorAll(`[data-a="sel"][data-id="${id}"]`).forEach(c=>c.checked=S.sel.has(id));resumenMulti()}
function lineasMulti(){return [...S.sel].map(([id,q])=>({p:S.byId.get(id),q})).filter(l=>l.p)}
function resumenMulti(){
 $("mBar").classList.toggle("hidden",!S.multi);try{if(S.multi&&S.sel.size)sessionStorage.setItem("dms_cart",JSON.stringify([...S.sel]));else if(!S.multi||!S.sel.size)sessionStorage.removeItem("dms_cart")}catch(e){}if(!S.multi)return;
 const L=lineasMulti(),u=L.reduce((s,l)=>s+(l.q>0?l.q:0),0)+S.lb.reduce((a,x)=>a+x.q,0),sub=L.reduce((s,l)=>s+cents(l.p.fin)*(l.q>0?l.q:0),0)+S.lb.reduce((a,x)=>a+cents(x.precio)*x.q,0);
 $("mCount").textContent=L.length+S.lb.length;$("mUnits").textContent=u;$("mSub").textContent=$$(sub/100);$("mGo").disabled=!L.length&&!S.lb.length}
function modoMulti(on){S.multi=on===undefined?!S.multi:on;if(!S.multi){S.sel.clear();S.lb=[];guardaLb()}
 $("bMulti").classList.toggle("on",S.multi);$("bMulti").setAttribute("aria-pressed",String(S.multi));
 if(S.tab!=="inv")tab("inv");pintarInv()}
function abrirMulti(){
 if(cajaBloqueada()){pedirCaja();return}
 const L=lineasMulti();if(!L.length&&!S.lb.length){toast("Marca al menos un producto");return}
 const m=modal("Venta múltiple",`<div class="mlt" id="mlT"></div><div class="mladd"><input id="mlS" type="search" autocomplete="off" placeholder="Agregar otro producto: nombre, código o barras"><div id="mlR" class="mlr hidden"></div></div><button type="button" class="btn g sm mllb" id="mlLb">+ Producto que no está en el sistema</button><div class="ml" id="mlL"></div><div style="text-align:right;margin-top:6px"><button class="btn g sm" id="mlClr" type="button">Vaciar</button></div><div id="mlO" style="margin-top:12px">${optHTML()}</div>`,{big:false,foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="mlGo">Confirmar venta</button>`,onclose:resumenMulti});
 /* productos que no están en el sistema, en la misma cuenta (pedido del dueño, 28 dic 2026) */
 const LB=S.lb,subLB=()=>LB.reduce((a,x)=>a+cents(x.precio)*x.q,0);
 const sub=()=>lineasMulti().reduce((s,l)=>s+(Number.isInteger(l.q)&&l.q>0?cents(l.p.fin)*l.q:0),0)+subLB();
 const of=optForm(m.q("#mlO"),sub,null);
 if(S.pedidoPV){if(S.pedidoPV.cli)of.setCli(S.pedidoPV.cli);of.setTy(S.pedidoPV.tipo==="entrega_pendiente"?"entrega_pendiente":"cod");if(S.pedidoPV.metodo==="Transferencia"||S.pedidoPV.metodo==="Tarjeta"){const b=m.q('[data-pm="'+S.pedidoPV.metodo+'"]');if(b)b.click()}const ev=m.q("[name=envio]");if(ev&&S.pedidoPV.envio)ev.value=S.pedidoPV.envio.toFixed(2);of.calc()}
 const draw=()=>{const L=lineasMulti();
  m.q("#mlL").innerHTML=L.length||LB.length?L.map(l=>`<div class="mi" data-id="${l.p.id}">${l.p.foto_url?`<img ${imgG(l.p.foto_url)} alt="">`:`<div class="ph">${inicial(l.p.nombre)}</div>`}
   <div><b>${esc(l.p.nombre)}</b><br><small>${$$(l.p.fin)} / unidad · Stock: ${l.p.stock} · ${esc(l.p.codigo_barras||l.p.codigo||"")}</small></div>
   <button class="btn g sm mrm" data-rm="${l.p.id}" aria-label="Quitar ${esc(l.p.nombre)}" title="Quitar">✕</button>
   <div class="q"><div class="stp"><button type="button" data-st="-1" data-id="${l.p.id}">−</button><input type="number" min="1" max="${l.p.stock}" step="1" value="${l.q}" data-q="${l.p.id}"><button type="button" data-st="1" data-id="${l.p.id}">+</button></div><b data-sub="${l.p.id}">${$$(l.p.fin*l.q)}</b></div></div>`).join("")+LB.map((x,i)=>`<div class="mi mlbi"><div class="ph">${inicial(x.nombre)}</div>
   <div><b>${esc(x.nombre)}</b><br><small>${$$(x.precio)} / unidad · <span>No está en el sistema</span></small></div>
   <button class="btn g sm mrm" data-rml="${i}" aria-label="Quitar ${esc(x.nombre)}" title="Quitar">✕</button>
   <div class="q"><span class="mlbq">${x.q} ×</span><b>${$$(x.precio*x.q)}</b></div></div>`).join(""):`<div class="empty">Tu selección está vacía.</div>`;
  const NL=L.length+LB.length,U=L.reduce((a,l)=>a+(Number.isInteger(l.q)&&l.q>0?l.q:0),0)+LB.reduce((a,x)=>a+x.q,0),SB=sub();
  m.q("#mlT").innerHTML=NL?`<span><b>${NL}</b> producto${NL===1?"":"s"} · <b>${U}</b> unidad${U===1?"":"es"}</span><b class="mtt">${$$(SB/100)}</b>`:"";m.q("#mlGo").textContent=NL?"Confirmar venta · "+$$(SB/100):"Confirmar venta";
  of.calc();resumenMulti()};
 m.q("#mlL").addEventListener("click",e=>{const rm=e.target.closest("[data-rm]"),st=e.target.closest("[data-st]");
  const rl=e.target.closest("[data-rml]");if(rl){LB.splice(+rl.dataset.rml,1);guardaLb();draw();return}
  if(rm){togSel(rm.dataset.rm,false);draw()}
  if(st){const id=st.dataset.id,p=S.byId.get(id),n=Math.min(p.stock,Math.max(1,(S.sel.get(id)||1)+(+st.dataset.st)));S.sel.set(id,n);draw()}});
 m.q("#mlL").addEventListener("input",e=>{const i=e.target.closest("[data-q]");if(!i)return;const id=i.dataset.q,p=S.byId.get(id),n=parseInt(i.value,10);
  S.sel.set(id,n);const sb=m.q(`[data-sub="${id}"]`);if(sb)sb.textContent=Number.isInteger(n)&&n>0?$$(p.fin*n):"—";const L2=lineasMulti(),U2=L2.reduce((a,l)=>a+(Number.isInteger(l.q)&&l.q>0?l.q:0),0)+LB.reduce((a,x)=>a+x.q,0),S2=sub(),N2=L2.length+LB.length;m.q("#mlT").innerHTML=`<span><b>${N2}</b> producto${N2===1?"":"s"} · <b>${U2}</b> unidad${U2===1?"":"es"}</span><b class="mtt">${$$(S2/100)}</b>`;m.q("#mlGo").textContent="Confirmar venta · "+$$(S2/100);of.calc();resumenMulti()});
 const bs=m.q("#mlS"),br=m.q("#mlR");
 bs.addEventListener("input",()=>{const q=norm(bs.value.trim());if(!q){br.classList.add("hidden");return}
  const R=S.prods.filter(p=>p.stock>=1&&norm((p.nombre||"")+" "+(p.codigo||"")+" "+(p.codigo_barras||"")).includes(q)).slice(0,6);
  br.innerHTML=R.length?R.map(p=>`<button type="button" data-add="${p.id}">${p.foto_url?`<img ${imgG(p.foto_url)} alt="">`:`<i class="ph">${inicial(p.nombre)}</i>`}<span>${esc(p.nombre)}</span><small>${$$(p.fin)} · Stock ${p.stock}</small></button>`).join(""):`<div class="empty">Sin resultados</div>`;br.classList.remove("hidden")});
 const addP=id=>{const p=S.byId.get(id);if(!p)return;if(p.vars){elegirColor(p,e=>addP(e.id));return}const c=S.sel.get(id)||0;if(c>=p.stock){toast("Ya tienes todo el stock");return}S.sel.set(id,c+1);bs.value="";br.classList.add("hidden");draw();bs.focus()};
 br.addEventListener("click",e=>{const b=e.target.closest("[data-add]");if(b)addP(b.dataset.add)});
 bs.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();const q=bs.value.trim(),x=S.all.find(p=>p.codigo_barras&&p.codigo_barras===q)||(br.querySelector("[data-add]")&&S.byId.get(br.querySelector("[data-add]").dataset.add));if(x)addP(x.id)}});
 m.q("#mlClr").onclick=async()=>{if(!S.sel.size&&!LB.length)return;if(await confirmar("Se quitarán todos los productos de esta venta.",{titulo:"Vaciar venta",ok:"Vaciar",peligro:true})){S.sel.clear();LB.length=0;guardaLb();draw()}};
 m.q("#mlLb").onclick=()=>formLibre(x=>{LB.push(x);guardaLb();draw();toast("Agregado: "+x.nombre)});
 draw();S.mlDraw=draw;const _mc=m.close;m.close=()=>{S.mlDraw=null;S.pedidoPV=null;_mc()};if(matchMedia("(pointer:fine)").matches)setTimeout(()=>bs.focus(),50);
 m.q("#mlGo").onclick=async()=>{let r;const L=lineasMulti();
  try{if(!L.length&&!LB.length)throw new Error("Selecciona al menos un producto.");
   L.forEach(l=>{if(!Number.isInteger(l.q)||l.q<1)throw new Error("La cantidad debe ser un entero mayor o igual a 1.");if(l.q>l.p.stock)throw new Error("Stock insuficiente: "+l.p.nombre)});r=of.check()}
  catch(e){m.q("[data-err]").textContent=e.message;snd("err");return}
  const ac=of.autoFac(),fo=of.facOff();const ok=await espera(async()=>{return await regVenta(L.map(l=>{const it={producto_id:l.p.real||l.p.id,cantidad:l.q};if(l.p.vid)it.variante_id=l.p.vid;return it}).concat(LB.map(x=>({libre:true,nombre:x.nombre,precio:x.precio,cantidad:x.q,categoria:"Venta rápida"}))),r.o)},"Registrando venta…");
  if(ok&&S.pedidoPV){const pv=S.pedidoPV;S.pedidoPV=null;try{await rpc("vincular_pedido_linea",{p_id:pv.id,p_venta:ok})}catch(e){toast("Venta lista, pero no se pudo marcar el pedido en línea: "+e.message)}}
  if(ok){S.sel.clear();LB.length=0;guardaLb();m.close();await tras(r.o,r.t,L.map(l=>({id:l.p.id,q:l.q})));autoFactura(ok,ac,{soloConCorreo:true,soloTienda:fo});toast("Venta múltiple registrada: "+(L.length+LB.length)+" productos en un solo pedido.")}
  else await cargarProductos().then(()=>filtrar(true)).catch(()=>{})}}

/* ---------- líneas de un pedido (se usan en pendientes, hoy e historial) ---------- */
const itName=i=>i.nombre||(i.productos&&i.productos.nombre)||"Producto";
const itImg=i=>(i.productos&&i.productos.foto_url)||i.foto_url||"";
const itBar=i=>i.codigo_barras||(i.productos&&i.productos.codigo_barras)||"";
const itCode=i=>i.codigo||(i.productos&&i.productos.codigo)||"";
const lineas=v=>(v.venta_items||[]).map(i=>`<div class="ln">${itImg(i)?`<img src="${esc(itImg(i))}" alt="" loading="lazy" data-img="${esc(itImg(i))}">`:`<div class="ph">${inicial(itName(i))}</div>`}
 <div class="ti"><b>${esc(itName(i))}</b><small>${esc(itCode(i))}</small>${itBar(i)?`<img class="bcm" src="${bcUrl(itBar(i))}" alt="" data-bar="${esc(itBar(i))}">`:""}</div>
 <div class="qy">${i.cantidad} × ${$$(i.precio_unit)}<br><b>${$$(i.cantidad*i.precio_unit)}</b></div></div>`).join("");
const resumenItems=v=>(v.venta_items||[]).map(i=>`${i.cantidad}× ${esc(itName(i))}`).join(" · ");

/* ---------- pendientes ---------- */
const COMPLETADO={cod:"Cobrado",entrega_pendiente:"Entregado",cobro_pendiente:"Pagado"};
function pintarPend(){
 const t=S.pt,all=S.pend.filter(v=>v.tipo===t),pe=all.filter(v=>v.estado==="pendiente");
 document.querySelectorAll("#segPend button").forEach(b=>b.classList.toggle("on",b.dataset.s===t));
 const sum=k=>pe.reduce((s,v)=>s+(+v[k]||0),0);
 $("pendStats").innerHTML=t==="cobro_pendiente"?
  `<div><b>${$$(sum("subtotal"))}</b><span>Total en productos</span></div><div><b>${$$(sum("abonado"))}</b><span>Abonado</span></div><div><b>${$$(sum("pendiente_monto"))}</b><span>Por cobrar</span></div><div><b>${pe.length}</b><span>Clientes con saldo</span></div>`:
  `<div><b>${$$(sum("subtotal"))}</b><span>Productos</span></div><div><b>${$$(sum("envio"))}</b><span>Envíos</span></div><div><b>${$$(sum("comision_monto"))}</b><span>Comisiones</span></div><div><b>${$$(sum("total"))}</b><span>Total a cobrar</span></div>`+(t==="cod"?`<div><b>${$$(pe.filter(v=>v.entregado_en).reduce((s,v)=>s+(+v.subtotal||0)-(v.quien_paga==="client"?0:(+v.comision_monto||0)),0))}</b><span>Entregado, por liquidar (${pe.filter(v=>v.entregado_en).length})</span></div>`:"");
 $("bClean").classList.toggle("hidden",!(ADM&&t!=="cod"&&all.some(v=>v.estado==="completada")));
 const fl=t==="cod"&&pe.some(v=>v.entregado_en)?(S.pf||"todos"):"todos",lista=t==="cod"&&fl!=="todos"?all.filter(v=>fl==="liq"?(v.estado==="pendiente"&&v.entregado_en):(v.estado==="pendiente"&&!v.entregado_en)):all;
 const liqs=t==="cod"?pe.filter(v=>v.entregado_en):[],porE={};liqs.forEach(v=>{const k=(v.empresa_envio||"").trim()||"Sin empresa indicada",o=porE[k]||(porE[k]={n:0,t:0,d:v.entregado_en});o.n++;o.t+=+v.total||0;if(v.entregado_en<o.d)o.d=v.entregado_en});
 const resumenE=liqs.length?`<div class="card" style="margin-bottom:10px"><b>Lo que te deben las empresas de envío</b><div style="margin-top:6px">${Object.keys(porE).sort((a,b)=>porE[b].t-porE[a].t).map(k=>{const o=porE[k],dias=Math.max(0,Math.floor((Date.now()-new Date(o.d))/864e5));return `<div class="rw"><div class="ti"><b>${esc(k)}</b><small>${o.n} paquete${o.n===1?"":"s"} entregado${o.n===1?"":"s"} · el más antiguo hace ${dias} día${dias===1?"":"s"}</small></div><div class="am2"><b style="color:${dias>=15?"var(--bad)":"inherit"}">${$$(o.t)}</b></div></div>`}).join("")}<div class="rw"><div class="ti"><b>Total por liquidar</b></div><div class="am2"><b>${$$(liqs.reduce((s,v)=>s+(+v.total||0),0))}</b></div></div></div></div>`:"";
 const filtro=resumenE+(t==="cod"&&pe.some(v=>v.entregado_en)?`<div class="seg2" style="margin-bottom:8px">${[["todos","Todos"],["ent","Por entregar"],["liq","Entregados · por liquidar"]].map(x=>`<button type="button" data-pf="${x[0]}" class="${fl===x[0]?"on":""}">${x[1]}</button>`).join("")}</div>`:"");
 const ancho=pendAncho(),L2=ancho?lista.filter(pendBusca):lista;S.pendVis=L2;
 $("pendList").innerHTML=filtro+(!lista.length?`<div class="empty card">${{cod:"No hay pedidos contra entrega pendientes",entrega_pendiente:"No hay ventas pendientes de entrega",cobro_pendiente:"No hay ventas pendientes de pago"}[t]}</div>`
  :ancho?(L2.length?tablaPend(t,L2):`<div class="empty card">No hay resultados</div>`):listaPend(t,lista))}
/* Pendientes en celular «C · Deben / Pagados» (elegido por el dueño el 28 dic 2026): una línea por pedido; arriba los pendientes, los completados escondidos en «Ver ▾»; al tocar se abre el detalle */
const PGRP={cobro_pendiente:["Deben","Pagados"],cod:["Por cobrar","Cobrados"],entrega_pendiente:["Por entregar","Entregados"]};
const filaPm=v=>{const pen=v.estado==="pendiente",t=v.tipo,its=v.venta_items||[],i0=its[0],m=t==="cobro_pendiente"?v.pendiente_monto:v.total;
 const av=i0&&itImg(i0)?`<img src="${esc(itImg(i0))}" alt="" loading="lazy">`:`<i>${inicial(nom(v.cliente_nombre)||itName(i0||{}))}</i>`;
 const pr=its.length>1?its.length+" <span>productos</span>":its.length?(i0.cantidad>1?i0.cantidad+"× ":"")+esc(itName(i0)):"";
 const sg=pen&&v.seguimiento&&SEGV[v.seguimiento]?" · <span>"+SEGV[v.seguimiento]+"</span>":pen&&t==="cod"&&v.entregado_en?" · <span>Entregado · por liquidar</span>":"";
 const ab=pen&&t==="cobro_pendiente"&&+v.abonado>0?`<small><span>abonó</span> ${$$(v.abonado)}</small>`:"";
 return `<button type="button" class="prw${pen?"":" dn"}" data-pv="${v.id}"><span class="pav">${av}</span><span class="ptx"><b>${esc(nom(v.cliente_nombre)||"Sin cliente")}</b><small>${pr} · ${fdate(v.created_at)}${sg}</small></span><span class="pam">${pen?`<b>${$$(m)}</b>${ab}`:`<b class="pok">✓</b>`}</span></button>`};
function listaPend(t,L){
 const P=L.filter(v=>v.estado==="pendiente"),D=L.filter(v=>v.estado!=="pendiente"),G=PGRP[t]||["Pendientes","Completados"];
 const tot=P.reduce((s,v)=>s+(+(t==="cobro_pendiente"?v.pendiente_monto:v.total)||0),0);
 return (P.length?`<div class="psh"><span><span>${G[0]}</span> · ${P.length}</span><span>${$$(tot)}</span></div><div class="plst">${P.map(filaPm).join("")}</div>`:`<div class="empty card">Nada pendiente 🎉</div>`)+
  (D.length?`<button type="button" class="psh pshb" data-pdone><span><span>${G[1]}</span> · ${D.length}</span><span>${S.pdone?"Ocultar ▴":"Ver ▾"}</span></button>${S.pdone?`<div class="plst">${D.map(filaPm).join("")}</div>`:""}`:"")}
function detallePend(v){
 const m=modal(esc(nom(v.cliente_nombre)||"Pedido"),cardPend(v),{});m.el.classList.add("pdm");
 m.el.addEventListener("click",e=>{const img=e.target.closest("[data-img]");if(img){verImagen(img.dataset.img);return}
  const bar=e.target.closest("[data-bar]");if(bar){verBarras(bar.dataset.bar);return}
  const x=e.target.closest("[data-a]");if(!x)return;e.preventDefault();m.close();accionPend(x.dataset.a,x.dataset.v)})}
/* Pendientes en computadora/tablet: tabla tipo Excel (opción A, elegida por el dueño el 27 dic 2026). En celular siguen las tarjetas. */
const pendMQ=matchMedia("(min-width:800px)"),pendAncho=()=>pendMQ.matches;
const pendBusca=v=>{const q=norm(($("pendQ")&&$("pendQ").value||"").trim());if(!q)return true;
 return norm([v.cliente_nombre,v.codigo,numPed(v.codigo),v.empresa_envio].concat((v.venta_items||[]).map(i=>itName(i)+" "+itCode(i)+" "+itBar(i))).join(" ")).includes(q)};
const pendCols=t=>t==="cobro_pendiente"?[["Total","subtotal"],["Abonado","abonado","g"],["Pendiente","pendiente_monto","o"]]
 :[["Subtotal","subtotal"],["Envío","envio"],["Comisión","comision_monto"]].concat(t==="cod"?[["Seguro","seguro"]]:[]).concat([["Total a cobrar","total","k"]]);
function tablaPend(t,L){
 const C=pendCols(t);
 return `<div class="ptw"><table class="ptbl"><thead><tr><th>Fecha</th><th>Cliente</th><th>Productos</th><th class="ptpc">Pago</th>${C.map(c=>`<th class="r">${c[0]}</th>`).join("")}<th>Estado</th><th class="r">Acciones</th></tr></thead><tbody>${L.map(v=>filaPend(v,C)).join("")}</tbody></table></div>`}
function filaPend(v,C){
 const pen=v.estado==="pendiente",t=v.tipo,its=v.venta_items||[];
 const th=its.slice(0,3).map(i=>itImg(i)?`<img src="${esc(itImg(i))}" alt="" loading="lazy" data-img="${esc(itImg(i))}">`:`<span class="ph">${inicial(itName(i))}</span>`).join("");
 const pr=its.map(i=>(i.cantidad>1?i.cantidad+"× ":"")+esc(itName(i))).join(", "),tit=its.map(i=>i.cantidad+"× "+itName(i)+(itCode(i)?" · "+itCode(i):"")).join("\n");
 const est=(pen&&v.seguimiento&&SEGV[v.seguimiento]?`<span class="bd bl2">${SEGV[v.seguimiento]}</span>`:"")+`<span class="bd ${pen?"wa":"ok"}">${pen?(t==="cod"&&v.entregado_en?"Entregado · por liquidar":"Pendiente"):COMPLETADO[t]}</span>`;
 const okTxt=t==="cobro_pendiente"?"Pago completo":t==="cod"&&v.entregado_en?"Confirmar liquidación":t==="cod"?"Confirmar cobro":"Confirmar entrega";
 const ac=!pen?`<span class="m">—</span>`:(t==="cobro_pendiente"?`<button class="btn" data-a="abono" data-v="${v.id}">Abonar</button><button class="btn g" data-a="ok" data-v="${v.id}" title="${okTxt}"><span class="pl">${okTxt}</span><span class="ps">✓</span></button>`:`<button class="btn" data-a="ok" data-v="${v.id}" title="${okTxt}"><span class="pl">${okTxt}</span><span class="ps">✓</span></button>`)+`<button class="btn g" data-a="opc" data-v="${v.id}" title="Opciones" aria-label="Opciones">⋯</button>`;
 return `<tr class="${pen?"":"dn"}"><td class="m">${fdate(v.created_at)}<small>${ftime(v.created_at)}</small></td><td><b>${esc(nom(v.cliente_nombre)||"—")}</b><span class="ptpg">${pagoBd(v.metodo_pago)}</span>${t==="cod"&&v.entregado_en&&v.empresa_envio?`<small>📦 ${esc(v.empresa_envio)}</small>`:""}${envChip(v)}</td>
  <td><div class="ptp" title="${esc(tit)}"><span class="pth">${th}</span><span class="ptn">${pr||"—"}</span></div></td><td class="ptpc">${pagoBd(v.metodo_pago)}</td>
  ${C.map(c=>`<td class="r ${c[2]||""}">${c[2]==="o"||c[2]==="k"?`<b>${$$(v[c[1]])}</b>`:$$(v[c[1]])}</td>`).join("")}<td><div class="pte">${est}</div></td><td class="r"><div class="pta">${ac}</div></td></tr>`}
async function excelPend(){
 const L=S.pendVis||[],t=S.pt,C=pendCols(t);if(!L.length){toast("No hay pedidos para exportar.");return}
 await espera(async()=>{await lib("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js");
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(TIPO[t]?TIPO[t][0]:"Pendientes");
  ws.columns=[["Fecha",20],["Cliente",24],["Productos",44],["Pago",16]].concat(C.map(c=>[c[0],14])).concat([["Estado",22],["N.º de pedido",14]]).map(c=>({header:c[0],width:c[1]}));
  const h=ws.getRow(1);h.font={bold:true,color:{argb:"FFFFFFFF"}};h.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF6B2D3E"}};h.height=22;h.alignment={vertical:"middle"};
  L.forEach(v=>{const pen=v.estado==="pendiente";ws.addRow([fdate(v.created_at)+" "+ftime(v.created_at),v.cliente_nombre||"",(v.venta_items||[]).map(i=>i.cantidad+"× "+itName(i)).join(", "),pagoTxt(v)].concat(C.map(c=>+v[c[1]]||0)).concat([(pen&&v.seguimiento&&SEGV[v.seguimiento]?SEGV[v.seguimiento]+" · ":"")+(pen?(t==="cod"&&v.entregado_en?"Entregado · por liquidar":"Pendiente"):COMPLETADO[t]),numPed(v.codigo)||""]))});
  C.forEach((c,i)=>ws.getColumn(5+i).numFmt='"$"#,##0.00');ws.views=[{state:"frozen",ySplit:1}];
  const tr=ws.addRow(["Total","","",""].concat(C.map(c=>r2(L.filter(v=>v.estado==="pendiente").reduce((s,v)=>s+(+v[c[1]]||0),0)))));tr.font={bold:true};
  const buf=await wb.xlsx.writeBuffer(),a=document.createElement("a");a.href=URL.createObjectURL(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  a.download="pendientes-"+t.replace("_","-")+"-"+ymd(new Date())+".xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast("Excel generado")},"Generando Excel…")}
const SEGV={preparacion:"En preparación",listo:"Listo para retirar",envio:"En camino",entregado_pago:"Se lo llevó · debe"};
const TIENDA_URL="https://industriastobias.github.io/klohesvtiendaonline/";
/* Número de pedido para el cliente: solo números (por dentro se guarda «DY-123456», la tienda acepta los 6 números) */
const numPed=c=>String(c||"").replace(/^DY-?(\d{6})$/i,"$1");
const linkPed=v=>TIENDA_URL+"?pedido="+numPed(v.codigo);
const msgSeg=v=>`Hola${v.cliente_nombre?" "+v.cliente_nombre:""}, tu número de pedido DAYMAR es ${numPed(v.codigo)}. Puedes ver cómo va tu pedido aquí: ${linkPed(v)}`;
const segHtml=v=>v.codigo?`<div class="sgb"><div class="sgc"><span>Número de pedido para el cliente</span><b>${esc(numPed(v.codigo))}</b><button type="button" class="btn g" data-a="cpcod" data-v="${v.id}">Copiar número</button><a class="btn g" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msgSeg(v))}">Enviar por WhatsApp</a></div><div class="sgs">${Object.keys(SEGV).filter(k=>k!=="entregado_pago"||v.tipo==="cobro_pendiente").map(k=>`<button type="button" class="btn ${v.seguimiento===k?"":"g"}" data-a="seg:${k}" data-v="${v.id}">${k==="entregado_pago"?"Ya se lo llevó (falta pago)":SEGV[k]}</button>`).join("")}</div></div>`:"";
function cardPend(v){
 const pen=v.estado==="pendiente",t=v.tipo;let am="",bt="";
 const ent=t==="cod"&&v.entregado_en?`<div class="entb" style="margin:6px 0;font-size:13px;color:var(--mute)">📦 Entregado el ${fdate(v.entregado_en)}${v.empresa_envio?" · "+esc(v.empresa_envio):""} · esperando que liquiden el dinero</div>`:"";
 if(t==="cobro_pendiente")am=`<div class="acli"><span>Cliente</span><b>${esc(nom(v.cliente_nombre)||"")}</b></div><div><span>Precio original</span><b>${$$(v.subtotal)}</b></div><div><span>Abonado</span><b style="color:var(--ok)">${$$(v.abonado)}</b></div><div class="o"><span>Pendiente</span><b>${$$(v.pendiente_monto)}</b></div>`;
 else{am=`<div><span>Productos</span><b>${$$(v.subtotal)}</b></div><div><span>Envío</span><b>${$$(v.envio)}</b></div><div><span>Comisión${t==="cod"?(v.quien_paga==="client"?" · paga cliente":" · pagamos nosotros"):""}</span><b>${$$(v.comision_monto)}</b></div>`+
  (t==="cod"?`<div><span>Seguro</span><b>${$$(v.seguro)}</b></div>`:"")+`<div class="k"><span>Total a cobrar</span><b>${$$(v.total)}</b></div>`}
 if(pen){
  const okTxt=t==="cobro_pendiente"?"Confirmar pago completo":t==="cod"&&v.entregado_en?"Confirmar liquidación":t==="cod"?"Confirmar cobro":"Confirmar entrega";
  bt=t==="cobro_pendiente"?`<button class="btn g" data-a="opc" data-v="${v.id}">Opciones ⋯</button><button class="btn" data-a="abono" data-v="${v.id}">Abonar</button><button class="btn g full" data-a="ok" data-v="${v.id}">${okTxt}</button>`
   :`<button class="btn g" data-a="opc" data-v="${v.id}">Opciones ⋯</button><button class="btn" data-a="ok" data-v="${v.id}">${okTxt}</button>`}
 else bt=`<span class="bd ok">${COMPLETADO[t]}</span>`;
 return `<div class="po"><div class="ph1"><span>${fdate(v.created_at)} ${ftime(v.created_at)}</span>${pagoBd(v.metodo_pago)}<span class="grow"></span>${pen&&v.seguimiento&&SEGV[v.seguimiento]?`<span class="bd bl2">${SEGV[v.seguimiento]}</span>`:""}<span class="bd ${pen?"wa":"ok"}">${pen?(t==="cod"&&v.entregado_en?"Entregado · por liquidar":"Pendiente"):COMPLETADO[t]}</span></div>
  ${lineas(v)}${ent}${envChip(v)}<div class="am${t==="cobro_pendiente"?" amc":""}">${am}</div><div class="bt${pen?" pbt":""}">${bt}</div></div>`}

/* ---------- Guías de envío con Boxful (migración 108, diseño «B · paso a paso») ---------- */
const UR=ADM&&window.URBBY?window.URBBY({modal,espera,rpc,toast,esc,$$,db,nom,fdate,ftime,confirmar,navBadge,prods:()=>S.prods}):null;
const BX=window.BOXFUL?window.BOXFUL({modal,espera,rpc,toast,esc,$$,db,nom,fdate,ftime}):null;
const envChip=v=>{const e=S.env&&S.env[v.id];return e?`<button type="button" class="bxchip${+e.estado_codigo===5?" bxcx":""}" data-a="vguia" data-v="${v.id}" title="Ver guía">📦 ${esc(e.courier||"Boxful")} · ${e.datos&&e.datos.sin_numero?"sin número aún":esc(e.guia)}${e.entorno==="prueba"?" · prueba":""}<span>${esc(e.estado||"")}</span></button>`:""};
async function guiaPend(v,a){
 if(!BX){toast("Falta cargar el módulo de envíos. Recarga la página.");return}
 const e=S.env&&S.env[v.id];
 const cli=await (async()=>{const c={nombre:v.cliente_nombre};
  try{if(v.cliente_id){const {data}=await db.from("clientes").select("telefono,correo,direccion").eq("id",v.cliente_id).maybeSingle();if(data)Object.assign(c,data)}}catch(x){}
  try{const {data}=await db.from("pedidos_linea").select("cliente_telefono,cliente_correo,cliente_direccion").eq("venta_id",v.id).limit(1);const p=data&&data[0];if(p){c.telefono=c.telefono||p.cliente_telefono;c.correo=c.correo||p.cliente_correo;c.direccion=c.direccion||p.cliente_direccion}}catch(x){}
  return c})();
 const recarga=async()=>{await cargarPend();pintarPend()};
 if(e&&(a==="vguia"||+e.estado_codigo!==5))return BX.ver(e,{tel:cli.telefono,admin:ADM,onChange:recarga,link:v.codigo?linkPed(v):""});
 if(!soloAdmin())return;
 let correoNegocio="",negocio={};try{const {data}=await db.from("config_negocio").select("correo,direccion,telefono").eq("id",1).maybeSingle();negocio=data||{};correoNegocio=negocio.correo||""}catch(x){}
 BX.crear(v,{cli,correoNegocio,negocio,onSaved:recarga,link:v.codigo?linkPed(v):""})}
/* Ligar una guía de Boxful ya hecha (en app.goboxful.com o agregada en Guías) a este pedido (pedido del dueño 29 dic 2026, migración 136) */
async function ligarGuia(v){
 if(!BX||!BX.rastrear){toast("Falta cargar el módulo de envíos. Recarga la página.");return}
 if(!soloAdmin())return;
 const recarga=async()=>{await cargarPend();pintarPend()};
 const m=modal("Ligar guía de Boxful",`<p class="hint" style="margin-top:0">Pedido de <b>${esc(nom(v.cliente_nombre)||"Cliente")}</b>${v.codigo?" · N.º "+esc(numPed(v.codigo)):""}. Escribe o pega el número de guía.</p>
  <div style="display:flex;gap:8px"><input id="lgN" inputmode="numeric" autocomplete="off" placeholder="Número de guía (ej. 8352943)" maxlength="40" style="flex:1;min-width:0"><button class="btn" type="button" id="lgB">Buscar</button></div>
  <div id="lgR"></div><div class="err2" id="lgE" role="alert"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="lgOk" disabled>Ligar al pedido</button>`});
 const n=m.q("#lgN"),R=m.q("#lgR"),E=m.q("#lgE"),ok=m.q("#lgOk");setTimeout(()=>n.focus(),50);
 let G=null,YA=null;
 const ficha=(x)=>`<div class="bxok" style="margin-top:10px">${x.logo?`<img class="bxl" src="${esc(x.logo)}" alt="" loading="lazy">`:""}<small>${esc(x.courier||"Boxful")}</small><b class="bxgn">${esc(x.guia)}</b><span>${esc(x.est||"")}</span></div>
  <p class="hint" style="margin:6px 0 0">${esc(nom(x.cliente)||"—")}${x.destino?" · "+esc(x.destino):""}${x.cod?" · cobra "+$$(x.codm):""}</p>
  <div style="margin-top:10px"><label for="lgC">¿Cuánto te costó? <small>(opcional)</small></label><input id="lgC" type="number" min="0" step="0.01" inputmode="decimal" placeholder="$0.00" value="${x.costo!=null&&x.costo!==""?esc(x.costo):""}"></div>`;
 const buscar=async()=>{const g=n.value.replace(/\s+/g,"");G=null;YA=null;ok.disabled=true;E.textContent="";R.innerHTML="";
  if(!/^[A-Za-z0-9_-]{3,40}$/.test(g)){E.textContent="Escribe el número de guía.";return}
  let ex=null;try{const {data}=await db.from("envios").select("*").eq("guia",g).neq("estado_codigo",5).limit(1);ex=data&&data[0]}catch(x){}
  if(ex){if(ex.venta_id&&ex.venta_id!==v.id){E.textContent="Esa guía ya está ligada a otro pedido.";return}
   YA=ex;R.innerHTML=ficha({guia:ex.guia,courier:ex.courier,logo:ex.datos&&ex.datos.logo,est:ex.estado,cliente:ex.cliente_nombre,destino:ex.destino,cod:ex.cod,codm:ex.cod_monto,costo:ex.costo});ok.disabled=false;return}
  let r;try{r=await espera(()=>BX.rastrear(g).catch(()=>null),"Buscando la guía en Boxful…")}catch(x){r=null}
  const sh=r&&r.shipment;if(!sh){E.textContent="No se encontró esa guía en Boxful. Revisa el número.";return}
  const st=(sh.states||[])[0]||{},ci=(st.Cities||st.cities||[])[0]||{},cod=+sh.status;
  G={guia:String(sh.shipmentNumber||g),courier:sh.courier||"Boxful",cliente:sh.customerName||"",dir:sh.customerAddress||"",destino:[ci.name,st.name].filter(Boolean).join(", "),
   fecha:sh.createdAt||"",cod:!!sh.cod&&+sh.codAmount>0,codm:+sh.codAmount||0,est:(BX.ESTADO&&BX.ESTADO[cod])||"Registrado",codigo:isFinite(cod)?cod:1,url:sh.trackingUrl||"",logo:sh.courierLogo||""};
  R.innerHTML=ficha(G);ok.disabled=false};
 m.q("#lgB").onclick=buscar;n.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();buscar()}});
 ok.onclick=async()=>{const c=(m.q("#lgC")||{}).value;const costo=c===""||c==null?null:Math.max(0,+c);
  let res;
  if(YA)res=await espera(()=>rpc("ligar_envio_venta",{p_envio:YA.id,p_venta:v.id,p_costo:costo}).then(()=>true),"Ligando…");
  else if(G)res=await espera(()=>rpc("guardar_envio",{p_venta:v.id,p:{guia:G.guia,entorno:"real",courier:G.courier,costo:costo==null?null:String(costo),cod:G.cod,cod_monto:G.codm,
   tracking_url:G.url,estado:G.est,estado_codigo:G.codigo,cliente_nombre:G.cliente?nom(G.cliente):"",destino:G.destino||G.dir.slice(0,120),fecha:G.fecha,datos:{importada:true,dir:G.dir,logo:G.logo||undefined}}}).then(()=>true),"Ligando…");
  if(!res)return;m.close();toast("Guía ligada al pedido");await recarga()}}
function opcionesPend(v){
 const t=v.tipo,b=(a,txt,c)=>`<button type="button" class="btn ${c||"g"}" data-a="${a}" data-v="${v.id}">${txt}</button>`;
 /* Opciones como menú desplegable (pedido del dueño, 28 dic 2026): número arriba con Copiar número / Copiar enlace / WhatsApp, «Estado del pedido» se despliega y el resto va en lista */
 const it=(a,ic,txt,c)=>`<button type="button" class="omi${c?" "+c:""}" data-a="${a}" data-v="${v.id}"><span class="oic">${ic}</span><span>${txt}</span></button>`;
 const acc=[];
 if(ADM&&BX&&t!=="cobro_pendiente"&&v.estado==="pendiente"){const tg=S.env&&S.env[v.id]&&+S.env[v.id].estado_codigo!==5;acc.push(it("guia","📦",tg?"Ver guía Boxful":"Crear guía Boxful"));if(!tg)acc.push(it("ligar","🔗","Ligar guía de Boxful"))}
 if(t==="cobro_pendiente")acc.push(it("rem","🔔","Recordatorio de pago"));
 else if(t==="cod"&&v.entregado_en)acc.push(it("noent","↩︎","Deshacer entrega"));
 else if(t==="cod")acc.push(it("edit","✎","Editar"),it("ent","✓","Marcar entregado"));
 else acc.push(it("edit","✎","Editar"));
 if(ADM)acc.push(it("del","🗑","Eliminar","bad"));
 const segs=Object.keys(SEGV).filter(k=>k!=="entregado_pago"||t==="cobro_pendiente");
 const actual=v.seguimiento&&SEGV[v.seguimiento]?(v.seguimiento==="entregado_pago"?"Ya se lo llevó (falta pago)":SEGV[v.seguimiento]):"Sin marcar";
 const num=v.codigo?`<div class="onum"><div class="onh"><span>Pedido N.º</span><b>${esc(numPed(v.codigo))}</b></div><div class="onb"><button type="button" class="btn g" data-a="cpcod" data-v="${v.id}">Copiar número</button><button type="button" class="btn g" data-a="cplink" data-v="${v.id}">Copiar enlace</button><a class="btn g" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msgSeg(v))}">WhatsApp</a></div></div>
 <details class="odd"><summary><span class="oic">🚚</span><span>Estado del pedido<small>${actual}</small></span><i>▾</i></summary><div class="osub">${segs.map(k=>`<button type="button" class="omi${v.seguimiento===k?" on":""}" data-a="seg:${k}" data-v="${v.id}"><span class="oic">${v.seguimiento===k?"✓":""}</span><span>${k==="entregado_pago"?"Ya se lo llevó (falta pago)":SEGV[k]}</span></button>`).join("")}</div></details>`:"";
 const html=`${num}<div class="oml">${acc.join("")}</div>`;
 const m=modal(esc(nom(v.cliente_nombre)||"Pedido")+" · opciones",html,{});
 m.el.classList.add("opcp","opcm");
 m.el.addEventListener("click",async e=>{const x=e.target.closest("[data-a]");if(!x)return;e.preventDefault();const a=x.dataset.a;
  if(a==="cpcod"||a==="cplink"){accionPend(a,v.id);return}
  m.close();await accionPend(a,v.id)});
 m.el.showModal?m.el.open||m.el.showModal():0}
/* ---------- Abonos: el cliente va pagando poco a poco un pendiente de pago (migración 105) ---------- */
/* dnTxt: «Paola» o «Banco Cuscatlán · 1234» (migración 144) */
const dnTxt=x=>{if(!x)return "";if(x.cuenta)return x.cuenta;const L=window.DIN&&DIN.lista();const p=L&&x.recibio_id&&L.personas.find(u=>u.id===x.recibio_id);return p?"lo recibió "+nom(p.nombre):""};
async function abonarPend(v,todo){
 const deb=r2(+v.pendiente_monto||0);if(window.DIN)await DIN.cargar();
 let H=[];try{const {data}=await db.from("venta_abonos").select("monto,metodo,nota,created_at,recibio_id,cuenta").eq("venta_id",v.id).order("created_at");H=data||[]}catch(e){}
 const ini=r2((+v.abonado||0)-H.reduce((s,x)=>s+ +x.monto,0));
 const hist=(ini>0?`<div class="abh"><span>Al registrar la venta</span><b>${$$(ini)}</b></div>`:"")+H.map(x=>`<div class="abh"><span>${fdate(x.created_at)} · ${esc(x.metodo)}${dnTxt(x)?" · "+esc(dnTxt(x)):""}${x.nota?" · "+esc(x.nota):""}</span><b>${$$(x.monto)}</b></div>`).join("");
 const ch=[[deb,"Todo el saldo · "+$$(deb)]].concat([5,10,20].filter(x=>x<deb).map(x=>[x,"$"+x]));
 const m=modal(esc((todo?"Pago completo · ":"Abonar · ")+nom(v.cliente_nombre||"Cliente")),`<div class="am abk"><div><span>Total</span><b>${$$(v.subtotal)}</b></div><div><span>Abonado</span><b style="color:var(--ok)">${$$(v.abonado)}</b></div><div class="o"><span>Debe</span><b>${$$(deb)}</b></div></div>
  <label for="abM">¿Cuánto abona?</label><div class="ig"><span>$</span><input id="abM" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00"></div>
  <div class="qc" id="abC">${ch.map(([x,t])=>`<button type="button" data-amt="${x}">${t}</button>`).join("")}</div>
  <label style="margin-top:12px">Forma de pago</label><div class="tp pm" id="abP"><button type="button" data-pm="Efectivo" class="on">Efectivo</button><button type="button" data-pm="Transferencia">Transferencia</button><button type="button" data-pm="Tarjeta">Tarjeta</button></div><div id="abD" style="margin-top:10px"></div>
  <label for="abN">Nota <small>(opcional)</small></label><input id="abN" maxlength="200" placeholder="Ej. pagó en la tienda">
  <p class="hint" id="abR"></p><div class="err2" id="abE" role="alert"></div>
  ${hist?`<details class="abhs"><summary>Abonos anteriores</summary>${hist}</details>`:""}`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="abOk">Guardar abono</button>`});
 let pm="Efectivo";const M=m.q("#abM");const dn=()=>{const w=m.q("#abD");if(w&&window.DIN)w.innerHTML=DIN.html(pm)};dn();if(todo)M.value=deb.toFixed(2);
 const res=()=>{const x=r2(+M.value||0);m.q("#abR").textContent=x>0&&x<=deb?(x>=deb?"Con este abono queda pagado y la venta se completa.":"Después de este abono debe "+$$(r2(deb-x))+"."):""};
 m.q("#abC").addEventListener("click",e=>{const b=e.target.closest("[data-amt]");if(!b)return;M.value=(+b.dataset.amt).toFixed(2);res()});
 m.q("#abP").addEventListener("click",e=>{const b=e.target.closest("[data-pm]");if(!b)return;pm=b.dataset.pm;m.q("#abP").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));dn()});
 M.addEventListener("input",res);res();setTimeout(()=>{try{M.focus()}catch(e){}},80);
 m.q("#abOk").onclick=async()=>{const x=r2(+M.value||0);
  if(!(x>0)){m.q("#abE").textContent="Escribe cuánto abona.";return}
  if(x>deb){m.q("#abE").textContent="El abono no puede pasar de lo que debe ("+$$(deb)+").";return}
  const r=await espera(()=>rpc("abonar_venta",{p_venta:v.id,p_monto:x,p_metodo:pm,p_nota:m.q("#abN").value.trim()||null}),"Guardando abono…");if(!r)return;
  const d=window.DIN?DIN.leer(m.q("#abD")):null;if(r.id&&DIN.hay(d)){try{await rpc("abono_destino",{p_abono:r.id,p_recibio:d.recibio_id||null,p_cuenta:d.cuenta||null})}catch(e){toast("El abono se guardó, pero no se pudo anotar a dónde entró: "+(e.message||e))}}
  m.close();snd("ok");toast(r.pagado?"¡Pagado! "+(v.cliente_nombre||"El cliente")+" terminó de pagar":"Abono de "+$$(x)+" guardado · debe "+$$(r.pendiente));
  await cargarPend();pintarPend();if(r.pagado)autoFactura(v.id,null,{preguntar:true})}}
/* Contra entrega: al confirmar el cobro se anota cómo llegó el dinero (migración 144) */
async function cobrarCod(v){await DIN.cargar();const id=v.id,liq=!!v.entregado_en;
 const tit=liq?"Confirmar liquidación":"Confirmar cobro";let pm=liq?"Transferencia":"Efectivo";
 const m=modal(tit,lineas(v)+`<div class="am"><div class="k"><span>Total a cobrar</span><b>${$$(v.total)}</b></div></div>
  <p class="hint">${liq?"La empresa de envíos"+(v.empresa_envio?" ("+esc(v.empresa_envio)+")":"")+" ya liquidó el dinero.":"Se registrará el pedido como cobrado."}</p>
  <label>¿Cómo llegó el dinero?</label><div class="tp pm" id="ccP"><button type="button" data-pm="Efectivo"${pm==="Efectivo"?' class="on"':""}>Efectivo</button><button type="button" data-pm="Transferencia"${pm==="Transferencia"?' class="on"':""}>Transferencia</button></div><div id="ccD" style="margin-top:10px"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="ccOk">${tit}</button>`});
 const dn=()=>{m.q("#ccD").innerHTML=DIN.html(pm)};dn();
 m.q("#ccP").addEventListener("click",e=>{const b=e.target.closest("[data-pm]");if(!b)return;pm=b.dataset.pm;m.q("#ccP").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));dn()});
 m.q("#ccOk").onclick=async()=>{const d=DIN.leer(m.q("#ccD"));
  const ok=await espera(async()=>{await rpc("completar_pedido",{p_venta:id});try{await rpc("venta_destino",{p_venta:id,p_recibio:d.recibio_id||null,p_cuenta:d.cuenta||null,p_metodo:pm})}catch(e){toast("Cobrado, pero no se pudo anotar a dónde entró: "+(e.message||e))}return true});
  if(ok){m.close();snd("ok");toast("Pedido cobrado: "+$$(v.total));await cargarPend();pintarPend();autoFactura(id,null,{preguntar:true})}}}
async function accionPend(a,id){
 const v=S.pend.find(x=>x.id===id);if(!v){toast("Pedido no encontrado");return}
 if(a==="opc")return opcionesPend(v);
 if(a==="cplink"){const l=linkPed(v);try{await navigator.clipboard.writeText(l);toast("Enlace copiado")}catch(e){await DAY.input("Copia este enlace",l,{titulo:"Enlace del pedido"})}return}
 if(a==="cpcod"){try{await navigator.clipboard.writeText(numPed(v.codigo));toast("Número copiado: "+numPed(v.codigo))}catch(e){await DAY.input("Copia este número",numPed(v.codigo),{titulo:"Número de pedido"})}return}
 if(a.startsWith("seg:")){const k=a.slice(4)===v.seguimiento?"":a.slice(4);
  const ok=await espera(async()=>{await rpc("venta_seguimiento",{p_id:id,p_seg:k});return true},"Guardando…");if(ok){toast(k?"Marcado: "+SEGV[k]:"Seguimiento quitado");await cargarPend();pintarPend()}return}
 if(a==="guia"||a==="vguia")return guiaPend(v,a);
 if(a==="ligar")return ligarGuia(v);
 if(a==="rem")return recordatorio(v);
 if(a==="abono")return abonarPend(v);
 if(a==="edit")return editarPedido(v);
 if(a==="ent"){const emp=await DAY.input("¿Qué empresa de envíos lo entregó? (opcional)",v.empresa_envio||"",{titulo:"Marcar como entregado"});if(emp===null)return;
  const ok=await espera(async()=>{await rpc("marcar_entregado",{p_venta:id,p_empresa:emp});return true});if(ok){snd("ok");toast("Marcado como entregado. Queda por liquidar.");await cargarPend();pintarPend();autoFactura(id)}return}
 if(a==="noent"){if(!await confirmar("El pedido volverá a «Por entregar».",{titulo:"Deshacer entrega",ok:"Deshacer"}))return;
  const ok=await espera(async()=>{await rpc("deshacer_entrega",{p_venta:id});return true});if(ok){toast("Entrega deshecha");await cargarPend();pintarPend()}return}
 if(a==="ok"&&v.tipo==="cobro_pendiente")return abonarPend(v,true); /* entra como abono: queda el día y a dónde entró (migración 144) */
 if(a==="ok"&&v.tipo==="cod"&&window.DIN)return cobrarCod(v);
 if(a==="ok"){
  const txt={cod:v.entregado_en?["Confirmar liquidación","La empresa de envíos ya liquidó el dinero. Se registrará el pedido como cobrado."]:["Confirmar cobro","Se registrará el pedido como cobrado."],entrega_pendiente:["Confirmar entrega","Se registrará la entrega y la venta."],cobro_pendiente:["Confirmar pago completo","El cliente "+esc(nom(v.cliente_nombre)||"")+" termina de pagar su saldo."]}[v.tipo];
  const monto=v.tipo==="cobro_pendiente"?`<div class="am"><div><span>Saldo pendiente</span><b>${$$(v.pendiente_monto)}</b></div><div class="k"><span>Total de la venta</span><b>${$$(v.subtotal)}</b></div></div>`:`<div class="am"><div class="k"><span>Total a cobrar</span><b>${$$(v.total)}</b></div></div>`;
  if(!await confirmar(lineas(v)+monto+`<p>${txt[1]}</p>`,{titulo:txt[0],ok:txt[0]}))return;
  const ok=await espera(async()=>{await rpc("completar_pedido",{p_venta:id});return true});
  if(ok){snd("ok");toast(v.tipo==="cod"?"Pedido cobrado: "+$$(v.total):v.tipo==="entrega_pendiente"?"Entrega confirmada y venta registrada":"Pago completado. Cliente: "+(v.cliente_nombre||"")+". Total: "+$$(v.subtotal));await cargarPend();pintarPend();autoFactura(id,null,{preguntar:true})}
  return}
 if(a==="del"){
  if(!soloAdmin())return;if(!await pedirClave("Vas a eliminar este pedido pendiente."))return;
  if(!await confirmar(lineas(v)+`<p>Se eliminará el pedido y <b>se devolverá el stock</b> al inventario.</p>`,{titulo:"Eliminar pedido",ok:"Eliminar",peligro:true}))return;
  const ok=await espera(async()=>{await rpc("anular_venta",{p_venta:id});return true});
  if(ok){toast("Pedido eliminado y stock devuelto");snd("ok");await Promise.all([cargarPend(),cargarProductos()]);pintarPend();filtrar(true)}}}

/* Imagen del recordatorio dibujada directamente (sin html2canvas): funciona igual en iPhone, Android y computadora */
async function recordatorioPNG(v,fecha){
 const L=v.venta_items||[],W=640,K=2,P=22,fam='"DM Sans",Arial,sans-serif';
 const cargar=u=>new Promise(ok=>{if(!u)return ok(null);const im=new Image();im.crossOrigin="anonymous";const t=setTimeout(()=>ok(null),4000);im.onload=()=>{clearTimeout(t);ok(im)};im.onerror=()=>{clearTimeout(t);ok(null)};im.src=u});
 const imgs=await Promise.all(L.map(i=>cargar(itImg(i))));
 const H=P*2+34+L.length*84+18+176+34,c=document.createElement("canvas");c.width=W*K;c.height=H*K;const x=c.getContext("2d");x.scale(K,K);
 x.fillStyle="#fff";x.fillRect(0,0,W,H);
 const rr=(a,b,w,h,r,f)=>{x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath();x.fillStyle=f;x.fill()};
 const cut=(t,mw)=>{t=String(t);if(x.measureText(t).width<=mw)return t;while(t.length>1&&x.measureText(t+"…").width>mw)t=t.slice(0,-1);return t+"…"};
 let y=P;x.textBaseline="alphabetic";
 x.fillStyle="#6B2D3E";x.font="700 20px "+fam;x.fillText("Recordatorio de pago pendiente",P,y+20);y+=34;
 L.forEach((i,k)=>{const top=y;rr(P,top,W-P*2,72,12,"#f6f1f2");
  const im=imgs[k];if(im){x.save();x.beginPath();x.rect(P+8,top+8,56,56);x.clip();const r=Math.max(56/im.width,56/im.height);x.drawImage(im,P+8+(56-im.width*r)/2,top+8+(56-im.height*r)/2,im.width*r,im.height*r);x.restore()}
  else{rr(P+8,top+8,56,56,10,"#8a3a4f");x.fillStyle="#fff";x.font="700 24px "+fam;x.textAlign="center";x.fillText(String(itName(i)).trim().charAt(0).toUpperCase(),P+36,top+46);x.textAlign="left"}
  const tx=P+76,mw=W-P*2-76-120;
  x.fillStyle="#222";x.font="700 15px "+fam;x.fillText(cut(itName(i),mw),tx,top+30);
  x.fillStyle="#777";x.font="400 12px "+fam;x.fillText(cut(itCode(i),mw),tx,top+50);
  x.textAlign="right";x.fillStyle="#222";x.font="700 15px "+fam;x.fillText($$(i.cantidad*i.precio_unit),W-P-12,top+30);
  x.fillStyle="#777";x.font="400 12px "+fam;x.fillText(i.cantidad+" × "+$$(i.precio_unit),W-P-12,top+50);x.textAlign="left";y+=84});
 y+=6;const bw=(W-P*2-12)/2,bh=78,caja=(a,b,t,val,col,bg)=>{rr(a,b,bw,bh,12,bg);x.fillStyle="#777";x.font="400 12px "+fam;x.fillText(t,a+14,b+24);x.fillStyle=col;x.font="700 20px "+fam;x.fillText(cut(val,bw-28),a+14,b+55)};
 caja(P,y,"Cliente",v.cliente_nombre||"","#222","#f6f1f2");caja(P+bw+12,y,"Precio original",$$(v.subtotal),"#222","#f6f1f2");
 caja(P,y+bh+10,"Abonado",$$(v.abonado),"#1f8a4c","#eef7f1");caja(P+bw+12,y+bh+10,"Saldo pendiente",$$(v.pendiente_monto),"#c05621","#fff2e8");
 y+=bh*2+10+26;x.fillStyle="#666";x.font="400 12px "+fam;x.fillText("Pendiente desde: "+fecha,P,y);
 return new Promise(ok=>c.toBlob(ok,"image/png"))}
/* Recordatorio de cobro pendiente: copiar texto o imagen */
function recordatorio(v){
 const fecha=new Date(v.created_at).toLocaleString("es-SV",{dateStyle:"medium",timeStyle:"short"});
 const txt=["RECORDATORIO DE PAGO PENDIENTE","",...(v.venta_items||[]).map(i=>`Producto: ${itName(i)}\nCódigo: ${itCode(i)}\nCantidad: ${i.cantidad}`),`Cliente: ${v.cliente_nombre||""}`,`Precio original: ${$$(v.subtotal)}`,`Abonado: ${$$(v.abonado)}`,`Saldo pendiente: ${$$(v.pendiente_monto)}`,`Pendiente desde: ${fecha}`].join("\n");
 const m=modal("Recordatorio de pago pendiente",`<div id="rmC" style="background:#fff;color:#222;border-radius:12px;padding:12px">${lineas(v).replace(/class="ln"/g,'class="ln" style="color:#222"')}
  <div class="am"><div><span>Cliente</span><b>${esc(nom(v.cliente_nombre)||"")}</b></div><div><span>Precio original</span><b>${$$(v.subtotal)}</b></div><div><span>Abonado</span><b>${$$(v.abonado)}</b></div><div class="o"><span>Saldo pendiente</span><b>${$$(v.pendiente_monto)}</b></div></div>
  <small style="color:#666">Pendiente desde: ${esc(fecha)}</small></div>`,
  {foot:`<button class="btn g" data-x>Cerrar</button><button class="btn g" id="rmT">Copiar texto</button><button class="btn g" id="rmM">Enviar por correo</button><button class="btn" id="rmI">Copiar imagen</button>`});
 m.q("#rmM").onclick=async()=>{
  const st=await correoListo();if(!st)return;
  const pre=await correoDeCliente(v.cliente_id,v.cliente_nombre);
  const para=await pedirCorreo("Recordatorio de pago por correo","Se enviará el recordatorio del saldo pendiente de <b>"+esc(nom(v.cliente_nombre)||"el cliente")+"</b> ("+$$(v.pendiente_monto)+").",pre,"Enviar recordatorio");if(!para)return;
  const c=await ensureCfg(),neg=c.nombre||"DAYMARSV",ig=c.instagram?(/^@/.test(c.instagram)?c.instagram:"@"+c.instagram):"";
  const its=(v.venta_items||[]).map(i=>`<tr><td style="padding:6px;border-bottom:1px solid #eee">${esc(itName(i))}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:center">${i.cantidad}</td></tr>`).join("");
  const h=caja(neg,"Recordatorio de pago",`<p style="font-size:15px">Hola${v.cliente_nombre?" "+esc(nom(v.cliente_nombre)):""}, te recordamos que tienes un saldo pendiente de tu compra del ${esc(fecha)}.</p><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th style="text-align:left;padding:6px;border-bottom:2px solid #222">Producto</th><th style="padding:6px;border-bottom:2px solid #222">Cant.</th></tr>${its}</table><table style="width:100%;font-size:14px;margin-top:10px">${filaK("Precio original",$$(v.subtotal))}${filaK("Abonado",$$(v.abonado))}${filaK("Saldo pendiente",$$(v.pendiente_monto),1)}</table><p style="text-align:center;font-size:13px;color:#444;margin-top:18px">Para pagar o aclarar cualquier duda, escríbenos${c.telefono?" por WhatsApp al "+esc(/^\+/.test(c.telefono)?c.telefono:"+503 "+c.telefono):""}${ig?" o en Instagram "+esc(ig):""}. ¡Gracias!</p>`);
  const ok=await conProgreso("Enviando recordatorio…",async()=>{await rpc("enviar_correo_simple",{p_para:para,p_asunto:"Recordatorio de pago – "+neg,p_html:h,p_copia:true,p_tipo:"recordatorio",p_ref:"Venta #"+v.numero});return true},"Recordatorio enviado a "+para);if(ok)snd("ok")};
 m.q("#rmT").onclick=async()=>{try{await navigator.clipboard.writeText(txt);toast("Datos del recordatorio copiados")}catch(e){const a=document.createElement("textarea");a.value=txt;document.body.appendChild(a);a.select();let ok=false;try{ok=document.execCommand("copy")}catch(e2){}a.remove();toast(ok?"Datos del recordatorio copiados":"No se pudo copiar")}};
 m.q("#rmI").onclick=async()=>{
  /* la imagen se prepara mientras se pide copiar: Safari (iPhone) solo deja copiar si la copia se pide al tocar el botón */
  const gen=(async()=>{const b=await recordatorioPNG(v,fecha);if(!b)throw new Error("No se pudo generar la imagen");return b})();
  gen.catch(()=>{});
  await espera(async()=>{
   let copiado=false;
   if(navigator.clipboard&&window.ClipboardItem&&isSecureContext){
    try{await Promise.race([navigator.clipboard.write([new ClipboardItem({"image/png":gen})]),new Promise((_,ko)=>setTimeout(()=>ko(new Error("tiempo")),10000))]);copiado=true}catch(e){console.warn("copiar imagen:",e)}}
   if(copiado){toast("Imagen del recordatorio copiada");return}
   const b=await Promise.race([gen,new Promise((_,ko)=>setTimeout(()=>ko(new Error("No se pudo generar la imagen. Intenta de nuevo.")),20000))]);
   const f=new File([b],"recordatorio-pago-pendiente.png",{type:"image/png"});
   try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f]});toast("Imagen lista para compartir");return}}catch(e){if(e&&e.name==="AbortError")return}
   const a=document.createElement("a");a.download="recordatorio-pago-pendiente.png";a.href=URL.createObjectURL(b);document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast("La imagen fue descargada; puedes compartirla")},"Generando imagen…")}}

/* Editar un pedido contra entrega o de entrega pendiente */
function editarPedido(v){
 const L=v.venta_items||[],cod=v.tipo==="cod";
 const m=modal(cod?"Editar pedido contra entrega":"Editar entrega pendiente",
  `<div id="epL">${L.map(i=>`<div class="ln">${itImg(i)?`<img src="${esc(itImg(i))}" alt="">`:`<div class="ph">${inicial(itName(i))}</div>`}<div class="ti"><b>${esc(itName(i))}</b><small>${$$(i.precio_unit)} / unidad</small></div>
   <div class="stp"><button type="button" data-st="-1" data-i="${i.id}">−</button><input type="number" min="1" step="1" value="${i.cantidad}" data-q="${i.id}" style="min-width:56px"><button type="button" data-st="1" data-i="${i.id}">+</button></div></div>`).join("")}</div>
  <div class="cfg" style="margin-top:12px"><div class="fg">
   ${cod?`<div class="full"><label>¿Quién paga la comisión?</label><div class="tp"><button type="button" data-who="client" class="${v.quien_paga==="client"?"on":""}">El cliente</button><button type="button" data-who="we" class="${v.quien_paga==="we"?"on":""}">Nosotros</button></div></div>`:
    `<div class="full"><label>Método de pago</label><div class="tp pm"><button type="button" data-pm="Efectivo" class="${v.metodo_pago==="Efectivo"?"on":""}">Efectivo</button><button type="button" data-pm="Transferencia" class="${v.metodo_pago==="Transferencia"?"on":""}">Transferencia</button><button type="button" data-pm="Tarjeta" class="${v.metodo_pago==="Tarjeta"?"on":""}">Tarjeta</button></div></div>`}
   <div><label>Envío</label>${INP("envio","0.00",`value="${v.envio}"`)}</div>
   ${cod?`<div><label>Seguro</label>${INP("seguro","0.00",`value="${v.seguro}"`)}</div><div><label>Tipo de comisión</label><select name="ctipo"><option value="percentage" ${v.comision_tipo==="percentage"?"selected":""}>Porcentaje (%)</option><option value="fixed" ${v.comision_tipo==="fixed"?"selected":""}>Monto fijo ($)</option></select></div>`:""}
   <div><label>${cod?"Comisión":"Comisión (%)"}</label><input name="cval" type="number" min="0" step="0.01" value="${v.comision_valor}"></div></div></div>
  <div class="calc" id="epC"></div><div class="err2" id="epE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="epOk">Guardar cambios</button>`});
 let who=v.quien_paga,pm=v.metodo_pago;
 const qv=n=>{const e=m.q(`[name=${n}]`);if(!e)return 0;const x=e.value.trim()===""?0:Number(e.value);if(!isFinite(x)||x<0)throw new Error("Revisa los importes: deben ser números válidos y no negativos.");return x};
 const cant=()=>L.map(i=>({item_id:i.id,cantidad:parseInt(m.q(`[data-q="${i.id}"]`).value,10)}));
 const opts=()=>{const o={envio:qv("envio"),comision_valor:qv("cval"),metodo:pm};if(cod){o.seguro=qv("seguro");o.comision_tipo=m.q("[name=ctipo]").value;o.quien_paga=who}
  if(o.comision_tipo==="percentage"||!cod){if(o.comision_valor>100)throw new Error("La comisión porcentual no puede superar el 100%.")}return o};
 const calc=()=>{try{const o=opts(),C=cant();let sub=0;L.forEach((i,k)=>{if(!Number.isInteger(C[k].cantidad)||C[k].cantidad<1)throw new Error("La cantidad debe ser un entero mayor que cero");sub+=cents(i.precio_unit)*C[k].cantidad});
   const env=cents(o.envio),seg=cents(o.seguro||0);const fixed=cod&&o.comision_tipo==="fixed";const com=fixed?cents(o.comision_valor):Math.round(sub*o.comision_valor/100);
   const total=cod?sub+env+seg+(who==="we"?-com:com):sub+env+com;if(total<0)throw new Error("La comisión no puede ser mayor que el precio");
   const net=cod?(sub-(who==="we"?com:0)):null;
   m.q("#epC").innerHTML=`<div><span>Productos</span><span>${$$(sub/100)}</span></div><div><span>Envío</span><span>${$$(env/100)}</span></div><div><span>Comisión</span><span>${$$(com/100)}</span></div>${cod?`<div><span>Seguro</span><span>${$$(seg/100)}</span></div>`:""}<div class="t"><span>Total a cobrar</span><b>${$$(total/100)}</b></div>${cod?`<div><span>Ganancia neta</span><span>${$$(net/100)}</span></div>`:""}`;
   m.q("#epE").textContent="";return {o,C}}catch(e){m.q("#epE").textContent=e.message;m.q("#epC").innerHTML="";return null}};
 m.el.addEventListener("click",e=>{const s=e.target.closest("[data-st]"),w=e.target.closest("[data-who]"),p=e.target.closest("[data-pm]");
  if(s){const i=m.q(`[data-q="${s.dataset.i}"]`);i.value=Math.max(1,(parseInt(i.value,10)||1)+(+s.dataset.st))}
  if(w){who=w.dataset.who;w.parentNode.querySelectorAll("[data-who]").forEach(b=>b.classList.toggle("on",b===w))}
  if(p){pm=p.dataset.pm;p.parentNode.querySelectorAll("[data-pm]").forEach(b=>b.classList.toggle("on",b===p))}calc()});
 m.el.addEventListener("input",calc);calc();
 m.q("#epOk").onclick=async()=>{const r=calc();if(!r)return;
  const ok=await espera(async()=>{await rpc("editar_pedido",{p_venta:v.id,p_opts:r.o,p_cantidades:r.C});return true});
  if(ok){m.close();toast("Pedido actualizado");snd("ok");await Promise.all([cargarPend(),cargarProductos()]);pintarPend();filtrar(true)}}}

/* ---------- ventas del día e historial ---------- */
const dayRange=(a,b)=>{const [y1,m1,d1]=a.split("-").map(Number),[y2,m2,d2]=b.split("-").map(Number);
 return [new Date(y1,m1-1,d1,0,0,0).toISOString(),new Date(y2,m2-1,d2+1,0,0,0).toISOString()]};
async function ventasRango(desde,hasta){
 return fetchAll(()=>{let q=db.from("ventas").select(`*,profiles!usuario_id(nombre),venta_items(${SEL_ITEMS})`).eq("estado","completada").order("created_at",{ascending:false});
  if(desde&&hasta){const r=dayRange(desde,hasta);q=q.gte("created_at",r[0]).lt("created_at",r[1])}return q})}
const filaVenta=v=>`<div class="sv2"><div class="sv2h"><div class="th">${(v.venta_items||[]).slice(0,3).map(i=>itImg(i)?`<img src="${esc(itImg(i))}" alt="" loading="lazy">`:`<div class="ph">${inicial(itName(i))}</div>`).join("")}</div>
 <div class="sv2t"><b>${resumenItems(v)}</b><small>${fdate(v.created_at)} · ${ftime(v.created_at)}</small></div><b class="sv2p">${$$(v.total)}</b></div>
 <div class="sv2m">${tipoBdV(v)} ${pagoBdV(v)}${v.cliente_nombre?`<span class="sv2c">👤 ${esc(nom(v.cliente_nombre))}</span>`:""}${v.profiles?`<span class="sv2c">Vendió: ${esc(v.profiles.nombre)}</span>`:""}</div>
 <div class="sv2a"><button class="btn g sm" data-tk="${v.id}">Ticket</button><button class="btn g sm" data-im="${v.id}">Imagen</button><button class="btn g sm" data-fa="${v.id}">Facturar</button>${ADM?`<a class="btn g sm" href="devoluciones.html#v=${v.id}">Devolver</a><button class="btn g sm dn" data-an="${v.id}">Anular</button><button class="btn g sm dn" data-el="${v.id}">Eliminar</button>`:""}</div></div>`;
/* Aviso de anulación: el sistema lo manda solo si la factura ya se había enviado por correo; si no, ofrece mandarlo */
async function facturaDeVenta(id){try{const {data}=await db.from("facturas").select("id,numero,cliente_nombre,cliente_correo,correo_enviado_en").contains("venta_ids",[id]).eq("estado","emitida").limit(1);return data&&data[0]||null}catch(e){return null}}
async function avisoAnulacion(f){
 if(!f)return;const num=fnum(f.numero);
 if(f.correo_enviado_en&&f.cliente_correo){toast("Se envió el aviso de anulación de "+num+" a "+f.cliente_correo);return}
 let sug=f.cliente_correo||"";if(!sug&&f.cliente_nombre){try{const {data}=await db.from("clientes").select("nombre,correo").ilike("nombre",f.cliente_nombre).limit(1);if(data&&data[0]&&data[0].correo)sug=data[0].correo}catch(e){}}
 const para=await DAY.input(`La factura ${num} se anuló, pero nunca se había enviado por correo, así que no se avisó a nadie.\n\nSi quieres avisarle al cliente, escribe su correo (o cancela):`,sug,{titulo:"Aviso de anulación",ok:"Enviar aviso"});
 if(!para||!para.trim())return;
 const ok=await espera(async()=>{await rpc("enviar_aviso_anulacion",{p_factura:f.id,p_para:para.trim()});return true},"Enviando aviso…");
 if(ok)toast("Aviso de anulación enviado a "+para.trim())}
async function anular(id,after){
 if(!soloAdmin())return;if(!await pedirClave("Vas a anular esta venta."))return;
 const v=[...S.ventas,...S.pend].find(x=>x.id===id);
 if(!await confirmar((v?lineas(v)+`<p>Total: <b>${$$(v.total)}</b></p>`:"")+`<p>La venta se anulará y <b>se devolverá el stock</b> al inventario.</p>`,{titulo:"Anular venta",ok:"Anular",peligro:true}))return;
 const fac=await facturaDeVenta(id);
 const ok=await espera(async()=>{await rpc("anular_venta",{p_venta:id});return true});
 if(ok){toast("Venta anulada y stock devuelto");snd("ok");await cargarProductos();filtrar(true);await after();await avisoAnulacion(fac)}}
async function eliminarVenta(id,after){
 if(!soloAdmin())return;if(!await pedirClave("Vas a eliminar esta venta."))return;
 const v=[...S.ventas,...S.pend].find(x=>x.id===id);
 const m=modal("Eliminar venta",(v?lineas(v)+`<p>Total: <b>${$$(v.total)}</b>${v.profiles?" · Vendió: "+esc(v.profiles.nombre):""}</p>`:"")+
  `<p class="pw">La venta desaparece por completo de ventas, reportes y cierres futuros. <b>No se puede deshacer.</b> Elige qué pasa con el stock:</p>
  <label class="cf-c"><input type="radio" name="evd" value="1" checked> Devolver los productos al stock</label>
  <label class="cf-c"><input type="radio" name="evd" value="0"> No devolver (el stock se queda como está)</label>
  <label class="cf-c"><input type="checkbox" name="evf"> Conservar la factura (que NO se anule)</label>
  <p class="hint">Si solo quieres corregir un error y dejar constancia, usa <b>Anular</b>: la venta queda en el historial.</p>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn dg" id="evOk">Eliminar</button>`});
 m.q("#evOk").onclick=async()=>{const dev=m.q("[name=evd]:checked").value==="1";
  const cons=m.q("[name=evf]").checked,fac=cons?null:await facturaDeVenta(id);
  const ok=await espera(async()=>{await rpc("eliminar_venta",{p_venta:id,p_devolver:dev,p_conservar_factura:cons});return true});
  if(ok){m.close();toast(dev?"Venta eliminada y stock devuelto":"Venta eliminada");snd("ok");await cargarProductos();filtrar(true);await after();await avisoAnulacion(fac)}}}
/* «Mi meta»: avance de la persona según sus ventas (Metas del equipo, migración 122) */
async function miMeta(hoy){
 let el=$("hMeta");if(!el){el=document.createElement("div");el.id="hMeta";$("hKpi").before(el)}
 if(!hoy){el.innerHTML="";return}
 const yo=me.id;const T={dia:"Mi meta de hoy",semana:"Mi meta de la semana",mes:"Mi meta del mes"};let h="";
 for(const t of ["dia","semana","mes"]){try{const {data}=await db.rpc("metas_avance",{p_tipo:t});const u=((data&&data.equipo)||[]).find(x=>x.id===yo);
  if(u&&+u.meta>0){const v=+u.vendido||0,m=+u.meta,p=Math.round(v/m*100);
   h+=`<div class="hmt"><div class="hmr"><div><b>${T[t]}</b><small>${$$(v)} de ${$$(m)}${v<m?" · faltan "+$$(m-v):" · ¡Cumplida! 🎉"}</small>${u.auto?`<small>Automática · según tu meta del mes</small>`:""}${t==="mes"&&u.desde&&u.hasta?`<small>📅 Del ${fdate(u.desde)} al ${fdate(u.hasta)}</small>`:""}</div><span>${p}%</span></div><div class="hmb"><i style="width:${Math.min(100,p)}%"></i></div></div>`}}catch(e){}}
 el.innerHTML=h}
async function pintarHoy(){
 const d=$("hDate").value||ymd(new Date());$("hDate").value=d;cargarCaja();
 const L=await espera(()=>ventasRango(d,d));if(!L)return;S.ventas=L;
 const g={ef:[0,0],tr:[0,0],tj:[0,0],ent:[0,0],cod:[0,0],cob:[0,0]};
 L.forEach(v=>{
  if(v.tipo==="cobro_pendiente"){g.cob[0]+=+v.total;g.cob[1]++;return}
  porForma(v).forEach(([m,x])=>{g[m][0]+=x;g[m][1]++});
  if(v.tipo==="entrega_pendiente"){g.ent[0]+=+v.total;g.ent[1]++}else if(v.tipo==="cod"){g.cod[0]+=+v.total;g.cod[1]++}});
 const kp=(n,k)=>`<div><span>${n}</span><b>${$$(g[k][0])}</b><small>${g[k][1]} ventas</small>${(k==="ent"||k==="cod")&&g[k][1]?`<small style="display:block;color:var(--mut,#777)">ya incluido en Efectivo/Transferencia/Tarjeta</small>`:""}</div>`;
 $("hKpi").innerHTML=kp("Efectivo","ef")+kp("Transferencia","tr")+kp("Tarjeta","tj")+kp("Pend. entrega","ent")+kp("Contra entrega","cod")+kp("Cobrado (fiado)","cob");
 $("hList").innerHTML=L.length?L.map(filaVenta).join(""):`<div class="empty card">No hay ventas para esta fecha</div>`;
 miMeta(d===ymd(new Date()));
 navBadge("hoy",d===ymd(new Date())?L.length:+document.querySelector('#bnav [data-p="hoy"] .nb').textContent||0)}
function aplicarQuick(){
 const q=$("vQuick").value;if(q==="all"||q==="custom")return;const t=new Date();let a;
 if(q==="yest"){const y=new Date(t.getFullYear(),t.getMonth(),t.getDate()-1);$("vFrom").value=ymd(y);$("vTo").value=ymd(y);return}
 if(q==="today")a=new Date(t.getFullYear(),t.getMonth(),t.getDate());
 else if(q==="week"){const dw=t.getDay();a=new Date(t.getFullYear(),t.getMonth(),t.getDate()-(dw===0?6:dw-1))}
 else if(q==="month")a=new Date(t.getFullYear(),t.getMonth(),1);else a=new Date(t.getFullYear(),0,1);
 $("vFrom").value=ymd(a);$("vTo").value=ymd(t)}

function limpiarVentas(){
 const m=modal("Limpiar ventas (liberar espacio)",`<p class="pw" style="margin-top:0">Borra ventas ya cerradas (completadas o anuladas) para liberar espacio. <b>Las facturas se conservan tal cual y NO se anulan.</b> Las ventas pendientes de entrega o cobro no se tocan. No se puede deshacer.</p>
  <div class="ctl" style="flex-direction:column;align-items:stretch;gap:8px"><button class="btn g" data-d="90" type="button">Borrar las de hace más de 90 días</button><button class="btn g" data-d="30" type="button">Borrar las de hace más de 30 días</button><button class="btn g" data-d="anu" type="button">Borrar solo las anuladas (conserva las completadas)</button><button class="btn g" data-d="all" type="button" style="color:var(--bad)">Borrar todas las ventas cerradas</button></div>
  <label class="cf-c" style="margin-top:8px"><input type="checkbox" id="lvDev"> Devolver los productos al stock</label>`,{foot:'<button class="btn g" data-x>Cancelar</button>'});
 m.el.addEventListener("click",async e=>{const b=e.target.closest("[data-d]");if(!b)return;const anu=b.dataset.d==="anu",dias=b.dataset.d==="all"||anu?null:+b.dataset.d,dev=m.q("#lvDev").checked;m.close();
  if(!await pedirClave("Vas a borrar ventas en bloque."))return;
  if(!await confirmar((anu?"Se borrarán <b>solo las ventas anuladas</b> (las completadas se quedan)":dias===null?"Se borrarán <b>todas</b> las ventas cerradas":"Se borrarán las ventas cerradas de hace más de <b>"+dias+" días</b>")+". Las facturas se conservan."+(dev?" El stock se devolverá.":" El stock no se toca."),{titulo:"Limpiar ventas",ok:"Borrar",peligro:true}))return;
  const n=await espera(()=>rpc("limpiar_ventas",{p_dias:dias,p_devolver:dev,p_solo_anuladas:anu}),"Borrando ventas…");
  if(n!==undefined&&n!==null){toast(n+" venta"+(n===1?"":"s")+" borrada"+(n===1?"":"s")+" · facturas conservadas");snd("ok");await cargarProductos().catch(()=>{});filtrar(true);if(S.tab==="ven")pintarVentas();else if(S.tab==="hoy")pintarHoy();if(S.tab==="fac")pintarFacturas()}})}
async function pintarVentas(){
 aplicarQuick();const a=$("vFrom").value,b=$("vTo").value,all=$("vQuick").value==="all"&&!a&&!b;
 const L=await espera(()=>ventasRango(all?null:a||null,all?null:b||null));if(!L)return;
 const ty=$("vType").value,pm=$("vPay").value;
 const qs=norm($("vSearch").value);
 S.ventas=L.filter(v=>(ty==="all"||v.tipo===ty)&&(pm==="all"||v.metodo_pago===pm||(v.metodo_pago==="Mixto"&&v.pagos&&v.pagos[pm]))&&(!qs||norm("#"+v.numero+" "+(v.cliente_nombre||"")+" "+(v.venta_items||[]).map(itName).join(" ")).includes(qs)));
 const tot=S.ventas.reduce((s,v)=>s+ +v.total,0),fx=k=>S.ventas.filter(v=>porForma(v).some(x=>x[0]===k)),ef=fx("ef"),tr=fx("tr"),tj=fx("tj");
 const kk={ef:"ef",tr:"tr",tj:"tj"},sm=l=>{const k=l===ef?"ef":l===tr?"tr":"tj";return l.reduce((s,v)=>s+porForma(v).filter(x=>x[0]===k).reduce((a,x)=>a+x[1],0),0)};
 $("vKpi").innerHTML=`<div><span>Total vendido</span><b>${$$(tot)}</b></div><div><span>Efectivo</span><b>${$$(sm(ef))}</b><small>${ef.length} transacciones</small></div><div><span>Transferencia</span><b>${$$(sm(tr))}</b><small>${tr.length} transacciones</small></div><div><span>Tarjeta</span><b>${$$(sm(tj))}</b><small>${tj.length} transacciones</small></div><div><span>Ventas</span><b>${S.ventas.length}</b></div><div><span>Promedio por venta</span><b>${$$(S.ventas.length?tot/S.ventas.length:0)}</b></div>`;
 S.vShown=100;listaVentas()}
function listaVentas(){
 const L=S.ventas;$("vList").innerHTML=L.length?L.slice(0,S.vShown).map(filaVenta).join(""):`<div class="empty card">No hay ventas en el periodo seleccionado</div>`;
 $("vMore").classList.toggle("hidden",L.length<=S.vShown)}

/* ---------- escáner (cámara y lector USB) ---------- */
let QR=null,lastScan="",lastScanT=0,lastSeenT=0,usbBuf="",usbT=0;
function escaneado(code,fromCam){
 code=String(code||"").trim();if(!code)return;
 if(S.venta){if((S.venta.p.codigo_barras||"").trim()===code)S.venta.inc();else{snd("err");toast("Termina o cancela la venta que tienes abierta")}return}
 const p=S.all.find(x=>x.codigo_barras&&x.codigo_barras.trim()===code);
 if(!p){snd("err");toast("Producto no existente");return}
 snd("ok");
 if(S.multi){addSel(p.id);return}
 if(S.tab!=="inv")tab("inv");
 abrF(true);$("fBar").value=code;filtrar();
 if(fromCam&&document.querySelector("dialog[open]"))return;
 requestAnimationFrame(()=>{const el=document.getElementById("row-1")||document.getElementById("card-1");if(el){el.classList.add("hl");el.scrollIntoView({behavior:"smooth",block:"center"})}});
 setTimeout(()=>{if(!document.querySelector("dialog[open]"))abrirVenta(p)},350);toast("Producto encontrado: "+p.nombre)}
function camara(){
 if(QR)return;
 if(typeof Html5Qrcode==="undefined"){toast("No se pudo cargar el escáner. Revisa tu conexión.");return}
 const box=document.createElement("div");box.className="scan";box.id="scanBox";
 box.innerHTML=`<div class="sh"><strong>Escanear código</strong><button class="btn g sm" type="button" id="scX">Cancelar</button></div><div id="rdr"></div>`;document.body.appendChild(box);
 const hd=box.querySelector(".sh");let drag=null;
 hd.addEventListener("pointerdown",e=>{if(e.target.closest("button"))return;const r=box.getBoundingClientRect();drag={x:e.clientX-r.left,y:e.clientY-r.top};box.style.left=r.left+"px";box.style.top=r.top+"px";box.style.transform="none";hd.setPointerCapture(e.pointerId)});
 hd.addEventListener("pointermove",e=>{if(!drag)return;box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,e.clientX-drag.x))+"px";box.style.top=Math.max(8,Math.min(innerHeight-box.offsetHeight-8,e.clientY-drag.y))+"px"});
 hd.addEventListener("pointerup",()=>{drag=null});
 box.querySelector("#scX").onclick=pararCamara;
 QR=new Html5Qrcode("rdr");lastScan="";
 QR.start({facingMode:"environment"},{fps:12,aspectRatio:1.6,qrbox:(w,h)=>({width:Math.max(120,Math.floor(w*.86)),height:Math.max(70,Math.floor(h*.62))})},txt=>{
  const c=txt.trim(),now=Date.now(),hueco=now-lastSeenT;lastSeenT=now;
  /* el mismo código seguido, sin haberlo quitado de la cámara, es la misma lectura; si lo apartas y lo vuelves a pasar, cuenta otra vez */
  if(c===lastScan&&hueco<700)return;
  if(!S.multi&&!S.venta&&document.querySelector("dialog[open]"))return;
  lastScan=c;lastScanT=now;escaneado(c,true)},()=>{}).catch(e=>{toast("No se pudo abrir la cámara: "+(e&&e.message||e));pararCamara()})}
function pararCamara(){const q=QR;QR=null;const rm=()=>{const b=document.getElementById("scanBox");if(b)b.remove()};
 if(q){q.stop().then(rm).catch(rm)}else rm()}
function usb(on){S.usb=on===undefined?!S.usb:on;$("bUsb").classList.toggle("on",S.usb);$("bUsb").setAttribute("aria-pressed",String(S.usb));
 if(S.usb){tab("inv");abrF(true);$("fBar").focus();toast("Lector USB activado")}else toast("Lector USB desactivado")}
document.addEventListener("keydown",e=>{
 if(S.usb&&(!document.querySelector("dialog[open]")||S.venta)){
  if(e.key==="Enter"){if(usbBuf){const c=usbBuf;usbBuf="";escaneado(c,false);e.preventDefault()}}
  else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey){const n=Date.now();if(n-usbT>100)usbBuf="";usbT=n;usbBuf+=e.key}}
 if(e.ctrlKey&&e.key.toLowerCase()==="b"){e.preventDefault();tab("inv");abrF(true);$("fBar").focus()}
 if(e.key==="Escape"&&QR)pararCamara()});

/* ---------- exportar inventario a Excel (con imágenes) ---------- */
async function excel(){
 if(!S.prods.length){toast("No hay productos en el inventario para exportar.");return}
 const conFotos=await new Promise(res=>{const m=modal("Exportar inventario a Excel",`<p style="margin:0 0 14px;color:var(--mute)">Sin fotos se genera al instante. Con fotos tarda más porque descarga la imagen de cada producto.</p><div style="display:grid;gap:8px"><button type="button" class="btn" id="xSin">Sin fotos (rápido)</button><button type="button" class="btn g" id="xCon">Con fotos</button></div>`,{});
  let ok=false;m.q("#xSin").onclick=()=>{ok=true;m.close();res(false)};m.q("#xCon").onclick=()=>{ok=true;m.close();res(true)};m.el.addEventListener("close",()=>{if(!ok)res(null)})});
 if(conFotos===null)return;
 await espera(async()=>{await lib("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js");
  const toJpeg=async url=>{const b=await(await fetch(url)).blob(),bmp=await createImageBitmap(b),k=Math.min(1,120/Math.max(bmp.width,bmp.height)),w=Math.max(1,Math.round(bmp.width*k)),h=Math.max(1,Math.round(bmp.height*k));
   const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(bmp,0,0,w,h);return {base64:c.toDataURL("image/jpeg",.85),w,h}};
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("Inventario");
  ws.columns=[["Imagen",conFotos?20:8],["Producto",34],["Código",16],["Código de barras",20],["Categoría",18],["Cantidad en stock",18],["Precio unitario",16],["Descuento %",12],["Precio final",12],["Descripción",40]].map(c=>({header:c[0],width:c[1]}));
  const h=ws.getRow(1);h.font={bold:true,color:{argb:"FFFFFFFF"}};h.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF6B2D3E"}};h.alignment={vertical:"middle",horizontal:"center"};h.height=24;
  const L=S.prods.slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));
  /* fotos: se descargan 8 a la vez (antes era una por una) */
  const IM=new Array(L.length);
  if(conFotos){let k=0,hechas=0;const ov=document.getElementById("ovT");
   await Promise.all(Array.from({length:8},async()=>{while(k<L.length){const i=k++;if(L[i].foto_url){try{IM[i]=await toJpeg(L[i].foto_url)}catch(e){}}hechas++;if(ov&&hechas%10===0)ov.textContent="Preparando fotos… "+Math.round(hechas/L.length*100)+"%"}}))}
  for(let i=0;i<L.length;i++){const p=L[i];
   const r=ws.addRow(["",p.nombre,p.codigo||"",p.codigo_barras||"",p.cat||"",p.stock,+p.precio_venta,+p.descuento_pct||0,p.fin,p.descripcion||""]);
   r.height=conFotos?95:20;r.alignment={vertical:"middle",wrapText:true};[7,9].forEach(c=>r.getCell(c).numFmt='"$"#,##0.00');
   if(conFotos&&IM[i]){try{const im=IM[i],id=wb.addImage({base64:im.base64,extension:"jpeg"});ws.addImage(id,{tl:{col:.1,row:i+1.1},ext:{width:im.w*.75,height:im.h*.75}})}catch(e){}}}
  ws.views=[{state:"frozen",ySplit:1}];
  const buf=await wb.xlsx.writeBuffer(),a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  a.download="inventario-daymar-shop-"+ymd(new Date())+".xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  toast("Inventario exportado a Excel.")},"Generando Excel…")}

/* ---------- navegación entre secciones ---------- */
const ALLT=[["inv"],["pend"],["hoy"],["ven"],["fac"],["urb"]];
const TABS=SOLO?[]:[["inv","Stock",IC.box],["hoy","Hoy",IC.cal],["ven","Ventas",IC.rec],["fac","Facturas",IC.fac]].concat(UR?[["urb","Urbby",'<path d="M6 4v9a6 6 0 0012 0V4"/><circle cx="9" cy="1.6" r=".4"/><circle cx="15" cy="1.6" r=".4"/>']]:[]);
if(SOLO){["bnav","bScan","bPhoto","bUsb","bMulti","bFast","bEye"].forEach(i=>{const e=$(i);if(e)e.classList.add("hidden")});const t=document.querySelector(".head .tot");if(t)t.classList.add("hidden");const mo=document.querySelector(".head .more");if(mo)mo.classList.add("hidden")}
$("bnav").innerHTML=TABS.map(t=>`<button type="button" data-p="${t[0]}">${ic(t[2])}<span>${t[1]}</span><span class="nb hidden">0</span></button>`).join("");
/* Botones de la cabecera: solo íconos (el nombre queda como ayuda al mantener el dedo/ratón y para lectores de pantalla) */
{const B=[["bScan",IC.scan,"Escanear"],["bPhoto",'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',"Buscar por foto"],["bUsb",'<rect x="7" y="3" width="10" height="8" rx="1.5"/><path d="M9 11v4a3 3 0 006 0v-4M12 18v3M10 6h1M13 6h1"/>',"Lector USB"],["bMulti",'<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/>',"Venta múltiple"],["bFast",'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',"Venta rápida"],["bMore",'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',"Más opciones"]];
 B.forEach(([id,svg,t])=>{const e=$(id);if(!e)return;e.classList.add("icb");e.innerHTML=ic(svg)+`<span class="icl">${t}</span>`;e.setAttribute("aria-label",t);e.title=t})}
async function tab(k){
 document.documentElement.removeAttribute("data-h");document.documentElement.setAttribute("data-tab",k);S.tab=k;
 if(!SOLO){const T={inv:["Almacenamiento",""],hoy:["Hoy","Ventas y movimientos del día"],ven:["Ventas","Historial de ventas del punto de venta"],fac:["Facturas","Emite y consulta tus facturas"],urb:["Urbby","Pedidos y productos en Urbby"]}[k];
  if(T){const h=document.querySelector(".head h1"),s=document.querySelector(".head h1+small");if(h)h.textContent=T[0];if(s)s.textContent=T[1];document.title="DAYMARSV – "+T[0]}}document.querySelectorAll("#bnav button").forEach(b=>b.classList.toggle("on",b.dataset.p===k));
 ALLT.forEach(t=>{const e=$("p-"+t[0]);if(e)e.classList.toggle("hidden",t[0]!==k)});
 {const sd=$("side");if(sd&&!SOLO){const hf=k==="fac"?"almacenamiento.html#fac":"almacenamiento.html";sd.querySelectorAll("nav a").forEach(l=>{const h=l.getAttribute("href");if(h==="almacenamiento.html"||h==="almacenamiento.html#fac")l.classList.toggle("on",h===hf)})}}
 if(k==="pend"){if(!S.pend.length)await cargarPend().catch(e=>toast(e.message));pintarPend()}
 if(k==="hoy")pintarHoy();
 if(k==="ven")pintarVentas();
 if(k==="fac")pintarFacturas();
 if(k==="urb"&&UR)UR.pintar($("urbBox"))}

/* ---------- documentos imprimibles (facturas y cierre de caja) ---------- */
let CFG=null;
async function ensureCfg(){
 if(CFG)return CFG;
 const {data}=await db.from("config_negocio").select("*").eq("id",1).maybeSingle();
 CFG=data||{nombre:"DAYMARSV",eslogan:"A Family Company",iva_pct:13,pie:"¡Gracias por su compra!"};return CFG}
const fnum=n=>"F-"+String(n).padStart(6,"0");
const DOC_CSS=`.fx{font-family:Arial,Helvetica,sans-serif;color:#222;background:#fff;box-sizing:border-box;position:relative;font-size:13px;line-height:1.35}
.fx *{box-sizing:border-box}.fx-a4{width:794px;padding:44px 48px}.fx-t80{width:302px;padding:14px 12px;font-size:12px}
.fx h1{margin:0;font-size:24px;color:#6B2D3E;letter-spacing:.5px}.fx-t80 h1{font-size:19px;text-align:center}
.fx .sl{color:#C9973F;font-weight:700;font-size:12px}.fx small{color:#666}
.fx .top{display:flex;justify-content:space-between;gap:20px;border-bottom:3px solid #6B2D3E;padding-bottom:14px;margin-bottom:14px}
.fx-t80 .top{display:block;text-align:center;border-bottom:1px dashed #888;padding-bottom:8px}
.fx .no{text-align:right}.fx-t80 .no{text-align:center;margin-top:6px}
.fx .no b{display:block;font-size:20px;color:#6B2D3E}.fx-t80 .no b{font-size:16px}
.fx .cl{background:#f7f2f3;border-radius:8px;padding:10px 12px;margin-bottom:14px}.fx-t80 .cl{background:none;padding:6px 0;border-bottom:1px dashed #888;border-radius:0}
.fx table{width:100%;border-collapse:collapse}.fx th{background:#6B2D3E;color:#fff;text-align:left;font-size:12px;padding:7px 8px}
.fx td{padding:7px 8px;border-bottom:1px solid #e6dde0;vertical-align:top}.fx tr{page-break-inside:avoid}
.fx .r{text-align:right;white-space:nowrap}.fx-t80 th{background:none;color:#000;border-bottom:1px solid #000;padding:4px 2px}.fx-t80 td{padding:4px 2px;border-bottom:1px dotted #aaa}
.fx .tt{margin-left:auto;width:290px;margin-top:12px}.fx-t80 .tt{width:100%}
.fx .tt div{display:flex;justify-content:space-between;padding:3px 0}.fx .tt .g{font-size:18px;font-weight:700;color:#6B2D3E;border-top:2px solid #6B2D3E;margin-top:4px;padding-top:7px}
.fx .ft{display:flex;gap:16px;align-items:center;margin-top:22px;border-top:1px solid #e6dde0;padding-top:12px}.fx-t80 .ft{display:block;text-align:center;margin-top:12px}
.fx .qr{width:84px;height:84px;flex:none}.fx-t80 .qr{margin:0 auto 6px}.fx .qr svg{width:100%;height:100%}
.fx .an{position:absolute;left:0;right:0;top:38%;text-align:center;font-size:84px;font-weight:700;color:rgba(179,38,30,.16);transform:rotate(-18deg);pointer-events:none}.fx-t80 .an{font-size:46px}
.fx .nt{margin-top:10px;color:#555}`;
const money=n=>"$"+Number(n||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
async function qrSvg(txt){try{await lib("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js");const q=qrcode(0,"M");q.addData(txt);q.make();return q.createSvgTag({cellSize:4,margin:0,scalable:true})}catch(e){return""}}
const T80_CSS=`.fx-t80.v2{padding:14px 14px 16px;font-size:11.5px;line-height:1.4;font-family:Helvetica,Arial,sans-serif;color:#111}
.fx-t80.v2 .t8c{text-align:center}.fx-t80.v2 h1{font-size:22px;margin:0 0 2px;color:#6B2D3E;font-weight:800}
.fx-t80.v2 .t8e{font-style:italic;color:#6B2D3E}
.fx-t80.v2 .t8d{border:0;border-top:1px dashed #9a8a8e;margin:10px 0}
.fx-t80.v2 .t8t{text-align:center;font-weight:800;font-size:15px;color:#6B2D3E}
.fx-t80.v2 .t8s{font-weight:800;font-size:11.5px;color:#6B2D3E;margin-bottom:2px}
.fx-t80.v2 table{width:100%;border-collapse:collapse;table-layout:fixed}
.fx-t80.v2 th{font-size:10px;font-weight:800;padding:5px 2px;border:0;border-bottom:1.5px solid #111;text-align:left;background:none;color:#111}
.fx-t80.v2 th.r,.fx-t80.v2 td.r{text-align:right}.fx-t80.v2 th.t8m,.fx-t80.v2 td.t8m{text-align:center}
.fx-t80.v2 td{padding:6px 2px;border:0;font-size:11px;vertical-align:top;word-break:break-word}
.fx-t80.v2 tbody tr:last-child td{border-bottom:1.5px solid #111}
.fx-t80.v2 .t8x{margin-top:6px}.fx-t80.v2 .t8x div{display:flex;justify-content:space-between;padding:1px 0}
.fx-t80.v2 .t8g{display:flex;justify-content:space-between;align-items:center;color:#6B2D3E;padding:2px 0;font-size:18px;font-weight:800}
.fx-t80.v2 .t8q{text-align:center;margin-top:12px}.fx-t80.v2 .t8q .qr{width:104px;height:104px;margin:0 auto 4px}
.fx-t80.v2 .t8k{font-size:7px;color:#333;word-break:break-all;line-height:1.25}
.fx-t80.v2 .t8p{text-align:center;margin-top:10px;font-weight:800;font-size:13px;color:#6B2D3E}.fx-t80.v2 .t8i{text-align:center;margin-top:3px}
.fx-t80.v2 .t8l{text-align:center;font-size:9px;margin-top:8px;line-height:1.3}
.fx-t80.v2 .t8n{text-align:center;color:#333;font-size:8.5px;margin-top:10px}`;
const IC_IG=`<svg viewBox="0 0 24 24" width="13" height="13" style="vertical-align:-2px;margin-right:4px" fill="none" stroke="#6B2D3E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="#6B2D3E" stroke="none"/></svg>`,IC_WA=`<svg viewBox="0 0 24 24" width="13" height="13" style="vertical-align:-2px;margin-right:4px" fill="#6B2D3E"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.900 11.900 0 0 0 4.600 4c1.700.7 2.400.8 3.200.7a2.700 2.700 0 0 0 1.800-1.300 2.200 2.200 0 0 0 .2-1.300c-.1-.1-.3-.2-.5-.3z"/></svg>`;
function subN(f){return f.iva_modo==="incluido"?+f.subtotal-(+f.iva_monto||0):+f.subtotal}
function venceF(f){const d=new Date((f.fecha||"")+"T12:00:00");if(isNaN(d))return "";d.setDate(d.getDate()+30);return d.toLocaleDateString("es-SV")}
const WD_CSS=`.fx-t80.v2.wd{width:500px;padding:20px 22px;font-size:15px}.fx-t80.v2.wd h1{font-size:30px}.fx-t80.v2.wd .t8t{font-size:20px}.fx-t80.v2.wd .t8s{font-size:15px}.fx-t80.v2.wd th{font-size:13px}.fx-t80.v2.wd td{font-size:14.5px;padding:8px 3px}.fx-t80.v2.wd .t8g{font-size:25px}.fx-t80.v2.wd .t8q .qr{width:140px;height:140px}.fx-t80.v2.wd .t8k{font-size:9px}.fx-t80.v2.wd .t8p{font-size:17px}.fx-t80.v2.wd .t8i{font-size:13px!important}.fx-t80.v2.wd .t8l{font-size:11.5px}.fx-t80.v2.wd .t8n{font-size:11px}`;
function facT80(f,c,its,qr,wd){
 const iv=f.iva_modo,r=s=>s?`<div>${esc(s)}</div>`:"",d=new Date(f.created_at||f.fecha),hora=f.created_at&&!isNaN(d)?", "+d.toLocaleTimeString("es-SV",{hour:"numeric",minute:"2-digit"}):"";
 const cod=[c.nombre||"DAYMARSV",fnum(f.numero),c.nit||"",f.fecha,(+f.total).toFixed(2),f.codigo].join("|");
 return `<div class="fx fx-t80 v2${wd?" wd":""}"><style>${DOC_CSS}${T80_CSS}${wd?WD_CSS:""}</style>${f.estado==="anulada"?'<div class="an">ANULADA</div>':""}
 <div class="t8c"><h1>${esc(c.nombre||"DAYMARSV")}</h1>${c.eslogan?`<div class="t8e">${esc(c.eslogan)}</div>`:""}${c.razon_social?r(c.razon_social):""}${r(c.direccion)}${r(c.correo)}${r(c.telefono)}${c.nit?r("NIT: "+c.nit):""}${c.nrc?r("NRC: "+c.nrc):""}${c.giro?r("Giro: "+c.giro):""}</div>
 <hr class="t8d"><div class="t8t">FACTURA</div><hr class="t8d">
 <div>Serie-N°: <b>${fnum(f.numero)}</b></div><div>Fecha: ${fdate(f.fecha)}${hora}</div><div>Vence: ${venceF(f)}</div><div>Pago: ${esc(f.metodo_pago||"")}</div><div>Caja: 001</div><div>Cajero: ${esc(String(f.cajero||(DAY.me&&DAY.me.nombre)||"ADMIN").toUpperCase())}</div>
 <hr class="t8d"><div class="t8s">CLIENTE</div><div>${esc(f.cliente_nombre||"Consumidor Final")}</div>${f.cliente_doc?`<div>NIT/DUI: ${esc(f.cliente_doc)}</div>`:""}${f.cliente_direccion?`<div>${esc(f.cliente_direccion)}</div>`:""}${f.cliente_telefono?`<div>Tel.: ${esc(f.cliente_telefono)}</div>`:""}
 <hr class="t8d">
 <table><colgroup><col style="width:42%"><col style="width:12%"><col style="width:23%"><col style="width:23%"></colgroup><thead><tr><th>PRODUCTO</th><th class="t8m">CANT</th><th class="r">P.UNIT</th><th class="r">TOTAL</th></tr></thead>
 <tbody>${its.map(i=>`<tr><td>${esc(i.nombre)}</td><td class="t8m">${i.cantidad}</td><td class="r">${(+i.precio_unit).toFixed(2)}</td><td class="r">${(+i.total).toFixed(2)}</td></tr>`).join("")}</tbody></table>
 <hr class="t8d"><div class="t8x"><div><span>Subtotal:</span><span>${money(subN(f))}</span></div>
 ${+f.descuento_monto?`<div><span>Descuento:</span><span>-${money(f.descuento_monto)}</span></div>`:""}${+f.envio?`<div><span>Envío:</span><span>${money(f.envio)}</span></div>`:""}
 ${iv!=="ninguno"?`<div><span>IVA ${+f.iva_pct}%${iv==="incluido"?" (incluido)":""}:</span><span>${money(f.iva_monto)}</span></div>`:`<div><span>Base imponible:</span><span>${money(f.subtotal)}</span></div>`}
 ${f.efectivo!=null?`<div><span>Efectivo recibido:</span><span>${money(f.efectivo)}</span></div><div><span>Cambio:</span><span>${money(f.cambio)}</span></div>`:""}</div>
 <div class="t8g"><span>TOTAL :</span><span>${money(f.total)}</span></div>
 ${f.nota?`<div class="nt" style="margin-top:6px">${esc(f.nota)}</div>`:""}
 <div class="t8q">${qr?`<div class="qr">${qr}</div>`:""}<div style="font-size:9px">Escanea para verificar factura</div><div class="t8k">${esc(cod)}</div></div>
 <hr class="t8d"><div class="t8p">${esc(c.pie||"¡GRACIAS POR SU COMPRA!")}</div>${(c.instagram||c.telefono)?`<div class="t8i" style="display:flex;justify-content:center;gap:10px;white-space:nowrap;font-size:10.5px">${c.instagram?`<span>${IC_IG}${esc(/^@/.test(c.instagram)?c.instagram:"@"+c.instagram)}</span>`:""}${c.telefono?`<span>${IC_WA}${esc(/^\+/.test(c.telefono)?c.telefono:"+503 "+c.telefono)}</span>`:""}</div>`:""}${c.condiciones?`<div class="t8l">${esc(c.condiciones)}</div>`:""}<div class="t8n">Documento generado electrónicamente<br>${esc(c.nombre||"DAYMARSV")} - Facturación POS</div></div>`}
/* Total en letras (dólares) */
function enLetras(n){
 const U=["","UNO","DOS","TRES","CUATRO","CINCO","SEIS","SIETE","OCHO","NUEVE","DIEZ","ONCE","DOCE","TRECE","CATORCE","QUINCE","DIECISÉIS","DIECISIETE","DIECIOCHO","DIECINUEVE","VEINTE","VEINTIUNO","VEINTIDÓS","VEINTITRÉS","VEINTICUATRO","VEINTICINCO","VEINTISÉIS","VEINTISIETE","VEINTIOCHO","VEINTINUEVE"];
 const D=["","","","TREINTA","CUARENTA","CINCUENTA","SESENTA","SETENTA","OCHENTA","NOVENTA"],C=["","CIENTO","DOSCIENTOS","TRESCIENTOS","CUATROCIENTOS","QUINIENTOS","SEISCIENTOS","SETECIENTOS","OCHOCIENTOS","NOVECIENTOS"];
 const c99=x=>x<30?U[x]:D[Math.floor(x/10)]+(x%10?" Y "+U[x%10]:""),c999=x=>x===100?"CIEN":(C[Math.floor(x/100)]+(x%100?(x>=100?" ":"")+c99(x%100):"")).trim();
 n=Math.round((+n||0)*100)/100;const e=Math.floor(n),ce=Math.round((n-e)*100),mi=Math.floor(e/1000),r=e%1000;
 let t=(mi?(mi===1?"MIL":c999(mi)+" MIL")+" ":"")+(r?c999(r):(e?"":"CERO"));return (t.trim()+" "+String(ce).padStart(2,"0")+"/100 DÓLARES").replace(/\s+/g," ")}
/* Factura tamaño carta, con la distribución de la representación gráfica de Hacienda (emisor, receptor, detalle y resumen) */
function facA4(f,c,its,qr){
 const e=s=>esc(s==null?"":String(s)),m=money,inc=f.iva_modo==="incluido",anul=f.estado==="anulada";
 const fh=f.created_at?new Date(f.created_at):new Date(f.fecha+"T12:00:00");
 const fecha=fdate(f.fecha)+(f.created_at?" "+fh.toLocaleTimeString("es-SV",{hour:"2-digit",minute:"2-digit"}):"");
 const B="border:1px solid #cfc3c7",TH="background:#6B2D3E;color:#fff;font-size:10.5px;font-weight:700;padding:6px 5px;text-align:center;border:1px solid #6B2D3E",TD="padding:6px 5px;font-size:11.5px;border:1px solid #e3d9dc;vertical-align:top";
 const L=its.map(i=>({q:i.cantidad,u:"Unidad",d:i.nombre+(i.codigo?" ("+i.codigo+")":""),pu:+i.precio_unit,de:0,t:+i.total}));
 if(+f.envio)L.push({q:1,u:"Servicio",d:"Envío",pu:+f.envio,de:0,t:+f.envio});
 const suma=L.reduce((a,x)=>a+x.t,0),desc=+f.descuento_monto||0,sub=suma-desc;
 const caja=(t,h)=>`<div style="${B};border-radius:8px;overflow:hidden;flex:1;min-width:0"><div style="background:#f3ecee;color:#6B2D3E;font-weight:700;font-size:11px;letter-spacing:1px;padding:6px 10px;border-bottom:1px solid #cfc3c7">${t}</div><div style="padding:8px 10px;font-size:11.5px;line-height:1.55">${h}</div></div>`;
 const fl=(k,v)=>v?`<div><span style="color:#6d6066">${k}:</span> ${e(v)}</div>`:"";
 const rs=(k,v,b)=>`<tr><td style="padding:4px 10px;font-size:11.5px;${b?"font-weight:800;background:#f3ecee;color:#6B2D3E":"color:#444"}">${k}</td><td style="padding:4px 10px;font-size:11.5px;text-align:right;${b?"font-weight:800;background:#f3ecee;color:#6B2D3E":""}">${v}</td></tr>`;
 return `<div style="position:relative;width:794px;min-height:1050px;box-sizing:border-box;padding:34px 38px;background:#fff;color:#222;font-family:Arial,Helvetica,sans-serif;overflow:hidden">
 ${anul?'<div style="position:absolute;inset:0;display:grid;place-items:center;pointer-events:none"><div style="transform:rotate(-28deg);font:900 110px Arial;color:rgba(179,38,30,.12);letter-spacing:8px">ANULADA</div></div>':""}
 <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding-bottom:14px;border-bottom:3px solid #6B2D3E">
  <div style="min-width:0"><div style="font:800 26px Arial;color:#6B2D3E;letter-spacing:.5px">${e(c.nombre||"DAYMARSV")}</div>${c.eslogan?`<div style="color:#C9973F;font-weight:700;font-size:12px">${e(c.eslogan)}</div>`:""}${c.razon_social?`<div style="font-size:12px;margin-top:4px">${e(c.razon_social)}</div>`:""}</div>
  <div style="${B};border-radius:10px;padding:10px 16px;text-align:center;min-width:230px"><div style="font:800 17px Arial;color:#6B2D3E;letter-spacing:1px">FACTURA</div><div style="font-size:11px;color:#6d6066;margin-top:2px">Consumidor final</div>
   <table style="margin:8px auto 0;border-collapse:collapse;font-size:11.5px;text-align:left"><tr><td style="color:#6d6066;padding:1px 8px 1px 0">N.º</td><td style="font-weight:800">${fnum(f.numero)}</td></tr><tr><td style="color:#6d6066;padding:1px 8px 1px 0">Fecha y hora</td><td>${e(fecha)}</td></tr><tr><td style="color:#6d6066;padding:1px 8px 1px 0">Condición</td><td>Contado</td></tr></table></div></div>
 <div style="display:flex;gap:12px;margin:14px 0">${caja("EMISOR",fl("Nombre",c.razon_social||c.nombre)+fl("NIT",c.nit)+fl("NRC",c.nrc)+fl("Actividad económica",c.giro)+fl("Dirección",c.direccion)+fl("Teléfono",c.telefono)+fl("Correo",c.correo))}
  ${caja("RECEPTOR",fl("Nombre",f.cliente_nombre||"Consumidor final")+fl("DUI/NIT",f.cliente_doc)+fl("Dirección",f.cliente_direccion)+fl("Teléfono",f.cliente_telefono)+fl("Correo",f.cliente_correo))}</div>
 <table style="width:100%;border-collapse:collapse"><thead><tr><th style="${TH};width:26px">N.º</th><th style="${TH};width:44px">Cant.</th><th style="${TH};width:60px">Unidad</th><th style="${TH};text-align:left">Descripción</th><th style="${TH};width:66px">Precio unitario</th><th style="${TH};width:62px">Descuento por ítem</th><th style="${TH};width:56px">Ventas no sujetas</th><th style="${TH};width:56px">Ventas exentas</th><th style="${TH};width:66px">Ventas gravadas</th></tr></thead>
 <tbody>${L.map((x,k)=>`<tr><td style="${TD};text-align:center">${k+1}</td><td style="${TD};text-align:center">${x.q}</td><td style="${TD};text-align:center">${x.u}</td><td style="${TD}">${e(x.d)}</td><td style="${TD};text-align:right">${m(x.pu)}</td><td style="${TD};text-align:right">${m(x.de)}</td><td style="${TD};text-align:right">${m(0)}</td><td style="${TD};text-align:right">${m(0)}</td><td style="${TD};text-align:right">${m(x.t)}</td></tr>`).join("")}</tbody></table>
 <div style="display:flex;gap:12px;margin-top:12px;align-items:flex-start">
  <div style="flex:1;min-width:0;display:grid;gap:10px">${caja("VALOR EN LETRAS",e(enLetras(f.total)))}${caja("FORMA DE PAGO",e(f.metodo_pago||"")+(f.efectivo!=null?` · Recibido ${m(f.efectivo)} · Cambio ${m(f.cambio)}`:""))}${f.nota?caja("OBSERVACIONES",e(f.nota)):""}</div>
  <table style="width:300px;border-collapse:collapse;${B}">${rs("Suma de ventas",m(suma))}${desc?rs("Descuentos",`-${m(desc)}`):""}${rs("Sub-total",m(sub))}${f.iva_modo!=="ninguno"?rs(`IVA ${+f.iva_pct}%${inc?" (incluido)":""}`,m(f.iva_monto)):""}${rs("Monto total de la operación",m(f.total))}${rs("TOTAL A PAGAR",m(f.total),1)}</table></div>
 <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-top:22px;padding-top:12px;border-top:1px solid #e3d9dc">
  <div style="font-size:11px;color:#555;line-height:1.5">${c.pie?`<div style="font-weight:700;color:#6B2D3E;font-size:12px">${e(c.pie)}</div>`:""}<div>Código de validación: <span style="font-family:monospace">${e(f.codigo)}</span></div></div>
  ${qr?`<div style="width:86px;height:86px;flex:none">${qr}</div>`:""}</div></div>`}
async function facHTML(f,fmt){
 const c=await ensureCfg(),its=f.factura_items||[],iv=f.iva_modo;
 const qr=await qrSvg(["FACTURA",fnum(f.numero),f.codigo,f.fecha,f.total].join("|"));
 if(fmt==="t80")return facT80(f,c,its,qr);
 if(fmt==="a4")return facA4(f,c,its,qr);
 const fila=i=>fmt==="t80"?`<tr><td colspan="3">${esc(i.nombre)}</td></tr><tr><td>${i.cantidad} × ${money(i.precio_unit)}</td><td></td><td class="r">${money(i.total)}</td></tr>`
  :`<tr><td>${i.cantidad}</td><td>${esc(i.nombre)}${i.codigo?` <small>(${esc(i.codigo)})</small>`:""}</td><td class="r">${money(i.precio_unit)}</td><td class="r">${money(i.total)}</td></tr>`;
 const dato=(l,v)=>v?`<div><small>${l}</small> ${esc(v)}</div>`:"";
 return `<div class="fx fx-${fmt}"><style>${DOC_CSS}</style>${f.estado==="anulada"?'<div class="an">ANULADA</div>':""}
 <div class="top"><div><h1>${esc(c.nombre||"DAYMARSV")}</h1><div class="sl">${esc(c.eslogan||"")}</div>
  ${c.razon_social?`<div>${esc(c.razon_social)}</div>`:""}${dato("NIT",c.nit)}${dato("NRC",c.nrc)}${c.giro?`<div>${esc(c.giro)}</div>`:""}${c.direccion?`<div>${esc(c.direccion)}</div>`:""}${dato("Tel.",c.telefono)}${dato("Instagram",c.instagram)}${c.correo?`<div>${esc(c.correo)}</div>`:""}</div>
  <div class="no"><span class="sl">FACTURA</span><b>${fnum(f.numero)}</b><div>${fdate(f.fecha)}</div><small>Pago: ${esc(f.metodo_pago)}</small></div></div>
 <div class="cl"><b>${esc(f.cliente_nombre||"Consumidor final")}</b>${dato("NIT/DUI:",f.cliente_doc)}${dato("Dirección:",f.cliente_direccion)}${dato("Tel.:",f.cliente_telefono)}</div>
 <table>${fmt==="t80"?"":'<thead><tr><th style="width:52px">Cant.</th><th>Descripción</th><th class="r">P. unit.</th><th class="r">Total</th></tr></thead>'}<tbody>${its.map(fila).join("")}</tbody></table>
 <div class="tt"><div><span>Subtotal</span><span>${money(subN(f))}</span></div>
  ${+f.descuento_monto?`<div><span>Descuento</span><span>-${money(f.descuento_monto)}</span></div>`:""}${+f.envio?`<div><span>Envío</span><span>${money(f.envio)}</span></div>`:""}
  ${iv!=="ninguno"?`<div><span>IVA ${+f.iva_pct}%${iv==="incluido"?" (incluido)":""}</span><span>${money(f.iva_monto)}</span></div>`:""}
  <div class="g"><span>TOTAL</span><span>${money(f.total)}</span></div>
  ${f.efectivo!=null?`<div><span>Efectivo recibido</span><span>${money(f.efectivo)}</span></div><div><span>Cambio</span><span>${money(f.cambio)}</span></div>`:""}</div>
 ${f.nota?`<div class="nt">${esc(f.nota)}</div>`:""}
 <div class="ft">${qr?`<div class="qr">${qr}</div>`:""}<div><b>${esc(c.pie||"")}</b><br><small>Código de validación: ${esc(f.codigo)}</small></div></div></div>`}
async function cierreHTML(c,fmt){
 const cf=await ensureCfg(),R=c.resumen||{};
 const N={ef:"Efectivo",tr:"Transferencia",tj:"Tarjeta",ent:"Pend. de entrega (completadas)",cod:"Contra entrega (completadas)",cob:"Pend. de pago (completadas)",dev:"Devoluciones y cambios (neto)"};
 const rows=Object.keys(N).filter(k=>k!=="dev"||R.dev).map(k=>`<tr><td>${N[k]}</td><td class="r">${(R[k]||{}).n||0}</td><td class="r">${money((R[k]||{}).total||0)}</td></tr>`).join("");
 const util=+c.total_ventas-+c.costo_total;
 return `<div class="fx fx-${fmt}"><style>${DOC_CSS}</style>
 <div class="top"><div><h1>${esc(cf.nombre||"DAYMARSV")}</h1><div class="sl">Cierre de caja</div></div>
 <div class="no"><b>${rangoTxt(c.fecha,c.fecha_hasta)}</b><small>Cerrado ${fdate(c.created_at)} ${ftime(c.created_at)}${c.profiles?" · "+esc(c.profiles.nombre):""}</small></div></div>
 <table><thead><tr><th>Concepto</th><th class="r">Ventas</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
 <div class="tt"><div class="g"><span>Total vendido</span><span>${money(c.total_ventas)}</span></div>
  <div><span>Ventas completadas</span><span>${c.n_ventas}</span></div><div><span>Ventas anuladas</span><span>${c.n_anuladas}</span></div>
  ${ADM?`<div><span>Costo de lo vendido</span><span>${money(c.costo_total)}</span></div><div><span>Utilidad bruta</span><span>${money(util)}</span></div>`:""}
  ${R.caja?`<div><span>Fondo inicial de caja</span><span>${money(R.caja.fondo)}</span></div>${+R.caja.abonos?`<div><span>Abonos en efectivo</span><span>${money(R.caja.abonos)}</span></div>`:""}${+R.caja.entradas?`<div><span>Entradas de efectivo</span><span>${money(R.caja.entradas)}</span></div>`:""}${+R.caja.salidas?`<div><span>Salidas de efectivo</span><span>−${money(R.caja.salidas)}</span></div>`:""}`:""}
  <div><span>Efectivo esperado</span><span>${money(c.esperado_efectivo)}</span></div>
  ${c.efectivo_contado!=null?`<div><span>Efectivo contado</span><span>${money(c.efectivo_contado)}</span></div><div><b>Diferencia</b><b style="color:${+c.diferencia===0?"#2f7d4f":"#b3261e"}">${money(c.diferencia)}</b></div>`:""}</div>
 ${c.nota?`<div class="nt"><b>Nota:</b> ${esc(c.nota)}</div>`:""}</div>`}

/* Imprimir (diálogo del navegador) o guardar como PDF */
function imprimir(html,fmt){
 const tk=fmt==="t80"||fmt==="tk",f=document.createElement("iframe");
 f.style.cssText=`position:fixed;left:-10000px;top:0;width:${tk?"320px":"820px"};height:1200px;border:0`;document.body.appendChild(f);
 const d=f.contentWindow.document;d.open();
 d.write(`<!doctype html><html><head><meta charset="utf-8"><title>DAYMAR-SHOP</title><style>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;padding:0;background:#fff}.fx{box-shadow:none!important}${tk?".tkt,.fx-t80{width:80mm!important;max-width:none!important;margin:0!important;box-sizing:border-box}":""}</style></head><body>${html}</body></html>`);d.close();
 setTimeout(()=>{try{
   const st=d.createElement("style");
   if(tk){const h=Math.ceil(d.body.getBoundingClientRect().height),mm=Math.ceil(h*25.4/96)+6;st.textContent=`@page{size:80mm ${mm}mm;margin:0}`}
   else st.textContent="@page{size:A4;margin:0}";
   d.head.appendChild(st);f.contentWindow.focus();f.contentWindow.print()}catch(e){toast("No se pudo abrir la impresión")}setTimeout(()=>f.remove(),120000)},450)}
async function pdfBlob(html,fmt){
 await lib("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js");await lib("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");
 const host=document.createElement("div");host.style.cssText="position:fixed;left:-10000px;top:0;background:#fff";host.innerHTML=html;document.body.appendChild(host);
 const peq=fmt==="t80"||fmt==="tk";if(peq)host.style.width="340px";
 let c,el;try{el=host.firstElementChild;if(peq){el.style.maxWidth="none";el.style.margin="0";if(el.classList.contains("tkt"))el.style.width="300px"}
  try{await document.fonts.ready}catch(e){}await new Promise(r=>setTimeout(r,60));
  c=await DAY.h2c(el,{backgroundColor:"#ffffff",scale:peq?2.5:2,useCORS:true,logging:false,windowWidth:Math.max(1000,el.offsetWidth+40),width:el.offsetWidth,height:el.offsetHeight})}finally{host.remove()}
 const {jsPDF}=window.jspdf;
 if(fmt==="t80"||fmt==="tk"){const w=80,h=c.height*w/c.width,p=new jsPDF({unit:"mm",format:[w,Math.max(h,40)],orientation:Math.max(h,40)>=w?"p":"l"});p.addImage(c.toDataURL("image/jpeg",.9),"JPEG",0,0,w,h);return p.output("blob")}
 const p=new jsPDF("p","mm","a4"),W=210,H=297,pageH=Math.floor(c.width*H/W);
 for(let y=0;y<c.height;y+=pageH){const s=document.createElement("canvas");s.width=c.width;s.height=Math.min(pageH,c.height-y);const x=s.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,s.width,s.height);x.drawImage(c,0,y,c.width,s.height,0,0,c.width,s.height);
  if(y)p.addPage();p.addImage(s.toDataURL("image/jpeg",.9),"JPEG",0,0,W,s.height*W/c.width)}
 return p.output("blob")}
/* Entrega el PDF: en el celular abre el menú de compartir/imprimir; si no se puede, lo abre o lo descarga */
async function entregarPdf(blob,nombre,modo){
 const file=new File([blob],nombre,{type:"application/pdf"});
 if(modo==="imprimir"&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:nombre});return}catch(e){if(e&&e.name==="AbortError")return}}
 const url=URL.createObjectURL(blob);
 if(modo==="imprimir"){const w=window.open(url,"_blank");if(w){setTimeout(()=>URL.revokeObjectURL(url),120000);return}}
 const a=document.createElement("a");a.href=url;a.download=nombre;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}
async function descargarPdf(html,fmt,nombre,modo){
 await espera(async()=>{const b=await pdfBlob(html,fmt);await entregarPdf(b,nombre,modo||"descargar");toast("PDF generado")},"Generando PDF…")}
/* Vista previa con botones de impresión y PDF */
async function vistaDoc(titulo,build,nombre,extra){
 const fmtSaved=LS("dms_fmt2")||"t80";let fmt=fmtSaved;
 const m=modal(esc(titulo),`<div class="tp" id="dfF"><button type="button" data-f="a4">Carta / A4</button><button type="button" data-f="t80">Ticket 80 mm</button></div><div class="docv" id="dvB"></div>`,
  {big:true,foot:`${extra||""}<button class="btn g" data-x>Cerrar</button><button class="btn g" id="dvP">Imprimir</button><button class="btn" id="dvD">Descargar PDF</button>`});
 let html="";
 const draw=async()=>{m.el.querySelectorAll("#dfF button").forEach(b=>b.classList.toggle("on",b.dataset.f===fmt));
  html=await build(fmt);const box=m.q("#dvB");box.innerHTML=`<div class="dvz">${html}</div>`;
  const w=fmt==="t80"?302:794,z=Math.min(1,(box.clientWidth-8)/w);box.firstElementChild.style.zoom=z>0?z:1};
 m.q("#dfF").addEventListener("click",e=>{const b=e.target.closest("[data-f]");if(!b)return;fmt=b.dataset.f;LS("dms_fmt2",fmt);draw()});
 m.q("#dvP").onclick=()=>fmt==="t80"?descargarPdf(html,fmt,nombre+"-ticket.pdf","imprimir"):imprimir(html,fmt);m.q("#dvD").onclick=()=>descargarPdf(html,fmt,nombre+(fmt==="t80"?"-ticket":"")+".pdf");
 await draw();return m}

/* ---------- FACTURAS ---------- */
const hoyD=()=>ymd(new Date());
const IVAN={incluido:"IVA incluido en los precios",agregado:"Agregar IVA al total",ninguno:"Sin IVA"};
async function cargarFactura(id){
 const {data,error}=await db.from("facturas").select("*,factura_items(*)").eq("id",id).single();
 if(error)throw new Error(error.message);data.factura_items.sort((a,b)=>a.orden-b.orden);return data}
function quickFac(){
 const q=$("fcQuick").value;if(q==="all"||q==="custom")return;const t=new Date();let a=new Date(t.getFullYear(),t.getMonth(),t.getDate()),b=t;
 if(q==="yest"){a=new Date(t.getFullYear(),t.getMonth(),t.getDate()-1);b=a}
 else if(q==="week"){const dw=t.getDay();a=new Date(t.getFullYear(),t.getMonth(),t.getDate()-(dw===0?6:dw-1))}
 else if(q==="month")a=new Date(t.getFullYear(),t.getMonth(),1);else if(q==="year")a=new Date(t.getFullYear(),0,1);
 $("fcFrom").value=ymd(a);$("fcTo").value=ymd(b)}
async function pintarFacturas(){
 quickFac();const a=$("fcFrom").value,b=$("fcTo").value,es=$("fcEst").value,q=norm($("fcQ").value);
 const L=await espera(()=>fetchAll(()=>{let r=db.from("facturas").select("*,factura_items(nombre)").order("created_at",{ascending:false});
  if(a)r=r.gte("fecha",a);if(b)r=r.lte("fecha",b);if(es!=="all")r=r.eq("estado",es);return r}),"Cargando facturas…");if(!L)return;
 S.fac=L.filter(f=>!q||norm(fnum(f.numero)+" "+f.numero+" "+(f.cliente_nombre||"")+" "+f.codigo+" "+(f.cliente_doc||"")+" "+f.factura_items.map(i=>i.nombre).join(" ")).includes(q));
 const em=S.fac.filter(f=>f.estado==="emitida"),sm=k=>em.reduce((s,f)=>s+ +f[k],0);
 $("fcKpi").innerHTML=`<div><span>Facturado</span><b>${$$(sm("total"))}</b><small>${em.length} emitidas</small></div><div><span>IVA</span><b>${$$(sm("iva_monto"))}</b></div><div><span>Descuentos</span><b>${$$(sm("descuento_monto"))}</b></div><div><span>Anuladas</span><b>${S.fac.length-em.length}</b></div><div><span>Ticket promedio</span><b>${$$(em.length?sm("total")/em.length:0)}</b></div>`;
 $("fcList").innerHTML=S.fac.length?S.fac.slice(0,300).map(f=>`<div class="sv" data-fid="${f.id}">${S.fsel?`<input type="checkbox" data-fsel ${S.fsel.has(f.id)?"checked":""} style="width:20px;height:20px;margin-right:8px;flex:none">`:""}<div class="ti"><b>${fnum(f.numero)} · ${esc(f.cliente_nombre||"Consumidor final")}</b><small>${fdate(f.fecha)} · ${f.factura_items.length} línea${f.factura_items.length===1?"":"s"}</small><br>${pagoBd(f.metodo_pago)} ${f.estado==="anulada"?'<span class="bd or">Anulada</span>':""}${f.correo_enviado_en?`<span class="bd ok" title="Enviada a ${esc(f.cliente_correo||"")}">✉ Al cliente · ${fdate(f.correo_enviado_en)}</span>`:f.enviada_tienda_en?`<span class="bd" title="No se envió al cliente">🏪 Solo a la tienda · ${fdate(f.enviada_tienda_en)}</span>`:f.estado!=="anulada"?`<span class="bd" style="opacity:.75">Sin enviar</span>`:""}</div>${f.correo_enviado_en&&f.cliente_correo?`<div class="fcto" style="font-size:12px;color:var(--mute);margin-top:4px;overflow-wrap:anywhere">Enviada a ${esc(f.cliente_correo)}</div>`:""}
  <div class="am2"><b style="${f.estado==="anulada"?"text-decoration:line-through;color:var(--mute)":""}">${$$(f.total)}</b><div class="fac-ac"><button class="btn g sm" data-fa="ver">Ver</button><button class="btn g sm" data-fa="print">Imprimir</button><button class="btn g sm" data-fa="pdf">PDF</button>${f.estado==="emitida"?`<button class="btn g sm" data-fa="mail">${f.correo_enviado_en?"Reenviar":"Correo"}</button>${ADM?`<button class="btn g sm" data-fa="dte" title="Factura electrónica de Hacienda">Electrónica</button>`:""}`:""}${DAY.principal?`<button class="btn g sm" data-fa="del" style="color:var(--bad)">Eliminar</button>`:""}</div></div></div>`).join("")
  :`<div class="empty card">No hay facturas con estos filtros.<br><button class="btn" id="fcNew2" style="margin-top:10px">Crear la primera factura</button></div>`;
 const n2=$("fcNew2");if(n2)n2.onclick=()=>nuevaFactura()}
if(ADM&&$("fcDte"))$("fcDte").classList.remove("hidden");
$("fcList").addEventListener("click",async e=>{
 const b=e.target.closest("[data-fa]"),r=e.target.closest("[data-fid]");if(!r)return;const id=r.dataset.fid;
 if(S.fsel){if(e.target.closest("[data-fa]")&&!e.target.closest("[data-fsel]")){}else{if(S.fsel.has(id))S.fsel.delete(id);else S.fsel.add(id);const k=r.querySelector("[data-fsel]");if(k)k.checked=S.fsel.has(id);selBar();return}}
 try{
  if(b&&b.dataset.fa==="dte"){location.href="dte.html?f="+encodeURIComponent(id);return}
  if(b&&b.dataset.fa==="del"){await borrarFacturas([id]);return}
  if(!b||b.dataset.fa==="ver"){const f=await espera(()=>cargarFactura(id));if(f)abrirFactura(f)}
  else if(b.dataset.fa==="print"){const f=await espera(()=>cargarFactura(id));if(f){const fm=LS("dms_fmt2")||"t80",h=await facHTML(f,fm);if(fm==="t80")descargarPdf(h,fm,fnum(f.numero)+"-ticket.pdf","imprimir");else imprimir(h,fm)}}
  else if(b.dataset.fa==="mail"){const f=await espera(()=>cargarFactura(id));if(f)await modalEnviarFactura(f,pintarFacturas)}
  else if(b.dataset.fa==="pdf"){const f=await espera(()=>cargarFactura(id));if(f){const fm=LS("dms_fmt2")||"t80";descargarPdf(await facHTML(f,fm),fm,fnum(f.numero)+(fm==="t80"?"-ticket":"")+".pdf")}}
 }catch(err){toast(err.message)}});
async function correoListo(){let st=null;try{st=await rpc("config_correo_estado")}catch(e){}
 if(!st||!st.listo){toast("El correo automático aún no está configurado (Finanzas → Datos del negocio, administrador principal)");return null}return st}
const mailOk=v=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
function pedirCorreo(titulo,texto,pre,btn){return new Promise(res=>{let hecho=false;
 const mm=modal(titulo,`<p class="pw" style="margin-top:0">${texto}</p><label>Correo del cliente</label><input id="emP" type="email" inputmode="email" maxlength="120" placeholder="cliente@correo.com" value="${esc(pre||"")}"><div class="err2" id="emE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="emOk">${btn||"Enviar"}</button>`});
 const fin=v=>{if(!hecho){hecho=true;res(v)}};
 mm.q("#emOk").onclick=()=>{const para=mm.q("#emP").value.trim();if(!mailOk(para)){mm.q("#emE").textContent="Escribe un correo válido.";return}fin(para);mm.close()};
 mm.el.addEventListener("click",e=>{if(e.target.closest("[data-x]"))fin(null)});mm.el.addEventListener("close",()=>fin(null))})}
async function correoDeCliente(id,nombre,tel){try{
 if(id){const {data}=await db.from("clientes").select("correo").eq("id",id).maybeSingle();if(data&&data.correo)return data.correo}
 const d8=String(tel||"").replace(/\D/g,"").slice(-8);
 if(d8.length===8){const {data}=await db.from("clientes").select("telefono,correo").not("correo","is",null).not("telefono","is",null).limit(1000);const h=(data||[]).find(c=>String(c.telefono).replace(/\D/g,"").slice(-8)===d8);if(h)return h.correo}
 if(nombre&&nombre.trim()&&!/^consumidor/i.test(nombre.trim())){const {data}=await db.from("clientes").select("correo").ilike("nombre",nombre.trim().replace(/[%_\\]/g,"\\$&")).not("correo","is",null).limit(1);if(data&&data[0])return data[0].correo}}catch(e){}return""}
const caja=(neg,tit,cuerpo)=>`<div style="background:#f5f1f2;padding:20px 8px;font-family:Arial,Helvetica,sans-serif;color:#222"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:10px;padding:24px"><h1 style="margin:0;text-align:center;color:#6B2D3E;font-size:24px">${esc(neg)}</h1><div style="text-align:center;color:#6B2D3E;font-style:italic;margin-bottom:14px">${esc(tit)}</div>${cuerpo}</div></div>`;
const filaK=(l,v,b)=>`<tr><td style="padding:4px 6px;${b?"font-weight:bold;color:#6B2D3E;font-size:16px":""}">${l}</td><td style="padding:4px 6px;text-align:right;${b?"font-weight:bold;color:#6B2D3E;font-size:16px":""}">${v}</td></tr>`;
async function modalEnviarFactura(f,despues){
 const st=await correoListo();if(!st)return;
 const pre=f.cliente_correo||await correoDeCliente(f.cliente_id,f.cliente_nombre,f.cliente_telefono);
 const para=await pedirCorreo("Enviar factura por correo","Se enviará la factura <b>"+fnum(f.numero)+"</b> con el detalle y el PDF adjunto.",pre,"Enviar factura");if(!para)return;
 const ok=await conProgreso("Enviando factura…",()=>enviarFacturaCorreo(f,para),"Factura enviada a "+para);if(ok){f.cliente_correo=para;snd("ok");if(despues)despues()}}
const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(",")[1]);r.onerror=no;r.readAsDataURL(b)});

/* PDF de la factura dibujado con texto (rápido en el celular, sin capturar la pantalla) */
async function facturaPdfVector(f,c){
 await lib("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");await lib("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js");
 const {jsPDF}=window.jspdf,W=80,M=5,AN=W-2*M,WN=[107,45,62],NG=[17,17,17];
 const lim=s=>String(s==null?"":s).replace(/[^ -ÿ]/g,""),its=f.factura_items||[],iv=f.iva_modo;
 const ig=c.instagram?(/^@/.test(c.instagram)?c.instagram:"@"+c.instagram):"",tel=c.telefono?(/^\+/.test(c.telefono)?c.telefono:"+503 "+c.telefono):"";
 let qr=null;try{qr=qrcode(0,"M");qr.addData(["FACTURA",fnum(f.numero),f.codigo,f.fecha,f.total].join("|"));qr.make()}catch(e){qr=null}
 const d=new Date(f.created_at||f.fecha),hora=f.created_at&&!isNaN(d)?", "+d.toLocaleTimeString("es-SV",{hour:"numeric",minute:"2-digit"}):"";
 const cod=[c.nombre||"DAYMARSV",fnum(f.numero),c.nit||"",f.fecha,(+f.total).toFixed(2),f.codigo].join("|");
 const draw=p=>{let y=M+5;
  const font=o=>{p.setFont("helvetica",o.b?"bold":(o.i?"italic":"normal"));p.setFontSize(o.sz||8);p.setTextColor(...(o.c||NG))};
  const lh=o=>(o.sz||8)*0.43;
  const line=(s,x,o={})=>{font(o);p.text(lim(s),x,y,{align:o.a||"left"})};
  const para=(s,o={})=>{font(o);p.splitTextToSize(lim(s),AN).forEach(l=>{p.text(l,o.a==="c"?W/2:M,y,{align:o.a==="c"?"center":"left"});y+=lh(o)})};
  const raya=()=>{y+=0.8;p.setDrawColor(150);p.setLineDashPattern([1,1],0);p.line(M,y,W-M,y);p.setLineDashPattern([],0);y+=4.4};
  const solida=()=>{p.setDrawColor(20);p.setLineWidth(0.3);p.line(M,y,W-M,y);p.setLineWidth(0.2)};
  const fila=(a,b,o={})=>{line(a,M,o);line(b,W-M,{...o,a:"right"});y+=lh(o)+0.6};
  para(c.nombre||"DAYMARSV",{sz:16,b:1,c:WN,a:"c"});y+=0.5;
  if(c.eslogan)para(c.eslogan,{sz:9,i:1,c:WN,a:"c"});
  [c.razon_social,c.direccion,c.correo,c.telefono,c.nit&&"NIT: "+c.nit,c.nrc&&"NRC: "+c.nrc,c.giro&&"Giro: "+c.giro].filter(Boolean).forEach(t=>para(t,{sz:8,a:"c"}));
  raya();para("FACTURA",{sz:11,b:1,c:WN,a:"c"});raya();
  line("Serie-N°: "+fnum(f.numero),M,{b:1});y+=3.8;line("Fecha: "+fdate(f.fecha)+hora,M);y+=3.8;
  const dv=new Date((f.fecha||"")+"T12:00:00");if(!isNaN(dv)){dv.setDate(dv.getDate()+30);line("Vence: "+dv.toLocaleDateString("es-SV"),M);y+=3.8}
  line("Pago: "+(f.metodo_pago||""),M);y+=3.8;line("Caja: 001",M);y+=3.8;line("Cajero: "+String(f.cajero||(DAY.me&&DAY.me.nombre)||"ADMIN").toUpperCase(),M);y+=3.8;
  raya();line("CLIENTE",M,{b:1,c:WN});y+=3.8;
  [f.cliente_nombre||"Consumidor Final",f.cliente_doc&&"NIT/DUI: "+f.cliente_doc,f.cliente_direccion,f.cliente_telefono&&"Tel.: "+f.cliente_telefono].filter(Boolean).forEach(t=>para(t,{sz:8}));
  raya();
  const X1=M+37,X2=M+55;line("PRODUCTO",M,{b:1,sz:7.5});line("CANT",X1,{b:1,sz:7.5,a:"center"});line("P.UNIT",X2,{b:1,sz:7.5,a:"right"});line("TOTAL",W-M,{b:1,sz:7.5,a:"right"});y+=1.6;solida();y+=3.6;
  its.forEach(i=>{const ls=p.splitTextToSize(lim(i.nombre),31);font({sz:8});ls.forEach((l,k)=>{p.text(l,M,y);if(k===0){p.text(String(i.cantidad),X1,y,{align:"center"});p.text((+i.precio_unit).toFixed(2),X2,y,{align:"right"});p.text((+i.total).toFixed(2),W-M,y,{align:"right"})}y+=3.6});y+=0.8});
  solida();y+=4;
  fila("Subtotal:",money(subN(f)));
  if(+f.descuento_monto)fila("Descuento:","-"+money(f.descuento_monto));
  if(+f.envio)fila("Envío:",money(f.envio));
  if(iv!=="ninguno")fila("IVA "+(+f.iva_pct)+"%"+(iv==="incluido"?" (incluido):":":"),money(f.iva_monto));else fila("Base imponible:",money(f.subtotal));
  if(f.efectivo!=null){fila("Efectivo recibido:",money(f.efectivo));fila("Cambio:",money(f.cambio))}
  y+=2.2;line("TOTAL :",M,{b:1,sz:13,c:WN});line(money(f.total),W-M,{b:1,sz:13,c:WN,a:"right"});y+=3;
  if(f.nota){y+=2;para(f.nota,{sz:7})}
  y+=3;
  if(qr){const n=qr.getModuleCount(),S=30,cs=S/n,x0=(W-S)/2;p.setFillColor(0,0,0);for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(qr.isDark(r,k))p.rect(x0+k*cs,y+r*cs,cs+0.02,cs+0.02,"F");y+=S+3}
  para("Escanea para verificar factura",{sz:7,a:"c"});para(cod,{sz:5,a:"c"});y+=2;
  raya();para(c.pie||"¡GRACIAS POR SU COMPRA!",{sz:10,b:1,c:WN,a:"c"});y+=0.5;
  if(ig||tel)para([ig&&"Instagram: "+ig,tel&&"WhatsApp: "+tel].filter(Boolean).join("   "),{sz:7.5,a:"c"});
  if(c.condiciones){y+=1.5;para(c.condiciones,{sz:6.2,a:"c"})}
  y+=2;para("Documento generado electrónicamente",{sz:6.5,a:"c",c:[60,60,60]});para((c.nombre||"DAYMARSV")+" - Facturación POS",{sz:6.5,a:"c",c:[60,60,60]});
  return y+M};
 const tmp=new jsPDF({unit:"mm",format:[W,600]});const h=Math.max(60,Math.ceil(draw(tmp)));
 const p=new jsPDF({unit:"mm",format:[W,h],orientation:h>=W?"p":"l"});draw(p);return p.output("blob")}
function dlgEstado(txt){const d=document.createElement("dialog");d.style.cssText="border:0;border-radius:18px;padding:26px 30px;text-align:center;min-width:230px;max-width:86vw;background:#fff;color:#2a1a20;box-shadow:0 20px 60px #0006;font:inherit";
 d.addEventListener("cancel",e=>e.preventDefault());document.body.appendChild(d);
 const close=()=>{try{d.close()}catch(e){}d.remove()};
 const set=(h,spin,btn)=>{d.innerHTML=(spin?'<div class="spin" style="margin:0 auto 12px;width:34px;height:34px"></div>':"")+'<div style="font-size:16px;font-weight:600">'+h+"</div>"+(btn?'<button class="btn" style="margin-top:16px" id="pgOk" type="button">Entendido</button>':"");const b=d.querySelector("#pgOk");if(b)b.onclick=close};
 d.showModal();set(txt,true);return {set,close}}
async function conProgreso(txt,fn,okTxt){const g=dlgEstado(esc(txt));try{const r=await fn();g.set('<div style="font-size:38px;color:#2f7d4f;line-height:1">✓</div>'+esc(okTxt||"Listo"));setTimeout(g.close,1100);return r}catch(e){g.set(esc(e&&e.message||String(e)),false,true);return null}}
function cuerpoFacturaEmail(f,c,x){
 const neg=c.nombre||"DAYMARSV",its=f.factura_items||[],iv=f.iva_modo,W="#6B2D3E";
 const ig=c.instagram?String(c.instagram).replace(/^@/,""):"",tel=String(c.telefono||"").replace(/\D/g,""),wa=tel.length===8?"503"+tel:tel;
 const cli=f.cliente_nombre&&f.cliente_nombre!=="Consumidor Final"?" "+esc(f.cliente_nombre):"";
 const logo=new URL("img/logo-correo.jpg",location.href).href;
 const fl=(l,v,b)=>`<tr><td style="padding:3px 6px;${b?"font-size:18px;font-weight:bold;color:"+W:""}">${l}</td><td style="padding:3px 6px;text-align:right;${b?"font-size:18px;font-weight:bold;color:"+W:""}">${v}</td></tr>`;
 const tr=its.map(i=>`<tr><td style="padding:8px 6px;border-bottom:1px solid #eee">${esc(i.nombre)}</td><td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:center">${i.cantidad}</td><td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:right">${money(i.precio_unit)}</td><td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:right">${money(i.total)}</td></tr>`).join("");
 const btn=(url,txt,bg)=>`<a href="${esc(url)}" style="display:inline-block;margin:4px;padding:11px 18px;background:${bg};color:#fff;text-decoration:none;border-radius:24px;font-weight:bold;font-size:14px">${txt}</a>`;
 const seg=(t,cont)=>`<div style="margin-top:22px"><div style="font-weight:bold;color:${W};font-size:15px;margin-bottom:6px">${t}</div>${cont}</div>`;
 const datos=[["Fecha",fdate(f.fecha)],["Pago",esc(f.metodo_pago||"")],...(f.cliente_doc?[["NIT/DUI",esc(f.cliente_doc)]]:[]),...(f.cliente_direccion?[["Dirección",esc(f.cliente_direccion)]]:[])].map(r=>`<tr><td style="padding:2px 6px;color:#666">${r[0]}</td><td style="padding:2px 6px;text-align:right">${r[1]}</td></tr>`).join("");
 const env=x.ventas.filter(v=>v.tipo==="cod"||v.tipo==="entrega_pendiente").map(v=>{const emp=v.empresa_envio?" con "+esc(v.empresa_envio):"";return v.entregado_en?`Tu pedido fue entregado${emp} el ${fdate(v.entregado_en)}.`:`Tu pedido está en preparación${emp}. Te avisaremos cuando salga.`});
 const saldo=x.ventas.filter(v=>v.tipo==="cobro_pendiente"&&v.estado==="pendiente"&&+v.pendiente_monto>0).reduce((s,v)=>s+(+v.pendiente_monto),0);
 const nv=x.nuevos.length?seg("Novedades que te pueden gustar",`<table width="100%" style="border-collapse:collapse"><tr>${x.nuevos.map(p=>{const pr=(+p.precio_venta)*(1-(+p.descuento_pct||0)/100);return `<td style="width:33%;padding:4px;text-align:center;vertical-align:top"><img src="${esc(p.foto_url)}" alt="" width="140" style="width:100%;max-width:140px;height:auto;border-radius:8px;display:block;margin:0 auto 4px"><div style="font-size:12px;line-height:1.3">${esc(p.nombre)}</div><div style="font-weight:bold;color:${W};font-size:13px">${money(pr)}</div></td>`}).join("")}</tr></table>`):"";
 const botones=[wa?btn("https://wa.me/"+wa+"?text="+encodeURIComponent("Hola, tengo una duda sobre mi factura "+fnum(f.numero)),"Escríbenos por WhatsApp","#25D366"):"",ig?btn("https://instagram.com/"+ig,"Síguenos en Instagram",W):"",c.url_tienda?btn(c.url_tienda,"Ver nuestra tienda","#8a3a4f"):"",c.url_resena?btn(c.url_resena,"Déjanos tu opinión","#C9973F"):""].join("");
 return `<div style="background:#f5f1f2;padding:16px 6px;font-family:Arial,Helvetica,sans-serif;color:#222"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
 <img src="${esc(logo)}" alt="${esc(neg)}" width="560" style="display:block;width:100%;height:auto;background:${W}">
 <div style="padding:22px 24px">
 <p style="font-size:16px;margin:0 0 6px">Hola${cli}, ¡gracias por tu compra!</p>
 <p style="font-size:14px;margin:0 0 14px;color:#444">Aquí está el detalle de tu factura <b>${fnum(f.numero)}</b>. También la encuentras adjunta en PDF.</p>
 <table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th style="text-align:left;padding:6px;border-bottom:2px solid #222">Producto</th><th style="padding:6px;border-bottom:2px solid #222">Cant.</th><th style="text-align:right;padding:6px;border-bottom:2px solid #222">P. unit.</th><th style="text-align:right;padding:6px;border-bottom:2px solid #222">Total</th></tr>${tr}</table>
 <table style="width:100%;font-size:14px;margin-top:10px">${fl("Subtotal",money(subN(f)))}${+f.descuento_monto?fl("Descuento","-"+money(f.descuento_monto)):""}${+f.envio?fl("Envío",money(f.envio)):""}${iv!=="ninguno"?fl("IVA "+(+f.iva_pct)+"%"+(iv==="incluido"?" (incluido)":""),money(f.iva_monto)):""}${fl("TOTAL",money(f.total),1)}</table>
 ${seg("Datos de tu compra",`<table style="width:100%;font-size:13px">${datos}</table>`)}
 ${env.length?seg("Seguimiento de tu pedido",`<div style="font-size:14px;line-height:1.5">${env.join("<br>")}</div>`):""}
 ${saldo>0?seg("Saldo pendiente",`<div style="font-size:14px">Tienes un saldo pendiente de <b style="color:${W}">${money(saldo)}</b>. Escríbenos para coordinar tu pago.</div>`):""}
 ${x.promo?`<div style="margin-top:22px;text-align:center;background:#fbf4e6;border:1px dashed #C9973F;border-radius:10px;padding:14px"><div style="font-size:13px;color:#555">Por tu compra, en tu próxima visita</div><div style="font-size:20px;font-weight:bold;color:${W};letter-spacing:2px;margin:4px 0">${esc(x.promo.codigo)}</div><div style="font-size:14px">${+x.promo.pct}% de descuento</div></div>`:""}
 ${nv}
 <div style="text-align:center;margin-top:22px">${botones}</div>
 <p style="text-align:center;font-weight:bold;color:${W};margin:22px 0 4px">${esc(c.pie||"¡GRACIAS POR SU COMPRA!")}</p>
 ${c.condiciones?`<p style="text-align:center;font-size:11px;color:#777;margin:10px 0 0;line-height:1.4">${esc(c.condiciones)}</p>`:""}
 <p style="text-align:center;font-size:11px;color:#999;margin:14px 0 0">${esc(neg)}${c.direccion?" · "+esc(c.direccion):""}</p>
 </div></div></div>`}
async function enviarFacturaCorreo(f,para,soloTienda){
 const c=await ensureCfg(),blob=await facturaPdfVector(f,c),pdf=await b64(blob);
 const neg=c.nombre||"DAYMARSV",asunto="Tu factura "+fnum(f.numero)+" – "+neg;
 const x={ventas:[],promo:null,nuevos:[]};
 await Promise.all([
  (async()=>{if(f.venta_ids&&f.venta_ids.length){const {data}=await db.from("ventas").select("tipo,estado,empresa_envio,entregado_en,pendiente_monto,abonado,subtotal").in("id",f.venta_ids);x.ventas=data||[]}})(),
  (async()=>{if(c.codigo_correo){const {data}=await db.from("promo_codigos").select("codigo,pct").eq("codigo",String(c.codigo_correo).trim().toUpperCase()).eq("activo",true).maybeSingle();x.promo=data||null}})(),
  (async()=>{if(c.correo_novedades!==false){const {data}=await db.from("productos").select("nombre,precio_venta,descuento_pct,foto_url").gt("stock",0).not("foto_url","is",null).order("created_at",{ascending:false}).limit(30);const ya=new Set((f.factura_items||[]).map(i=>String(i.nombre||"").trim().toLowerCase()));const L=(data||[]).filter(p=>!ya.has(String(p.nombre||"").trim().toLowerCase()));for(let i=L.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[L[i],L[j]]=[L[j],L[i]]}x.nuevos=L.slice(0,3)}})()
 ].map(pr=>pr.catch(()=>{})));
 const cuerpo=cuerpoFacturaEmail(f,c,x);
 const req=soloTienda?await rpc("enviar_factura_tienda",{p_factura:f.id,p_asunto:asunto,p_html:cuerpo,p_pdf_b64:pdf,p_nombre:fnum(f.numero)+".pdf"}):await rpc("enviar_factura_correo",{p_factura:f.id,p_para:para,p_asunto:asunto,p_html:cuerpo,p_pdf_b64:pdf,p_nombre:fnum(f.numero)+".pdf"});
 if(!req)return true;
 setTimeout(async()=>{try{const e=await rpc("estado_envio_correo",{p_req:req});if(e&&e.estado==="error"){const g=dlgEstado("El correo a "+esc(para)+" no se pudo entregar");g.set("El correo a "+esc(para)+" no se pudo entregar:<br><small>"+esc(e.detalle||("código "+e.codigo))+"</small>",false,true)}}catch(x){}},7000);
 return true}
async function compartirFactura(f){
 const c=await ensureCfg(),neg=c.nombre||"DAYMARSV",html=await facHTML(f,"t80"),blob=await pdfBlob(html,"t80"),nombre=fnum(f.numero)+".pdf";
 const asunto="Tu factura "+fnum(f.numero)+" – "+neg,cuerpo="Hola"+(f.cliente_nombre&&f.cliente_nombre!=="Consumidor Final"?" "+f.cliente_nombre:"")+", gracias por tu compra en "+neg+". Te comparto tu factura "+fnum(f.numero)+" por un total de "+money(f.total)+"."+(c.instagram?"\nSíguenos en Instagram: "+(/^@/.test(c.instagram)?c.instagram:"@"+c.instagram):"");
 const file=new File([blob],nombre,{type:"application/pdf"});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:asunto,text:cuerpo});return}catch(e){if(e&&e.name==="AbortError")return}}
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=nombre;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
 toast("PDF descargado: adjúntalo en el correo que se abrirá");
 setTimeout(()=>{location.href="mailto:"+encodeURIComponent(f.cliente_correo||"")+"?subject="+encodeURIComponent(asunto)+"&body="+encodeURIComponent(cuerpo)},700)}
async function abrirFactura(f){
 const anu=(f.estado==="emitida"?`<button class="btn g" id="dvM">Enviar por correo</button>`:"")+(ADM&&f.estado==="emitida"?`<button class="btn g" id="dvA" style="color:var(--bad)">Anular factura</button>`:"")+(DAY.principal?`<button class="btn g" id="dvE" style="color:var(--bad)">Eliminar</button>`:"");
 const m=await vistaDoc("Factura "+fnum(f.numero),fm=>facHTML(f,fm),fnum(f.numero),anu);
 const de=m.q("#dvE");if(de)de.onclick=async()=>{const n=await borrarFacturas([f.id]);if(n)m.close()};
 const mb=m.q("#dvM");if(mb)mb.onclick=async()=>{const st=await correoListo().catch(()=>null);if(!st)return;await modalEnviarFactura(f,()=>{if(S.tab==="fac")pintarFacturas()})};
 const a=m.q("#dvA");if(a)a.onclick=async()=>{
  if(!await pedirClave("Vas a anular la factura "+fnum(f.numero)+"."))return;
  if(!await confirmar("La factura quedará marcada como <b>ANULADA</b>. No se modifica el stock ni las ventas.",{titulo:"Anular factura",ok:"Anular",peligro:true}))return;
  const ok=await espera(async()=>{await rpc("anular_factura",{p_id:f.id});return true});
  if(ok){toast("Factura anulada");m.close();pintarFacturas()}}}

/* Selector de producto del inventario */
function pickProducto(cb){
 const m=modal("Agregar producto",`<input id="pkQ" type="search" placeholder="Buscar por nombre o código" autocomplete="off"><div id="pkL" style="margin-top:8px"></div>`,{});
 const draw=()=>{const q=m.q("#pkQ").value.trim();const L=(q?S.prods.filter(p=>fuzzy(p.nombre,q)||norm(p.codigo).includes(norm(q))||(p.codigo_barras||"")===q):S.prods).slice(0,40);
  m.q("#pkL").innerHTML=L.length?L.map(p=>`<div class="sv" data-pk="${p.id}" style="cursor:pointer"><div class="ti"><b>${esc(p.nombre)}</b><small>${esc(p.codigo||"")} · Stock ${p.stock}</small></div><div class="am2"><b>${$$(p.fin)}</b></div></div>`).join(""):`<div class="empty">Sin resultados</div>`};
 m.q("#pkQ").addEventListener("input",draw);draw();setTimeout(()=>m.q("#pkQ").focus(),60);
 m.q("#pkL").addEventListener("click",e=>{const r=e.target.closest("[data-pk]");if(!r)return;const p=S.byId.get(r.dataset.pk);m.close();cb(p)})}
/* Ventas que todavía no tienen factura */
async function pickVentas(cb){
 const d1=new Date();d1.setDate(d1.getDate()-60);
 const [V,Fv]=await espera(async()=>Promise.all([ventasRango(ymd(d1),hoyD()),fetchAll(()=>db.from("facturas").select("venta_ids").eq("estado","emitida"))]),"Buscando ventas…")||[];if(!V)return;
 const usadas=new Set(Fv.flatMap(f=>f.venta_ids||[])),L=V.filter(v=>!usadas.has(v.id));
 const m=modal("Traer de ventas",L.length?`<p class="pw" style="margin-top:0">Ventas completadas de los últimos 60 días que aún no tienen factura. Marca las que quieres incluir.</p>`+L.map(v=>`<label class="sv" style="cursor:pointer"><input type="checkbox" data-vv="${v.id}" style="flex:none"><div class="ti"><b>${resumenItems(v)}</b><small>${fdate(v.created_at)} ${ftime(v.created_at)}${v.cliente_nombre?" · "+esc(nom(v.cliente_nombre)):""}</small></div><div class="am2"><b>${$$(v.total)}</b></div></label>`).join("")
  :`<div class="empty">No hay ventas pendientes de facturar.</div>`,{foot:`<button class="btn g" data-x>Cancelar</button>${L.length?'<button class="btn" id="pvOk">Agregar a la factura</button>':""}`});
 const ok=m.q("#pvOk");if(ok)ok.onclick=()=>{const ids=[...m.el.querySelectorAll("[data-vv]:checked")].map(x=>x.dataset.vv);if(!ids.length){toast("Marca al menos una venta");return}m.close();cb(L.filter(v=>ids.includes(v.id)))}}
const fromVentas=L=>({items:L.flatMap(v=>(v.venta_items||[]).map(i=>({nombre:itName(i),codigo:i.codigo||"",cantidad:i.cantidad,precio:+i.precio_unit}))),
 ventas:L.map(v=>v.id),cliente:(L.find(v=>v.cliente_nombre)||{}).cliente_nombre||"",metodo:pagoTxt(L[0]),envio:r2(L.filter(v=>v.tipo==="cod"||v.tipo==="entrega_pendiente").reduce((s,v)=>s+ +v.envio,0))});

async function nuevaFactura(pre){
 let CL=null;try{CL=await rpc("config_correo_estado")}catch(e){}
 pre=pre||{};await ensureCfg();
 const F={items:(pre.items||[]).map(x=>({...x})),ventas:(pre.ventas||[]).slice()};
 const m=modal("Nueva factura",`
 <div class="fg">
  <div class="full"><button type="button" class="btn g" id="fCli" style="width:100%">Buscar cliente registrado (por nombre o teléfono)</button></div>
  <div><label>Cliente</label><input name="cn" maxlength="120" placeholder="Consumidor final" value="${esc(pre.cliente||"")}"></div>
  <div><label>NIT / DUI <small>(opcional)</small></label><input name="cd" maxlength="40"></div>
  <div><label>Dirección <small>(opcional)</small></label><input name="ca" maxlength="160"></div>
  <div><label>Teléfono <small>(opcional)</small></label><input name="ct" maxlength="30" inputmode="tel"></div>${CL&&CL.listo?`
  <div class="full"><label>Correo <small>(opcional · ${CL.auto?"se le envía la factura automáticamente":"para enviarla con el botón Correo"})</small></label><input name="cc" type="email" maxlength="120" inputmode="email"></div>`:""}
 </div>
 <h3 style="margin:14px 0 6px;font-size:15px">Productos</h3>
 <div class="elh"><span>Descripción</span><span>Cant.</span><span>Precio</span><span>Total</span><span></span></div>
 <div id="fLines"></div>
 <div class="ctl"><button class="btn g sm" type="button" id="fAddP">+ Del inventario</button><button class="btn g sm" type="button" id="fAddM">+ Línea manual</button><button class="btn g sm" type="button" id="fAddV">Traer de ventas</button></div>
 <div class="fg" style="margin-top:6px">
  <div><label>IVA</label><label class="chk" style="margin:0"><input type="checkbox" name="ivaOn"> Aplicar IVA (${+CFG.iva_pct}%)</label><div id="ivaH" class="hidden" style="margin-top:6px"><select name="modo2"><option value="incluido">Ya incluido en los precios</option><option value="agregado">Sumarlo al total</option></select></div><input type="hidden" name="modo" value="ninguno"></div>
  <div><label>Método de pago</label><select name="met"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option></select></div>
  <div><label>Descuento</label><div style="display:flex;gap:6px"><select name="dt" style="width:76px"><option value="pct">%</option><option value="monto">$</option></select><input name="dv" type="number" min="0" step="0.01" placeholder="0" inputmode="decimal"></div></div>
  <div><label>Código promocional</label><div style="display:flex;gap:6px"><input name="promo" placeholder="Opcional" style="text-transform:uppercase"><button class="btn g" type="button" id="fPromo">Aplicar</button></div></div>
  <div><label>Envío</label><input name="env" type="number" min="0" step="0.01" placeholder="0" inputmode="decimal" value="${pre.envio?pre.envio:""}"></div>
  <div id="fEfW"><label>Efectivo recibido</label><input name="ef" type="number" min="0" step="0.01" placeholder="Opcional" inputmode="decimal"></div>
  <div class="full"><label>Nota <small>(opcional)</small></label><input name="nota" maxlength="200"></div>
 </div>
 <div class="calc" id="fCalc"></div><div class="err2" id="fErr" role="alert"></div>`,
 {big:true,foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="fcOk">Emitir factura</button>`});
 const q=s=>m.q(`[name=${s}]`),num=s=>{const v=q(s).value.trim();return v===""?0:Number(v)};
 {const ivaSync=()=>{const on=q("ivaOn").checked;m.q("#ivaH").classList.toggle("hidden",!on);q("modo").value=on?q("modo2").value:"ninguno"};
  const sv=LS("dms_iva")||"ninguno";q("ivaOn").checked=sv!=="ninguno";q("modo2").value=sv==="agregado"?"agregado":"incluido";ivaSync();
  q("ivaOn").addEventListener("change",ivaSync);q("modo2").addEventListener("change",ivaSync)}
 if(pre.metodo&&["Efectivo","Transferencia","Tarjeta"].includes(pre.metodo))q("met").value=pre.metodo;
 const lineHTML=(i,x)=>`<div class="el" data-i="${x}"><input data-f="nombre" value="${esc(i.nombre)}" placeholder="Descripción" maxlength="160" aria-label="Descripción"><input data-f="cantidad" type="number" min="1" step="1" value="${i.cantidad}" inputmode="numeric" aria-label="Cantidad"><input data-f="precio" type="number" min="0" step="0.01" value="${i.precio}" inputmode="decimal" aria-label="Precio"><b data-t>${$$(i.cantidad*i.precio)}</b><button type="button" class="btn g sm" data-rm="${x}" aria-label="Quitar línea">×</button></div>`;
 const lines=()=>{m.q("#fLines").innerHTML=F.items.length?F.items.map(lineHTML).join(""):`<div class="empty" style="padding:16px">Agrega productos del inventario, una línea manual o trae ventas ya hechas.</div>`;calc()};
 function calc(){
  const subC=F.items.reduce((s,i)=>s+cents(i.precio||0)*(Math.floor(i.cantidad)||0),0),dv=num("dv");
  const desC=q("dt").value==="monto"?Math.min(cents(dv),subC):Math.round(subC*Math.min(Math.max(dv,0),100)/100),envC=cents(num("env")),netoC=subC-desC+envC,modo=q("modo").value,pct=modo==="ninguno"?0:+CFG.iva_pct;
  let iva=0,tot=netoC;if(modo==="agregado"){iva=Math.round(netoC*pct/100);tot=netoC+iva}else if(modo==="incluido")iva=netoC-Math.round(netoC/(1+pct/100));
  const ef=q("ef").value.trim();m.q("#fEfW").classList.toggle("hidden",q("met").value!=="Efectivo");
  m.q("#fCalc").innerHTML=`<div><span>Subtotal</span><b>${$$(subC/100)}</b></div>${desC?`<div><span>Descuento</span><b>-${$$(desC/100)}</b></div>`:""}${envC?`<div><span>Envío</span><b>${$$(envC/100)}</b></div>`:""}${modo!=="ninguno"?`<div><span>IVA ${pct}%${modo==="incluido"?" (incluido)":""}</span><b>${$$(iva/100)}</b></div>`:""}<div class="t"><span>Total</span><b>${$$(tot/100)}</b></div>${ef&&q("met").value==="Efectivo"?`<div><span>Cambio</span><b>${$$(Math.max(0,cents(ef)-tot)/100)}</b></div>`:""}`;
  return tot}
 m.q("#fLines").addEventListener("input",e=>{const r=e.target.closest("[data-i]"),f=e.target.dataset.f;if(!r||!f)return;const it=F.items[+r.dataset.i];it[f]=f==="nombre"?e.target.value:Number(e.target.value)||0;r.querySelector("[data-t]").textContent=$$(it.cantidad*it.precio);calc()});
 m.q("#fLines").addEventListener("click",e=>{const b=e.target.closest("[data-rm]");if(b){F.items.splice(+b.dataset.rm,1);lines()}});
 m.el.addEventListener("input",e=>{if(!e.target.closest("#fLines"))calc()});m.el.addEventListener("change",()=>calc());
 m.q("#fCli").onclick=async()=>{const c=await elegirCliente();if(!c)return;
  const set=(n,v)=>{const i=m.q("[name="+n+"]");if(i&&v)i.value=v};set("cn",c.nombre);set("cd",c.documento);set("ca",c.direccion);set("ct",c.telefono);set("cc",c.correo);
  toast(c.correo?"Cliente cargado con su correo":"Cliente cargado (no tiene correo guardado)")};
 m.q("#fAddM").onclick=()=>{F.items.push({nombre:"",codigo:"",cantidad:1,precio:0});lines();const l=m.el.querySelectorAll("#fLines .el input[data-f=nombre]");l[l.length-1].focus()};
 m.q("#fAddP").onclick=()=>pickProducto(p=>{const ex=F.items.find(i=>i.codigo&&i.codigo===p.codigo&&i.precio===p.fin);if(ex)ex.cantidad++;else F.items.push({nombre:p.nombre,codigo:p.codigo||"",cantidad:1,precio:p.fin});lines()});
 m.q("#fAddV").onclick=()=>pickVentas(L=>{const x=fromVentas(L);F.items.push(...x.items);F.ventas=[...new Set([...F.ventas,...x.ventas])];
  if(x.cliente&&!q("cn").value.trim())q("cn").value=x.cliente;if(x.envio&&!num("env"))q("env").value=x.envio;q("met").value=x.metodo==="Transferencia"||x.metodo==="Tarjeta"?x.metodo:q("met").value;lines()});
 m.q("#fPromo").onclick=async()=>{const c=q("promo").value.trim().toUpperCase();if(!c)return;
  const {data}=await db.from("promo_codigos").select("pct").eq("codigo",c).eq("activo",true).maybeSingle();
  if(!data){toast("Código no válido o inactivo");return}q("dt").value="pct";q("dv").value=data.pct;toast("Descuento del "+(+data.pct)+"% aplicado");calc()};
 m.q("#fcOk").onclick=async()=>{
  const err=m.q("#fErr");err.textContent="";
  const its=F.items.map(i=>({nombre:String(i.nombre||"").trim(),codigo:i.codigo||"",cantidad:Math.floor(i.cantidad),precio:r2(i.precio)}));
  if(!its.length){err.textContent="Agrega al menos un producto.";return}
  if(its.some(i=>!i.nombre||!(i.cantidad>=1)||!(i.precio>=0))){err.textContent="Revisa las líneas: todas necesitan descripción, cantidad (1 o más) y precio válido.";return}
  const dv=num("dv");if(dv<0||(q("dt").value==="pct"&&dv>100)){err.textContent="Revisa el descuento.";return}
  const tot=calc()/100,ef=q("ef").value.trim();if(q("met").value==="Efectivo"&&ef!==""&&cents(ef)<cents(tot)){err.textContent="El efectivo recibido es menor al total.";return}
  const o={cliente_nombre:q("cn").value,cliente_doc:q("cd").value,cliente_direccion:q("ca").value,cliente_telefono:q("ct").value,metodo:q("met").value,iva_modo:q("modo").value,
   descuento_tipo:q("dt").value,descuento_valor:dv,envio:num("env"),efectivo:q("met").value==="Efectivo"&&ef!==""?Number(ef):null,nota:q("nota").value,venta_ids:F.ventas};
  let mail=q("cc")?q("cc").value.trim():"";const nomCli=q("cn").value,telCli=q("ct").value;
  const id=await espera(()=>rpc("crear_factura",{p_items:its,p_opts:o}),"Emitiendo factura…");if(!id)return;
  if(mail){try{await rpc("factura_guardar_correo",{p_id:id,p_correo:mail})}catch(e){}}
  LS("dms_iva",o.iva_modo);m.close();toast("Factura emitida");snd("ok");
  if(S.tab==="fac")pintarFacturas();
  const f=await espera(()=>cargarFactura(id));if(f)await abrirFactura(f);
  if(f&&!mail&&CL&&CL.listo&&CL.auto){mail=await correoDeCliente(null,nomCli,telCli)}
  if(f&&mail&&CL&&CL.auto){const ok=await conProgreso("Enviando factura…",()=>enviarFacturaCorreo(f,mail),"Factura enviada a "+mail);if(ok)snd("ok")}};
 lines()}
$("fcNew").onclick=()=>nuevaFactura();
/* selección y eliminación de facturas (solo administrador principal) */
function selBar(){const b=$("fcSelBar");if(!b)return;if(!S.fsel){b.classList.add("hidden");return}
 b.classList.remove("hidden");b.querySelector("[data-n]").textContent=S.fsel.size+" seleccionada"+(S.fsel.size===1?"":"s")}
function modoSel(on){S.fsel=on?new Set():null;$("fcSel").textContent=on?"Cancelar selección":"Seleccionar";selBar();pintarFacturas()}
async function borrarFacturas(ids){
 if(!ids.length){toast("No hay facturas para eliminar");return}
 if(!await pedirClave("Vas a eliminar facturas definitivamente."))return;
 if(!await confirmar("Se eliminarán <b>"+ids.length+"</b> factura"+(ids.length===1?"":"s")+" de forma <b>definitiva</b> (también sus líneas). No se puede deshacer. Si las necesitas para tu contabilidad, descárgalas en PDF antes.",{titulo:"Eliminar facturas",ok:"Eliminar",peligro:true}))return;
 let n=0;for(let i=0;i<ids.length;i+=200){const r=await espera(()=>rpc("eliminar_facturas",{p_ids:ids.slice(i,i+200)}),"Eliminando facturas…");if(r===undefined||r===null)break;n+=r}
 toast(n+" factura"+(n===1?"":"s")+" eliminada"+(n===1?"":"s"));snd("ok");S.fsel=S.fsel?new Set():null;selBar();pintarFacturas();return n}
if(DAY.principal&&$("fcSel")){$("fcSel").classList.remove("hidden");
 $("fcSel").onclick=()=>modoSel(!S.fsel);
 $("fcSelAll").onclick=()=>{S.fac.forEach(f=>S.fsel.add(f.id));pintarFacturas().then(selBar)};
 $("fcSelNone").onclick=()=>{S.fsel.clear();pintarFacturas().then(selBar)};
 $("fcSelDel").onclick=()=>borrarFacturas([...S.fsel]);
 $("fcSelAllDel").onclick=()=>borrarFacturas(S.fac.map(f=>f.id))}

if(DAY.principal&&$("vLimp")){$("vLimpWrap").classList.remove("hidden");$("vLimp").onclick=limpiarVentas}
["fcQ"].forEach(i=>$(i).addEventListener("input",(()=>{let t;return()=>{clearTimeout(t);t=setTimeout(pintarFacturas,250)}})()));
$("fcQuick").onchange=()=>{if($("fcQuick").value==="all"){$("fcFrom").value="";$("fcTo").value=""}pintarFacturas()};
["fcFrom","fcTo"].forEach(i=>$(i).addEventListener("change",()=>{if(![...$("fcQuick").options].some(o=>o.value==="custom"))$("fcQuick").add(new Option("Personalizado","custom"));$("fcQuick").value="custom";pintarFacturas()}));
$("fcEst").onchange=()=>pintarFacturas();
/* Facturar desde el historial de ventas */
["hList","vList"].forEach(id=>$(id).addEventListener("click",e=>{const b=e.target.closest("[data-fa]");if(!b)return;
 const v=S.ventas.find(x=>x.id===b.dataset.fa);if(v)nuevaFactura(fromVentas([v]))}));

/* Datos del negocio (solo administrador) */
if(!ADM)$("fcCfg").classList.add("hidden");
$("fcCfg").onclick=async()=>{await ensureCfg();const c=CFG;let CC=null;if(DAY.principal){try{CC=await rpc("config_correo_estado")}catch(e){}}const F=(n,l,v,x)=>`<div${x?` class="${x}"`:""}><label>${l}</label><input name="${n}" value="${esc(v||"")}" maxlength="160"></div>`;
 const m=modal("Datos del negocio",`<p class="pw" style="margin-top:0">Aparecen en el encabezado de las facturas y del cierre de caja.</p><div class="fg">${F("nombre","Nombre comercial",c.nombre)}${F("eslogan","Eslogan",c.eslogan)}${F("razon_social","Razón social",c.razon_social)}${F("giro","Giro",c.giro)}${F("nit","NIT",c.nit)}${F("nrc","NRC",c.nrc)}${F("direccion","Dirección",c.direccion,"full")}${F("telefono","Teléfono",c.telefono)}${F("instagram","Instagram",c.instagram)}${F("correo","Correo",c.correo)}
  <div><label>IVA (%)</label><input name="iva" type="number" min="0" max="100" step="0.01" value="${+c.iva_pct}"></div>${F("pie","Mensaje al pie",c.pie)}${DAY.principal?`<div class="full"><label>Correo automático · clave de API (SMTP2GO, Brevo o Resend) <small>(${CC&&CC.listo?"ya configurada; déjalo vacío para no cambiarla":"pégala aquí"})</small></label><input name="rkey" type="password" autocomplete="off" maxlength="200" placeholder="api-..."></div><div class="full"><label>Enviarme copia de cada factura y del cierre de caja a <small>(opcional)</small></label><input name="rcopia" type="email" maxlength="120" value="${esc((CC&&CC.copia)||"")}"></div><div class="full"><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="rauto" ${CC&&CC.auto===false?"":"checked"} style="width:auto;flex:none"> Enviar la factura automáticamente al emitir, si hay correo del cliente</label></div><div class="full"><label>Remitente <small>(el correo verificado en el servicio, ej.: DAYMARSV &lt;daymarsv@gmail.com&gt;)</small></label><input name="rfrom" maxlength="160" value="${esc((CC&&CC.remitente)||"")}"></div>`:""}${F("condiciones","Condiciones (cambios y devoluciones)",c.condiciones,"full")}${F("codigo_correo","Código de descuento que va en el correo (opcional)",c.codigo_correo)}${F("url_tienda","Enlace de tu tienda en línea (opcional)",c.url_tienda)}${F("url_resena","Enlace para reseñas (opcional)",c.url_resena)}<div class="full"><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="novedades" ${c.correo_novedades===false?"":"checked"} style="width:auto;flex:none"> Mostrar productos nuevos en el correo de la factura</label></div></div><div class="err2" id="cgE"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="cgOk">Guardar</button>`});
 const g=n=>m.q(`[name=${n}]`).value.trim();
 m.q("#cgOk").onclick=async()=>{const iva=Number(g("iva"));if(!g("nombre")){m.q("#cgE").textContent="El nombre es obligatorio.";return}if(!(iva>=0&&iva<=100)){m.q("#cgE").textContent="IVA entre 0 y 100.";return}
  const r=await espera(async()=>{const {error}=await db.from("config_negocio").update({nombre:g("nombre"),eslogan:g("eslogan")||null,razon_social:g("razon_social")||null,giro:g("giro")||null,nit:g("nit")||null,nrc:g("nrc")||null,direccion:g("direccion")||null,telefono:g("telefono")||null,instagram:g("instagram")||null,condiciones:g("condiciones")||null,correo:g("correo")||null,iva_pct:iva,pie:g("pie")||null,codigo_correo:g("codigo_correo")||null,url_tienda:g("url_tienda")||null,url_resena:g("url_resena")||null,correo_novedades:m.q("[name=novedades]").checked,updated_at:new Date().toISOString()}).eq("id",1);if(error)throw new Error(error.message);return true});
  if(r&&DAY.principal&&(m.q("[name=rkey]").value.trim()||m.q("[name=rfrom]").value.trim())){try{await rpc("guardar_config_correo",{p_key:m.q("[name=rkey]").value.trim(),p_remitente:m.q("[name=rfrom]").value.trim()})}catch(e){toast(e.message)}}
  if(r&&DAY.principal){try{await rpc("guardar_opciones_correo",{p_copia:m.q("[name=rcopia]").value.trim(),p_auto:m.q("[name=rauto]").checked})}catch(e){toast(e.message)}}
  if(r){CFG=null;m.close();toast("Datos guardados")}}};

/* ---------- CIERRE DE CAJA (guarda un registro; no borra ventas) ---------- */
const rangoTxt=(a,b)=>b&&b!==a?fdate(a)+" – "+fdate(b):fdate(a);
function periodo(k,base){const [y,mo,da]=base.split("-").map(Number),dt=new Date(y,mo-1,da),p=n=>ymd(n);
 if(k==="sem"){const s=new Date(dt);s.setDate(dt.getDate()-((dt.getDay()+6)%7));const e=new Date(s);e.setDate(s.getDate()+6);return [p(s),p(e)]}
 if(k==="mes")return [p(new Date(y,mo-1,1)),p(new Date(y,mo,0))];
 if(k==="ano")return [p(new Date(y,0,1)),p(new Date(y,11,31))];
 return [base,base]}
async function cerrarCaja(){
 const base=$("hDate").value||hoyD();
 const m0=modal("Cerrar caja",`<p class="pw" style="margin-top:0">¿Qué periodo quieres cerrar?</p>
  <div class="cpk" id="cpK"><button type="button" data-k="dia" class="on">Un día</button><button type="button" data-k="sem">Semana</button><button type="button" data-k="mes">Mes</button><button type="button" data-k="ano">Año</button><button type="button" data-k="rng">Otro rango</button></div>
  <div class="fg cpf"><div><label>Desde</label><input type="date" id="cpD" value="${base}"></div><div><label>Hasta</label><input type="date" id="cpH" value="${base}"></div></div>
  <p class="hint" id="cpT"></p><div class="err2" id="cpE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="cpGo">Continuar</button>`});
 let k="dia";const D=m0.q("#cpD"),H=m0.q("#cpH"),T=m0.q("#cpT");
 const upd=()=>{T.textContent="Periodo: "+rangoTxt(D.value,H.value)};
 m0.q("#cpK").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(!b)return;k=b.dataset.k;
  m0.q("#cpK").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));
  if(k!=="rng"){const r=periodo(k,D.value||base);D.value=r[0];H.value=r[1]}upd()});
 [D,H].forEach(i=>i.addEventListener("change",()=>{if(k==="dia"&&i===D)H.value=D.value;else if(k!=="rng"&&i===D){const r=periodo(k,D.value);D.value=r[0];H.value=r[1]}upd()}));upd();
 m0.q("#cpGo").onclick=()=>{const d=D.value,h=H.value;
  if(!d||!h||h<d){m0.q("#cpE").textContent="Revisa las fechas: la final no puede ser anterior a la inicial.";return}
  if((new Date(h)-new Date(d))/864e5>366){m0.q("#cpE").textContent="El periodo no puede superar un año.";return}
  m0.close();cerrarPeriodo(d,h)}}
async function cerrarPeriodo(d,h){
 const L=await espera(()=>ventasRango(d,h));if(!L)return;const un=d===h,per=un?"del día":"del periodo";
 const g={ef:[0,0],tr:[0,0],tj:[0,0],ent:[0,0],cod:[0,0],cob:[0,0]};
 L.forEach(v=>{if(v.tipo==="entrega_pendiente"||v.tipo==="cod"||v.tipo==="cobro_pendiente"){const k=v.tipo==="entrega_pendiente"?"ent":v.tipo==="cod"?"cod":"cob";g[k][0]+=+v.total;g[k][1]++;return}porForma(v).forEach(([k,x])=>{g[k][0]+=x;g[k][1]++})});
 let dv={n:0,t:0,ef:0};try{const r=await db.from("devoluciones").select("diferencia,metodo,monto_devuelto,monto_nuevo").gte("fecha",d).lte("fecha",h);(r.data||[]).forEach(x=>{dv.n++;dv.t+=+x.monto_nuevo-+x.monto_devuelto;if(x.metodo==="Efectivo")dv.ef+=+x.diferencia})}catch(e){}
 g.ef[0]+=dv.ef;const tot=Object.values(g).reduce((s,x)=>s+x[0],0)-dv.ef+dv.t;
 await cargarCaja();const cj=CAJA&&CAJA.abierta&&CAJA.fecha>=d&&CAJA.fecha<=h?CAJA:null,ext=cj?r2(+cj.fondo+ +cj.abonos_ef+ +cj.entradas- +cj.salidas):0;
 const m=modal("Cerrar caja · "+rangoTxt(d,h),`<div class="stats"><div><span>Total vendido</span><b>${$$(tot)}</b></div><div><span>Ventas</span><b>${L.length}</b></div><div><span>Efectivo esperado</span><b>${$$(g.ef[0]+ext)}</b></div><div><span>Transferencias</span><b>${$$(g.tr[0])}</b></div><div><span>Tarjeta</span><b>${$$(g.tj[0])}</b></div></div>
  ${dv.n?`<p class="hint">Incluye ${dv.n} devolución(es) o cambio(s) ${per}: ${dv.t<0?"−":""}${$$(Math.abs(dv.t))} en ventas netas${dv.ef?` y ${dv.ef<0?"salieron":"entraron"} ${$$(Math.abs(dv.ef))} en efectivo`:""}.</p>`:""}${cj?`<p class="hint">Incluye la caja abierta: fondo inicial ${$$(cj.fondo)}${+cj.abonos_ef?`, abonos en efectivo ${$$(cj.abonos_ef)}`:""}${+cj.entradas?`, entradas ${$$(cj.entradas)}`:""}${+cj.salidas?`, salidas −${$$(cj.salidas)}`:""}.</p>`:""}<p class="pw">Cuenta el efectivo que hay en caja y escríbelo para ver la diferencia. Cerrar la caja <b>guarda un registro</b> ${un?"del día":"de todo el periodo"}; no borra ventas ni cambia el inventario.</p>
  <div class="fg"><div><label>Efectivo contado <small>(opcional)</small></label><input name="cc" type="number" min="0" step="0.01" inputmode="decimal" placeholder="${(g.ef[0]+ext).toFixed(2)}"></div><div><label>Nota <small>(opcional)</small></label><input name="cn" maxlength="200"></div></div><div class="err2" id="ccE"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="ccOk">Guardar cierre</button>`});
 m.q("#ccOk").onclick=async()=>{const v=m.q("[name=cc]").value.trim();if(v!==""&&!(Number(v)>=0)){m.q("#ccE").textContent="Efectivo no válido.";return}
  const id=await espera(()=>rpc("cerrar_caja",{p_fecha:d,p_hasta:un?null:h,p_contado:v===""?null:Number(v),p_nota:m.q("[name=cn]").value}),"Guardando cierre…");if(!id)return;
  m.close();toast("Cierre de caja guardado");snd("ok");await cargarCaja();if(S.tab==="hoy")pintarHoy();await verCierre(id,true);if(ADM)liberarFotos()}}
/* Tras el cierre: quita las fotos grandes de productos agotados y deja una sola miniatura para reconocerlos */
async function liberarFotos(){
 try{const ids=S.prods.filter(p=>p.stock<=0).map(p=>p.id);if(!ids.length)return;
  let R=[];for(let i=0;i<ids.length;i+=100){const {data,error}=await db.from("producto_imagenes").select("id,producto_id,url,thumb_url,path,thumb_path,orden").in("producto_id",ids.slice(i,i+100)).order("orden");if(error)return;R=R.concat(data||[])}
  const by={};R.forEach(r=>(by[r.producto_id]=by[r.producto_id]||[]).push(r));
  const keep=[],drop=[];Object.values(by).forEach(a=>{const k=a[0];if(k.thumb_path&&k.thumb_path!==k.path)keep.push(k);a.slice(1).forEach(x=>drop.push(x))});
  const files=[...new Set([...keep.map(k=>k.path),...drop.flatMap(x=>[x.path,x.thumb_path])].filter(Boolean))];
  if(!files.length)return;
  if(!await confirmar(`Hay <b>${Object.keys(by).length}</b> productos agotados con fotos. Se borrarán <b>${files.length}</b> archivos y a cada producto le quedará <b>una miniatura</b> para reconocerlo. Las ventas y cierres no se tocan.<p class="pw">Si vuelves a surtirlos, puedes subir una foto nueva en Compra.</p>`,{titulo:"Liberar espacio de fotos",ok:"Liberar espacio"}))return;
  const ok=await espera(async()=>{
   for(let i=0;i<files.length;i+=50)await DAY.fotosAlm.quitar(files.slice(i,i+50));
   for(const k of keep){const {error}=await db.from("producto_imagenes").update({path:null,url:k.thumb_url||k.url}).eq("id",k.id);if(error)throw new Error(error.message)}
   for(let i=0;i<drop.length;i+=100){const {error}=await db.from("producto_imagenes").delete().in("id",drop.slice(i,i+100).map(x=>x.id));if(error)throw new Error(error.message)}
   return true},"Liberando espacio…");
  if(ok){toast("Espacio liberado: "+files.length+" fotos borradas");snd("ok")}
 }catch(e){}}
async function correoCierre(c,auto){
 let st=null;try{st=await rpc("config_correo_estado")}catch(e){}
 if(!st||!st.listo){if(!auto)toast("El correo automático aún no está configurado");return}
 const para=st.copia||DAY.email;if(!para||!mailOk(para)){if(!auto)toast("Escribe tu correo en Datos del negocio (copia)");return}
 const cf=await ensureCfg(),neg=cf.nombre||"DAYMARSV",R=c.resumen||{},util=+c.total_ventas-+c.costo_total;
 const N={ef:"Efectivo",tr:"Transferencia",tj:"Tarjeta",ent:"Pend. de entrega (completadas)",cod:"Contra entrega (completadas)",cob:"Pend. de pago (completadas)",dev:"Devoluciones y cambios (neto)"};
 const rows=Object.keys(N).filter(k=>k!=="dev"||R.dev).map(k=>`<tr><td style="padding:6px;border-bottom:1px solid #eee">${N[k]}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:center">${(R[k]||{}).n||0}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${money((R[k]||{}).total||0)}</td></tr>`).join("");
 const h=caja(neg,"Cierre de caja · "+rangoTxt(c.fecha,c.fecha_hasta),`<table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th style="text-align:left;padding:6px;border-bottom:2px solid #222">Concepto</th><th style="padding:6px;border-bottom:2px solid #222">Ventas</th><th style="text-align:right;padding:6px;border-bottom:2px solid #222">Total</th></tr>${rows}</table><table style="width:100%;font-size:14px;margin-top:10px">${filaK("Total vendido",money(c.total_ventas),1)}${filaK("Ventas completadas",c.n_ventas)}${filaK("Ventas anuladas",c.n_anuladas)}${filaK("Costo de lo vendido",money(c.costo_total))}${filaK("Utilidad bruta",money(util))}${R.caja?filaK("Fondo inicial de caja",money(R.caja.fondo))+(+R.caja.abonos?filaK("Abonos en efectivo",money(R.caja.abonos)):"")+(+R.caja.entradas?filaK("Entradas de efectivo",money(R.caja.entradas)):"")+(+R.caja.salidas?filaK("Salidas de efectivo","−"+money(R.caja.salidas)):""):""}${filaK("Efectivo esperado",money(c.esperado_efectivo))}${c.efectivo_contado!=null?filaK("Efectivo contado",money(c.efectivo_contado))+filaK("Diferencia",money(c.diferencia),1):""}</table>${c.nota?`<p style="font-size:13px;color:#444"><b>Nota:</b> ${esc(c.nota)}</p>`:""}<p style="text-align:center;font-size:12px;color:#777;margin-top:16px">Cerrado ${fdate(c.created_at)} ${ftime(c.created_at)}${c.profiles?" por "+esc(c.profiles.nombre):""}</p>`);
 try{await rpc("enviar_correo_simple",{p_para:para,p_asunto:"Cierre de caja "+rangoTxt(c.fecha,c.fecha_hasta)+" – "+neg,p_html:h,p_copia:false,p_tipo:"cierre",p_ref:rangoTxt(c.fecha,c.fecha_hasta)});toast("Cierre enviado a "+para)}catch(e){if(!auto)toast(e.message)}}
async function verCierre(id,auto){
 const c=await espera(async()=>{const {data,error}=await db.from("cierres_caja").select("*,profiles(nombre)").eq("id",id).single();if(error)throw new Error(error.message);return data});
 if(!c)return;
 if(auto&&ADM)correoCierre(c,true);
 const m=await vistaDoc("Cierre de caja "+rangoTxt(c.fecha,c.fecha_hasta),fm=>cierreHTML(c,fm),"cierre-caja-"+c.fecha+(c.fecha_hasta?"_a_"+c.fecha_hasta:""),ADM?'<button class="btn g" id="dvC">Enviar por correo</button>':"");
 const bc=m&&m.q("#dvC");if(bc)bc.onclick=()=>correoCierre(c,false)}
async function historialCierres(){
 const L=await espera(async()=>{const {data,error}=await db.from("cierres_caja").select("id,fecha,fecha_hasta,total_ventas,n_ventas,diferencia,created_at").order("created_at",{ascending:false}).limit(60);if(error)throw new Error(error.message);return data});if(!L)return;
 const m=modal("Cierres de caja anteriores",L.length?L.map(c=>`<div class="sv" data-cc="${c.id}" style="cursor:pointer"><div class="ti"><b>${rangoTxt(c.fecha,c.fecha_hasta)}</b><small>Cerrado ${fdate(c.created_at)} ${ftime(c.created_at)} · ${c.n_ventas} ventas</small></div><div class="am2"><b>${$$(c.total_ventas)}</b>${c.diferencia!=null?`<small style="color:${+c.diferencia===0?"var(--ok)":"var(--bad)"}">dif. ${$$(c.diferencia)}</small>`:""}</div></div>`).join(""):`<div class="empty">Todavía no hay cierres guardados.</div>`,{});
 m.el.addEventListener("click",e=>{const r=e.target.closest("[data-cc]");if(r){m.close();verCierre(r.dataset.cc)}})}
/* ---------- abrir caja (opción «A · caja del día», migración 101) ---------- */
let CAJA=null;
async function cargarCaja(){try{const {data,error}=await db.rpc("caja_estado");if(error)throw error;CAJA=data&&typeof data==="object"?data:null}catch(e){CAJA=null}pintarCaja();return CAJA}
/* Vendedores: deben abrir la caja para vender (administradores solo ven el aviso) */
function cajaBloqueada(){return me.rol!=="admin"&&!SOLO&&!!CAJA&&CAJA.abierta===false}
async function pedirCaja(){if(await confirmar("Antes de vender tienes que abrir la caja con el efectivo con el que empiezas.",{titulo:"Abre la caja",ok:"Abrir caja"}))abrirCaja()}
function pintarCaja(){
 const hoy=ymd(new Date()),el=$("hCaja"),av=$("cajaAv"),mc=$("mCaja");if(!el||!av)return;
 if(!CAJA||SOLO){el.innerHTML="";av.innerHTML="";av.classList.add("hidden");if(mc)mc.innerHTML="";return}
 if(mc)mc.innerHTML=CAJA.abierta?`<button data-caja="mov" type="button">Entrada / salida de efectivo</button><button data-caja="cerrar" type="button">Cerrar caja</button><hr>`:`<button data-caja="abrir" type="button">Abrir caja</button><hr>`;
 const obl=me.rol!=="admin";
 if(!CAJA.abierta){
  const ban=x=>`<div class="cja-av"><span class="ic" aria-hidden="true">🔒</span><div><b>La caja está cerrada</b><small>${obl?"Abre la caja para poder vender.":"Ábrela para empezar a vender."}</small></div><button class="btn sm" data-caja="abrir" type="button">Abrir caja</button>${x?`<button class="cja-x" data-caja="x" type="button" title="Ocultar por hoy" aria-label="Ocultar por hoy">×</button>`:""}</div>`;
  el.innerHTML=($("hDate").value||hoy)===hoy?ban(false):"";
  const ocu=!obl&&LS("dms_caja_x")===hoy;av.innerHTML=ocu?"":ban(!obl);av.classList.toggle("hidden",ocu);return}
 av.innerHTML="";av.classList.add("hidden");
 const C=CAJA,fila=(t,v,c)=>`<div${c?` class="${c}"`:""}><span>${t}</span><b>${v}</b></div>`,sg=v=>(+v<0?"−":"+")+$$(Math.abs(+v));
 const movs=(C.movimientos||[]).map(m=>fila(`${m.tipo==="salida"?"Salida":"Entrada"} · ${esc(m.motivo)} <small>${ftime(m.hora)}</small>`,(m.tipo==="salida"?"−":"+")+$$(m.monto),"mv")).join("");
 el.innerHTML=`<div class="cja card">
  <div class="cja-st"><i class="cja-dot" aria-hidden="true"></i><b>Caja abierta</b><span>desde ${C.fecha!==hoy?fdate(C.fecha)+" ":""}${ftime(C.abierta_en)}${C.abierta_por?" · "+esc(C.abierta_por):""}</span></div>
  ${C.fecha!==hoy?`<p class="cja-vieja">Esta caja se abrió otro día y no se cerró. Ciérrala para empezar la de hoy.</p>`:""}
  <div class="cja-rows">${fila("Fondo inicial",$$(C.fondo))}${fila("Ventas en efectivo","+"+$$(C.ventas_ef))}${+C.devoluciones_ef?fila("Devoluciones en efectivo",sg(C.devoluciones_ef)):""}${+C.abonos_ef?fila("Abonos en efectivo","+"+$$(C.abonos_ef)):""}${movs}</div>
  <div class="cja-big"><small>Efectivo que debe haber</small><b>${$$(C.esperado)}</b></div>
  ${C.nota?`<p class="cja-nota">${esc(C.nota)}</p>`:""}
  <div class="cja-bt"><button class="btn g" data-caja="mov" type="button">Entrada / salida</button><button class="btn" data-caja="cerrar" type="button">Cerrar caja</button></div></div>`}
function abrirCaja(){
 const ult=CAJA&&CAJA.ultimo_fondo!=null?+CAJA.ultimo_fondo:null,ahora=new Date();
 const ops=[[0,"$0"]];if(ult!=null&&ult>0)ops.push([ult,"Igual que la última vez · "+$$(ult)]);[20,50,100].forEach(v=>{if(v!==ult)ops.push([v,"$"+v])});
 const fl=ahora.toLocaleDateString("es-SV",{weekday:"long",day:"numeric",month:"long"});
 const m=modal("Abrir caja",`<p class="pw" style="margin-top:0">${fl.charAt(0).toUpperCase()+fl.slice(1)} · ${ftime(ahora)}</p>
  <label for="caF">¿Con cuánto efectivo empiezas?</label><input id="caF" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${ult!=null?ult.toFixed(2):""}" class="cja-amt">
  <div class="cja-ch" id="caCh">${ops.map(([v,t])=>`<button type="button" data-v="${v}"${ult!=null&&v===ult?' class="on"':""}>${t}</button>`).join("")}</div>
  <label for="caN">Nota <small>(opcional)</small></label><input id="caN" maxlength="200" placeholder="Ej. cambio en monedas">
  <div class="err2" id="caE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="caOk">Abrir caja</button>`});
 const F=m.q("#caF"),ch=m.q("#caCh");
 const marca=()=>ch.querySelectorAll("button").forEach(b=>b.classList.toggle("on",F.value!==""&&+b.dataset.v===+F.value));
 ch.addEventListener("click",e=>{const b=e.target.closest("[data-v]");if(!b)return;F.value=(+b.dataset.v).toFixed(2);marca()});F.addEventListener("input",marca);
 setTimeout(()=>{try{F.focus();F.select()}catch(e){}},80);
 m.q("#caOk").onclick=async()=>{const v=F.value.trim()===""?0:Number(F.value);
  if(!(v>=0)||v>100000){m.q("#caE").textContent="Escribe un efectivo inicial válido.";return}
  const id=await espera(()=>rpc("abrir_caja",{p_fondo:r2(v),p_nota:m.q("#caN").value.trim()||null}),"Abriendo caja…");if(!id)return;
  m.close();toast("Caja abierta");snd("ok");await cargarCaja()}}
function movCaja(){
 const MOT={salida:["Pago de envío","Compra de empaques","Gasto del local","Retiro del dueño"],entrada:["Cambio","Dinero agregado"]};
 const m=modal("Entrada o salida de efectivo",`<div class="cpk" id="cmT"><button type="button" data-t="salida" class="on">Salida</button><button type="button" data-t="entrada">Entrada</button></div>
  <label for="cmM" style="margin-top:12px">Monto</label><input id="cmM" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" class="cja-amt">
  <label for="cmR">Motivo</label><input id="cmR" maxlength="120" placeholder="¿Para qué fue?"><div class="cja-ch" id="cmC"></div>
  <div class="err2" id="cmE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="cmOk">Guardar</button>`});
 let t="salida";const pc=()=>{m.q("#cmC").innerHTML=MOT[t].map(x=>`<button type="button" data-m="${x}">${x}</button>`).join("")};pc();
 m.q("#cmT").addEventListener("click",e=>{const b=e.target.closest("[data-t]");if(!b)return;t=b.dataset.t;m.q("#cmT").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));pc()});
 m.q("#cmC").addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(b)m.q("#cmR").value=b.dataset.m});
 setTimeout(()=>{try{m.q("#cmM").focus()}catch(e){}},80);
 m.q("#cmOk").onclick=async()=>{const v=Number(m.q("#cmM").value),r=m.q("#cmR").value.trim();
  if(!(v>0)||v>100000){m.q("#cmE").textContent="Escribe un monto válido.";return}
  if(!r){m.q("#cmE").textContent="Escribe el motivo.";return}
  const id=await espera(()=>rpc("caja_movimiento",{p_tipo:t,p_monto:r2(v),p_motivo:r}),"Guardando…");if(!id)return;
  m.close();toast(t==="salida"?"Salida anotada":"Entrada anotada");snd("ok");await cargarCaja()}}
document.addEventListener("click",e=>{const b=e.target.closest("[data-caja]");if(!b)return;const k=b.dataset.caja;
 if(k==="abrir")abrirCaja();else if(k==="mov")movCaja();else if(k==="cerrar"&&CAJA&&CAJA.abierta)cerrarPeriodo(CAJA.fecha,CAJA.fecha);
 else if(k==="x"){LS("dms_caja_x",ymd(new Date()));pintarCaja()}});
$("hClose").onclick=cerrarCaja;$("hHist").onclick=historialCierres;


/* ---------- eventos ---------- */
const deb=(f,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>f(...a),ms)}};
const fdeb=deb(()=>filtrar(),150);
["fSearch","fMin","fMax","fBar"].forEach(i=>$(i).addEventListener("input",fdeb));
["fCat","fDate","fLow","fShop","fUrb"].forEach(i=>$(i)&&$(i).addEventListener("change",()=>filtrar()));
if(!ADM)document.querySelectorAll(".fm .fadm").forEach(e=>e.remove());
/* Filtros Tienda y Urbby como menús desplegables iguales a «Tipo de venta» y «Pago» (diseño «C», elegido por el dueño 28 dic 2026).
   Los select #fShop/#fUrb siguen ocultos guardando el valor. */
if(ADM){const BAG='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 8V7a5 5 0 0 1 10 0v1h2.2a1 1 0 0 1 1 .9l1 11A2 2 0 0 1 19.2 22H4.8a2 2 0 0 1-2-2.1l1-11a1 1 0 0 1 1-.9zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>';
 const ic=(k,on)=>`<span class="vdi fic ${k} ${on?"on":""}">${k==="t"?BAG:"Ü"}</span>`;
 const D=[["fShop","t","Tienda",[["","Todos","Con y sin tienda",0],["si","En la tienda","Se ven en la tienda en línea",1],["no","Ocultos","No salen en la tienda",0]]],
  ["fUrb","u","Urbby",[["","Todos","Publicados y sin publicar",0],["si","Publicados","Están en Urbby",1],["no","Sin publicar","Todavía no están en Urbby",0]]]].filter(d=>$(d[0]));
 if(D.length){const box=document.createElement("div");box.className="vsel fvs";
  box.innerHTML=D.map(([id,k,t,O])=>`<div class="vdd" data-fd="${id}"><button type="button" class="vdt" aria-haspopup="listbox" aria-expanded="false"><span data-fi></span><span class="vdx"><small>${t}</small><b data-fv></b></span><em aria-hidden="true">▾</em></button><div class="vpop" role="listbox">${O.map(([v,n,d,on])=>`<button type="button" data-v="${v}">${ic(k,on)}<span class="vdx"><b>${n}</b><small>${d}</small></span><span class="fok">✓</span></button>`).join("")}</div></div>`).join("");
  const fm=document.querySelector(".fm"),first=$(D[0][0]).closest(".fadm");fm.insertBefore(box,first);
  D.forEach(d=>{const f=$(d[0]).closest(".fadm");if(f)f.classList.add("hidden")});
  const pint=()=>box.querySelectorAll(".vdd").forEach(dd=>{const v=$(dd.dataset.fd).value,b=dd.querySelector(`[data-v="${v}"]`);dd.querySelectorAll(".vpop button").forEach(x=>x.classList.toggle("on",x===b));
   dd.querySelector("[data-fv]").textContent=b.querySelector("b").textContent;dd.querySelector("[data-fi]").innerHTML=b.querySelector(".vdi").outerHTML;dd.classList.toggle("act",!!v)});
  const cerrar=x=>box.querySelectorAll(".vdd.op").forEach(d=>{if(d!==x){d.classList.remove("op");d.querySelector(".vdt").setAttribute("aria-expanded","false")}});
  box.addEventListener("click",e=>{const t=e.target.closest(".vdt");if(t){const d=t.closest(".vdd"),ab=!d.classList.contains("op");cerrar(d);d.classList.toggle("op",ab);t.setAttribute("aria-expanded",String(ab));return}
   const o=e.target.closest(".vpop [data-v]");if(o){const d=o.closest(".vdd"),sel=$(d.dataset.fd);sel.value=o.dataset.v;sel.dispatchEvent(new Event("change"));pint();cerrar(null)}});
  document.addEventListener("click",e=>{if(!e.target.closest(".fvs"))cerrar(null)});
  D.forEach(d=>$(d[0]).addEventListener("change",pint));S.pintFv=pint;pint()}}else if(!UR&&$("fUrb"))$("fUrb").closest(".fadm").remove();
$("fSearch").addEventListener("change",()=>addHist($("fSearch").value));
$("fSearch").addEventListener("keydown",e=>{if(e.key==="Enter")addHist($("fSearch").value)});
const abrF=o=>{$("fl").classList.toggle("open",o);$("fTog").setAttribute("aria-expanded",o)};$("fTog").onclick=()=>abrF(!$("fl").classList.contains("open"));
$("fClear").onclick=()=>{["fSearch","fMin","fMax","fBar","fDate"].forEach(i=>$(i).value="");$("fCat").value="";$("fLow").checked=false;["fShop","fUrb"].forEach(i=>{if($(i))$(i).value=""});S.pintFv&&S.pintFv();filtrar()};
$("hist").addEventListener("click",e=>{const h=e.target.closest("[data-h]");if(h){$("fSearch").value=h.dataset.h;filtrar()}if(e.target.closest("[data-clr]")){S.hist=[];LS("dms_hist2","[]");drawHist()}});
$("vt").addEventListener("click",e=>{const b=e.target.closest("[data-v]");if(!b)return;S.view=b.dataset.v;LS("dms_vw",S.view);pintarInv()});
[$("pager"),$("pagerTop")].forEach(el=>el.addEventListener("click",e=>{const b=e.target.closest("[data-pg]");if(!b)return;S.page+=+b.dataset.pg;pintarInv();$("invList").scrollIntoView({behavior:"smooth"})}));

$("invList").addEventListener("click",e=>{
 const img=e.target.closest("[data-img]");if(img){verImagen(img.dataset.img);return}
 const bar=e.target.closest("[data-bar]");if(bar){verBarras(bar.dataset.bar);return}
 const sel=e.target.closest('[data-a="sel"]');if(sel){togSel(sel.dataset.id,sel.checked);pintarInv();return}
 if(e.target.closest(".mchk"))return;
 const a=e.target.closest("[data-a]"),row=e.target.closest("[data-id]");
 if(S.multi&&!a&&row&&!e.target.closest("button,a,input")){const pp=S.byId.get(row.dataset.id);if(pp&&pp.stock>=1){togSel(pp.id,pp.vars?true:!S.sel.has(pp.id));pintarInv()}return}const id=a?a.dataset.id:row&&row.dataset.id;const p=id&&S.byId.get(id);if(!p)return;
 if(a){if(a.dataset.a==="sell")abrirVenta(p);else if(a.dataset.a==="price")editarPrecio(p);else if(a.dataset.a==="stock")editarStock(p);else if(a.dataset.a==="shop")togTienda(p);else if(a.dataset.a==="urb"&&UR)UR.tog(p).then(()=>filtrar(true)).catch(e=>toast(e.message));return}
 if(S.multi)return;detalle(p)});

$("bnav").addEventListener("click",e=>{const b=e.target.closest("[data-p]");if(b)tab(b.dataset.p)});
$("pendList").addEventListener("click",e=>{const f=e.target.closest("[data-pf]");if(f){S.pf=f.dataset.pf;pintarPend();return}
 if(e.target.closest("[data-pdone]")){S.pdone=!S.pdone;pintarPend();return}
 const r=e.target.closest("[data-pv]");if(r){const v=S.pend.find(x=>x.id===r.dataset.pv);if(v)detallePend(v)}});
$("segPend").addEventListener("click",e=>{const b=e.target.closest("[data-s]");if(b){S.pt=b.dataset.s;pintarPend()}});
$("pendQ").addEventListener("input",(()=>{let tm;return()=>{clearTimeout(tm);tm=setTimeout(pintarPend,200)}})());$("pendXls").onclick=excelPend;
pendMQ.addEventListener("change",()=>{try{if(S.pend)pintarPend()}catch(e){}});
$("pendList").addEventListener("click",e=>{
 const img=e.target.closest("[data-img]");if(img){verImagen(img.dataset.img);return}
 const bar=e.target.closest("[data-bar]");if(bar){verBarras(bar.dataset.bar);return}
 const a=e.target.closest("[data-a]");if(a)accionPend(a.dataset.a,a.dataset.v)});
$("bClean").onclick=async()=>{if(!soloAdmin())return;const t=S.pt;
 if(!await pedirClave("Vas a limpiar de esta lista los pedidos ya completados."))return;
 if(!await confirmar("Se quitarán de la lista los pedidos completados de <b>"+TIPO[t][0]+"</b>. No se modifican el stock ni las ventas registradas.",{titulo:"Limpiar completados",ok:"Limpiar",peligro:true}))return;
 const n=await espera(()=>rpc("ocultar_pendientes",{p_tipo:t}));if(n!==undefined){toast(n+" registros limpiados");await cargarPend();pintarPend()}};
["hList","vList"].forEach(id=>$(id).addEventListener("click",async e=>{const im=e.target.closest("[data-im]");if(im){const v=S.ventas.find(x=>x.id===im.dataset.im);if(v&&window.VentaImg)VentaImg.copiar(v);return}const tk=e.target.closest("[data-tk]");if(tk){const {data}=await db.from("ventas").select(TK_SEL).eq("id",tk.dataset.tk).single();if(data)abrirTicket(data);return}const a=e.target.closest("[data-an]"),x=e.target.closest("[data-el]"),R=()=>id==="hList"?pintarHoy():pintarVentas();if(a)anular(a.dataset.an,R);if(x)eliminarVenta(x.dataset.el,R)}));
$("hDate").onchange=pintarHoy;$("hToday").onclick=()=>{$("hDate").value=ymd(new Date());pintarHoy()};
["vFrom","vTo"].forEach(i=>$(i).addEventListener("change",()=>{$("vQuick").value=$("vFrom").value||$("vTo").value?"custom":"all";if($("vQuick").value==="custom"&&![...$("vQuick").options].some(o=>o.value==="custom"))$("vQuick").add(new Option("Personalizado","custom"));$("vQuick").value="custom";pintarVentas()}));
$("vQuick").onchange=()=>{if($("vQuick").value==="all"){$("vFrom").value="";$("vTo").value=""}pintarVentas()};
["vType","vPay"].forEach(i=>$(i).onchange=()=>pintarVentas());
$("vSearch").addEventListener("input",(()=>{let t;return()=>{clearTimeout(t);t=setTimeout(pintarVentas,250)}})());
$("vMore").onclick=()=>{S.vShown+=100;listaVentas()};

$("bScan").onclick=()=>QR?pararCamara():camara();
if($("bPhoto"))$("bPhoto").onclick=async()=>{
 if(S.venta){toast("Termina o cancela la venta que tienes abierta");return}
 const abrirFB=()=>FotoBusq.abrir(S.all,p=>{if(S.multi){addSel(p.id);return}if(S.tab!=="inv")tab("inv");abrirVenta(p)});
 if(window.FotoBusq)return abrirFB();
 try{await new Promise((ok,ko)=>{const sc=document.createElement("script");sc.src="js/fotobusq.js?v=202611190500";sc.onload=ok;sc.onerror=()=>ko(new Error("No se pudo cargar"));document.head.appendChild(sc)});abrirFB()}catch(e){toast("No se pudo abrir la búsqueda por foto: "+(e.message||e))}};
$("bUsb").onclick=()=>usb();
$("bMulti").onclick=()=>modoMulti();
$("bFast").onclick=ventaRapida;
$("mClear").onclick=()=>{S.sel.clear();pintarInv()};
$("mGo").onclick=abrirMulti;
const hid=LS("dms_hide")==="1";const setEye=h=>{$("totalAmount").classList.toggle("hid",h);$("bEye").textContent=h?"Mostrar":"Ocultar";LS("dms_hide",h?"1":"0")};setEye(hid);
$("bEye").onclick=()=>setEye(!$("totalAmount").classList.contains("hid"));

/* ---------- modo kiosco: pantalla simple y grande para vender; salir pide la contraseña ---------- */
const mm=$("mMore");$("bMore").onclick=e=>{e.stopPropagation();const on=mm.classList.toggle("on");$("bMore").setAttribute("aria-expanded",on)};
document.addEventListener("click",()=>{mm.classList.remove("on");$("bMore").setAttribute("aria-expanded","false")});
async function refrescar(){await espera(async()=>{await Promise.all([cargarProductos(),cargarPend()]);filtrar(true);if(S.tab==="pend")pintarPend();if(S.tab==="hoy")await pintarHoy();if(S.tab==="ven")await pintarVentas()},"Actualizando…");toast("Datos actualizados")}
if(me.rol!=="admin")mm.querySelectorAll('[data-m="dash"],[data-m="kardex"]').forEach(b=>b.remove());
mm.addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(!b)return;const k=b.dataset.m;
 if(k==="dash")location.href="dashboard.html";else if(k==="kardex")location.href="kardex.html";else if(k==="kiosk")DAY.kiosco(true);else if(k==="refresh")refrescar();else if(k==="excel")excel();
 else if(k==="keys")modal("Atajos de teclado",`<div class="sk"><span>Enfocar código de barras</span><kbd>Ctrl</kbd></div><div class="sk"><span>Cerrar ventana / cámara</span><kbd>Esc</kbd></div><div class="sk"><span>Lector USB</span><span>Activa "Lector USB" y escanea</span></div>`.replace("<kbd>Ctrl</kbd>","<kbd>Ctrl + B</kbd>"),{foot:""})
 else if(k==="out"){DAY.salir()}});

/* Si vuelves a la página tras un rato (por ejemplo desde Compra), se actualizan los datos */
document.addEventListener("visibilitychange",async()=>{
 if(document.visibilityState!=="visible"||Date.now()-S.stamp<30000||document.querySelector("dialog[open]"))return;
 try{await Promise.all([cargarProductos(),cargarPend()]);filtrar(true);if(S.tab==="pend")pintarPend()}catch(e){}});

/* ---------- arranque ---------- */
drawHist();
await db.rpc("aplicar_programados");
await espera(async()=>{await Promise.all([cargarProductos(),cargarPend()])},"Cargando inventario…");
try{const c=JSON.parse(sessionStorage.getItem("dms_cart")||"[]"),ok=c.filter(([id,q])=>S.byId.has(id)&&q>0&&q<=S.byId.get(id).stock);if(ok.length||S.lb.length){S.sel=new Map(ok);S.multi=true;$("bMulti").classList.add("on");$("bMulti").setAttribute("aria-pressed","true");toast("Recuperé tu venta múltiple en curso")}}catch(e){}
{const h0=(location.hash||"").slice(1);if(!SOLO&&h0==="pend")location.replace("pendientes.html");else tab(SOLO?"pend":["hoy","ven","fac"].concat(UR?["urb"]:[]).includes(h0)?h0:"inv")}if(UR)UR.badge();filtrar();cargarCaja();
try{const c=JSON.parse(sessionStorage.getItem("dms_cli_sel")||"null");if(c&&c.nombre&&!SOLO)setTimeout(()=>toast("Vendiendo a "+c.nombre+": toca «Vender» en el producto"),600)}catch(e){}
await (async()=>{let pv=null;try{pv=JSON.parse(sessionStorage.getItem("dms_pedido_pv")||"null");sessionStorage.removeItem("dms_pedido_pv")}catch(e){}
 if(!pv||SOLO||!pv.items||!pv.items.length)return;
 const sel=new Map(),aviso=[];
 pv.items.forEach(i=>{const c=String(i.codigo).toLowerCase();const p=S.all.find(x=>!x.vars&&(String(x.codigo_barras||"").toLowerCase()===c||String(x.codigo||"").toLowerCase()===c));
  if(!p||p.stock<1){aviso.push(i.codigo);return}sel.set(p.id,Math.min(p.stock,Math.max(1,+i.cantidad||1)))});
 if(!sel.size){toast("Ningún producto del pedido está disponible en el inventario");return}
 let cli=null;try{const c=pv.cliente||{};let q=null;
  if(c.correo){const r=await db.from("clientes").select("id,nombre,telefono,correo,documento,direccion").ilike("correo",c.correo).limit(1);q=r.data&&r.data[0]}
  if(!q&&c.telefono){const r=await db.from("clientes").select("id,nombre,telefono,correo,documento,direccion").eq("telefono",c.telefono).limit(1);q=r.data&&r.data[0]}
  if(!q&&c.nombre){const r=await db.from("clientes").insert({nombre:c.nombre,telefono:c.telefono||null,correo:c.correo||null,direccion:c.direccion||null,notas:"Creado desde un pedido en línea"}).select("id,nombre,telefono,correo,documento,direccion").single();q=r.data}
  cli=q||null}catch(e){}
 S.sel=sel;S.multi=true;$("bMulti").classList.add("on");$("bMulti").setAttribute("aria-pressed","true");S.pedidoPV={id:pv.id,cli,envio:pv.envio,metodo:pv.metodo,tipo:pv.tipo};
 if(aviso.length)toast("No se encontraron o están agotados: "+aviso.join(", "));
 setTimeout(abrirMulti,200)})();
addEventListener("hashchange",()=>{const h=(location.hash||"").slice(1);if(!SOLO&&h==="pend"){location.replace("pendientes.html");return}if(!SOLO&&["inv","hoy","ven","fac"].concat(UR?["urb"]:[]).includes(h))tab(h)});
/* precarga las librerías de PDF en segundo plano para que el primer ticket no tarde */
setTimeout(()=>{lib("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js").catch(()=>{});setTimeout(()=>lib("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js").catch(()=>{}),1500)},2500);
/* Abrir un producto concreto (desde la búsqueda global) */
window.DMS_abrirProducto=id=>{const p=S.byId&&S.byId.get(id);if(!p){toast("No se encontró el producto en el inventario");return}
 if(S.venta){toast("Termina o cancela la venta que tienes abierta");return}
 if(S.multi){addSel(p.id);return}
 if(S.tab!=="inv")tab("inv");abrF(true);$("fSearch").value=p.nombre;filtrar();setTimeout(()=>{if(!document.querySelector("dialog[open]"))abrirVenta(p)},250)};
try{const pid=sessionStorage.getItem("dms_prod");if(pid){sessionStorage.removeItem("dms_prod");setTimeout(()=>window.DMS_abrirProducto(pid),400)}}catch(e){}
})();
