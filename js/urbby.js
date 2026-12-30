/* DAYMARSV · Urbby (marketplace) · opción «C · pestaña Urbby en Punto de venta», elegida por el dueño el 28 dic 2026.
   Habla con el Worker «daymar-urbby» (Cloudflare), que guarda las claves de Urbby como secretos.
   Uso (desde almacen.js): const UR=URBBY({modal,espera,rpc,toast,esc,$$,db,nom,fdate,ftime,confirmar,prods}); UR.pintar(el); UR.tog(producto) */
(function(){
"use strict";
const W="https://daymar-urbby.daymarsv.workers.dev";
const EST={nuevo:["Nuevo","nw"],preparando:["Preparando","pr"],listo_recoleccion:["Listo para recoger","ls"],recogido:["Recogido","ok"],cancelado:["Cancelado","bad"]};
const ENV={pending:"Envío pedido",created:"Guía lista",picked_up:"Recolectado",in_warehouse:"En bodega",out_for_delivery:"En ruta",delivery_failed:"No se pudo entregar",delivered:"Entregado",returned:"Devuelto",cancelled:"Envío cancelado"};
const PEST={nuevo:"Nuevo",preparando:"Preparando",listo_recoleccion:"Listo",recogido:"Recogido",cancelado:"Cancelado"};
window.URBBY=function(H){
 const {modal,espera,rpc,toast,esc,$$,db}=H,nom=H.nom||(x=>x||""),fdate=H.fdate||(x=>x),ftime=H.ftime||(()=>"");
 const S={vista:"ped",filtro:"abiertos",cfg:null,peds:[],prods:[],cats:null,est:null,map:new Map(),el:null};
 async function api(ruta,metodo,cuerpo,crudo){
  const {data}=await db.auth.getSession(),t=data&&data.session&&data.session.access_token;
  let r;try{r=await fetch(W+ruta,{method:metodo||"GET",headers:{Authorization:"Bearer "+(t||""),"Content-Type":"application/json"},body:cuerpo?JSON.stringify(cuerpo):undefined})}
  catch(e){throw new Error("No se pudo conectar con Urbby. Revisa tu internet e intenta de nuevo.")}
  if(crudo&&r.ok)return r;
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("Error "+r.status));return d}
 const logo='<span class="ubl" aria-hidden="true">Ü</span>';

 /* ---------- productos publicados (lo usa el botón «Urbby» de cada tarjeta) ---------- */
 async function cargarMapa(){try{const {data,error}=await db.from("urbby_productos").select("ext,producto_id,publicar,estado,error,pendiente,urbby_id,enviado_en");if(error)throw error;S.prods=data||[];S.map=new Map(S.prods.filter(x=>x.producto_id).map(x=>[x.producto_id,x]))}catch(e){S.prods=[];S.map=new Map()}return S.map}
 const de=id=>S.map.get(id);
 const enUrbby=id=>{const u=de(id);return !!(u&&u.publicar)};
 async function tog(p,on){const id=p.real||p.id,nv=on===undefined?!enUrbby(id):on;
  await espera(async()=>{await rpc("urbby_publicar",{p_ids:[id],p_on:nv})});
  const u=de(id)||{ext:id,producto_id:id};u.publicar=nv;u.pendiente=true;u.estado=u.estado||"pendiente";S.map.set(id,u);if(!S.prods.includes(u))S.prods.push(u);
  const act=S.cfg?S.cfg.activo:true;
  toast(nv?(act?"Se publicará en Urbby en un minuto":"Marcado para Urbby · se enviará cuando actives Urbby en Ajustes"):"Se quitará de Urbby en un minuto");
  return nv}

 /* ---------- datos ---------- */
 async function cargar(){
  const [c,p]=await Promise.all([db.from("urbby_config").select("activo,categoria_def,categorias,ajuste_pct,info").eq("id",1).maybeSingle(),db.from("urbby_pedidos").select("*").order("creado",{ascending:false}).limit(300)]);
  if(c.error&&/urbby_config/.test(c.error.message||""))throw new Error("Falta aplicar la migración 120 (se aplica sola desde GitHub en unos minutos).");
  S.cfg=c.data||{activo:false,categorias:{},ajuste_pct:0,info:{}};S.peds=p.data||[];await cargarMapa()}
 const abiertos=x=>["nuevo","preparando","listo_recoleccion"].includes(x.estado);

 /* ---------- pantalla ---------- */
 async function pintar(el){S.el=el||S.el;if(!S.el)return;
  S.el.innerHTML='<div class="ubload"><span class="spin"></span></div>';
  try{await cargar()}catch(e){S.el.innerHTML=`<div class="empty">${esc(e.message)}</div>`;return}
  dibujar();badge()}
 function badge(){const n=S.peds.filter(x=>abiertos(x)&&!x.prueba).length;if(H.navBadge)H.navBadge("urb",n)}
 function dibujar(){const el=S.el;if(!el)return;
  const pub=S.prods.filter(x=>x.publicar&&x.producto_id).length,porPrep=S.peds.filter(abiertos).length;
  const m0=new Date();m0.setDate(1);m0.setHours(0,0,0,0);
  const mes=S.peds.filter(x=>!x.prueba&&x.estado!=="cancelado"&&new Date(x.creado)>=m0).reduce((a,x)=>a+(+x.total||0),0);
  const inf=S.cfg.info||{};
  const aviso=!S.cfg.activo?`<button class="ubav" data-v="cfg" type="button">${logo}<span><b>Urbby está apagado</b><small>Toca aquí para conectarlo y elegir la categoría</small></span><i>›</i></button>`
   :(inf.error?`<button class="ubav bad" data-v="cfg" type="button">⚠️<span><b>Urbby no aceptó el último envío</b><small>${esc(inf.error)}</small></span><i>›</i></button>`:"");
  el.innerHTML=`${aviso}
   <div class="k3 ubk"><div><span>Por preparar</span><b>${porPrep}</b></div><div><span>Este mes</span><b>${$$(mes)}</b></div><div><span>En Urbby</span><b>${pub}</b></div></div>
   <div class="ubseg" role="tablist">${[["ped","Pedidos"+(porPrep?" · "+porPrep:"")],["pro","Productos"],["cfg","Ajustes"]].map(t=>`<button type="button" role="tab" data-v="${t[0]}" class="${S.vista===t[0]?"on":""}">${t[1]}</button>`).join("")}</div>
   <div id="ubBody"></div>`;
  ({ped:vPedidos,pro:vProductos,cfg:vAjustes})[S.vista]()}

 /* ---------- Pedidos ---------- */
 function vPedidos(){const b=S.el.querySelector("#ubBody");
  const F=[["abiertos","Por atender",S.peds.filter(abiertos).length],["todos","Todos",S.peds.length],["cancelado","Cancelados",S.peds.filter(x=>x.estado==="cancelado").length]];
  const L=S.peds.filter(x=>S.filtro==="todos"?true:S.filtro==="abiertos"?abiertos(x):x.estado===S.filtro);
  b.innerHTML=`<div class="ubf">${F.map(f=>`<button type="button" data-f="${f[0]}" class="${S.filtro===f[0]?"on":""}">${f[1]} <span>${f[2]}</span></button>`).join("")}<span class="grow"></span><button class="btn g sm" type="button" data-sync title="Traer pedidos y mandar cambios ahora">↻<span class="ubsl"> Actualizar</span></button></div>
   ${L.length?`<div class="ubl2">${L.map(tarjeta).join("")}</div>`:`<div class="empty">${S.filtro==="abiertos"?"No hay pedidos de Urbby por atender.":"Todavía no hay pedidos de Urbby."}</div>`}`}
 const fotoIt=it=>{const u=(it.imageUrls||[])[0];return u?`<img src="${esc(u)}" alt="" loading="lazy">`:`<span>${esc((it.title||"?")[0])}</span>`};
 function tarjeta(x){const e=EST[x.estado]||[esc(x.estado),"nw"],its=x.items||[];
  const tit=its.map(i=>`${+i.quantity||0}× ${esc(i.title||"")}${i.variantLabel?" · "+esc(i.variantLabel):""}`).join(" · ");
  const env=x.envio_estado&&ENV[x.envio_estado]?`<span class="ubb mu">🚚 ${ENV[x.envio_estado]}</span>`:"";
  let acc="";
  if(x.estado==="nuevo")acc=`<button class="btn g sm" data-c="cancelado" data-id="${esc(x.id)}">Cancelar</button><button class="btn sm" data-c="preparando" data-id="${esc(x.id)}">Preparar</button>`;
  else if(x.estado==="preparando")acc=`<button class="btn g sm" data-g="${esc(x.id)}">Guía</button><button class="btn sm" data-c="listo_recoleccion" data-id="${esc(x.id)}">Listo para recoger</button>`;
  else if(x.estado==="listo_recoleccion")acc=x.envio_estado?`<span class="ubesp">🚚 Espera al repartidor de Urbby</span>${x.prueba?`<button class="btn g sm" data-sim="${esc(x.id)}" title="Solo en prueba: simula que el repartidor pasó">🧪 Simular recolección</button>`:""}<button class="btn sm" data-g="${esc(x.id)}">Guía</button>`:`<button class="btn g sm" data-g="${esc(x.id)}">Guía</button><button class="btn sm" data-c="recogido" data-id="${esc(x.id)}">Ya lo recogieron</button>`;
  else if(x.estado==="recogido")acc=`<button class="btn g sm" data-g="${esc(x.id)}">Guía</button>`;
  return `<div class="card ubp" data-p="${esc(x.id)}">
   <div class="ubr"><div class="ubim">${its[0]?fotoIt(its[0]):""}${its.length>1?`<em>+${its.length-1}</em>`:""}</div>
    <div class="ubt"><b>Pedido ${esc(x.numero||"")} · ${esc(nom(x.cliente||"Cliente"))}</b><small>${tit||"—"}</small><small>${fdate(x.creado)} ${ftime(x.creado)}${x.departamento?" · "+esc(x.departamento):""}</small></div>
    <b class="ubm">${$$(x.total)}</b></div>
   <div class="ubbs">${x.prueba?'<span class="ubb tst">PRUEBA</span>':""}<span class="ubb ${e[1]}">${e[0]}</span><span class="ubb mu">${x.pago==="card"?"Tarjeta":"Contra entrega"}</span>${env}${x.guia?`<span class="ubb mu">Guía ${esc(x.guia)}</span>`:""}</div>
   ${x.alerta?`<div class="ubal">⚠️ ${esc(x.alerta)}</div>`:""}
   ${acc?`<div class="ubac">${acc}</div>`:""}</div>`}
 async function cambiar(id,st){const x=S.peds.find(p=>p.id===id);
  if(st==="cancelado"&&!(await H.confirmar("¿Cancelar el pedido "+esc(x&&x.numero||"")+" en Urbby? Urbby le avisa al cliente y el stock regresa a tu inventario.",{titulo:"Cancelar pedido",ok:"Sí, cancelar",peligro:true})))return;
  if(st==="recogido"&&!(await H.confirmar("¿El repartidor ya se llevó el paquete?",{titulo:"Pedido recogido",ok:"Sí"})))return;
  const ok=await espera(async()=>{await api("/pedido/"+id+"/estado","POST",{status:st});return true},"Avisando a Urbby…").catch(e=>{toast(e.message);return false});
  if(!ok)return;toast(st==="preparando"?"Listo: el pedido está en preparación. En unos minutos sale la guía.":"Pedido actualizado: "+(PEST[st]||st));
  await pintar()}

 /* Guía de Urbby: datos para pegar en el paquete + PDF del transportista */
 async function guia(id){const x=S.peds.find(p=>p.id===id)||{};
  let g;try{g=await espera(()=>api("/pedido/"+id+"/guia"),"Pidiendo la guía…")}catch(e){toast(/SHIPMENT_NOT_READY|todavía no aceptó/i.test(e.message)?"El transportista todavía no acepta el envío. Intenta en unos minutos.":e.message);return}
  const r=g.recipient||{},cods=(g.packageCodes&&g.packageCodes.length?g.packageCodes:[g.qr||g.number]).filter(Boolean);
  const hoja=(c,i)=>`<div class="ubg">
    <div class="ubgh"><b>Ürbby</b><span>${g.payment==="cod"?"COBRAR AL ENTREGAR":"PAGADO"}</span></div>
    ${g.fragile?'<div class="ubgw">FRÁGIL</div>':""}${g.requiresIdCheck?'<div class="ubgw">VERIFICAR IDENTIFICACIÓN</div>':""}
    <div class="ubgq" data-qr="${esc(c)}"></div>
    <div class="ubgn">${esc(g.number||"")}${cods.length>1?` · Bulto ${i+1} de ${cods.length}`:""}</div>
    <dl><dt>Para</dt><dd><b>${esc(r.name||"")}</b><br>${esc(r.address||"")}<br>${esc([r.city,r.department].filter(Boolean).join(", "))}</dd>
    <dt>Lleva</dt><dd>${esc(g.contents||"")}</dd>${g.observations?`<dt>Nota</dt><dd>${esc(g.observations)}</dd>`:""}<dt>Envía</dt><dd>${esc(g.storeName||"DAYMARSV")}</dd></dl></div>`;
  const m=modal("Guía · Pedido "+esc(x.numero||""),`<div id="ubGs">${cods.map(hoja).join("")}</div>`,{foot:`<button class="btn g" id="ubPdf">PDF transportista</button><button class="btn" id="ubImp">Imprimir</button>`});
  qrs(m.el);
  m.q("#ubImp").onclick=()=>{const w=window.open("","_blank");if(!w){toast("Permite las ventanas emergentes para imprimir");return}
   w.document.write(`<!doctype html><meta charset="utf-8"><title>Guía Urbby</title><style>body{font-family:Arial,sans-serif;margin:0}.ubg{width:4in;min-height:5.6in;padding:.2in;box-sizing:border-box;page-break-after:always;border:1px dashed #999}.ubgh{display:flex;justify-content:space-between;font-size:18px;border-bottom:2px solid #000;padding-bottom:6px}.ubgh span{font-weight:700;font-size:13px}.ubgw{background:#000;color:#fff;text-align:center;font-weight:700;margin:6px 0;padding:3px}.ubgq{text-align:center;margin:10px 0}.ubgq svg{width:1.8in;height:1.8in}.ubgn{text-align:center;font-weight:700;font-size:16px;margin-bottom:8px}dl{margin:0;font-size:13px}dt{font-weight:700;margin-top:6px;font-size:11px;text-transform:uppercase}dd{margin:0}@page{size:4in 6in;margin:0}</style>${m.q("#ubGs").innerHTML}<script>onload=()=>{print()}<\/script>`);w.document.close()};
  m.q("#ubPdf").onclick=async()=>{try{const r=await espera(()=>api("/pedido/"+id+"/etiqueta","GET",null,true),"Descargando PDF…");const bl=await r.blob();const u=URL.createObjectURL(bl);window.open(u,"_blank")||toast("Permite las ventanas emergentes");setTimeout(()=>URL.revokeObjectURL(u),60000)}catch(e){toast(/LABEL_PENDING|todavía/i.test(e.message)?"El PDF del transportista aún no está listo: imprime la guía de Urbby.":e.message)}}}
 /* Código QR (librería pequeña, se carga solo al ver una guía) */
 function qrs(root){const L=[...root.querySelectorAll("[data-qr]")];if(!L.length)return;
  const go=()=>L.forEach(e=>{try{const q=window.qrcode(0,"M");q.addData(e.dataset.qr);q.make();e.innerHTML=q.createSvgTag({cellSize:4,margin:2,scalable:true})}catch(x){e.textContent=e.dataset.qr}});
  if(window.qrcode)return go();const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js";s.onload=go;s.onerror=()=>L.forEach(e=>e.textContent=e.dataset.qr);document.head.appendChild(s)}

 /* ---------- Productos ---------- */
 const ESTP={ok:["En Urbby","ok"],pendiente:["Enviando…","pr"],error:["Error","bad"],archivado:["Quitado","mu"],borrador:["Borrador (sin foto)","nw"]};
 function vProductos(){const b=S.el.querySelector("#ubBody"),P=H.prods()||[],byId=new Map(P.map(p=>[p.id,p]));
  const L=S.prods.filter(x=>x.producto_id&&(x.publicar||x.estado!=="archivado")).map(x=>Object.assign({},x,{p:byId.get(x.producto_id)})).filter(x=>x.p)
   .sort((a,b)=>(a.estado==="error"?0:1)-(b.estado==="error"?0:1)||String(a.p.nombre).localeCompare(b.p.nombre));
  const nErr=L.filter(x=>x.estado==="error").length,prueba=S.est&&S.est.modo==="prueba";
  b.innerHTML=`<div class="ubf"><b class="ubcnt">${L.filter(x=>x.publicar).length} en Urbby${nErr?` · <span class="bad">${nErr} con error</span>`:""}</b><span class="grow"></span>${nErr?'<button class="btn g sm" type="button" data-retry>Reintentar</button>':""}<button class="btn sm" type="button" data-add>+ Agregar</button></div>
   ${L.length?`<div class="ubpl">${L.map(x=>{const st=x.publicar?(x.pendiente?ESTP.pendiente:(ESTP[x.estado]||ESTP.pendiente)):["Quitando…","mu"];
    return `<div class="ubpr"><div class="ubim">${x.p.foto_url?`<img src="${esc(x.p.foto_url)}" alt="" loading="lazy">`:`<span>${esc((x.p.nombre||"?")[0])}</span>`}</div>
     <div class="ubt"><b>${esc(x.p.nombre)}</b><small>${$$(x.p.fin)} · Stock ${x.p.stock}${x.p.vars&&x.p.vars.length?" · "+x.p.vars.length+" colores":""}</small>${x.estado==="error"&&x.error?`<small class="bad">${esc(x.error)}</small>`:""}</div>
     <span class="ubb ${st[1]}">${st[0]}</span>
     <div class="ubpa">${prueba&&x.publicar&&x.estado==="ok"?`<button class="btn g sm" data-tst="${x.producto_id}" title="Hacer una compra de prueba en Urbby">🧪</button>`:""}${x.publicar?`<button class="btn g sm" data-off="${x.producto_id}">Quitar</button>`:`<button class="btn g sm" data-on="${x.producto_id}">Volver a poner</button>`}</div></div>`}).join("")}</div>`
   :`<div class="empty">Todavía no hay productos en Urbby.<br>Toca «+ Agregar» o el botón «Urbby» de cada producto en Inventario.</div>`}`}
 function agregar(){const P=(H.prods()||[]).filter(p=>!enUrbby(p.id)).sort((a,b)=>String(a.nombre).localeCompare(b.nombre));
  const sel=new Set();
  const fila=p=>`<label class="ubpk"><input type="checkbox" value="${p.id}"><span class="ubim">${p.foto_url?`<img src="${esc(p.foto_url)}" alt="" loading="lazy">`:`<span>${esc((p.nombre||"?")[0])}</span>`}</span><span class="ubt"><b>${esc(p.nombre)}</b><small>${$$(p.fin)} · Stock ${p.stock}${p.cat?" · "+esc(p.cat):""}</small></span></label>`;
  const m=modal("Agregar a Urbby",`<input type="search" id="ubQ" placeholder="Buscar producto" autocomplete="off"><div class="ubf" style="margin:8px 0"><button class="btn g sm" type="button" id="ubSt">Marcar los que tienen stock</button><span class="grow"></span><b id="ubN">0 elegidos</b></div><div id="ubPk" class="ubpks"></div>`,{big:true,foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="ubOk" disabled>Agregar</button>`});
  const draw=()=>{const q=m.q("#ubQ").value.trim().toLowerCase();m.q("#ubPk").innerHTML=P.filter(p=>!q||(p.nombre+" "+(p.codigo||"")+" "+(p.cat||"")).toLowerCase().includes(q)).slice(0,300).map(fila).join("")||'<div class="empty">Sin resultados</div>';
   m.q("#ubPk").querySelectorAll("input").forEach(i=>i.checked=sel.has(i.value))};
  const cnt=()=>{m.q("#ubN").textContent=sel.size+(sel.size===1?" elegido":" elegidos");m.q("#ubOk").disabled=!sel.size};
  m.q("#ubQ").oninput=draw;draw();
  m.q("#ubPk").addEventListener("change",e=>{const i=e.target;if(i.type!=="checkbox")return;i.checked?sel.add(i.value):sel.delete(i.value);cnt()});
  m.q("#ubSt").onclick=()=>{P.filter(p=>p.stock>0).forEach(p=>sel.add(p.id));draw();cnt()};
  m.q("#ubOk").onclick=async()=>{const ids=[...sel];const ok=await espera(async()=>{await rpc("urbby_publicar",{p_ids:ids,p_on:true});return true}).catch(e=>{toast(e.message);return false});
   if(!ok)return;m.close();toast(ids.length+(ids.length===1?" producto se enviará":" productos se enviarán")+" a Urbby en un minuto");await pintar()}}
 async function probar(pid){const p=(H.prods()||[]).find(x=>x.id===pid);
  const vs=p&&p.vars&&p.vars.filter(v=>v.vid);
  let sku=null;
  if(vs&&vs.length){const m=modal("Compra de prueba",`<p>¿Qué color?</p><div class="ubf" style="flex-wrap:wrap">${vs.map(v=>`<button class="btn g sm" data-sk="${v.vid}">${esc(v.vnom)}</button>`).join("")}</div>`);
   sku=await new Promise(ok=>{m.el.addEventListener("click",e=>{const b=e.target.closest("[data-sk]");if(b){m.close();ok(b.dataset.sk)}});m.el.addEventListener("close",()=>ok(null))});if(!sku)return}
  const r=await espera(()=>api("/prueba","POST",sku?{sku,quantity:1}:{externalId:pid,quantity:1}),"Creando compra de prueba…").catch(e=>{toast(e.message);return null});
  if(!r)return;toast("Compra de prueba creada: "+(r.numero||"")+". No baja tu stock.");S.vista="ped";S.filtro="abiertos";await pintar()}

 /* ---------- Ajustes ---------- */
 async function vAjustes(){const b=S.el.querySelector("#ubBody"),c=S.cfg,inf=c.info||{};
  b.innerHTML=`<div class="card ubcfg"><h3>Conexión</h3><div id="ubEst" class="ubest"><span class="spin"></span> Revisando…</div></div>
   <div class="card ubcfg"><h3>Productos y stock</h3>
    <label class="ubsw"><input type="checkbox" id="ubAct" ${c.activo?"checked":""}><span></span><b>Enviar productos y stock a Urbby</b></label>
    <small class="mute">${inf.sync_en?"Último envío: "+fdate(inf.sync_en)+" "+ftime(inf.sync_en):"Aún no se ha enviado nada."} Se revisa cada minuto.</small>
    <label class="ubfl">Categoría de Urbby para tus productos<select id="ubCat" data-nosb><option value="">Cargando…</option></select></label>
    <details class="ubdet"><summary>Otra categoría para alguna de tus categorías</summary><div id="ubCats" class="ubcats"></div></details>
    <label class="ubfl">Ajuste de precio en Urbby<span class="ubpct"><input id="ubPct" type="number" step="1" min="-50" max="200" value="${+c.ajuste_pct||0}"><i>%</i></span><small class="mute">0 = mismo precio que en tu sistema. Ej.: 10 = 10% más caro en Urbby (para cubrir su comisión).</small></label>
    <div class="ubac"><button class="btn" id="ubSave" type="button">Guardar</button></div></div>
   <div class="card ubcfg"><h3>Cómo conectar (lo haces tú, una sola vez)</h3><ol class="ubsteps">
    <li>En Urbby → Integraciones → Nueva credencial: elige Sandbox (prueba) y marca los 5 permisos. Te muestra el Client ID y el secreto: no los cierres todavía.</li>
    <li>En Cloudflare → Workers &amp; Pages → daymar-urbby → Settings → Variables and Secrets → Add, tipo Secret: URBBY_CLIENT_ID = el Client ID y URBBY_SECRET = el secreto.</li>
    <li>En Urbby → Nuevo webhook: elige esa credencial, marca todos los eventos y pega esta dirección:<div class="ubcp"><code id="ubWh">${W}/webhook</code><button class="btn g sm" type="button" id="ubCp">Copiar</button></div></li>
    <li>Urbby te muestra el secreto del webhook: guárdalo en Cloudflare como Secret con el nombre URBBY_WEBHOOK_SECRET.</li>
    <li>Aquí: activa «Enviar productos y stock», elige la categoría y agrega 1 o 2 productos para probar.</li></ol>
    <p class="mute">Nunca mandes estas claves por chat. Para pasar a real, crea otra credencial de Producción y su webhook, y cambia los 3 secretos en Cloudflare.</p></div>`;
  b.querySelector("#ubCp").onclick=()=>{navigator.clipboard.writeText(W+"/webhook").then(()=>toast("Dirección copiada"),()=>toast("No se pudo copiar"))};
  estado().then(r=>{S.est=r;const e=b.querySelector("#ubEst");if(!e)return;
   const ok=(v,t)=>`<div class="${v?"ok":"bad"}">${v?"✓":"✗"} ${t}</div>`;
   e.innerHTML=r.error&&r.credencial===undefined?`<div class="bad">✗ ${esc(r.error)}</div>`:
    ok(r.credencial,"Credencial de Urbby"+(r.modo==="prueba"?' <span class="ubb tst">PRUEBA</span>':r.modo==="real"?' <span class="ubb ok">REAL</span>':""))+
    ok(r.webhook,"Secreto del webhook (avisos de pedidos)")+
    (r.credencial?ok(r.conexion,r.conexion?"Urbby responde"+(r.productos!=null?" · "+r.productos+" productos en tu tienda de Urbby":""):"Urbby no responde: "+esc(r.error||"")):"")});
  const cats=await categorias(),opt=v=>`<option value="">— Elige —</option>`+arbol(cats).map(x=>`<option value="${esc(x.id)}" ${x.id===v?"selected":""}>${esc(x.t)}</option>`).join("");
  const sc=b.querySelector("#ubCat");if(!sc)return;sc.innerHTML=cats.length?opt(c.categoria_def||""):'<option value="">No se pudieron cargar</option>';
  let mis=[];try{const {data}=await db.from("categorias").select("id,nombre").order("nombre");mis=data||[]}catch(e){}
  b.querySelector("#ubCats").innerHTML=mis.map(k=>`<label class="ubfl sm">${esc(k.nombre)}<select data-cat="${k.id}" data-nosb><option value="">Igual que arriba</option>${arbol(cats).map(x=>`<option value="${esc(x.id)}" ${(c.categorias||{})[k.id]===x.id?"selected":""}>${esc(x.t)}</option>`).join("")}</select></label>`).join("")||'<small class="mute">No tienes categorías.</small>';
  b.querySelector("#ubSave").onclick=async()=>{const map={};b.querySelectorAll("[data-cat]").forEach(s=>{if(s.value)map[s.dataset.cat]=s.value});
   const act=b.querySelector("#ubAct").checked,cd=sc.value;
   if(act&&!cd){toast("Elige la categoría de Urbby");sc.focus();return}
   const pct=Math.max(-50,Math.min(200,+b.querySelector("#ubPct").value||0));
   const ok=await espera(async()=>{await rpc("urbby_guardar",{p:{activo:act,categoria_def:cd,categorias:map,ajuste_pct:pct}});return true}).catch(e=>{toast(e.message);return false});
   if(ok){toast(act?"Guardado. Los productos se envían a Urbby cada minuto.":"Guardado. Urbby queda apagado.");await pintar()}}}
 async function estado(){try{return await api("/estado")}catch(e){return {error:e.message}}}
 async function categorias(){if(S.cats)return S.cats;try{const d=await api("/categorias");S.cats=d.data||[]}catch(e){S.cats=null;return []}return S.cats}
 function arbol(L){const by={},out=[];L.forEach(c=>(by[c.parentId||""]=by[c.parentId||""]||[]).push(c));
  const ir=(pid,pre)=>(by[pid]||[]).sort((a,b)=>String(a.name).localeCompare(b.name)).forEach(c=>{out.push({id:c.id,t:pre+c.name});ir(c.id,pre+c.name+" › ")});
  ir("","");return out}

 /* ---------- eventos ---------- */
 function enlazar(el){el.addEventListener("click",async e=>{const t=e.target;let b;
  if((b=t.closest("[data-v]"))){S.vista=b.dataset.v;dibujar();return}
  if((b=t.closest("[data-f]"))){S.filtro=b.dataset.f;vPedidos();return}
  if((b=t.closest("[data-c]"))){cambiar(b.dataset.id,b.dataset.c);return}
  if((b=t.closest("[data-g]"))){guia(b.dataset.g);return}
  if((b=t.closest("[data-sim]"))){const id=b.dataset.sim;espera(()=>api("/pedido/"+id+"/simular","POST",{}),"Simulando la recolección…").then(()=>{toast("Listo: Urbby marcó el pedido como recogido (prueba).");pintar()}).catch(e=>toast(e.message));return}
  if(t.closest("[data-sync]")){const r=await espera(()=>api("/sincronizar","POST"),"Actualizando con Urbby…").catch(x=>{toast(x.message);return null});if(r){toast((r.pedidos?r.pedidos+" pedidos nuevos · ":"")+(r.enviados?r.enviados+" productos enviados":"Todo al día"));await pintar()}return}
  if(t.closest("[data-add]")){agregar();return}
  if(t.closest("[data-retry]")){await espera(()=>rpc("urbby_reintentar",{})).catch(x=>toast(x.message));toast("Se volverán a enviar en un minuto");await pintar();return}
  if((b=t.closest("[data-off]"))){if(await H.confirmar("¿Quitar este producto de Urbby? Se archiva allá; aquí no cambia nada.",{titulo:"Quitar de Urbby",ok:"Quitar"})){await tog({id:b.dataset.off},false).catch(x=>toast(x.message));vProductos()}return}
  if((b=t.closest("[data-on]"))){await tog({id:b.dataset.on},true).catch(x=>toast(x.message));vProductos();return}
  if((b=t.closest("[data-tst]"))){probar(b.dataset.tst);return}})}
 let enl=false;
 return {pintar:async el=>{if(el&&!enl){enlazar(el);enl=true}if(!S.est)estado().then(r=>{S.est=r}).catch(()=>{});await pintar(el)},cargarMapa,enUrbby,de,tog,badge:async()=>{try{const {count}=await db.from("urbby_pedidos").select("id",{count:"exact",head:true}).in("estado",["nuevo","preparando","listo_recoleccion"]).eq("prueba",false);if(H.navBadge)H.navBadge("urb",count||0)}catch(e){}}};
};
})();
