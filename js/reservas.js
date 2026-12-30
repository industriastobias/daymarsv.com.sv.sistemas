/* DAYMAR-SHOP · Reservas (apartados con abonos) · conectado a Supabase */
(async()=>{
"use strict";
const {db,esc,$$,ymd,toast,mountSide,requireSession}=DAY;
const {$,r2,fdate,deb,fetchAll,espera,modal,confirmar,norm,lib}=UI;
const me=await requireSession();if(!me)return;
const ADM=me.rol==="admin",BUCKET="productos";
mountSide($("side"),"cotizacion",me.rol);$("app").classList.remove("hidden");$("bnav").remove();
document.querySelector("main").style.paddingBottom="30px";
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
let S_VIS=[],R=[],AB={},estado="activas",priv=LS("dms_res_priv")==="1",lim=30;
const ini=n=>(n||"?").trim().charAt(0).toUpperCase()||"?";
const saldo=r=>r2(+r.precio_total-+r.monto_pagado),hoy=ymd(new Date());
const dias=r=>Math.round((new Date(r.vence+"T00:00:00")-new Date(hoy+"T00:00:00"))/864e5);
const st=r=>r.cancelada_en?"cancelada":r.entregada_en?"entregada":r.estado==="completado"?"porentregar":(r.vence&&r.vence<hoy)?"vencida":"pendiente";
const ETQ={pendiente:["Pendiente","wa"],vencida:["Vencida","or"],porentregar:["Por entregar","bl2"],entregada:["Entregada","ok"],cancelada:["Cancelada","mu"]};
const M=v=>priv?'<span class="hv">$00.00</span>':$$(v);
async function cargar(){R=await fetchAll(()=>db.from("reservas").select("*").order("created_at",{ascending:false}))}
async function cargarAbonos(id){const {data,error}=await db.from("reserva_abonos").select("*").eq("reserva_id",id).order("created_at");if(error)throw new Error(error.message);return data}
function filtradas(){
 const q=norm($("rQ").value),c=$("rC").value,d=$("rD").value,h=$("rH").value,o=$("rO").value;
 let L=R.filter(r=>(!estado||(estado==="activas"?!r.cancelada_en:st(r)===estado))&&(!c||(r.categorias||[]).includes(c))&&(!d||r.fecha>=d)&&(!h||r.fecha<=h)&&(!q||norm([r.cliente_nombre,r.telefono,r.producto,r.notas,r.numero].join(" ")).includes(q)));
 if(o==="fecha")L=L.slice().sort((a,b)=>b.fecha.localeCompare(a.fecha));else if(o==="saldo")L=L.slice().sort((a,b)=>saldo(b)-saldo(a));else if(o==="nombre")L=L.slice().sort((a,b)=>a.cliente_nombre.localeCompare(b.cliente_nombre));
 return L}
function pintar(){
 const A=R.filter(r=>!r.cancelada_en),pe=A.filter(r=>r.estado==="pendiente"),ve=A.filter(r=>st(r)==="vencida"),pen=A.filter(r=>st(r)==="porentregar"),rec=A.reduce((s,r)=>s+ +r.monto_pagado,0),cob=pe.reduce((s,r)=>s+saldo(r),0);
 /* Reservas «B · resumen en una tarjeta» (elegido por el dueño, 28 dic 2026) */
 const pct=rec+cob>0?Math.round(rec/(rec+cob)*100):0;
 $("rK").innerHTML=`<div class="rsr"><div><span>Recaudado</span><b class="pos">${M(rec)}</b></div><div><span>Por cobrar</span><b class="${cob>0?"neg":""}">${M(cob)}</b></div><div><span>Activas</span><b>${A.length}</b></div></div><div class="rbar" title="${pct}%"><i style="width:${priv?0:pct}%"></i></div>`;
 const cnt={activas:A.length,"":R.length};R.forEach(r=>{const e=st(r);cnt[e]=(cnt[e]||0)+1});
 $("rSg").querySelectorAll("button").forEach(b=>{if(!b.dataset.t)b.dataset.t=b.textContent;b.innerHTML=esc(b.dataset.t)+`<span>${cnt[b.dataset.e]||0}</span>`;b.classList.toggle("vc",b.dataset.e==="vencida"&&!!cnt.vencida)});
 $("rSg").querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.e===estado));
 const cats=[...new Set(R.flatMap(r=>r.categorias||[]))].sort(),cur=$("rC").value;
 $("rC").innerHTML='<option value="">Todas</option>'+cats.map(c=>`<option>${esc(c)}</option>`).join("");$("rC").value=cats.includes(cur)?cur:"";
 $("rEye").textContent=priv?"Mostrar montos":"Ocultar montos";etiquetas();$("rEye").setAttribute("aria-pressed",priv);
 const L=filtradas(),V=L.slice(0,lim);
 S_VIS=L;
 $("rL").innerHTML=V.length?(TABLA()?tabla(V):V.map(fila).join("")):`<div class="empty card">${R.length?"Ninguna reserva coincide con los filtros.":"Aún no hay reservas. Toca “Nueva reserva” para crear la primera."}</div>`;
 $("rMas").classList.toggle("hidden",L.length<=lim);$("rMas").textContent=`Ver más (${L.length-lim})`}
function fila(r){
 const s=saldo(r),pct=Math.min(100,Math.round(+r.monto_pagado/+r.precio_total*100)),e=st(r),E=ETQ[e],can=e==="cancelada";
 let vtxt="";if(r.vence&&!can&&e!=="entregada"&&e!=="porentregar"){const d=dias(r);vtxt=d<0?`<span class="bd or">Venció hace ${-d} día${d===-1?"":"s"}</span>`:d===0?`<span class="bd or">Vence hoy</span>`:d<=3?`<span class="bd wa">Vence en ${d} día${d===1?"":"s"}</span>`:`<small>Vence el ${fdate(r.vence)}</small>`}
 return `<div class="rs ${e==="entregada"||e==="porentregar"?"ok":e==="vencida"?"ve":can?"ca":"pe"}" data-id="${r.id}">
  ${r.imagen_url?`<img class="im" src="${esc(r.imagen_url)}" alt="" loading="lazy" data-img>`:`<div class="im ph0">${esc(ini(r.cliente_nombre))}</div>`}
  <div class="rtp"><div class="rnm"><b>${esc(r.cliente_nombre)}</b>${r.preventa?'<span class="pvc">⏳ PREVENTA</span>':""}<small>${esc(r.producto)}</small><small>${esc([r.telefono,fdate(r.fecha)].filter(Boolean).join(" · "))} · #${r.numero}</small>${(r.categorias||[]).length?`<div class="rtg">${r.categorias.map(c=>`<span class="tag">${esc(c)}</span>`).join("")}</div>`:""}</div>
   <div class="rmt"><b>${M(r.precio_total)}</b><span class="bd ${E[1]}">${E[0]}</span>${vtxt?`<div style="margin-top:4px">${vtxt}</div>`:""}</div></div>
  <div class="rpr"><div class="bar2"><i style="width:${pct}%"></i></div><div class="rpl"><span>Pagado <b>${M(r.monto_pagado)}</b> (${pct}%)</span><span>${can?(+r.monto_pagado>0?`A devolver <b>${M(r.monto_pagado)}</b>`:"Sin pagos"):s>0?`Resta <b>${M(s)}</b>`:"Sin saldo"}</span></div></div>
  ${can&&r.cancelada_motivo?`<div class="rnt">Cancelada: ${esc(r.cancelada_motivo)}</div>`:""}${r.notas?`<div class="rnt">${esc(r.notas)}</div>`:""}
  <div class="ac2">${!can&&r.estado==="pendiente"?`<button class="btn" data-a="abono">Abonar</button>`:""}${e==="porentregar"?`<button class="btn" data-a="ent">Marcar entregada</button>`:""}<button class="btn g" data-a="abonos">Abonos</button>${r.telefono&&!can?`<button class="btn g" data-a="wa">WhatsApp</button>`:""}${can?(ADM?`<button class="btn g" data-a="react">Reactivar</button>`:""):`<button class="btn g" data-a="edit">Editar</button>`}<button class="btn g" data-a="dup">Duplicar</button>${!can&&e!=="entregada"?`<button class="btn g" data-a="can">Cancelar</button>`:""}${ADM?`<button class="btn g" data-a="del" style="color:var(--bad)">Eliminar</button>`:""}</div></div>`}
/* Reservas tipo Excel en computadora y tablet (≥800 px), mismo estilo que Historial/Pendientes (pedido del dueño, 28 dic 2026) */
const TABLA=()=>matchMedia("(min-width:800px)").matches;
let anchoT=TABLA();addEventListener("resize",deb(()=>{if(TABLA()!==anchoT){anchoT=TABLA();pintar()}},200));
const CLS={pendiente:"t-wa",vencida:"t-bad",porentregar:"t-bl",entregada:"t-ok",cancelada:"m"};
function tabla(V){
 return `<div class="rtw"><table class="rtb"><thead><tr><th>N.º</th><th>Fecha</th><th>Cliente</th><th>Producto</th><th class="r">Total</th><th class="r">Pagado</th><th class="r">Resta</th><th>Vence</th><th>Estado</th><th class="r">Acciones</th></tr></thead><tbody>${V.map(r=>{
  const s=saldo(r),e=st(r),E=ETQ[e],can=e==="cancelada",pct=Math.min(100,Math.round(+r.monto_pagado/(+r.precio_total||1)*100));
  let vt="—";if(r.vence&&!can&&e!=="entregada"&&e!=="porentregar"){const d=dias(r);vt=d<0?`<span class="t-bad">Venció hace ${-d} día${d===-1?"":"s"}</span>`:d===0?'<span class="t-bad">Vence hoy</span>':d<=3?`<span class="t-wa">Vence en ${d} día${d===1?"":"s"}</span>`:fdate(r.vence)}
  const pri=!can&&r.estado==="pendiente"?'<button class="btn s" data-a="abono">Abonar</button>':e==="porentregar"?'<button class="btn s" data-a="ent">Entregar</button>':"";
  const mas=`<button class="btn g s" data-a="abonos">Abonos</button>${r.telefono&&!can?'<button class="btn g s" data-a="wa">WhatsApp</button>':""}${can?(ADM?'<button class="btn g s" data-a="react">Reactivar</button>':""):'<button class="btn g s" data-a="edit">Editar</button>'}<button class="btn g s" data-a="dup">Duplicar</button>${!can&&e!=="entregada"?'<button class="btn g s" data-a="can">Cancelar</button>':""}${ADM?'<button class="btn g s" data-a="del" style="color:var(--bad)">Eliminar</button>':""}`;
  return `<tr class="rrow${can?" an":""}" data-id="${r.id}"><td class="m">#${r.numero}</td><td class="m">${fdate(r.fecha)}</td><td class="n">${esc(DAY.nom?DAY.nom(r.cliente_nombre):r.cliente_nombre)}${r.telefono?`<small>${esc(r.telefono)}</small>`:""}</td>
  <td><div class="rtp2">${r.imagen_url?`<img src="${esc(r.imagen_url)}" alt="" loading="lazy" data-img>`:""}<span><span class="rtx">${esc(r.producto)}</span>${r.preventa?'<small class="t-wa">⏳ Preventa</small>':(r.categorias||[]).length?`<small>${esc(r.categorias.join(", "))}</small>`:""}</span></div></td>
  <td class="r n">${M(r.precio_total)}</td><td class="r"><span class="t-ok">${M(r.monto_pagado)}</span><small>${pct}%</small></td><td class="r n ${s>0&&!can?"t-bad":"m"}">${can?(+r.monto_pagado>0?"Devolver "+M(r.monto_pagado):"—"):s>0?M(s):"—"}</td>
  <td class="rvn">${vt}</td><td class="${CLS[e]||""}">${E[0]}</td><td class="r"><div class="rac">${pri}<span class="rmw2"><button class="btn g s" data-a="mas" aria-label="Más opciones">⋯</button><span class="rpop2 hidden">${mas}</span></span></div></td></tr>`}).join("")}</tbody></table></div>`}
async function excelRes(){
 const L=S_VIS||[];if(!L.length){toast("No hay reservas para exportar.");return}
 await espera(async()=>{await lib("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js");
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("Reservas");
  ws.columns=[["N.º",8],["Fecha",12],["Cliente",24],["Teléfono",14],["Producto",36],["Categorías",18],["Total",12],["Pagado",12],["Resta",12],["Vence",12],["Estado",14],["Notas",30]].map(c=>({header:c[0],width:c[1]}));
  const h=ws.getRow(1);h.font={bold:true,color:{argb:"FFFFFFFF"}};h.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF6B2D3E"}};h.height=22;h.alignment={vertical:"middle"};
  L.forEach(r=>{const e=st(r);ws.addRow([r.numero,r.fecha,r.cliente_nombre||"",r.telefono||"",r.producto||"",(r.categorias||[]).join(", "),+r.precio_total||0,+r.monto_pagado||0,e==="cancelada"?0:Math.max(0,saldo(r)),r.vence||"",ETQ[e][0],r.notas||""])});
  [7,8,9].forEach(i=>ws.getColumn(i).numFmt='"$"#,##0.00');ws.views=[{state:"frozen",ySplit:1}];
  const A=L.filter(r=>st(r)!=="cancelada"),tr=ws.addRow(["Total","","","","","",r2(A.reduce((x,r)=>x+ +r.precio_total,0)),r2(A.reduce((x,r)=>x+ +r.monto_pagado,0)),r2(A.reduce((x,r)=>x+Math.max(0,saldo(r)),0))]);tr.font={bold:true};
  const buf=await wb.xlsx.writeBuffer(),a=document.createElement("a");a.href=URL.createObjectURL(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  a.download="reservas-"+ymd(new Date())+".xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast("Excel generado")},"Generando Excel…")}
/* ---------- imagen ---------- */
async function comprimir(file,max=1200,q=.8){
 let src,w,h;const bmp=await createImageBitmap(file).catch(()=>null);
 if(bmp){src=bmp;w=bmp.width;h=bmp.height}else{src=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=URL.createObjectURL(file)});w=src.width;h=src.height}
 const s=Math.min(1,max/Math.max(w,h)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
 const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(src,0,0,c.width,c.height);
 return new Promise(r=>c.toBlob(r,"image/jpeg",q))}
async function subirFoto(blob){const path="reservas/"+crypto.randomUUID()+".jpg";
 const url=await DAY.fotosAlm.subir(path,blob);
 return {path,url}}
const quitarFoto=async(p,url)=>{if(p&&!R.some(x=>x.imagen_url&&x.imagen_url===url&&x.imagen_path!==p))try{await DAY.fotosAlm.quitar([p])}catch(e){}};
/* ---------- formulario ---------- */
let clientes=[];
(async()=>{try{clientes=await fetchAll(()=>db.from("clientes").select("nombre,telefono").order("nombre"))}catch(e){}})();
function form(r,dup){
 r=r||{};const nuevo=!r.id;let blob=null,borrar=false,prev=r.imagen_url||"";
 const d=modal(nuevo?(dup?"Duplicar reserva":"Nueva reserva"):"Editar reserva",`<div class="fg">
  <div class="full"><label>Cliente *</label><input name="n" list="rCl" maxlength="100" autocomplete="off" value="${esc(r.cliente_nombre||"")}"><datalist id="rCl">${clientes.map(c=>`<option value="${esc(c.nombre)}">`).join("")}</datalist></div>
  <div><label>Teléfono *</label><input name="t" type="tel" inputmode="tel" maxlength="30" value="${esc(r.telefono||"")}"></div>
  <div><label>Fecha *</label><input name="f" type="date" value="${esc(r.fecha||ymd(new Date()))}"></div>
  <div class="full"><label>Producto *</label><input name="p" maxlength="200" placeholder="Descripción del producto" value="${esc(r.producto||"")}"></div>
  <div class="full"><label>Categorías <small>(separadas por coma)</small></label><input name="c" maxlength="120" placeholder="Ej: Aretes, Regalo" value="${esc((r.categorias||[]).join(", "))}"></div>
  <div class="full"><label>Foto del producto <small>(opcional)</small></label><div class="rup" id="rUp" tabindex="0" role="button"><img id="rPv" class="${prev?"":"hidden"}" src="${esc(prev)}" alt=""><span id="rUt">${prev?"Toca para cambiar la foto":"Toca para subir una foto, o pégala con Ctrl+V"}</span><input type="file" id="rFile" accept="image/*" hidden></div><button type="button" class="btn g s ${prev?"":"hidden"}" id="rQuit" style="margin-top:6px">Quitar foto</button></div>
  <div><label>Precio total *</label><input name="pt" type="number" min="0.01" step="0.01" inputmode="decimal" value="${r.precio_total??""}"></div>
  <div><label>Fecha límite de pago <small>(opcional)</small></label><input name="v" type="date" value="${esc(r.vence||"")}"></div>
  ${nuevo||dup?`<div><label>Abono inicial</label><input name="mp" type="number" min="0" step="0.01" inputmode="decimal" value="0"></div><div><label>Método</label><select name="me"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option></select></div>`:`<div class="full"><label>Pagado hasta ahora</label><input value="${$$(r.monto_pagado)}" readonly><small class="h">Para registrar más pagos usa el botón “Abonar” de la reserva.</small></div>`}
  <div class="full"><label>Notas <small>(opcional)</small></label><input name="o" maxlength="500" value="${esc(r.notas||"")}"></div></div>
  <div class="rcalc"><span>Saldo pendiente</span><b id="rRes">$0.00</b><span class="bd wa" id="rEst">Pendiente</span></div><div class="err2" id="fE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="fOk">Guardar reserva</button>`});
 const g=n=>(d.q(`[name=${n}]`)||{value:""}).value.trim(),num=n=>parseFloat((d.q(`[name=${n}]`)||{value:0}).value)||0,pagado=()=>nuevo||dup?num("mp"):+r.monto_pagado;
 const calc=()=>{const s=r2(num("pt")-pagado());d.q("#rRes").textContent=$$(Math.max(0,s));const ok=num("pt")>0&&s<=0;d.q("#rEst").textContent=ok?"Completada":"Pendiente";d.q("#rEst").className="bd "+(ok?"ok":"wa")};
 d.el.addEventListener("input",calc);calc();
 d.q("[name=n]").addEventListener("change",()=>{const c=clientes.find(x=>norm(x.nombre)===norm(g("n")));if(c&&c.telefono&&!g("t"))d.q("[name=t]").value=c.telefono});
 const poner=async f=>{if(!f||!f.type.startsWith("image/"))return;try{blob=await comprimir(f);borrar=false;const u=URL.createObjectURL(blob);d.q("#rPv").src=u;d.q("#rPv").classList.remove("hidden");d.q("#rUt").textContent="Toca para cambiar la foto";d.q("#rQuit").classList.remove("hidden")}catch(e){d.q("#fE").textContent="No se pudo leer esa imagen."}};
 d.q("#rUp").onclick=()=>d.q("#rFile").click();d.q("#rFile").onchange=e=>poner(e.target.files[0]);
 d.q("#rQuit").onclick=()=>{blob=null;borrar=true;d.q("#rPv").classList.add("hidden");d.q("#rUt").textContent="Toca para subir una foto, o pégala con Ctrl+V";d.q("#rQuit").classList.add("hidden")};
 const pegar=e=>{const it=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith("image/"));if(it){poner(it.getAsFile());e.preventDefault()}};
 document.addEventListener("paste",pegar);const cl=d.el;new MutationObserver(()=>{if(!document.body.contains(cl))document.removeEventListener("paste",pegar)}).observe(document.body,{childList:true});
 setTimeout(()=>d.q("[name=n]").focus(),60);
 d.q("#fOk").onclick=async()=>{const E=t=>{d.q("#fE").textContent=t};
  if(!g("n"))return E("Escribe el nombre del cliente.");if(!g("t"))return E("Escribe el teléfono.");if(!g("f"))return E("Elige la fecha.");if(!g("p"))return E("Escribe el producto.");
  const pt=num("pt"),mp=pagado();if(pt<=0)return E("El precio total debe ser mayor a cero.");if(mp<0)return E("El abono no puede ser negativo.");if(mp>pt)return E("El abono no puede ser mayor al precio total.");
  const row={cliente_nombre:g("n"),telefono:g("t"),fecha:g("f"),producto:g("p"),categorias:g("c").split(",").map(x=>x.trim()).filter(Boolean),precio_total:r2(pt),vence:g("v")||null,notas:g("o")||null};
  const ok=await espera(async()=>{
   let nueva=null;if(blob)nueva=await subirFoto(blob);
   if(nueva){row.imagen_url=nueva.url;row.imagen_path=nueva.path}else if(borrar){row.imagen_url=null;row.imagen_path=null}else if(dup&&r.imagen_url){row.imagen_url=r.imagen_url;row.imagen_path=null}
   let nid=r.id;
   if(nuevo||dup){const {data,error}=await db.from("reservas").insert(row).select("id").single();
    if(error){if(nueva)await quitarFoto(nueva.path);throw new Error(/does not exist|schema cache/.test(error.message)?"Falta aplicar la migración de reservas (011 y 012).":error.message)}
    nid=data.id;if(mp>0){const a=await db.from("reserva_abonos").insert({reserva_id:nid,monto:r2(mp),metodo:g("me")||"Efectivo",nota:"Abono inicial"});if(a.error)throw new Error(a.error.message)}}
   else{const {error}=await db.from("reservas").update(row).eq("id",r.id);
    if(error){if(nueva)await quitarFoto(nueva.path);throw new Error(/reservas_check|check constraint/.test(error.message)?"El precio total no puede ser menor a lo que el cliente ya pagó.":error.message)}}
   if(!nuevo&&!dup&&(nueva||borrar))await quitarFoto(r.imagen_path,r.imagen_url);
   return true},"Guardando…");
  if(ok){d.close();toast("Reserva guardada");await recargar()}}}
/* ---------- acciones ---------- */
function abonar(r){
 const s=saldo(r);
 const d=modal("Registrar abono",`<p style="margin:0 0 8px"><b>${esc(r.cliente_nombre)}</b> · ${esc(r.producto)}<br><small>Total ${$$(r.precio_total)} · Pagado ${$$(r.monto_pagado)} · Resta <b>${$$(s)}</b></small></p>
  <label>Monto del abono</label><input id="aM" type="number" min="0.01" step="0.01" max="${s}" inputmode="decimal" placeholder="0.00"><label>Método de pago</label><select id="aMe"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option></select><div id="aD" style="margin-top:10px"></div><div class="err2" id="fE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn g" id="aT">Liquidar ${$$(s)}</button><button class="btn" id="aOk">Abonar</button>`});
 setTimeout(()=>d.q("#aM").focus(),60);
 const dn=()=>{if(window.DIN)d.q("#aD").innerHTML=DIN.html(d.q("#aMe").value)};if(window.DIN)DIN.cargar().then(dn);d.q("#aMe").addEventListener("change",dn);
 const go=async v=>{const dd=window.DIN?DIN.leer(d.q("#aD")):{};v=r2(v);if(!(v>0))return d.q("#fE").textContent="Escribe un monto mayor a cero.";if(v>s+.001)return d.q("#fE").textContent="El abono no puede ser mayor al saldo ("+$$(s)+").";
  const ok=await espera(async()=>{const {error}=await db.from("reserva_abonos").insert({reserva_id:r.id,monto:v,metodo:d.q("#aMe").value,recibio_id:dd.recibio_id||null,cuenta:dd.cuenta||null});if(error)throw new Error(/check constraint/.test(error.message)?"El abono supera el saldo. Recarga la página.":error.message);return true});
  if(ok){d.close();toast(v>=s-.001?"Reserva pagada completa":"Abono registrado");await recargar()}};
 d.q("#aOk").onclick=()=>go(parseFloat(d.q("#aM").value));d.q("#aT").onclick=()=>go(s);
 d.q("#aM").addEventListener("keydown",e=>{if(e.key==="Enter")go(parseFloat(d.q("#aM").value))})}
function whatsapp(r){
 let t=String(r.telefono||"").replace(/\D/g,"");if(t.length===8)t="503"+t;if(!t)return toast("Esta reserva no tiene teléfono");
 const s=saldo(r),msg=`Hola ${r.cliente_nombre}, te escribimos de DAYMARSV sobre tu reserva de ${r.producto}. Total ${$$(r.precio_total)}, abonado ${$$(r.monto_pagado)}`+(s>0?` y el saldo pendiente es ${$$(s)}`+(r.vence?` (fecha límite: ${fdate(r.vence)}).`:"."):". ¡Ya está completamente pagada! Gracias por tu compra.");
 window.open("https://wa.me/"+t+"?text="+encodeURIComponent(msg),"_blank","noopener")}
async function eliminar(r){
 if(!await confirmar(`Se eliminará la reserva de <b>${esc(r.cliente_nombre)}</b> (${esc(r.producto)}). No se puede deshacer.`,{titulo:"Eliminar reserva",ok:"Eliminar",peligro:true}))return;
 const ok=await espera(async()=>{const {error}=await db.from("reservas").delete().eq("id",r.id);if(error)throw new Error(error.message);await quitarFoto(r.imagen_path,r.imagen_url);return true});
 if(ok){toast("Reserva eliminada");await recargar()}}
async function nombreNegocio(){try{const {data}=await db.from("config_negocio").select("nombre").eq("id",1).maybeSingle();return (data&&data.nombre)||"DAYMAR-SHOP"}catch(e){return "DAYMAR-SHOP"}}
async function comprobante(r,A){
 const neg=await nombreNegocio(),s=saldo(r),e=st(r);
 const filas=A.map((a,i)=>`<tr><td>${i+1}</td><td>${fdate(a.created_at)} ${UI.ftime(a.created_at)}</td><td>${esc(a.metodo)}</td><td>${esc(a.nota||"")}</td><td class="r">${$$(a.monto)}</td></tr>`).join("")||`<tr><td colspan="5">Sin abonos registrados.</td></tr>`;
 const html=`<div class="fx"><style>${UI.DOC_CSS}</style><div class="top"><div><h1>${esc(neg)}</h1><div class="sl">Comprobante de reserva</div></div><div class="no"><b>Reserva #${r.numero}</b><br><small>Emitido el ${fdate(new Date().toISOString())}</small></div></div>
  <h2>Cliente</h2><div><b>${esc(r.cliente_nombre)}</b>${r.telefono?`<br><small>${esc(r.telefono)}</small>`:""}</div>
  <h2>Producto reservado</h2><div>${esc(r.producto)}${(r.categorias||[]).length?`<br><small>${esc(r.categorias.join(", "))}</small>`:""}<br><small>Reservado el ${fdate(r.fecha)}${r.vence?" · Fecha límite de pago: "+fdate(r.vence):""}</small></div>
  <div class="k"><div><b>${$$(r.precio_total)}</b><span>Precio total</span></div><div><b class="ok">${$$(r.monto_pagado)}</b><span>Pagado</span></div><div><b class="${s>0?"bad":"ok"}">${$$(s)}</b><span>Saldo pendiente</span></div></div>
  <h2>Abonos recibidos</h2><table><thead><tr><th>#</th><th>Fecha</th><th>Método</th><th>Nota</th><th class="r">Monto</th></tr></thead><tbody>${filas}<tr class="t"><td colspan="4">Total pagado</td><td class="r">${$$(r.monto_pagado)}</td></tr></tbody></table>
  <p style="margin-top:14px"><b>Estado:</b> ${ETQ[e][0]}${r.cancelada_motivo&&e==="cancelada"?" — "+esc(r.cancelada_motivo):""}</p>
  ${r.notas?`<p><small>Notas: ${esc(r.notas)}</small></p>`:""}<p style="margin-top:24px;text-align:center"><small>Gracias por tu preferencia.</small></p></div>`;
 UI.vistaDoc("Comprobante · reserva #"+r.numero,html,"reserva-"+r.numero)}
async function verAbonos(r){
 let A;try{A=await espera(()=>cargarAbonos(r.id))}catch(e){return}if(!A)return;
 let nombres={};try{const {data}=await db.from("profiles").select("id,nombre");(data||[]).forEach(p=>nombres[p.id]=p.nombre)}catch(e){}
 const rows=A.length?A.map(a=>`<div class="rw" style="align-items:center"><div class="ti"><b>${$$(a.monto)}</b> <span class="bd bl2">${esc(a.metodo)}</span><small>${fdate(a.created_at)} ${UI.ftime(a.created_at)}${nombres[a.usuario_id]?" · "+esc(nombres[a.usuario_id]):""}${a.nota?" · "+esc(a.nota):""}</small></div>${ADM?`<button class="btn g sm" data-q="${a.id}" style="color:var(--bad)">Quitar</button>`:""}</div>`).join(""):`<div class="empty card">Todavía no hay abonos.</div>`;
 const m=modal("Abonos · "+esc(r.cliente_nombre),`<p style="margin:0 0 8px"><small>${esc(r.producto)} · Total ${$$(r.precio_total)} · Pagado ${$$(r.monto_pagado)} · Resta ${$$(saldo(r))}</small></p>${rows}`,{foot:`<button class="btn g" data-x>Cerrar</button><button class="btn" id="aC">Comprobante</button>`});
 m.q("#aC").onclick=()=>comprobante(r,A);
 m.el.addEventListener("click",async e=>{const b=e.target.closest("[data-q]");if(!b)return;
  if(!await confirmar("Se quitará este abono y el saldo de la reserva vuelve a subir.",{titulo:"Quitar abono",ok:"Quitar",peligro:true}))return;
  const ok=await espera(async()=>{const {error}=await db.from("reserva_abonos").delete().eq("id",b.dataset.q);if(error)throw new Error(error.message);return true});
  if(ok){m.close();toast("Abono quitado");await recargar()}})}
async function entregar(r){
 if(!await confirmar(`¿Ya le entregaste <b>${esc(r.producto)}</b> a <b>${esc(r.cliente_nombre)}</b>?`+(r.preventa?"<br><br>Es una preventa: al entregarla se descuentan las unidades del inventario.":""),{titulo:"Marcar entregada",ok:"Sí, entregada"}))return;
 const ok=await espera(async()=>{const {error}=r.preventa?await db.rpc("entregar_preventa",{p_id:r.id}):await db.from("reservas").update({entregada_en:new Date().toISOString()}).eq("id",r.id);if(error)throw new Error(error.message);return true});
 if(ok){toast("Reserva entregada");await recargar()}}
function cancelar(r){
 const d=modal("Cancelar reserva",`<p style="margin:0 0 8px"><b>${esc(r.cliente_nombre)}</b> · ${esc(r.producto)}</p>${+r.monto_pagado>0?`<div class="alert warn" style="margin-bottom:8px"><div><b>El cliente ya pagó ${$$(r.monto_pagado)}</b>Elige qué pasa con ese dinero.</div></div><label>Abono</label><select id="cD"><option value="1">Devolverlo al cliente (se registra como gasto)</option><option value="0">Quedármelo (se mantiene como ingreso)</option></select>`:""}
  <label>Motivo <small>(opcional)</small></label><input id="cM" maxlength="200" placeholder="Ej. El cliente ya no lo quiere"><div class="err2" id="fE" role="alert"></div>`,
  {foot:`<button class="btn g" data-x>Volver</button><button class="btn dg" id="cOk">Cancelar reserva</button>`});
 d.q("#cOk").onclick=async()=>{const ok=await espera(async()=>{const sel=d.q("#cD");const {error}=await db.rpc("cancelar_reserva",{p_id:r.id,p_motivo:d.q("#cM").value.trim()||null,p_devolver:!!sel&&sel.value==="1"});if(error)throw new Error(error.message);return true});
  if(ok){d.close();toast("Reserva cancelada");await recargar()}}}
async function reactivar(r){
 if(!await confirmar("La reserva vuelve a estar activa con sus abonos.",{titulo:"Reactivar reserva",ok:"Reactivar"}))return;
 const ok=await espera(async()=>{const {error}=await db.from("reservas").update({cancelada_en:null,cancelada_motivo:null}).eq("id",r.id);if(error)throw new Error(error.message);return true});
 if(ok){toast("Reserva reactivada");await recargar()}}
async function recargar(){await espera(async()=>{await cargar();pintar();return true},"Actualizando…")}
/* ---------- eventos ---------- */
$("rL").addEventListener("click",e=>{
 const im=e.target.closest("[data-img]");const row=e.target.closest(".rs,.rrow");if(!row)return;const r=R.find(x=>x.id===row.dataset.id);if(!r)return;
 if(im){modal(esc(r.producto),`<img class="rimg" src="${esc(r.imagen_url)}" alt="">`,{big:true});return}
 const a=e.target.closest("[data-a]");
 if(!a){if(row.tagName==="TR"&&!e.target.closest(".rac"))verAbonos(r);return}
 const k=a.dataset.a;
 if(k==="mas"){const pp=a.nextElementSibling,ab=pp.classList.contains("hidden");document.querySelectorAll(".rpop2").forEach(x=>x.classList.add("hidden"));if(ab){window.__rpop=Date.now();pp.classList.remove("hidden");const b=a.getBoundingClientRect();pp.style.top=Math.min(b.bottom+4,innerHeight-pp.offsetHeight-8)+"px";pp.style.left=Math.max(8,b.right-pp.offsetWidth)+"px"}e.stopPropagation();return}
 document.querySelectorAll(".rpop2").forEach(x=>x.classList.add("hidden"));
 if(k==="abono")abonar(r);else if(k==="wa")whatsapp(r);else if(k==="edit")form(r);else if(k==="dup")form({...r,id:null,monto_pagado:0,imagen_path:null},true);else if(k==="del")eliminar(r);else if(k==="abonos")verAbonos(r);else if(k==="ent")entregar(r);else if(k==="can")cancelar(r);else if(k==="react")reactivar(r)});
$("rNew").onclick=()=>form();
function etiquetas(){const c=$("rC"),o=$("rO"),d=$("rD").value,h=$("rH").value,f=x=>x?x.slice(8,10)+"/"+x.slice(5,7):"";
 $("rCt").textContent=c.value?c.value:"Categoría: Todas";$("rOt").textContent=({reciente:"Recientes",fecha:"Por fecha",saldo:"Mayor saldo",nombre:"A–Z"})[o.value]||"Recientes";
 $("rFt").textContent=d||h?(f(d)||"…")+" → "+(f(h)||"…"):"Fechas";$("rFe").classList.toggle("on",!!(d||h))}
$("rFe").onclick=()=>$("rFd").classList.toggle("hidden");
$("rFx").onclick=()=>{$("rD").value="";$("rH").value="";$("rFd").classList.add("hidden");lim=30;pintar()};
$("rMore").onclick=e=>{e.stopPropagation();const p=$("rPop"),o=p.classList.toggle("hidden");$("rMore").setAttribute("aria-expanded",!o)};
document.addEventListener("click",e=>{if(!e.target.closest(".rmw"))$("rPop").classList.add("hidden");if(!e.target.closest(".rmw2"))document.querySelectorAll(".rpop2").forEach(x=>x.classList.add("hidden"))});
addEventListener("scroll",()=>{if(Date.now()-(window.__rpop||0)>400)document.querySelectorAll(".rpop2").forEach(x=>x.classList.add("hidden"))},true);
$("rXls").onclick=()=>{$("rPop").classList.add("hidden");excelRes()};
$("rEye").onclick=()=>{priv=!priv;LS("dms_res_priv",priv?"1":"0");pintar()};
$("rSg").onclick=e=>{const b=e.target.closest("button");if(!b)return;estado=b.dataset.e;lim=30;pintar()};
["rC","rD","rH","rO"].forEach(i=>$(i).addEventListener("change",()=>{lim=30;pintar()}));
$("rQ").addEventListener("input",deb(()=>{lim=30;pintar()},200));
$("rMas").onclick=()=>{lim+=30;pintar()};
try{await espera(async()=>{await cargar();pintar();return true},"Cargando…")}catch(e){$("rL").innerHTML=`<div class="empty card">${esc(e.message)}</div>`}
})();
