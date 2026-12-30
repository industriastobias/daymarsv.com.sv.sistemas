/* DAYMAR-SHOP · Clientes · conectado a Supabase */
(async()=>{
"use strict";
const nom=DAY.nom||(x=>x||"");
const {db,esc,$$,ymd,toast,mountSide,requireSession}=DAY;
const {$,r2,fdate,deb,rpc,fetchAll,espera,modal,confirmar,pedirClave,excel,norm}=UI;
const me=await requireSession();if(!me)return;
const ADM=me.rol==="admin";
mountSide($("side"),"clientes",me.rol);$("app").classList.remove("hidden");$("bnav").remove();
document.querySelector("main").style.paddingBottom="30px";
const S={C:[],V:[],F:[],CU:[],PE:[],DV:[],orden:"nombre"};
const AVC=[["#6b2737","#f0d9de"],["#8a5a1f","#f6e6c8"],["#2f5d50","#d8ece5"],["#3d4f7c","#dbe2f4"],["#7a3b6e","#f0dcec"],["#5b4636","#eadfd6"],["#a04a2c","#f7ddd2"],["#2f6a7a","#d6eaf0"]];
function avatar(n){let h=0;for(const ch of String(n||"?"))h=(h*31+ch.charCodeAt(0))>>>0;const [f,b]=AVC[h%AVC.length],g=h%3===0?"M28 64c0-13 9-21 22-21s22 8 22 21z":h%3===1?"M26 66c2-14 10-22 24-22s22 8 24 22z":"M30 64c0-12 8-20 20-20s20 8 20 20z";
 return `<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true"><rect width="100" height="100" fill="${b}"/><circle cx="50" cy="32" r="${15+h%3}" fill="${f}"/><path d="${g}" transform="translate(0 6)" fill="${f}"/></svg>`}
const ini=n=>(n||"?").trim().charAt(0).toUpperCase()||"?";
/* ---------- datos ---------- */
async function cargar(){
 const [c,v,f,cu,pe,dv]=await Promise.all([
  fetchAll(()=>db.from("clientes").select("*").order("nombre")),
  fetchAll(()=>db.from("ventas").select("id,numero,total,created_at,cliente_id,cliente_nombre,metodo_pago,pagos,tipo,estado,pendiente_monto").eq("estado","completada").or("cliente_id.not.is.null,cliente_nombre.not.is.null").order("created_at",{ascending:false})),
  fetchAll(()=>db.from("facturas").select("id,numero,fecha,total,cliente_nombre,estado").eq("estado","emitida").not("cliente_nombre","is",null).order("fecha",{ascending:false})),
  ADM?fetchAll(()=>db.from("fin_cuentas").select("*").eq("tipo","cobrar").eq("estado","pendiente").order("vence",{ascending:true,nullsFirst:false})):[],
  fetchAll(()=>db.from("ventas").select("id,numero,created_at,cliente_id,cliente_nombre,pendiente_monto,abonado,subtotal,total").eq("estado","pendiente").eq("tipo","cobro_pendiente")),
  fetchAll(()=>db.from("devoluciones").select("id,numero,fecha,tipo,cliente_nombre,monto_devuelto,diferencia").order("fecha",{ascending:false}))]);
 S.C=c;S.V=v;S.F=f;S.CU=cu;S.PE=pe;S.DV=dv;
 const mapa={};S.C.forEach(x=>{mapa[norm(x.nombre)]=x.id});
 S.stats={};
 S.C.forEach(x=>S.stats[x.id]={n:0,t:0,u:null,ventas:[],facs:[],cuentas:[],pend:[],devs:[],deuda:0});
 S.V.forEach(x=>{const id=x.cliente_id&&S.stats[x.cliente_id]?x.cliente_id:mapa[norm(x.cliente_nombre)];if(!id)return;const o=S.stats[id];o.n++;o.t+=+x.total;o.ventas.push(x);if(!o.u||x.created_at>o.u)o.u=x.created_at});
 S.F.forEach(x=>{const id=mapa[norm(x.cliente_nombre)];if(id)S.stats[id].facs.push(x)});
 S.CU.forEach(x=>{const id=x.cliente_id&&S.stats[x.cliente_id]?x.cliente_id:mapa[norm(x.tercero)];if(id){const o=S.stats[id];o.cuentas.push(x);o.deuda+=+x.monto-+x.abonado}});
 S.PE.forEach(x=>{const id=x.cliente_id&&S.stats[x.cliente_id]?x.cliente_id:mapa[norm(x.cliente_nombre)];if(id){const o=S.stats[id];o.pend.push(x);o.deuda+=+x.pendiente_monto}});
 S.DV.forEach(x=>{const id=mapa[norm(x.cliente_nombre)];if(id)S.stats[id].devs.push(x)})}
/* ---------- lista ---------- */
function filtrados(){
 const q=norm($("cQ").value);let L=S.C.filter(c=>!q||norm([c.nombre,c.codigo,c.telefono,c.correo,c.documento].join(" ")).includes(q));
 const st=c=>S.stats[c.id];
 if(S.orden==="gasto")L=L.slice().sort((a,b)=>st(b).t-st(a).t);else if(S.orden==="deuda")L=L.filter(c=>st(c).deuda>0).sort((a,b)=>st(b).deuda-st(a).deuda);else if(S.orden==="reciente")L=L.slice().sort((a,b)=>(st(b).u||"").localeCompare(st(a).u||""));
 return L.filter(c=>c.generico).concat(L.filter(c=>!c.generico))}/* «Clientes varios» siempre primero */
const waUrl=(c,s)=>{let t=String(c.telefono||"").replace(/\D/g,"");if(t.length===8)t="503"+t;if(t.length<8)return "";
 const m=`Hola ${c.nombre}, te escribimos de DAYMARSV.`+(s&&s.deuda>0?` Tienes un saldo pendiente de ${$$(s.deuda)}.`:"");return "https://wa.me/"+t+"?text="+encodeURIComponent(m)};
/* ---------- diseño «B · ficha completa» (elegido por el dueño el 26 dic 2026) ---------- */
const AVB=["#C8577A","#4a6fd1","#c9973f","#3aa37a","#8a5cc9","#d0704a","#2f8fa3","#a04a6c"];
const colorDe=n=>{let h=0;for(const ch of String(n||"?"))h=(h*31+ch.charCodeAt(0))>>>0;return AVB[h%AVB.length]};
const iniciales=n=>{const p=String(n||"?").trim().split(/\s+/).filter(Boolean);return ((p[0]||"?")[0]+(p.length>1?p[p.length-1][0]:"")).toUpperCase()};
const avC=(c,cls)=>c.generico?`<span class="cav ${cls||""}" style="background:var(--chip);color:var(--wine)">👥</span>`:`<span class="cav ${cls||""}" style="background:${colorDe(c.nombre)}">${esc(iniciales(c.nombre))}</span>`;
const hace=d=>{if(!d)return "";const n=Math.floor((Date.now()-new Date(d))/864e5);return n<=0?"hoy":n===1?"ayer":n<7?"hace "+n+" días":n<14?"hace 1 semana":n<60?"hace "+Math.floor(n/7)+" semanas":n<365?"hace "+Math.floor(n/30)+" meses":"hace más de un año"};
const etiquetas=(c,s)=>{if(c.generico)return '<span class="ctg g">General</span>';const t=[];
 if(s.n>=5)t.push('<span class="ctg f">⭐ Frecuente</span>');if(s.deuda>0)t.push(`<span class="ctg d">💰 Debe ${$$(s.deuda)}</span>`);
 if(c.created_at&&(Date.now()-new Date(c.created_at))/864e5<=30)t.push('<span class="ctg n">Nuevo</span>');
 else if(s.u&&(Date.now()-new Date(s.u))/864e5>60)t.push('<span class="ctg z">Sin comprar hace tiempo</span>');return t.join("")};
let SEL=null;
function pintar(){
 const act=S.C.filter(c=>S.stats[c.id].n>0).length,deu=S.C.reduce((s,c)=>s+S.stats[c.id].deuda,0),nd=S.C.filter(c=>S.stats[c.id].deuda>0).length;
 $("cK").innerHTML=`${S.C.length} cliente${S.C.length===1?"":"s"} · ${act} con compras${deu>0?` · <b class="neg">Por cobrar ${$$(deu)}</b> (${nd})`:""}`;
 $("cSg").querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.o===S.orden));
 const L=filtrados();
 $("cL").innerHTML=L.length?L.slice(0,400).map(c=>{const s=S.stats[c.id];
  return `<button type="button" class="crow${c.id===SEL?" on":""}" data-c="${c.id}">${avC(c)}<span class="ct"><b>${esc(nom(c.nombre))}</b><small>${c.generico?"Para ventas a personas no registradas":s.u?"Última compra "+hace(s.u):"Sin compras todavía"}</small></span><span class="cr2">${s.deuda>0?`<b class="neg">Debe ${$$(s.deuda)}</b>`:`<b>${$$(s.t)}</b>`}<small>${s.n} compra${s.n===1?"":"s"}</small></span></button>`}).join("")
  :`<div class="empty card">${S.C.length?"Ningún cliente coincide con la búsqueda.":"Aún no hay clientes. Toca “Nuevo cliente” para crear el primero."}</div>`}
/* ---------- formulario ---------- */
function form(c){
 c=c||{};const nuevo=!c.id;
 const d=modal(nuevo?"Nuevo cliente":"Editar cliente",`${nuevo&&DAY.hayContactos&&DAY.hayContactos()?`<div class="ctbar"><button type="button" class="btn g sm" id="fCt">📇 Desde mis contactos</button><button type="button" class="btn g sm" id="fCv">Varios a la vez</button></div>`:""}<div class="fg"><div class="full"><label>Nombre</label><input name="n" maxlength="100" value="${esc(c.nombre||"")}" autocomplete="off"${c.generico?" readonly":""}></div>
  <div><label>Teléfono</label><input name="t" type="tel" maxlength="30" inputmode="tel" value="${esc(c.telefono||"")}"></div><div><label>Correo</label><input name="c" type="email" maxlength="100" value="${esc(c.correo||"")}"></div>
  <div><label>DUI / NIT <small>(para factura)</small></label><input name="d" maxlength="30" value="${esc(c.documento||"")}"></div><div><label>Dirección <small>(opcional)</small></label><input name="a" maxlength="200" value="${esc(c.direccion||"")}"></div>
  <div><label>Departamento <small>(opcional)</small></label><select name="dp"><option value="">Elegir…</option>${(window.SV_LUG||[]).map(x=>`<option${x[0]===c.departamento?" selected":""}>${esc(x[0])}</option>`).join("")}</select></div><div><label>Municipio <small>(opcional)</small></label><select name="mu"></select></div>
  <div class="full"><label>Notas <small>(opcional)</small></label><input name="o" maxlength="300" value="${esc(c.notas||"")}"></div><div class="full"><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="ap" ${c.acepta_promos?"checked":""} style="width:auto;flex:none"> Acepta recibir promociones por correo</label>${c.baja_promos_en&&!c.acepta_promos?`<small style="color:var(--mute)">Se dio de baja el ${fdate(c.baja_promos_en)}.</small>`:""}</div></div><div class="err2" id="fE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="fOk">Guardar</button>`});
 const g=n=>d.q(`[name=${n}]`).value.trim();setTimeout(()=>d.q("[name=n]").focus(),60);
 /* Departamento y municipio (pedido del dueño 29 dic 2026): el municipio lista los distritos de siempre agrupados por municipio nuevo (Ley 2024) */
 const muL=(dep,sel)=>{const dd=(window.SV_LUG||[]).find(x=>x[0]===dep),M=d.q("[name=mu]");M.disabled=!dd;
  M.innerHTML=`<option value="">${dd?"Elegir…":"Primero el departamento"}</option>`+(dd?dd[1].map(m=>`<optgroup label="${esc(m[0])}">${m[1].map(t=>`<option value="${esc(m[0]+"|"+t)}"${sel===m[0]+"|"+t?" selected":""}>${esc(t)}</option>`).join("")}</optgroup>`).join(""):"")};
 muL(c.departamento||"",(c.municipio||"")+"|"+(c.distrito||""));d.q("[name=dp]").onchange=e=>muL(e.target.value,"");DAY.selectBonito(d.q("[name=dp]"));DAY.selectBonito(d.q("[name=mu]"));
 if(d.q("#fCt")){d.q("#fCt").onclick=async()=>{const L=await DAY.elegirContactos(false);if(!L||!L[0])return;const k=L[0];
   if(k.nombre)d.q("[name=n]").value=k.nombre;if(k.telefono)d.q("[name=t]").value=k.telefono;if(k.correo)d.q("[name=c]").value=k.correo;
   if(k.telefonos.length>1)toast("Tiene "+k.telefonos.length+" números: se puso "+k.telefono)};
  d.q("#fCv").onclick=()=>{d.close();importarContactos()}}
 d.q("#fOk").onclick=async()=>{if(!g("n")){d.q("#fE").textContent="Escribe el nombre del cliente.";return}
  const dup=S.C.find(x=>x.id!==c.id&&(norm(x.nombre)===norm(g("n"))||(g("t")&&x.telefono&&x.telefono.replace(/\D/g,"")===g("t").replace(/\D/g,""))));
  if(dup&&!await confirmar(`Ya existe un cliente parecido: <b>${esc(nom(dup.nombre))}</b>${dup.telefono?" ("+esc(dup.telefono)+")":""}. ¿Guardar igual?`,{titulo:"Posible duplicado",ok:"Guardar igual"}))return;
  const row={nombre:c.generico?g("n"):nom(g("n")),telefono:g("t")||null,correo:g("c")||null,documento:g("d")||null,direccion:g("a")||null,notas:g("o")||null};
  {const mu=g("mu").split("|");row.departamento=g("dp")||null;row.municipio=g("dp")&&mu[0]||null;row.distrito=g("dp")&&mu[1]||null}
  const ap=d.q("[name=ap]").checked&&!!g("c");if(d.q("[name=ap]").checked&&!g("c")){d.q("#fE").textContent="Para activar las promociones, escribe el correo del cliente.";return}
  if(ap!==!!c.acepta_promos||!c.id){row.acepta_promos=ap;if(ap)row.baja_promos_en=null}
  const ok=await espera(async()=>{const {error}=c.id?await db.from("clientes").update(row).eq("id",c.id):await db.from("clientes").insert(row);if(error)throw new Error(/departamento|municipio|distrito/.test(error.message)?"Falta aplicar la migración 134 (departamento y municipio).":/documento|direccion/.test(error.message)?"Falta aplicar la migración de clientes (002_clientes.sql).":error.message);return true});
  if(ok){d.close();toast("Cliente guardado");await recargar()}}}

/* ---------- crear varios clientes desde los contactos del teléfono (solo Android) ---------- */
async function importarContactos(){const L=await DAY.elegirContactos(true);if(!L)return;
 const dig=t=>String(t||"").replace(/\D/g,"").slice(-8),vistos=new Set();
 const R=L.map(k=>{const dup=S.C.find(x=>(k.telefono&&x.telefono&&dig(x.telefono)===dig(k.telefono))||(k.nombre&&norm(x.nombre)===norm(k.nombre)));
  const clave=dig(k.telefono)||norm(k.nombre),rep=vistos.has(clave);vistos.add(clave);return Object.assign({},k,{dup,rep,on:!dup&&!rep&&!!k.nombre})});
 const d=modal("Crear clientes desde contactos",`<p class="hint" style="margin:0 0 8px">Marca los que quieres crear. Los que ya existen no se marcan.</p><div class="ctlist">${R.map((k,i)=>`<label class="ctit"><input type="checkbox" data-k="${i}"${k.on?" checked":""}${k.nombre?"":" disabled"}><span><b>${esc(k.nombre||"(sin nombre)")}</b><small>${esc([k.telefono,k.correo].filter(Boolean).join(" · ")||"sin teléfono")}</small>${k.dup?`<em>Ya existe: ${esc(nom(k.dup.nombre))}</em>`:k.rep?"<em>Repetido en la selección</em>":""}</span></label>`).join("")}</div><div class="err2" id="ctE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="ctOk"></button>`});
 const cuenta=()=>{const n=[...d.el.querySelectorAll("[data-k]:checked")].length;d.q("#ctOk").textContent=n===1?"Crear 1 cliente":"Crear "+n+" clientes";d.q("#ctOk").disabled=!n};
 d.el.addEventListener("change",cuenta);cuenta();
 d.q("#ctOk").onclick=async()=>{const rows=[...d.el.querySelectorAll("[data-k]:checked")].map(x=>R[+x.dataset.k]).map(k=>({nombre:nom(k.nombre),telefono:k.telefono||null,correo:k.correo||null,notas:"Creado desde contactos"}));if(!rows.length)return;
  const ok=await espera(async()=>{const {error}=await db.from("clientes").insert(rows);if(error)throw error;return true},"Guardando…");
  if(ok){d.close();toast(rows.length===1?"1 cliente creado":rows.length+" clientes creados");await recargar()}}}

/* ---------- promociones por correo ---------- */
async function promo(){
 let cfg={},codes=[],hoy={enviados:0,limite:250};
 try{const {data}=await db.from("config_negocio").select("*").eq("id",1).maybeSingle();cfg=data||{}}catch(e){}
 try{const {data}=await db.from("promo_codigos").select("codigo,pct").eq("activo",true);codes=data||[]}catch(e){}
 let st=null;try{st=await rpc("config_correo_estado")}catch(e){}
 if(!st||!st.listo){toast("Primero configura el correo (Finanzas → Datos del negocio, administrador principal)");return}
 try{hoy=await rpc("correos_hoy")}catch(e){}
 const dias=c=>{const u=S.stats[c.id]&&S.stats[c.id].u;return u?(Date.now()-new Date(u))/864e5:Infinity};
 const OK=S.C.filter(c=>c.correo&&c.acepta_promos).sort((a,b)=>a.nombre.localeCompare(b.nombre));
 const sinAcep=S.C.filter(c=>c.correo&&!c.acepta_promos&&!c.baja_promos_en).length;
 const opt=(v,t,n)=>`<option value="${v}">${t} (${n})</option>`;
 const m=modal("Enviar promoción por correo",`
  <p class="pw" style="margin-top:0" id="pmH">Hoy van <b>${hoy.enviados}</b> correos de <b>${hoy.limite}</b> permitidos. Solo se envía a clientes que aceptan promociones y tienen correo.</p>
  <div class="fg"><div class="full"><label>Destinatarios</label><select id="pmD">${opt("todos","Todos los que aceptan promociones",OK.length)}${opt("30","Compraron en los últimos 30 días",OK.filter(c=>dias(c)<=30).length)}${opt("90","Compraron en los últimos 90 días",OK.filter(c=>dias(c)<=90).length)}${opt("no90","No han comprado en 90 días",OK.filter(c=>dias(c)>90).length)}<option value="man">Elegir manualmente…</option></select></div>
  <div class="full hidden" id="pmMan" style="max-height:170px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px">${OK.map(c=>`<label style="display:flex;gap:8px;align-items:center;font-weight:500;padding:4px"><input type="checkbox" data-pc="${c.id}" style="width:auto;flex:none"> ${esc(nom(c.nombre))} <small style="color:var(--mute)">${esc(c.correo)}</small></label>`).join("")||'<p class="hint">Ningún cliente acepta promociones todavía.</p>'}</div>
  ${sinAcep?`<div class="full"><small>Hay ${sinAcep} cliente(s) con correo que aún no aceptan promociones. <button class="btn g sm" id="pmAct" type="button">Activarles las promociones</button></small></div>`:""}
  <div class="full"><label>Asunto</label><input id="pmS" maxlength="120" value="¡Una promoción para ti, {{NOMBRE}}!"></div>
  <div class="full"><label>Mensaje <small>(usa {{NOMBRE}} para poner su nombre)</small></label><textarea id="pmM" rows="5" maxlength="1200" style="width:100%">Hola {{NOMBRE}}, tenemos novedades y una promoción pensada para ti. ¡Esperamos verte pronto!</textarea></div>
  <div><label>Código de descuento</label><select id="pmC"><option value="">Sin código</option>${codes.map(c=>`<option value="${esc(c.codigo)}">${esc(c.codigo)} · ${+c.pct}%</option>`).join("")}</select></div>
  <div style="display:flex;align-items:end"><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" id="pmP" checked style="width:auto;flex:none"> Incluir productos nuevos</label></div></div>
  <p class="hint" id="pmN"></p><div class="err2" id="pmE"></div>`,
  {foot:`<button class="btn g" data-x>Cerrar</button><button class="btn g" id="pmV" type="button">Vista previa</button><button class="btn g" id="pmT" type="button">Enviarme prueba</button><button class="btn" id="pmOk" type="button">Enviar promoción</button>`});
 const dest=()=>{const v=m.q("#pmD").value;if(v==="man"){const ids=[...m.el.querySelectorAll("[data-pc]:checked")].map(x=>x.dataset.pc);return OK.filter(c=>ids.includes(c.id))}
  return v==="todos"?OK:v==="no90"?OK.filter(c=>dias(c)>90):OK.filter(c=>dias(c)<=+v)};
 const pintN=()=>{m.q("#pmMan").classList.toggle("hidden",m.q("#pmD").value!=="man");const n=dest().length;m.q("#pmN").textContent=n+" cliente"+(n===1?"":"s")+" recibirá"+(n===1?"":"n")+" esta promoción."};
 m.q("#pmD").onchange=pintN;m.el.addEventListener("change",e=>{if(e.target.closest("[data-pc]"))pintN()});pintN();
 const nuevos=async()=>{if(!m.q("#pmP").checked)return[];try{const {data}=await db.from("productos").select("nombre,precio_venta,descuento_pct,foto_url").gt("stock",0).not("foto_url","is",null).order("created_at",{ascending:false}).limit(30);const L=data||[];for(let i=L.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[L[i],L[j]]=[L[j],L[i]]}return L.slice(0,3)}catch(e){return[]}};
 const armar=async()=>{const msg=m.q("#pmM").value.trim(),asu=m.q("#pmS").value.trim();if(!asu||!msg){m.q("#pmE").textContent="Escribe el asunto y el mensaje.";return null}m.q("#pmE").textContent="";
  const cod=m.q("#pmC").value,pr=cod?codes.find(c=>c.codigo===cod):null;return {asu,html:promoHTML(cfg,{msg,promo:pr,nuevos:await nuevos()})}};
 const act=m.q("#pmAct");if(act)act.onclick=async()=>{
  if(!await confirmar("Se activarán las promociones de <b>"+sinAcep+"</b> cliente(s) con correo. Hazlo <b>solo si te dieron permiso</b> para escribirles. Quienes se hayan dado de baja no se tocan.",{titulo:"Activar promociones",ok:"Activar"}))return;
  const ok=await espera(async()=>{const {error}=await db.from("clientes").update({acepta_promos:true}).not("correo","is",null).eq("acepta_promos",false).is("baja_promos_en",null);if(error)throw new Error(error.message);return true});
  if(ok){m.close();toast("Promociones activadas");await recargar();promo()}};
 m.q("#pmV").onclick=async()=>{const r=await armar();if(!r)return;const v=modal("Vista previa",`<iframe id="pvF" style="width:100%;height:62vh;border:0;background:#f5f1f2;border-radius:10px"></iframe>`,{foot:'<button class="btn g" data-x>Cerrar</button>'});v.q("#pvF").srcdoc=r.html.replace(/\{\{NOMBRE\}\}/g,"María").replace(/\{\{BAJA\}\}/g,"#")};
 m.q("#pmT").onclick=async()=>{const r=await armar();if(!r)return;const para=DAY.email;
  await UI.progreso("Enviando prueba…",async()=>{await rpc("enviar_correo_simple",{p_para:para,p_asunto:"[Prueba] "+r.asu.replace(/\{\{NOMBRE\}\}/g,"María"),p_html:r.html.replace(/\{\{NOMBRE\}\}/g,"María").replace(/\{\{BAJA\}\}/g,"#"),p_copia:false,p_tipo:"promocion",p_ref:"Prueba"});return true},"Prueba enviada a "+esc(para))};
 m.q("#pmOk").onclick=async()=>{const L=dest();if(!L.length){m.q("#pmE").textContent="No hay destinatarios con esa selección.";return}
  const r=await armar();if(!r)return;
  const libres=Math.max(0,hoy.limite-hoy.enviados);
  if(!await confirmar("Se enviará esta promoción a <b>"+L.length+"</b> cliente"+(L.length===1?"":"s")+"."+(L.length>libres?" <br><br>Hoy solo quedan <b>"+libres+"</b> envíos disponibles; el resto no saldrá hoy.":""),{titulo:"Enviar promoción",ok:"Enviar"}))return;
  m.close();const g=UI.dlgEstado("Enviando 0 de "+L.length+"…");const base=new URL("./",location.href).href,res={ok:0,no:0,limite:0};
  for(let i=0;i<L.length;i++){g.set("Enviando "+(i+1)+" de "+L.length+"…<br><small>No cierres esta pantalla</small>",true);
   try{const x=await rpc("enviar_promocion",{p_cliente:L[i].id,p_asunto:r.asu,p_html:r.html,p_base:base,p_campana:r.asu.slice(0,50)});if(x==="ok")res.ok++;else if(x==="limite"){res.limite=L.length-i;break}else res.no++}catch(e){g.set(esc(e.message),false,true);return}
   await new Promise(z=>setTimeout(z,250))}
  g.set('<div style="font-size:38px;color:#2f7d4f;line-height:1">'+(res.ok?"✓":"!")+"</div>"+res.ok+" enviado"+(res.ok===1?"":"s")+(res.no?"<br><small>"+res.no+" omitido(s) (sin permiso o sin correo)</small>":"")+(res.limite?"<br><small>"+res.limite+" quedaron sin enviar: se alcanzó el límite diario. Envíalos mañana.</small>":""),false,true)}}
function promoHTML(c,x){
 const W="#6B2D3E",neg=c.nombre||"DAYMARSV",ig=c.instagram?String(c.instagram).replace(/^@/,""):"",tel=String(c.telefono||"").replace(/\D/g,""),wa=tel.length===8?"503"+tel:tel;
 const logo=new URL("img/logo-correo.jpg",location.href).href,money=v=>"$"+(+v).toFixed(2);
 const btn=(url,txt,bg)=>`<a href="${esc(url)}" style="display:inline-block;margin:4px;padding:11px 18px;background:${bg};color:#fff;text-decoration:none;border-radius:24px;font-weight:bold;font-size:14px">${txt}</a>`;
 const nv=(x.nuevos||[]).length?`<div style="margin-top:22px"><div style="font-weight:bold;color:${W};font-size:15px;margin-bottom:6px">Novedades que te pueden gustar</div><table width="100%" style="border-collapse:collapse"><tr>${x.nuevos.map(p=>{const pr=(+p.precio_venta)*(1-(+p.descuento_pct||0)/100);return `<td style="width:33%;padding:4px;text-align:center;vertical-align:top"><img src="${esc(p.foto_url)}" alt="" width="140" style="width:100%;max-width:140px;height:auto;border-radius:8px;display:block;margin:0 auto 4px"><div style="font-size:12px;line-height:1.3">${esc(p.nombre)}</div><div style="font-weight:bold;color:${W};font-size:13px">${money(pr)}</div></td>`}).join("")}</tr></table></div>`:"";
 const botones=[wa?btn("https://wa.me/"+wa+"?text="+encodeURIComponent("Hola, vi su promoción y me interesa"),"Escríbenos por WhatsApp","#25D366"):"",ig?btn("https://instagram.com/"+ig,"Síguenos en Instagram",W):"",c.url_tienda?btn(c.url_tienda,"Ver nuestra tienda","#8a3a4f"):""].join("");
 return `<div style="background:#f5f1f2;padding:16px 6px;font-family:Arial,Helvetica,sans-serif;color:#222"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
 <img src="${esc(logo)}" alt="${esc(neg)}" width="560" style="display:block;width:100%;height:auto;background:${W}">
 <div style="padding:22px 24px"><div style="font-size:15px;line-height:1.6">${esc(x.msg).replace(/\n/g,"<br>")}</div>
 ${x.promo?`<div style="margin-top:22px;text-align:center;background:#fbf4e6;border:1px dashed #C9973F;border-radius:10px;padding:14px"><div style="font-size:13px;color:#555">Tu código de descuento</div><div style="font-size:24px;font-weight:bold;color:${W};letter-spacing:2px;margin:4px 0">${esc(x.promo.codigo)}</div><div style="font-size:14px">${+x.promo.pct}% de descuento</div></div>`:""}
 ${nv}<div style="text-align:center;margin-top:22px">${botones}</div>
 <!--pie--><p style="text-align:center;font-size:11px;color:#aaa;margin:14px 0 0;line-height:1.5">${esc(neg)}${c.direccion?" · "+esc(c.direccion):""} · <a href="{{BAJA}}" style="color:#aaa">Darse de baja</a></p>
 </div></div></div>`}
/* ---------- ficha ---------- */
const IC={wa:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.6.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.2-.4.6-1.2a.5.5 0 000-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.7 2.7 0 001.8-1.3 2.2 2.2 0 00.2-1.3c-.1-.1-.3-.2-.6-.3z"/></svg>',
 cart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12h11l2-8H6"/></svg>',
 coin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v12"/></svg>',
 edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'};
function ficha(id){
 const c=S.C.find(x=>x.id===id);if(!c)return;const s=S.stats[id];SEL=id;
 $("cL").querySelectorAll(".crow").forEach(b=>b.classList.toggle("on",b.dataset.c===id));
 const tel=(c.telefono||"").replace(/\D/g,""),wa=tel.length===8?"503"+tel:tel,url=waUrl(c,s);
 const deudas=s.cuentas.map(x=>({k:"cu",id:x.id,t:esc(x.concepto||"Cuenta por cobrar"),sub:(x.vence?"vence "+fdate(x.vence):"sin vencimiento")+" · de "+$$(x.monto),m:r2(x.monto-x.abonado)}))
  .concat(s.pend.map(x=>({k:"pe",id:x.id,t:"Venta #"+x.numero,sub:"desde el "+fdate(x.created_at)+" · de "+$$(x.subtotal||x.total),m:+x.pendiente_monto})));
 const R=$("cxR");
 R.innerHTML=`<div class="fx"><a class="fxb" href="#" data-volver>‹ Clientes</a>
  <div class="fxh">${avC(c,"big")}<h2>${esc(nom(c.nombre))}</h2><small>${c.generico?"Para ventas a personas que no están registradas":esc([c.codigo,c.telefono,c.correo].filter(Boolean).join(" · ")||"Sin datos de contacto")}</small><div>${etiquetas(c,s)}</div></div>
  <div class="fxa">${url?`<a class="w" href="${url}" target="_blank" rel="noopener"><span>${IC.wa}</span>WhatsApp</a>`:""}<button type="button" data-vender><span>${IC.cart}</span>Vender</button>${deudas.length?`<button type="button" data-abonar><span>${IC.coin}</span>Abonar</button>`:""}<button type="button" data-editar><span>${IC.edit}</span>Editar</button></div>
  ${deudas.length?`<div class="fxd" id="fxDeu"><div class="fxdt"><b>Debe ${$$(s.deuda)}</b><small>${deudas.length} saldo${deudas.length===1?"":"s"} pendiente${deudas.length===1?"":"s"}</small></div>${deudas.map(x=>`<div class="fxdr"><span><b>${x.t}</b><small>${x.sub}</small></span><b>${$$(x.m)}</b>${x.k==="pe"||ADM?`<button type="button" class="btn sm" data-ab="${x.k}:${x.id}">Abonar</button>`:""}</div>`).join("")}</div>`:""}
  <div class="fxk"><div><small>Total comprado</small><b>${$$(s.t)}</b></div><div><small>Compras</small><b>${s.n}</b></div><div><small>Ticket promedio</small><b>${$$(s.n?s.t/s.n:0)}</b></div><div><small>Le gusta</small><b id="fxGusta">${s.n?"…":"—"}</b></div></div>
  <h3 class="fxs">Historial</h3><div id="fxHist" class="fxhl"><p class="hint">${s.n||s.pend.length||s.devs.length?"Cargando…":"Todavía no tiene compras. Para que aparezcan aquí, elige al cliente al hacer una venta."}</p></div>
  ${c.notas?`<h3 class="fxs">Notas</h3><p class="fxn">${esc(c.notas)}</p>`:""}
  ${c.direccion||c.documento||c.departamento?`<h3 class="fxs">Datos</h3><p class="fxn">${[c.documento&&"DUI / NIT: "+esc(c.documento),c.direccion&&esc(c.direccion),c.departamento&&esc([c.distrito&&c.distrito+(c.municipio&&c.municipio!==c.distrito?" ("+c.municipio+")":""),c.departamento].filter(Boolean).join(", "))].filter(Boolean).join("<br>")}</p>`:""}
  <div class="fxm">${tel?`<a class="btn g sm" href="tel:${esc(c.telefono)}">Llamar</a>`:""}${c.correo?`<a class="btn g sm" href="mailto:${esc(c.correo)}">Correo</a>`:""}<a class="btn g sm" href="almacenamiento.html#fac">Facturar</a>${s.deuda>0&&c.correo?`<button class="btn g sm" type="button" id="cRec">Recordar saldo por correo</button>`:""}${ADM&&!c.generico?`<button class="btn g sm" type="button" id="fNC">Nueva cuenta por cobrar</button><button class="btn g sm" type="button" id="fDel" style="color:var(--bad)">Eliminar</button>`:""}</div></div>`;
 $("cx").classList.add("vf");scrollTo(0,0);
 historial(c,s);
 R.querySelector("[data-volver]").onclick=e=>{e.preventDefault();cerrarFicha()};
 R.querySelector("[data-editar]").onclick=()=>form(c);
 R.querySelector("[data-vender]").onclick=()=>{try{sessionStorage.setItem("dms_cli_sel",JSON.stringify({id:c.id,nombre:c.nombre,telefono:c.telefono||null,correo:c.correo||null,documento:c.documento||null,direccion:c.direccion||null,generico:!!c.generico}))}catch(e){}location.href="almacenamiento.html"};
 const ab=R.querySelector("[data-abonar]");if(ab)ab.onclick=()=>{const b=R.querySelector("[data-ab]");if(deudas.length===1&&b)b.click();else{const d=$("fxDeu");if(d)d.scrollIntoView({behavior:"smooth",block:"center"})}};
 R.querySelectorAll("[data-ab]").forEach(b=>b.onclick=()=>{const [k,i]=b.dataset.ab.split(":");if(k==="cu"){const cu=s.cuentas.find(z=>z.id===i);if(cu)abonar(c,cu)}else{const v=s.pend.find(z=>z.id===i);if(v)abonarVenta(c,v)}});
 const nc=R.querySelector("#fNC");if(nc)nc.onclick=()=>nuevaCuenta(c);
 const rec=R.querySelector("#cRec");if(rec)rec.onclick=async()=>{
  let st=null;try{st=await rpc("config_correo_estado")}catch(e){}
  if(!st||!st.listo){toast("El correo automático aún no está configurado (Finanzas → Datos del negocio)");return}
  if(!await confirmar("Se enviará un correo a <b>"+esc(c.correo)+"</b> recordando el saldo de <b>"+$$(s.deuda)+"</b>.",{titulo:"Recordar saldo",ok:"Enviar"}))return;
  let neg="DAYMARSV",tel="";try{const {data}=await db.from("config_negocio").select("nombre,telefono").eq("id",1).maybeSingle();if(data){neg=data.nombre||neg;tel=data.telefono||""}}catch(e){}
  const h=`<div style="background:#f5f1f2;padding:20px 8px;font-family:Arial,Helvetica,sans-serif;color:#222"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:10px;padding:24px"><h1 style="margin:0;text-align:center;color:#6B2D3E;font-size:24px">${esc(neg)}</h1><div style="text-align:center;color:#6B2D3E;font-style:italic;margin-bottom:14px">Recordatorio de pago</div><p style="font-size:15px">Hola ${esc(nom(c.nombre))}, te recordamos que tienes un saldo pendiente de:</p><p style="font-size:28px;font-weight:bold;color:#6B2D3E;text-align:center;margin:10px 0">${$$(s.deuda)}</p><p style="text-align:center;font-size:13px;color:#444">Para pagar o aclarar cualquier duda, escríbenos${tel?" por WhatsApp al "+esc(/^\+/.test(tel)?tel:"+503 "+tel):""}. ¡Gracias!</p></div></div>`;
  await UI.progreso("Enviando recordatorio…",async()=>{await rpc("enviar_correo_simple",{p_para:c.correo,p_asunto:"Recordatorio de pago – "+neg,p_html:h,p_copia:true,p_tipo:"recordatorio",p_ref:c.nombre});return true},"Recordatorio enviado a "+esc(c.correo))};
 const del=R.querySelector("#fDel");if(del)del.onclick=async()=>{if(!await pedirClave("Vas a eliminar al cliente "+c.nombre+"."))return;
  const ok=await espera(async()=>{const {error}=await db.from("clientes").delete().eq("id",id);if(error)throw new Error(error.message);return true});if(ok){toast("Cliente eliminado");cerrarFicha();await recargar()}}}
function cerrarFicha(){SEL=null;$("cx").classList.remove("vf");$("cxR").innerHTML='<div class="cx-vacio">Elige un cliente para ver su ficha</div>';$("cL").querySelectorAll(".crow.on").forEach(b=>b.classList.remove("on"));if(/c=/.test(location.hash))history.replaceState(null,"",location.pathname)}
/* historial: compras (con sus productos), abonos y devoluciones; y la categoría que más compra */
async function historial(c,s){
 const ids=s.ventas.slice(0,40).map(v=>v.id).concat(s.pend.map(v=>v.id));let IT=[],AB=[];
 if(ids.length){try{const [a,b]=await Promise.all([db.from("venta_items").select("venta_id,nombre,cantidad,productos(nombre,categorias(nombre))").in("venta_id",ids),db.from("venta_abonos").select("venta_id,monto,metodo,created_at").in("venta_id",ids)]);IT=a.data||[];AB=b.data||[]}catch(e){}}
 if(SEL!==c.id)return;
 const cat={};IT.forEach(i=>{const k=i.productos&&i.productos.categorias&&i.productos.categorias.nombre;if(k)cat[k]=(cat[k]||0)+(+i.cantidad||1)});
 const top=Object.keys(cat).sort((a,b)=>cat[b]-cat[a])[0];const g=$("fxGusta");if(g)g.textContent=top||"—";
 const nom=v=>{const L=IT.filter(i=>i.venta_id===v.id);if(!L.length)return "Venta #"+v.numero;const n=(L[0].productos&&L[0].productos.nombre)||L[0].nombre||"Producto";return n+(L.length>1?" y "+(L.length-1)+" más":"")};
 const num={};s.ventas.concat(s.pend).forEach(v=>num[v.id]=v.numero);
 const E=s.ventas.map(v=>({f:v.created_at,t:nom(v),sub:(v.metodo_pago==="Mixto"&&v.pagos?Object.keys(v.pagos).map(k=>k+" "+$$(v.pagos[k])).join(" + "):(v.metodo_pago||""))+(v.tipo&&v.tipo!=="inmediata"?" · "+(v.tipo==="cobro_pendiente"&&v.estado==="completada"&&!(+v.pendiente_monto>0.004)?"Cobrado ✓":({cod:"Contra entrega",entrega_pendiente:"Pend. entrega",cobro_pendiente:"Pend. pago"}[v.tipo]||"")):""),m:$$(v.total),k:"v"}))
  .concat(s.pend.map(v=>({f:v.created_at,t:nom(v),sub:"Pend. pago · debe "+$$(v.pendiente_monto),m:$$(v.total),k:"p"})))
  .concat(AB.map(a=>({f:a.created_at,t:"Abono a la venta #"+(num[a.venta_id]||""),sub:a.metodo,m:$$(a.monto),k:"a"})))
  .concat(s.devs.map(x=>({f:x.fecha,t:(x.tipo==="cambio"?"Cambio":"Devolución")+" #"+x.numero,sub:"",m:$$(x.monto_devuelto),k:"d"})))
  .sort((a,b)=>String(b.f).localeCompare(String(a.f)));
 const H=$("fxHist");if(!H)return;
 const fila=e=>`<div class="fxhi ${e.k}"><i></i><span><b>${esc(e.t)}</b><small>${fdate(e.f)}${e.sub?" · "+esc(e.sub):""}</small></span><b>${e.m}</b></div>`;
 H.innerHTML=E.length?E.slice(0,12).map(fila).join("")+(E.length>12?`<button type="button" class="btn g sm" id="fxMas">Ver todo (${E.length})</button>`:""):'<p class="hint">Todavía no tiene compras. Para que aparezcan aquí, elige al cliente al hacer una venta.</p>';
 const mas=H.querySelector("#fxMas");if(mas)mas.onclick=()=>{H.innerHTML=E.map(fila).join("")}}
/* abono a una venta pendiente de pago desde la ficha (migración 105) */
function abonarVenta(c,v){
 const deb=r2(+v.pendiente_monto||0);
 const d=modal("Abonar · "+esc(nom(c.nombre)),`<p class="pw" style="margin-top:0">Venta #${v.numero} · debe <b>${$$(deb)}</b></p><label for="avM">¿Cuánto abona?</label><input id="avM" type="number" min="0.01" step="0.01" max="${deb}" inputmode="decimal" placeholder="0.00">
  <div class="qc" id="avQ"><button type="button" data-amt="${deb}">Todo el saldo · ${$$(deb)}</button>${[5,10,20].filter(x=>x<deb).map(x=>`<button type="button" data-amt="${x}">$${x}</button>`).join("")}</div>
  <label style="margin-top:10px">Forma de pago</label><div class="tp pm" id="avP"><button type="button" data-pm="Efectivo" class="on">Efectivo</button><button type="button" data-pm="Transferencia">Transferencia</button><button type="button" data-pm="Tarjeta">Tarjeta</button></div><div id="avD" style="margin-top:10px"></div><div class="err2" id="avE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="avOk">Guardar abono</button>`});
 let pm="Efectivo";
 d.q("#avQ").addEventListener("click",e=>{const b=e.target.closest("[data-amt]");if(b)d.q("#avM").value=(+b.dataset.amt).toFixed(2)});
 const dn=()=>{if(window.DIN)d.q("#avD").innerHTML=DIN.html(pm)};if(window.DIN)DIN.cargar().then(dn);
 d.q("#avP").addEventListener("click",e=>{const b=e.target.closest("[data-pm]");if(!b)return;pm=b.dataset.pm;d.q("#avP").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));dn()});
 d.q("#avOk").onclick=async()=>{const x=r2(+d.q("#avM").value||0);if(!(x>0)||x>deb){d.q("#avE").textContent="El abono debe ser mayor que cero y no pasar de "+$$(deb)+".";return}
  const r=await espera(()=>rpc("abonar_venta",{p_venta:v.id,p_monto:x,p_metodo:pm}),"Guardando abono…");if(!r)return;
  const dd=window.DIN?DIN.leer(d.q("#avD")):{};if(r.id&&(dd.recibio_id||dd.cuenta)){try{await rpc("abono_destino",{p_abono:r.id,p_recibio:dd.recibio_id||null,p_cuenta:dd.cuenta||null})}catch(e){}}
  d.close();toast(r.pagado?"¡Pagado! "+c.nombre+" terminó de pagar":"Abono de "+$$(x)+" guardado · debe "+$$(r.pendiente));await recargar();ficha(c.id)}}
function abonar(c,cu){
 const sal=r2(cu.monto-cu.abonado);
 const d=modal("Registrar abono",`<p class="pw" style="margin-top:0">${esc(nom(c.nombre))} · saldo <b>${$$(sal)}</b>. El abono se registra también como ingreso.</p><label>Monto del abono ($)</label><input name="a" type="number" min="0.01" step="0.01" max="${sal}" value="${sal}" inputmode="decimal"><div class="err2" id="abE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="abOk">Registrar</button>`,onclose:()=>{}});
 d.q("#abOk").onclick=async()=>{const v=Number(d.q("[name=a]").value);if(!(v>0)||v>sal+.001){d.q("#abE").textContent="El abono debe ser mayor a cero y no pasar del saldo.";return}
  const ok=await espera(async()=>{await rpc("abonar_cuenta",{p_id:cu.id,p_monto:r2(v)});return true});if(ok){d.close();toast("Abono registrado");await recargar();ficha(c.id)}}}
function nuevaCuenta(c){
 const d=modal("Nueva cuenta por cobrar",`<p class="pw" style="margin-top:0">Para <b>${esc(nom(c.nombre))}</b>. Úsala para ventas fiadas o dinero que te debe.</p><div class="fg"><div class="full"><label>Concepto <small>(opcional)</small></label><input name="c" maxlength="160" placeholder="Ej. 3 camisas fiadas"></div><div><label>Monto ($)</label><input name="m" type="number" min="0.01" step="0.01" inputmode="decimal"></div><div><label>Vence <small>(opcional)</small></label><input name="v" type="date"></div></div><div class="err2" id="ncE"></div>`,{foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="ncOk">Guardar</button>`});
 const g=n=>d.q(`[name=${n}]`).value.trim();
 d.q("#ncOk").onclick=async()=>{if(!(Number(g("m"))>0)){d.q("#ncE").textContent="Escribe un monto mayor a cero.";return}
  const ok=await espera(async()=>{const {error}=await db.from("fin_cuentas").insert({tipo:"cobrar",tercero:c.nombre,cliente_id:c.id,concepto:g("c")||null,monto:r2(Number(g("m"))),vence:g("v")||null});if(error)throw new Error(/cliente_id/.test(error.message)?"Falta aplicar la migración 003 en Supabase.":error.message);return true});
  if(ok){d.close();toast("Cuenta registrada");await recargar();ficha(c.id)}}}
async function recargar(){const ok=await espera(async()=>{await cargar();return true},"Actualizando…");if(ok){pintar();if(SEL&&S.stats[SEL])ficha(SEL)}}
$("cQ").addEventListener("input",deb(pintar,150));
$("cSg").addEventListener("click",e=>{const b=e.target.closest("[data-o]");if(b){S.orden=b.dataset.o;pintar()}});
$("cL").addEventListener("click",e=>{const r=e.target.closest("[data-c]");if(r)ficha(r.dataset.c)});
$("cNew").onclick=()=>form();
if(ADM){const bp=document.createElement("button");bp.className="btn g sm";bp.type="button";bp.id="cPromo";bp.textContent="Enviar promoción";$("cXls").insertAdjacentElement("afterend",bp);bp.onclick=()=>promo()}
$("cXls").onclick=()=>excel("clientes",[{n:"Clientes",c:[["Código",10],["Nombre",28],["Teléfono",16],["Correo",26],["DUI / NIT",18],["Dirección",34],["Compras",10],["Total comprado",16,"money"],["Última compra",14],["Notas",30]],f:S.C.map(c=>{const s=S.stats[c.id];return[c.codigo||"",c.nombre,c.telefono||"",c.correo||"",c.documento||"",c.direccion||"",s.n,s.t,s.u?s.u.slice(0,10):"",c.notas||""]})}]);
await recargar();
const hc=location.hash.match(/c=([\w-]+)/);if(hc&&S.stats[hc[1]])ficha(hc[1]);
})();
