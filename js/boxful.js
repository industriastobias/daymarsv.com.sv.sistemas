/* DAYMARSV · Guías de envío con Boxful (diseño «B · paso a paso», elegido por el dueño el 27 dic 2026).
   Habla con el Worker «daymar-envios» de Cloudflare, que guarda la contraseña de Boxful como secreto.
   Uso (desde almacen.js): const BX=BOXFUL({modal,espera,rpc,toast,esc,$$,db,nom,fdate,ftime}); BX.crear(venta,{cli,correoNegocio,onSaved}); BX.ver(envio,{tel}) */
(function(){
"use strict";
const W="https://daymar-envios.daymarsv.workers.dev";
let MINCOD=20;
const TAM=[["p","Pequeño","bolsita · 0.5 kg",{length:20,width:15,height:8,weight:0.5}],["m","Mediano","caja · 1.5 kg",{length:30,width:20,height:12,weight:1.5}],["g","Grande","caja · 4 kg",{length:40,width:30,height:20,weight:4}]];
const ESTADO={"-1":"Creado en sistema",1:"Registrado",2:"Recolectado",3:"En ruta a destino",4:"Entregado",5:"Guía cancelada",6:"Problemas en gestión",7:"Finalizada con problemas",8:"No entregado",9:"Devuelto en bodega",10:"No recolectado",11:"Ubicado en locker"};
const ENTREGA={"next-day":1,"same-day":0};
window.BOXFUL=function(H){
 const {modal,espera,rpc,toast,esc,$$,db}=H,nom=H.nom||(x=>x||""),fdate=H.fdate||(x=>x);
 async function api(ruta,metodo,cuerpo){
  const {data}=await db.auth.getSession(),t=data&&data.session&&data.session.access_token;
  let r;try{r=await fetch(W+ruta,{method:metodo||"GET",headers:{Authorization:"Bearer "+(t||""),"Content-Type":"application/json"},body:cuerpo?JSON.stringify(cuerpo):undefined})}
  catch(e){throw new Error("No se pudo conectar con el servicio de envíos. Revisa tu internet o que el Worker «daymar-envios» esté instalado en Cloudflare.")}
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("Error "+r.status));return d}
 const tel8=x=>{let d=String(x||"").replace(/\D/g,"");if(d.length===11&&d.startsWith("503"))d=d.slice(3);return d};
 const wa=(tel,txt)=>{const d=tel8(tel);return "https://wa.me/"+(d.length===8?"503"+d:d)+"?text="+encodeURIComponent(txt)};
 const msg=(nombre,e)=>`Hola${nombre?" "+nom(nombre).split(" ")[0]:""}, tu pedido de DAYMARSV ya tiene guía de envío${e.courier?" con "+e.courier:""}. Número de guía: ${e.guia}.${LINK?" Sigue tu pedido aquí: "+LINK:""}`;
 /* el cliente sigue su pedido con el enlace de nuestra tienda, no con el de la paquetería (pedido del dueño 30 dic 2026) */
 let LINK="";
 /* «next-day» = al día siguiente de recoger (no de hoy); se salta el domingo */
 const entregaAprox=(f,t)=>{const n=ENTREGA[t];if(n===undefined||!f)return t||"—";const d=new Date(f+"T12:00:00");d.setDate(d.getDate()+n);if(d.getDay()===0)d.setDate(d.getDate()+1);return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0")+"/"+d.getFullYear()};
 const pasos=n=>`<div class="bxs">${["1 · Cliente","2 · Paquetería","3 · Listo"].map((t,i)=>`<div class="${i+1===n?"on":i+1<n?"ok":""}">${t}</div>`).join("")}</div>`;
 const logo=c=>c.logo?`<img class="bxl" src="${esc(c.logo)}" alt="" loading="lazy">`:`<span class="bxl">${esc((c.name||"?")[0])}</span>`;

 /* Logos de las paqueterías (Boxful los manda al cotizar): se guardan en el teléfono para mostrarlos en las guías */
 const LK="dms_bx_logos";
 const leerLogos=()=>{try{return JSON.parse(localStorage.getItem(LK)||"{}")}catch(x){return {}}};
 function guardarLogos(L){try{const o=leerLogos();o.m=o.m||{};(L||[]).forEach(c=>{if(c&&c.logo){if(c.name)o.m["n:"+String(c.name).toLowerCase()]=c.logo;if(c.id)o.m["i:"+c.id]=c.logo}});o.t=Date.now();localStorage.setItem(LK,JSON.stringify(o))}catch(x){}}
 const logoDe=e=>{if(e&&e.datos&&e.datos.logo)return e.datos.logo;const m=leerLogos().m||{};return (e&&e.courier_id&&m["i:"+e.courier_id])||(e&&e.courier&&m["n:"+String(e.courier).toLowerCase()])||""};
 /* Si faltan logos, se pide una cotización de la ciudad de recolección a sí misma solo para conocerlos (no crea nada) */
 async function cargarLogos(lista){
  const o=leerLogos();if(!(lista||[]).some(e=>!logoDe(e))||(o.t&&Date.now()-o.t<6*3600000&&o.intento))return false;
  try{const di=await api("/direcciones"),a=(di.addresses||[])[0]||{},cid=a.cityId||(a.City&&a.City.id)||(a.city&&a.city.id);if(!cid)return false;
   const q=await api("/cotizar","POST",{recollectionCityId:cid,customerCityId:cid});guardarLogos(q.couriers);const n=leerLogos();n.intento=1;localStorage.setItem(LK,JSON.stringify(n));return true}catch(x){return false}}
 async function crear(v,ctx){LINK=(ctx&&ctx.link)||"";
  ctx=ctx||{};const cli=ctx.cli||{};
  const ini=await espera(async()=>{const [es,di]=await Promise.all([api("/estados"),api("/direcciones")]);return {es:es.states||[],di:di.addresses||[],prueba:di.entorno!=="real"}},"Conectando con Boxful…");
  if(!ini)return;
  if(!ini.di.length){const a=await recoleccion(ini.es,Object.assign({prueba:ini.prueba},ctx));if(!a)return;ini.di=[a]}
  const ES=ini.es,partes=nom(v.cliente_nombre||cli.nombre||"").split(" ");
  const st={paso:1,nombre:partes[0]||"",apellido:partes.slice(1).join(" "),tel:tel8(cli.telefono),correo:cli.correo||"",dep:"",mun:"",dir:cli.direccion||"",ref:"",ind:"",
   tam:"p",cont:(v.venta_items||[]).map(i=>i.nombre||(i.productos&&i.productos.nombre)||"").filter(Boolean).join(", ").slice(0,90)||"Accesorios",fragil:false,
   cod:v.tipo==="cod"&&+(v.total||0)>=MINCOD,codM:+(v.total||0),rec:ini.di[0].id,fecha:"",cour:null,C:[]};
  const man=new Date(Date.now()+864e5);st.fecha=man.getFullYear()+"-"+String(man.getMonth()+1).padStart(2,"0")+"-"+String(man.getDate()).padStart(2,"0");
  const ciudades=d=>{const s=ES.find(x=>x.id===d);return s?(s.Cities||s.cities||[]):[]};
  const m=modal("Crear guía Boxful",`<div id="bxB"></div>`,{big:true,fijo:true,foot:`<div id="bxF" style="display:flex;gap:8px;width:100%"></div>`});m.el.classList.add("bxm");
  const B=m.q("#bxB"),F=m.q("#bxF"),err=t=>{const e=m.q("#bxE");if(e)e.textContent=t||""};
  const leer=()=>{if(st.paso!==1)return;const g=s=>{const x=m.q(s);return x?x.value.trim():""};
   st.nombre=g("#bxN");st.apellido=g("#bxA");st.tel=tel8(g("#bxT"));st.correo=g("#bxC");st.dep=g("#bxD");st.mun=g("#bxM");st.dir=g("#bxDi");st.ref=g("#bxR");st.ind=g("#bxI");
   st.cont=g("#bxCo");st.fragil=!!(m.q("#bxFr")&&m.q("#bxFr").checked);st.cod=!!(m.q("#bxCod")&&m.q("#bxCod").checked);st.codM=+g("#bxCM")||0;st.rec=g("#bxRe");st.fecha=g("#bxFe")};
  function p1(){
   B.innerHTML=pasos(1)+`<div class="bxcli"><span class="bxav">${esc((st.nombre[0]||"?")+(st.apellido[0]||"")).toUpperCase()}</span><span><b>${esc(nom(v.cliente_nombre)||"Cliente")}</b><small>${v.numero?"Venta #"+v.numero+" · ":""}${v.tipo==="cod"?"Contra entrega · cobrar "+$$(v.total):"Entrega pendiente"}</small></span></div>
    <div class="bxsec">Cliente</div><div class="bx2"><div><label for="bxN">Nombre</label><input id="bxN" maxlength="60" value="${esc(st.nombre)}"></div><div><label for="bxA">Apellido</label><input id="bxA" maxlength="60" value="${esc(st.apellido)}"></div></div>
    <div class="bx2"><div><label for="bxT">Teléfono</label><div class="ig"><span>+503</span><input id="bxT" type="tel" inputmode="numeric" maxlength="12" value="${esc(st.tel)}"></div></div><div><label for="bxC">Correo <small>(opcional)</small></label><input id="bxC" type="email" maxlength="100" value="${esc(st.correo)}" placeholder="${esc(ctx.correoNegocio||"")}"></div></div>
    <div class="bxsec">Dirección de entrega</div><div class="bx2"><div><label for="bxD">Departamento</label><select id="bxD"><option value="">Elige…</option>${ES.map(s=>`<option value="${esc(s.id)}"${s.id===st.dep?" selected":""}>${esc(s.name)}</option>`).join("")}</select></div>
    <div><label for="bxM">Municipio</label><select id="bxM"><option value="">Elige…</option>${ciudades(st.dep).map(c=>`<option value="${esc(c.id)}"${c.id===st.mun?" selected":""}>${esc(c.name)}</option>`).join("")}</select></div></div>
    <label for="bxDi">Dirección</label><input id="bxDi" maxlength="200" value="${esc(st.dir)}" placeholder="Colonia, calle, número de casa">
    <label for="bxR">Punto de referencia</label><input id="bxR" maxlength="150" value="${esc(st.ref)}" placeholder="Ej. frente a la escuela">
    <label for="bxI">Indicaciones para el repartidor <small>(opcional)</small></label><input id="bxI" maxlength="150" value="${esc(st.ind)}" placeholder="Ej. casa color verde, portón negro">
    <div class="bxsec">Paquete</div><div class="bxtam" id="bxTm">${TAM.map(t=>`<button type="button" data-tam="${t[0]}" class="${st.tam===t[0]?"on":""}">${t[1]}<small>${t[2]}</small></button>`).join("")}</div>
    <div class="bx2"><div><label for="bxCo">Contenido</label><input id="bxCo" maxlength="100" value="${esc(st.cont)}"></div><div><label class="bxck"><input type="checkbox" id="bxFr"${st.fragil?" checked":""}> Es frágil</label></div></div>
    <label class="bxtog"><span><b>Cobrar al entregar</b><small>El repartidor le cobra al cliente (mínimo $${MINCOD.toFixed(2)})</small></span><input type="checkbox" id="bxCod"${st.cod?" checked":""}></label>
    <div id="bxCW" class="${st.cod?"":"hidden"}"><label for="bxCM">Monto a cobrar</label><div class="ig"><span>$</span><input id="bxCM" type="number" min="0" step="0.01" inputmode="decimal" value="${st.codM?st.codM.toFixed(2):""}"></div></div>
    <div class="bxsec">Recolección</div><div class="bx2"><div><label for="bxRe">Recogen en</label><select id="bxRe">${ini.di.map(a=>`<option value="${esc(a.id)}"${a.id===st.rec?" selected":""}>${esc(a.address||"Dirección guardada")}</option>`).join("")}</select></div><div><label for="bxFe">Fecha</label><input id="bxFe" type="date" value="${esc(st.fecha)}"></div></div>
    <div class="err2" id="bxE" role="alert"></div>`;
   F.innerHTML=`<button class="btn g" type="button" data-x style="flex:1">Cancelar</button><button class="btn" type="button" id="bxSig" style="flex:1">Siguiente ›</button>`;
   m.q("#bxD").onchange=e=>{st.dep=e.target.value;st.mun="";m.q("#bxM").innerHTML=`<option value="">Elige…</option>`+ciudades(st.dep).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")};
   m.q("#bxTm").onclick=e=>{const b=e.target.closest("[data-tam]");if(!b)return;st.tam=b.dataset.tam;m.q("#bxTm").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b))};
   m.q("#bxCod").onchange=e=>m.q("#bxCW").classList.toggle("hidden",!e.target.checked);
   m.q("#bxSig").onclick=async()=>{leer();
    if(!st.nombre||!st.apellido)return err("Escribe el nombre y el apellido del cliente.");
    if(st.tel.length!==8)return err("El teléfono debe tener 8 números.");
    if(st.correo&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(st.correo))return err("Revisa el correo.");
    if(!st.correo&&!ctx.correoNegocio)return err("Escribe un correo (Boxful lo pide).");
    if(!st.dep||!st.mun)return err("Elige el departamento y el municipio.");
    if(!st.dir||!st.ref)return err("Escribe la dirección y un punto de referencia.");
    if(st.cod&&!(st.codM>0))return err("Escribe cuánto debe cobrar el repartidor.");
    if(st.cod&&st.codM<MINCOD)return err("Boxful solo permite cobrar al entregar desde $"+MINCOD.toFixed(2)+". Quita «Cobrar al entregar» o cobra al cliente por otro medio.");
    if(!st.fecha)return err("Elige la fecha de recolección.");
    const ra=ini.di.find(a=>a.id===st.rec);
    const q=await espera(()=>api("/cotizar","POST",{recollectionCityId:ra&&ra.cityId,customerCityId:st.mun}),"Buscando paqueterías…");if(!q)return;
    guardarLogos(q.couriers);st.C=(q.couriers||[]).slice().sort((a,b)=>(+a.clientPrice||0)-(+b.clientPrice||0));
    if(!st.C.length)return err("Ninguna paquetería llega a ese municipio desde tu dirección de recolección.");
    if(!st.C.some(c=>c.id===st.cour))st.cour=st.C[0].id;st.paso=2;p2()}}
  function p2(){
   const mun=(ciudades(st.dep).find(c=>c.id===st.mun)||{}).name||"",dep=(ES.find(s=>s.id===st.dep)||{}).name||"";
   const c=st.C.find(x=>x.id===st.cour)||st.C[0],env=+c.clientPrice||0,com=st.cod?(+c.clientCodComission||0):0;
   B.innerHTML=pasos(2)+`<div class="bxcli"><span class="bxav">${esc((st.nombre[0]||"?")+(st.apellido[0]||"")).toUpperCase()}</span><span><b>${esc(nom(st.nombre+" "+st.apellido))}</b><small>${st.cod?"Cobrar al entregar "+$$(st.codM):"Sin cobro al entregar"}</small></span></div>
    <p class="bxdst">${esc(mun)}, ${esc(dep)} · ${esc(st.dir)} · <button type="button" class="lnk" id="bxCam">Cambiar</button></p>
    <div class="bxsec">¿Con quién lo mandas?</div><div id="bxCL">${st.C.map(x=>`<button type="button" class="bxc${x.id===c.id?" on":""}" data-c="${esc(x.id)}"><span class="bxr"></span>${logo(x)}<span class="bxct"><b>${esc(x.name||"Paquetería")}</b><small>Entrega aprox. ${esc(entregaAprox(st.fecha,x.deliveryType))}${x.isPricePromotion?" · promoción":""}</small></span><span class="bxcp"><b>${$$(x.clientPrice)}</b>${st.cod&&x.clientCodComission!=null?`<small>Comisión ${$$(x.clientCodComission)}</small>`:""}</span></button>`).join("")}</div>
    <div class="bxsec">Resumen</div><div class="bxt"><span>Envío (${esc(c.name||"")})</span><span>${$$(env)}</span></div>${st.cod?`<div class="bxt"><span>Comisión por cobrar al entregar</span><span>${$$(com)}</span></div>`:""}
    <div class="bxt g"><span>Te cuesta</span><span>${$$(env+com)}</span></div>${st.cod?`<p class="hint" style="margin:6px 0 0">La paquetería le cobra ${$$(st.codM)} al cliente y te lo deposita.</p>`:""}<div class="err2" id="bxE" role="alert"></div>`;
   F.innerHTML=`<button class="btn g" type="button" id="bxAtr" style="flex:1">‹ Atrás</button><button class="btn" type="button" id="bxOk" style="flex:1">Crear guía</button>`;
   m.q("#bxCL").onclick=e=>{const b=e.target.closest("[data-c]");if(!b)return;st.cour=b.dataset.c;p2()};
   m.q("#bxAtr").onclick=m.q("#bxCam").onclick=()=>{st.paso=1;p1()};
   m.q("#bxOk").onclick=async()=>{
    const ra=ini.di.find(a=>a.id===st.rec)||{},city=ciudades(st.dep).find(x=>x.id===st.mun)||{},t=TAM.find(x=>x[0]===st.tam)[3];
    const lat=+(city.latitude||city.lat||ra.latitude||13.6929),lng=+(city.longitude||city.lng||ra.longitude||-89.2182);
    const body={recolectionDate:st.fecha+"T15:00:00.000Z",courierId:c.id,recolectionAddressId:st.rec,
     parcels:[Object.assign({content:st.cont||"Accesorios",price:Math.max(1,Math.round(+(v.subtotal||v.total||1)*100)/100),isFragile:st.fragil},t)],
     cod:st.cod,codAmount:st.cod?Math.round(st.codM*100)/100:0,customerName:st.nombre,customerLastname:st.apellido,customerEmail:st.correo||ctx.correoNegocio,
     customerPhone:st.tel,customerPhoneAreaCode:"+503",customerAddress:st.dir,customerState:st.dep,customerCity:st.mun,customerAddressReferencePoint:st.ref,
     instructions:st.ind||st.ref,customerAddressLatitude:lat,customerAddressLongitude:lng};
    const r=await espera(async()=>{let d;try{d=await api("/guia","POST",body)}catch(x){const mm=/mínimo requerido \((\d+(?:\.\d+)?)\)/.exec(x.message);if(mm){MINCOD=+mm[1];throw new Error("Boxful solo permite cobrar al entregar desde $"+MINCOD.toFixed(2)+". Regresa y quita «Cobrar al entregar» o sube el monto.")}throw x}
     let s=d.shipmentData||d.shipment||(d.data&&(d.data.shipmentData||d.data.shipment||d.data))||d;if(Array.isArray(s))s=s[0]||{};
     let num=s.shipmentNumber||s.shipment_number||s.trackingNumber||s.guideNumber||s.number;const sid=s.id||s._id||s.shipmentId||null;
     if(!num&&sid){try{const g=await api("/guia/"+encodeURIComponent(sid)),gs=g.shipmentData||g.shipment||g.data||g;num=gs.shipmentNumber||gs.trackingNumber||gs.number;s=Object.assign({},gs,s)}catch(x){}}
     if(!num&&!sid)throw new Error("Boxful no devolvió el número de guía. Revisa en el panel de Boxful si la guía se creó antes de intentar otra vez.");
     const e={guia:String(num||sid),sin_numero:!num,shipment_id:sid,courier:s.courierName||(s.Courier&&(s.Courier.name||s.Courier.courierName))||c.name||null,courier_id:c.id,costo:env,comision:com,cod:st.cod,cod_monto:st.cod?st.codM:0,
      label_url:s.labelUrl||null,tracking_url:s.trackingUrl||null,estado:s.statusDescription||"Creado en sistema",estado_codigo:-1,entorno:d.entorno||"prueba",
      cliente_nombre:nom(st.nombre+" "+st.apellido),destino:mun+", "+dep,datos:Object.assign({tel:st.tel,dir:st.dir,ref:st.ref,tam:st.tam,logo:c.logo||null},num?{}:{sin_numero:true})};
     try{await rpc("guardar_envio",{p_venta:v.id||null,p:e})}catch(x){e.noGuardada=x.message}
     return e},"Creando la guía…");
    if(!r)return;st.paso=3;p3(r);if(ctx.onSaved)try{ctx.onSaved(r)}catch(x){}}}
  function p3(e){
   B.innerHTML=pasos(3)+`<div class="bxok"><span class="bxck2">✓</span><small>Guía ${esc(e.courier||"Boxful")}${e.entorno==="prueba"?" · PRUEBA (no es real)":""}</small><b class="bxgn">${e.sin_numero?"Sin número aún":esc(e.guia)}</b><small>${esc(e.estado||"")} · recolección ${esc(fdate(st.fecha))}</small></div>
    ${e.sin_numero?`<p class="hint" style="text-align:center">Boxful creó la guía pero todavía no le asigna número. Búscala en el panel de Boxful.</p>`:""}${e.noGuardada?`<p class="err2">La guía se creó en Boxful, pero no se pudo guardar en el sistema: ${esc(e.noGuardada)}. Anota el número.</p>`:""}
    <div class="bxa">${e.label_url?`<a class="btn g" target="_blank" rel="noopener" href="${esc(e.label_url)}">🖨 Etiqueta</a>`:""}${e.tracking_url?`<a class="btn g" target="_blank" rel="noopener" href="${esc(e.tracking_url)}">📍 Rastrear</a>`:""}<a class="btn g" target="_blank" rel="noopener" href="${esc(wa(st.tel,msg(st.nombre,e)))}">💬 WhatsApp</a><button class="btn g" type="button" id="bxCp">Copiar guía</button></div>`;
   F.innerHTML=`<button class="btn" type="button" data-x style="flex:1">Listo</button>`;
   m.q("#bxCp").onclick=async()=>{try{await navigator.clipboard.writeText(e.guia);toast("Guía copiada: "+e.guia)}catch(x){toast(e.guia)}}}
  p1()}

 /* La cuenta de Boxful no tiene dirección de recolección: se guarda desde aquí (Boxful → POST /addresses) */
 function recoleccion(ES,ctx){return new Promise(ok=>{let r=null;const ng=ctx.negocio||{};
  const ciudades=d=>{const s=ES.find(x=>x.id===d);return s?(s.Cities||s.cities||[]):[]};
  const m=modal("Dirección de recolección",`<p class="hint" style="margin-top:0">Tu cuenta de Boxful${ctx.prueba?" de prueba":""} todavía no tiene la dirección desde donde recogen los paquetes. Guárdala una sola vez:</p>
   <div class="bx2"><div><label for="rcD">Departamento</label><select id="rcD"><option value="">Elige…</option>${ES.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></div>
   <div><label for="rcM">Municipio</label><select id="rcM"><option value="">Elige…</option></select></div></div>
   <label for="rcA">Dirección</label><input id="rcA" maxlength="200" value="${esc(ng.direccion||"")}" placeholder="Colonia, calle, número">
   <label for="rcR">Punto de referencia</label><input id="rcR" maxlength="150" placeholder="Ej. frente a la casa comunal">
   <label for="rcT">Teléfono de contacto</label><div class="ig"><span>+503</span><input id="rcT" type="tel" inputmode="numeric" maxlength="12" value="${esc(tel8(ng.telefono))}"></div>
   <div class="err2" id="rcE" role="alert"></div>`,{fijo:true,foot:`<button class="btn g" type="button" data-x>Cancelar</button><button class="btn" type="button" id="rcOk">Guardar en Boxful</button>`,onclose:()=>ok(r)});
  m.el.classList.add("bxm");
  m.q("#rcD").onchange=e=>{m.q("#rcM").innerHTML=`<option value="">Elige…</option>`+ciudades(e.target.value).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")};
  m.q("#rcOk").onclick=async()=>{const g=x=>m.q(x).value.trim(),er=t=>{m.q("#rcE").textContent=t};
   const d=g("#rcD"),c=g("#rcM"),a=g("#rcA"),rf=g("#rcR"),t=tel8(g("#rcT"));
   if(!d||!c)return er("Elige el departamento y el municipio.");if(!a||!rf)return er("Escribe la dirección y un punto de referencia.");if(t.length!==8)return er("El teléfono debe tener 8 números.");
   const city=ciudades(d).find(x=>x.id===c)||{};
   const x=await espera(()=>api("/direcciones","POST",{address:a,referencePoint:rf,stateId:d,cityId:c,addressPhone:t,latitude:+(city.latitude||13.6929),longitude:+(city.longitude||-89.2182)}),"Guardando en Boxful…");
   if(!x)return;const ad=x.address||x;if(!ad||!ad.id)return er("Boxful no devolvió la dirección guardada.");
   r=Object.assign({cityId:c,stateId:d,address:a},ad);toast("Dirección de recolección guardada");m.close()}})}

 async function ver(e,ctx){LINK=(ctx&&ctx.link)||"";
  ctx=ctx||{};let tr=null;
  /* Guía guardada sin número (Boxful aún no lo asignaba): se intenta completar */
  const sinNum=!!(e.datos&&e.datos.sin_numero)||(e.shipment_id&&e.guia===e.shipment_id);
  if(sinNum&&e.shipment_id){try{const g=await espera(()=>api("/guia/"+encodeURIComponent(e.shipment_id)),"Consultando la guía…"),gs=(g&&(g.shipment||g.shipmentData||g.data))||g||{};
   if(gs.shipmentNumber){const u={guia:String(gs.shipmentNumber),label_url:gs.labelUrl||"",tracking_url:gs.trackingUrl||"",courier:gs.courierName||(gs.Courier&&gs.Courier.name)||""};
    try{await rpc("envio_actualizar",{p_id:e.id,p:u})}catch(x){}e.guia=u.guia;e.label_url=u.label_url||e.label_url;e.tracking_url=u.tracking_url||e.tracking_url;if(e.datos)delete e.datos.sin_numero}}catch(x){}}
  const aun=!!(e.datos&&e.datos.sin_numero)||(e.shipment_id&&e.guia===e.shipment_id);
  if(!aun)try{tr=await espera(()=>api("/rastreo/"+encodeURIComponent(e.guia)),"Consultando la guía…")}catch(x){}
  const s=tr&&tr.shipment;
  /* una guía que el dueño marcó cancelada no vuelve a «Registrado» aunque Boxful aún la reporte así */
  const bxDice=s&&s.status!=null&&+e.estado_codigo===5&&+s.status!==5?(ESTADO[s.status]||"otro estado"):"";
  if(s&&s.status!=null&&!bxDice&&(String(s.status)!==String(e.estado_codigo))){const d=ESTADO[s.status]||((s.statusHistory||[]).slice(-1)[0]||{}).statusDescription||e.estado;e.estado=d;e.estado_codigo=+s.status;try{await rpc("envio_estado",{p_id:e.id,p_estado:d,p_codigo:+s.status})}catch(x){}}
  const hi=(s&&s.statusHistory||[]).map(h=>`<div class="bxh"><i></i><span>${esc(h.statusDescription||ESTADO[h.status]||"")}</span><small>${esc(fdate(h.date||h.createdAt))}</small></div>`).join("");
  const url=e.tracking_url||(s&&s.trackingUrl)||"";
  const puedeCan=!!ctx.admin&&!aun&&![4,5,9].includes(+e.estado_codigo);
  const mv=modal("Guía "+esc(e.guia),`<div class="bxok">${logoDe(e)?`<img class="bxl" src="${esc(logoDe(e))}" alt="" loading="lazy">`:""}<small>${esc(e.courier||"Boxful")}${e.entorno==="prueba"?" · PRUEBA (no es real)":""}</small><b class="bxgn">${esc(e.guia)}</b><span class="bd ${+e.estado_codigo===4?"ok":[5,6,7,8,9,10].includes(+e.estado_codigo)?"or":"bl2"}">${esc(e.estado||"Creado en sistema")}</span></div>${aun?`<p class="hint" style="text-align:center">Boxful todavía no le asigna número a esta guía. Vuelve a abrirla en un rato o búscala en el panel de Boxful.</p>`:""}
   ${e.cod?`<p class="hint" style="text-align:center">Cobrar al entregar: <b>${$$(e.cod_monto)}</b></p>`:""}${bxDice?`<p class="hint" style="text-align:center">Boxful todavía la muestra como «${esc(bxDice)}». Si no se canceló en Boxful, revísala en app.goboxful.com.</p>`:""}${ctx.extra||""}${hi?`<div class="bxsec">Seguimiento</div>${hi}`:""}
   <div class="bxa">${e.label_url?`<a class="btn g" target="_blank" rel="noopener" href="${esc(e.label_url)}">🖨 Etiqueta</a>`:""}${url?`<a class="btn g" target="_blank" rel="noopener" href="${esc(url)}">📍 Rastrear</a>`:""}<a class="btn g" target="_blank" rel="noopener" href="${esc(wa(ctx.tel||(e.datos&&e.datos.tel),msg(e.cliente_nombre,Object.assign({},e,{tracking_url:url}))))}">💬 WhatsApp</a></div>`,{foot:`${puedeCan?`<button class="btn g bxcan" type="button" id="bxCan">Cancelar guía</button>`:""}<button class="btn" data-x>Cerrar</button>`});mv.el.classList.add("bxm");
  if(puedeCan)mv.q("#bxCan").onclick=()=>cancelar(e,ctx,mv)}
 /* Boxful no tiene opción para cancelar guías desde otro sistema: se abre su panel para cancelarla ahí y luego se marca aquí */
 async function cancelar(e,ctx,mv){
  const A=window.DAY&&DAY.ask?DAY.ask:(t=>Promise.resolve(confirm(t)));
  const EN=(()=>{try{return localStorage.getItem("dms_lang")==="en"}catch(x){return false}})();
  if(!await A(EN?"Boxful doesn't allow cancelling labels from other systems. I'll open your Boxful panel: find label "+e.guia+" (already copied) and cancel it there.\n\nThen come back here to mark it as cancelled.":"Boxful no deja cancelar guías desde otro sistema. Te abro tu panel de Boxful: busca la guía "+e.guia+" (ya quedó copiada) y cancélala ahí.\n\nDespués vuelve aquí para marcarla como cancelada.",{titulo:"Cancelar guía",ok:"Abrir Boxful",no:"Volver"}))return;
  try{navigator.clipboard.writeText(String(e.guia))}catch(x){}
  window.open("https://app.goboxful.com","_blank","noopener");
  if(!await A(EN?"Did you already cancel label "+e.guia+" in Boxful?\n\nWhen you confirm, the order has no label and you can create another one.":"¿Ya cancelaste la guía "+e.guia+" en Boxful?\n\nAl confirmar, el pedido queda sin guía y puedes crear otra.",{titulo:"Cancelar guía",ok:"Sí, ya la cancelé",no:"Todavía no",peligro:true}))return;
  const ok=await espera(()=>rpc("envio_estado",{p_id:e.id,p_estado:ESTADO[5],p_codigo:5}),"Guardando…");
  if(ok===undefined||ok===false)return;
  e.estado=ESTADO[5];e.estado_codigo=5;toast("Guía marcada como cancelada");try{mv.close()}catch(x){}
  if(ctx.onChange)ctx.onChange()}
 const rastrear=g=>api("/rastreo/"+encodeURIComponent(String(g).trim()));
 return {crear,ver,ESTADO,logoDe,cargarLogos,rastrear}};
})();
