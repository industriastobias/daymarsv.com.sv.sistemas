/* DAYMARSV · Finanzas simple (solo administradores)
   Idea: el dinero de las ventas es una caja. De ahí salen las compras (productos, insumos, envíos…).
   Lo que pagaste con tu tarjeta o tu bolsillo es "lo que puse yo". */
(async()=>{
"use strict";
const {db,esc,$$,ymd,toast,mountSide,requireSession}=DAY;
const {$,r2,norm,fdate,fetchAll,espera,modal,pedirClave,excel,rango,deb}=UI;
const me=await requireSession();
let ESP=!!DAY.principal;/* dueño o administradores principales que él nombre */
if(!me)return;
if(me.rol!=="admin"){location.replace("menu.html");return}
mountSide($("side"),"finanzas",me.rol);$("app").classList.remove("hidden");
const $n=n=>n<0?"−"+$$(-n):$$(n);
const S={q:"all",desde:"",hasta:"",V:[],M:[],K:[],C:[],PC:[],VD:[],f:"all"};
const hoy=()=>ymd(new Date());
const CAT_IN=["Venta","Otro ingreso"],CAT_OUT=["Productos","Insumos y empaques","Tarjetas y etiquetas","Envíos","Impuestos y aduanas","Publicidad","Pago de préstamo","Salarios","Viáticos","Otros"];
const COL=["#6B2D3E","#C9973F","#d9822b","#2f7d4f","#4a6fa5","#9b5de5","#8d8d8d"];

async function cargar(){
 if(S.q!=="custom"){[S.desde,S.hasta]=rango(S.q)}
 const d0=new Date(S.desde+"T00:00:00-06:00"),d1=new Date(S.hasta+"T00:00:00-06:00");d1.setDate(d1.getDate()+1);
 const [v,m,k,c,pc,vd,tv,tm,tk,dv,dn]=await Promise.all([
  db.rpc("fin_ventas_mensuales",{p_desde:S.desde,p_hasta:S.hasta}),
  fetchAll(()=>db.from("fin_movimientos").select("*").gte("fecha",S.desde).lte("fecha",S.hasta).order("fecha",{ascending:false}).order("created_at",{ascending:false})),
  fetchAll(()=>db.from("capital_movs").select("tipo,monto,fecha").gte("fecha",S.desde).lte("fecha",S.hasta)).catch(()=>[]),
  fetchAll(()=>db.from("fin_cuentas").select("id,tipo,tercero,concepto,monto,abonado,estado,vence,fecha").order("vence",{ascending:true,nullsFirst:false})).catch(()=>[]),
  fetchAll(()=>db.from("ventas").select("id,numero,cliente_nombre,cliente_id,total,abonado,pendiente_monto,estado,created_at").eq("estado","pendiente").eq("tipo","cobro_pendiente")).catch(()=>[]),
  db.rpc("fin_cobros_ventas",{p_desde:S.desde,p_hasta:S.hasta}).then(r=>r.error?[]:(r.data||[])),
  db.rpc("fin_ventas_mensuales",{p_desde:"2000-01-01",p_hasta:hoy()}),
  fetchAll(()=>db.from("fin_movimientos").select("tipo,monto,origen")),
  fetchAll(()=>db.from("capital_movs").select("tipo,monto")).catch(()=>[]),
  fetchAll(()=>db.from("devoluciones").select("id,numero,fecha,venta_numero,cliente_nombre,tipo,monto_devuelto,monto_nuevo,created_at").gte("fecha",S.desde).lte("fecha",S.hasta)).catch(()=>[]),
  db.rpc("fin_donde",{p_desde:S.desde,p_hasta:S.hasta}).then(r=>r.error?null:r.data).catch(()=>null),window.DIN?DIN.cargar():null]);
 S.DN=dn;
 if(v.error)throw new Error(v.error.message);
 S.V=v.data||[];S.M=m;S.K=k;S.C=c;S.PC=pc;S.VD=vd;S.DV=(dv||[]).filter(d=>Math.abs(+d.monto_nuevo-+d.monto_devuelto)>0.004);S.T={V:tv.data||[],M:tm,K:tk};
 await cargarAbonos()}

/* ---------- Abonos (opción A elegida por el dueño, 28 dic 2026): de pendientes de pago, apartados/preventa y cuentas ---------- */
async function cargarAbonos(){
 const [va,ra,rs,cm,cl]=await Promise.all([
  fetchAll(()=>db.from("venta_abonos").select("id,venta_id,monto,metodo,nota,created_at").order("created_at")).catch(()=>[]),
  fetchAll(()=>db.from("reserva_abonos").select("id,reserva_id,monto,metodo,nota,created_at").order("created_at")).catch(()=>[]),
  fetchAll(()=>db.from("reservas").select("id,numero,cliente_nombre,cliente_id,producto,precio_total,monto_pagado,preventa,estado,vence,created_at")).catch(()=>[]),
  fetchAll(()=>db.from("fin_movimientos").select("id,fecha,monto,metodo,cuenta_id,created_at").not("cuenta_id","is",null)).catch(()=>[]),
  fetchAll(()=>db.from("clientes").select("id,nombre")).catch(()=>[])]);
 const vids=[...new Set(va.map(a=>a.venta_id))].filter(id=>!S.PC.some(v=>v.id===id));let vx=[];
 for(let i=0;i<vids.length;i+=150){const r=await db.from("ventas").select("id,numero,cliente_nombre,cliente_id,total,abonado,pendiente_monto,estado,created_at").in("id",vids.slice(i,i+150));if(r.data)vx=vx.concat(r.data)}
 S.VA=va;S.RA=ra;S.RS=rs;S.CM=cm;S.CL=cl;S.VX=S.PC.concat(vx);armarDeudas()}
function armarDeudas(){
 const D=[],agr=(d,ab,fIni,tIni)=>{ab=ab.slice().sort((a,b)=>String(a.f).localeCompare(String(b.f)));const sm=ab.reduce((t,a)=>t+a.m,0),ini=r2(d.abon-sm);
  if(ini>0.004)ab.unshift({f:fIni,m:ini,met:tIni,ini:true});let q=d.total;ab.forEach(a=>{q=r2(q-a.m);a.queda=Math.max(0,q)});d.ab=ab;d.n=ab.filter(a=>!a.ini).length;D.push(d)};
 S.C.forEach(c=>{const pag=c.tipo==="pagar";agr({k:"c",key:"c"+c.id,id:c.id,c,pag,quien:c.tercero,conc:c.concepto||(pag?"Deuda":"Cuenta por cobrar"),total:+c.monto,abon:+c.abonado,debe:r2(+c.monto-+c.abonado),vence:c.vence,pend:c.estado==="pendiente"},
  S.CM.filter(a=>a.cuenta_id===c.id).map(a=>({f:a.created_at||a.fecha,dia:a.fecha,m:+a.monto,met:a.metodo||"Efectivo"})),c.created_at||c.fecha,"Abonos anteriores")});
 S.VX.forEach(v=>{const pe=+v.pendiente_monto||0,ab=+v.abonado||0;agr({k:"v",key:"v"+v.id,id:v.id,v,pag:false,quien:v.cliente_nombre||"Cliente",cli:v.cliente_id,conc:"Venta #"+v.numero,total:r2(ab+pe),abon:ab,debe:pe,pend:v.estado==="pendiente"&&pe>0},
  S.VA.filter(a=>a.venta_id===v.id).map(a=>({f:a.created_at,m:+a.monto,met:a.metodo,nota:a.nota})),v.created_at,"Pago al vender")});
 S.RS.forEach(r=>{const t=+r.precio_total,ab=+r.monto_pagado||0;agr({k:"r",key:"r"+r.id,id:r.id,r,pag:false,quien:r.cliente_nombre||"Cliente",cli:r.cliente_id,conc:(r.preventa?"Preventa":"Apartado")+" #"+r.numero+(r.producto?" · "+r.producto:""),total:t,abon:ab,debe:Math.max(0,r2(t-ab)),vence:r.vence,pend:r.estado==="pendiente",cancel:r.estado==="cancelada"},
  S.RA.filter(a=>a.reserva_id===r.id).map(a=>({f:a.created_at,m:+a.monto,met:a.metodo,nota:a.nota})),r.created_at,"Abono inicial")});
 S.D=D}
const cliDe=d=>{if(d.cli)return d.cli;const n=norm(d.quien);const c=(S.CL||[]).find(x=>norm(x.nombre)===n);return c&&c.id};
const diaDe=a=>a.dia||ymd(new Date(a.f));
function ventana(d){
 const pc=d.total>0?Math.min(100,Math.round(d.abon/d.total*100)):0,cid=cliDe(d);
 const L=d.ab.length?d.ab.slice().reverse().map(a=>`<div class="fab${a.ini?" ini":""}"><span>${fdate(diaDe(a))} · ${esc(a.met||"")}${a.nota&&!a.ini?" · "+esc(a.nota):""}<small>${a.queda>0?"Quedó "+$$(a.queda):"Pagó todo ✓"}</small></span><b>${$$(a.m)}</b></div>`).join(""):'<p class="hint" style="margin:4px 0">Sin abonos todavía.</p>';
 const m=modal(esc(DAY.nom?DAY.nom(d.quien):d.quien)+" · "+esc(d.conc),`<div class="fk3"><div><span>Total</span><b>${$$(d.total)}</b></div><div><span>${d.pag?"Pagado":"Abonado"}</span><b class="pos">${$$(d.abon)}</b></div><div><span>${d.pag?"Debo":"Debe"}</span><b class="${d.debe>0?"neg":""}">${$$(d.debe)}</b></div></div>
  <div class="fbar"><i style="width:${pc}%"></i></div>${d.cancel?'<p class="hint">Apartado cancelado.</p>':""}${d.vence&&d.pend?`<p class="hint" style="margin:4px 0">Vence ${fdate(d.vence)}</p>`:""}
  <div class="fsec">${d.pag?"Pagos":"Abonos"}</div><div class="fabl">${L}</div>`,
  {foot:`<button class="btn g" data-x>Cerrar</button>${cid?'<button class="btn g" id="fvCli">Ver cliente</button>':""}${d.pend?`<button class="btn" id="fvAb">${d.pag?"Abonar":"Abonar"}</button>`:""}`});
 if(m.q("#fvCli"))m.q("#fvCli").onclick=()=>{location.href="clientes.html#c="+cid};
 if(m.q("#fvAb"))m.q("#fvAb").onclick=()=>{m.close();abonar(d)}}
async function abonar(d){
 if(d.k==="c")return abonarCuenta(d.c);if(window.DIN)await DIN.cargar();
 const sal=r2(d.debe);
 const m=modal("Registrar abono",`<p style="margin-top:0"><b>${esc(d.quien)}</b> · ${esc(d.conc)} · debe ${$$(sal)}</p><div class="fg"><div><label>Monto ($)</label><input name="a" type="number" min="0.01" step="0.01" max="${sal}" value="${sal}" inputmode="decimal"></div><div><label>Forma de pago</label><select name="me"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option></select></div><div class="full" id="vaD"></div><div class="full"><label>Nota <small>(opcional)</small></label><input name="n" maxlength="200"></div></div><div class="err2" id="vaE" role="alert"></div>`,
  {foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="vaOk">Guardar</button>'});
 const dn=()=>{if(window.DIN)m.q("#vaD").innerHTML=DIN.html(m.q("[name=me]").value)};dn();m.q("[name=me]").addEventListener("change",dn);
 m.q("#vaOk").onclick=async()=>{const a=r2(Number(m.q("[name=a]").value)),me=m.q("[name=me]").value,no=m.q("[name=n]").value.trim()||null,dd=window.DIN?DIN.leer(m.q("#vaD")):{};
  if(!(a>0)||a>sal+0.004){m.q("#vaE").textContent="El monto debe ser mayor a cero y no pasar de "+$$(sal);return}
  const ok=await espera(async()=>{const r=d.k==="v"?await db.rpc("abonar_venta",{p_venta:d.id,p_monto:a,p_metodo:me,p_nota:no}):await db.from("reserva_abonos").insert({reserva_id:d.id,monto:a,metodo:me,nota:no,recibio_id:dd.recibio_id||null,cuenta:dd.cuenta||null});if(r.error)throw new Error(r.error.message);
   if(d.k==="v"&&r.data&&r.data.id&&(dd.recibio_id||dd.cuenta)){try{await db.rpc("abono_destino",{p_abono:r.data.id,p_recibio:dd.recibio_id||null,p_cuenta:dd.cuenta||null})}catch(e){}}return true});
  if(ok){m.close();toast("Abono guardado");await refrescar()}}}

const sum=a=>a.reduce((t,x)=>t+(+x.monto||0),0);
const esSal=m=>m.tipo!=="ingreso";
function calc(){
 const ventas=S.V.reduce((t,x)=>t+ +x.ventas,0),otros=sum(S.M.filter(m=>m.tipo==="ingreso"));
 const salV=sum(S.M.filter(m=>esSal(m)&&m.origen!=="propio")),salP=sum(S.M.filter(m=>esSal(m)&&m.origen==="propio"));
 const inv=sum(S.K.filter(k=>k.tipo==="inversion"));
 const entro=ventas+otros;
 const T=S.T,tIn=T.V.reduce((t,x)=>t+ +x.ventas,0)+sum(T.M.filter(m=>m.tipo==="ingreso")),tSal=sum(T.M.filter(m=>esSal(m)&&m.origen!=="propio"));
 const tPuse=sum(T.M.filter(m=>esSal(m)&&m.origen==="propio"))+sum(T.K.filter(k=>k.tipo==="inversion"));
 const queda=tIn-tSal,puse=S.q==="all"?tPuse:salP+inv,res=queda-tPuse;
 const debo=S.C.filter(c=>c.tipo==="pagar"&&c.estado==="pendiente").reduce((t,c)=>t+c.monto-c.abonado,0);
 const deben=S.C.filter(c=>c.tipo==="cobrar"&&c.estado==="pendiente").reduce((t,c)=>t+c.monto-c.abonado,0)+S.PC.reduce((t,v)=>t+(+v.pendiente_monto||0),0)+(S.D||[]).filter(d=>d.k==="r"&&d.pend).reduce((t,d)=>t+d.debe,0);
 return {entro,salV,queda,puse,res,debo,deben}}

function donut(items){
 const tot=items.reduce((t,x)=>t+x[1],0);if(!tot)return `<div class="empty">Todavía no hay salidas en este periodo.</div>`;
 const R=80,r=50,cx=100,cy=100;let a0=-Math.PI/2,sv="";
 const P=(rr,a)=>(cx+rr*Math.cos(a)).toFixed(2)+" "+(cy+rr*Math.sin(a)).toFixed(2);
 items.forEach(([n,v],i)=>{const f=v/tot,a1=a0+f*2*Math.PI-(f===1?1e-4:0),L=a1-a0>Math.PI?1:0;
  sv+=`<path d="M${P(R,a0)} A${R} ${R} 0 ${L} 1 ${P(R,a1)} L${P(r,a1)} A${r} ${r} 0 ${L} 0 ${P(r,a0)}Z" style="fill:${COL[i%COL.length]}"><title>${esc(n)} ${$$(v)}</title></path>`;a0=a1});
 const li=items.map(([n,v],i)=>`<li><i style="background:${COL[i%COL.length]}"></i><span>${esc(n)}</span><b>${$$(v)}</b><small>${(v/tot*100).toFixed(0)}%</small></li>`).join("");
 return `<div class="pie"><svg viewBox="0 0 200 200" role="img" aria-label="En qué se fue el dinero">${sv}<text x="100" y="95" text-anchor="middle" class="pc1">Salió</text><text x="100" y="115" text-anchor="middle" class="pc2">${$$(tot)}</text></svg><ul>${li}</ul></div>`}

/* ¿Dónde entró el dinero? (opción B, migración 144): por persona (efectivo), por cuenta y lo que falta que liquiden las paqueterías */
function pintarDn(){const el=$("vDn");if(!el)return;const D=S.DN;if(!D){el.innerHTML="";el.classList.add("hidden");return}el.classList.remove("hidden");
 const L=window.DIN&&DIN.lista(),col=n=>{const c=L&&L.cuentas.find(x=>n&&n.indexOf(x.banco)===0);return c&&/^#[0-9a-f]{3,8}$/i.test(c.color||"")?c.color:"#6B2D3E"};
 const ini=n=>{const p=(DAY.nom?DAY.nom(n):n||"").split(/\s+/).filter(Boolean);return ((p[0]||"?")[0]+(p[1]?p[1][0]:"")).toUpperCase()};
 const it=d=>{const sin=!d.clave,per=d.tipo==="persona";
  const ic=sin?`<span class="dnav" style="background:var(--mute)">?</span>`:per?(d.avatar?`<img class="dnav" src="${esc(d.avatar)}" alt="">`:`<span class="dnav">${esc(ini(d.nombre))}</span>`):`<span class="dnbk" style="background:${col(d.nombre)}"></span>`;
  return `<div class="fqc${sin?" sin":""}"><small>${ic}<span>${sin?(per?"Efectivo · sin anotar":"Banco · sin anotar"):per?esc(DAY.nom?DAY.nom(d.nombre):d.nombre):esc(d.nombre)}</span></small><b>${$$(d.monto)}</b><em>${per&&!sin?"Efectivo · ":""}${d.n} ${d.n===1?"pago":"pagos"}</em></div>`};
 const Dd=(D.destinos||[]),Lq=(D.liquidar||[]),tq=Lq.reduce((t,x)=>t+ +x.monto,0);
 el.innerHTML=`<h3>¿Dónde entró el dinero?</h3>${Dd.length?`<div class="fqg">${Dd.map(it).join("")}</div>`:'<p class="hint">Sin cobros en este periodo.</p>'}`+
  (Lq.length?`<div class="fqq"><small>🚚 Falta que liquiden las paqueterías</small><b>${$$(tq)}</b><span>${Lq.map(x=>esc(x.empresa)+" "+$$(x.monto)+(x.n>1?" ("+x.n+")":"")).join(" · ")}</span></div>`:"")+
  (Dd.some(d=>!d.clave)?'<p class="hint" style="margin:8px 0 0">«Sin anotar» = cobros de antes o donde no se eligió. Desde ahora cada venta y abono pide «Lo recibió» o «Entró a».</p>':"")}
function pintar(){
 const c=calc();
 $("vEnt").textContent="+"+$$(c.entro);$("vSal").textContent="−"+$$(c.salV);
 const q=$("vQue");q.textContent=$n(c.queda);q.classList.toggle("neg",c.queda<0);
 const bn=$("vRes");bn.className="fzb "+(c.puse<=0?"":c.res>=0?"ok":"mal");
 bn.innerHTML=c.puse<=0?`<span class="fzi">i</span><p>Sin inversión propia en este periodo.</p>`:c.res>=0?`<span class="fzi">✓</span><p>Ya recuperaste tu inversión. Ganancia: <b>${$$(c.res)}</b></p>`:`<span class="fzi">!</span><p>Te faltan <b>${$$(-c.res)}</b> para recuperar tu inversión</p>`;
 pintarDn();
 $("vDeu").innerHTML=`<div><span>Inversión</span><b>${$$(c.puse)}</b></div><a href="#cue"><span>CxP · Por pagar</span><b>${$$(c.debo)}</b></a><a href="#cue"><span>CxC · Por cobrar</span><b>${$$(c.deben)}</b></a>`;
 deudas();
 const cat={};S.M.filter(esSal).forEach(m=>{const k=(m.categoria||"Otros").trim()||"Otros";cat[k]=(cat[k]||0)+ +m.monto});
 let it=Object.entries(cat).sort((a,b)=>b[1]-a[1]);if(it.length>6){const o=it.slice(6).reduce((t,x)=>t+x[1],0);it=it.slice(0,6);it.push(["Otros",o])}
 $("vGraf").innerHTML=donut(it);
 $("fBar").querySelectorAll("[data-q]").forEach(b=>b.classList.toggle("on",b.dataset.q===S.q));
 lista();informe()}

function abonosPeriodo(){const q=norm($("mQ").value),R=[];
 (S.D||[]).filter(d=>!d.pag).forEach(d=>d.ab.forEach(a=>{if(a.ini)return;const dia=diaDe(a);if(dia<S.desde||dia>S.hasta)return;if(q&&!norm(d.quien+" "+d.conc+" "+(a.met||"")).includes(q))return;R.push({d,a,dia,ts:new Date(a.f).getTime()})}));
 return R.sort((x,y)=>y.ts-x.ts)}
/* Movimientos · diseño «B · por día con totales» (elegido por el dueño, 28 dic 2026) */
const EN=localStorage.getItem("dms_lang")==="en";
function diaTxt(k){const h=ymd(new Date()),a=ymd(new Date(Date.now()-864e5));if(k===h)return EN?"Today":"Hoy";if(k===a)return EN?"Yesterday":"Ayer";
 const d=new Date(k+"T12:00:00");return EN?d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})+(k.slice(0,4)!==h.slice(0,4)?", "+k.slice(0,4):""):["dom","lun","mar","mié","jue","vie","sáb"][d.getDay()]+" "+d.getDate()+" "+["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"][d.getMonth()]+(k.slice(0,4)!==h.slice(0,4)?" "+k.slice(0,4):"")}
const sgn=n=>(n<0?"−":"+")+$$(Math.abs(n));
function porDia(R,fila){let html="",cur=null,grp=[];
 const cerrar=()=>{if(!grp.length)return;const net=grp.reduce((t,r)=>t+r.n,0);html+=`<div class="fdh"><span>${diaTxt(cur)}</span><b class="${net<0?"neg":"pos"}">${sgn(net)}</b></div><div class="fdg">${grp.map(fila).join("")}</div>`;grp=[]};
 R.forEach(r=>{if(r.dia!==cur){cerrar();cur=r.dia}grp.push(r)});cerrar();return html}
const filaMv=(ti,sub,am,cls,attr,tag)=>`<div class="fmv"${attr||""}><span class="fic ${cls}">${cls==="pos"?"+":"−"}</span><span class="ftx"><b>${ti}</b><small>${sub}</small>${tag||""}</span><b class="fam ${cls}">${am}</b></div>`;
function filasMv(f,q){const R=[];
 S.M.forEach(m=>{const ent=m.tipo==="ingreso";const esV=ent&&/^venta/i.test(m.categoria||""),esP=!ent&&/salari|viátic|viatic/i.test(m.categoria||"");if(f==="in"&&(!ent||esV)||f==="ven"&&!esV||f==="out"&&(ent||esP)||f==="pers"&&!esP)return;if(q&&!norm((m.categoria||"")+" "+(m.descripcion||"")).includes(q))return;
  R.push({k:"m",m,dia:String(m.fecha).slice(0,10),n:ent?+m.monto:-m.monto,ts:m.created_at?new Date(m.created_at).getTime():0})});
 if(f==="all"||f==="ven")S.VD.forEach((v,i)=>{if(q&&!norm("venta "+v.numero+" "+(v.cliente||"")+" "+(v.metodo||"")+" "+(v.clase==="abono"?"abono":v.clase==="pagado"?"pendiente entrega":"")).includes(q))return;R.push({k:"v",v,dia:String(v.dia).slice(0,10),n:Math.round(+v.monto*100)/100,ts:-i})});
 /* Igual que Resumen (fin_ventas_mensuales): la venta cuenta sin el envío y las devoluciones restan o suman su diferencia (pedido del dueño 28 dic 2026: que cuadre con «Queda en caja») */
 if(f==="all"||f==="ven")(S.DV||[]).forEach(d=>{if(q&&!norm("devolucion cambio "+d.numero+" "+(d.venta_numero||"")+" "+(d.cliente_nombre||"")).includes(q))return;R.push({k:"d",d,dia:String(d.fecha).slice(0,10),n:Math.round((+d.monto_nuevo-+d.monto_devuelto)*100)/100,ts:d.created_at?new Date(d.created_at).getTime():0})});
 R.sort((a,b)=>a.dia===b.dia?b.ts-a.ts:(b.dia>a.dia?1:-1));
 return R}
function lista(){
 const q=norm($("mQ").value);
 $("mSg").querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.t===S.f));
 if(S.f==="abo"){const A=abonosPeriodo().map(x=>({...x,n:x.a.m})),tot=A.reduce((t,x)=>t+x.a.m,0),deben=(S.D||[]).filter(d=>!d.pag&&d.pend).reduce((t,d)=>t+d.debe,0);
  $("mL").innerHTML=`<div class="fsum"><div><span>Recibido</span><b class="pos">${$$(tot)}</b></div><div><span>Abonos</span><b>${A.length}</b></div><div><span>Todavía deben</span><b class="neg">${$$(deben)}</b></div></div>`+
  (A.length?porDia(A.slice(0,300),({d,a})=>filaMv(esc(DAY.nom?DAY.nom(d.quien):d.quien),`${esc(d.conc)} · ${esc(a.met||"")}`,"+"+$$(a.m),"pos",` data-dv="${d.key}"`,`<span class="ftag${a.queda>0?"":" ok"}">${d.cancel?"Apartado cancelado":a.queda>0?"Le queda "+$$(a.queda):"Pagó todo ✓"}</span>`)):`<div class="empty">No hay abonos en este periodo.</div>`);return}
 const R=filasMv(S.f,q),cajaDe=X=>{const e=X.filter(r=>r.n>0).reduce((t,r)=>t+r.n,0),s=X.filter(r=>r.n<0).reduce((t,r)=>t-r.n,0),c=X.filter(r=>r.k==="m"&&r.n<0&&r.m.origen==="propio").reduce((t,r)=>t-r.n,0);return {e,s,c,caja:e-(s-c)}};
 const {e:ent,s:sal,c:cred,caja}=cajaDe(R),filt=S.f!=="all"||!!q,cajaT=filt?cajaDe(filasMv("all","")).caja:caja;
 /* «Queda en caja» = lo que entró menos lo que salió de las ventas (lo pagado a crédito no sale de la caja), igual que en Resumen. Con un filtro o búsqueda el tercer recuadro es «Neto de lo filtrado» y abajo la caja de verdad (pedido del dueño 28 dic 2026: en Ventas salía otra «Queda en caja») */
 $("mL").innerHTML=`<div class="fsum"><div><span>Entró</span><b class="pos">${$$(ent)}</b></div><div><span>Salió</span><b class="neg">${$$(sal)}</b>${cred>0.004?`<small>${$$(cred)} a crédito</small>`:""}</div><div><span>${filt?"Neto":"Queda en caja"}</span><b class="${caja<0?"neg":""}">${$n(caja)}</b></div></div>${filt?`<div class="fcja"><span>Queda en caja <small>(todos los movimientos)</small></span><b class="${cajaT<0?"neg":""}">${$n(cajaT)}</b></div>`:""}`+
 (R.length?porDia(R.slice(0,200),r=>{
  if(r.k==="v"){const v=r.v,qu=v.clase==="abono"?"abono · pend. pago":v.clase==="pagado"?"pagado · falta entregar":v.clase==="inicial"?"pago inicial · pend. pago":"del sistema de ventas";return filaMv(`${v.clase==="abono"?"Abono · venta":"Venta"} #${v.numero}${v.cliente?" · "+esc(DAY.nom?DAY.nom(v.cliente):v.cliente):""}`,`${v.metodo?esc(v.metodo)+" · ":""}${qu}`,"+"+$$(r.n),"pos")}
  if(r.k==="d"){const d=r.d,po=r.n>0;return filaMv(`${d.tipo==="cambio"?"Cambio":"Devolución"} #${d.numero}${d.cliente_nombre?" · "+esc(DAY.nom?DAY.nom(d.cliente_nombre):d.cliente_nombre):""}`,d.venta_numero?`de la venta #${d.venta_numero}`:"devolución",(po?"+":"−")+$$(Math.abs(r.n)),po?"pos":"neg")}
  const m=r.m,e=m.tipo==="ingreso";return filaMv(esc(m.categoria||(e?"Entrada":"Salida")),[m.descripcion?esc(m.descripcion):"",e?"":(m.origen==="propio"?"a crédito":"de las ventas")].filter(Boolean).join(" · ")||"&nbsp;",(e?"+":"−")+$$(+m.monto),e?"pos":"neg",` data-id="${m.id}"`)})
  +(R.length>200?`<p class="hint">Mostrando 200 de ${R.length}. Usa el buscador o acorta el periodo.</p>`:""):`<div class="empty card">No hay movimientos.</div>`)}

function anotar(m){
 m=m||{tipo:"gasto",fecha:ymd(new Date()),categoria:"",descripcion:"",monto:"",origen:"ventas"};
 let ent=m.tipo==="ingreso",or=m.origen==="propio"?"propio":"ventas";
 const d=modal(m.id?"Editar movimiento":"Anotar",`
  <div class="tp" id="aT"><button type="button" data-e="0" class="${ent?"":"on"}">Salió dinero</button><button type="button" data-e="1" class="${ent?"on":""}">Entró dinero</button></div>
  <div class="fg"><div><label>Monto ($)</label><input name="mo" type="number" min="0.01" step="0.01" inputmode="decimal" value="${m.monto}"${m.id?"":" autofocus"}></div><div><label>Fecha</label><input name="f" type="date" value="${m.fecha}"></div>
  <div class="full"><label>¿En qué? <small>(elige o escribe)</small></label><input name="c" list="dlC" maxlength="60" value="${esc(m.categoria)}"><datalist id="dlC"></datalist><div class="chs" id="aCh"></div></div>
  <div class="full" id="aO"><label>¿De dónde salió el dinero?</label><div class="tp" id="aOr"><button type="button" data-o="ventas" class="${or==="ventas"?"on":""}">De las ventas</button><button type="button" data-o="propio" class="${or==="propio"?"on":""}">Crédito</button></div></div>
  <div class="full hidden" id="aB"><label id="aBl">¿Por el banco?</label><div class="chs fbk" id="aBk"></div></div>
  <div class="full"><label>Nota <small>(opcional)</small></label><input name="d" maxlength="160" value="${esc(m.descripcion||"")}"></div></div><div class="err2" id="aE" role="alert"></div>`,
  {foot:`${m.id?'<button class="btn g" id="aDel" style="color:var(--bad);margin-right:auto">Eliminar</button>':""}<button class="btn g" data-x>Cancelar</button><button class="btn" id="aOk">Guardar</button>`});
 if(m.id)setTimeout(()=>{try{document.activeElement.blur()}catch(e){}},0);
 function marcaC(){const v=(d.q("[name=c]").value||"").trim().toLowerCase();d.el.querySelectorAll("#aCh [data-c]").forEach(b=>b.classList.toggle("on",b.dataset.c.toLowerCase()===v))}
 const ref=()=>{d.q("#dlC").innerHTML=(ent?CAT_IN:CAT_OUT).map(c=>`<option>${esc(c)}`).join("");d.q("#aO").style.display=ent?"none":"";const cs=ent?CAT_IN:CAT_OUT;d.q("#aCh").innerHTML=cs.map(c=>`<button type="button" data-c="${esc(c)}">${esc(c)}</button>`).join("");marcaC();d.el.querySelectorAll("#aT button").forEach(b=>b.classList.toggle("on",(b.dataset.e==="1")===ent))};ref();
 /* «¿En qué?»: se marca la opción elegida (diseño «A · cuadros parejos de 2 en fila», elegido por el dueño 30 dic 2026) */
 d.q("#aCh").addEventListener("click",e=>{const b=e.target.closest("[data-c]");if(b){d.q("[name=c]").value=b.dataset.c;marcaC()}});
 d.q("[name=c]").addEventListener("input",marcaC);
 d.q("#aT").addEventListener("click",e=>{const b=e.target.closest("[data-e]");if(!b)return;ent=b.dataset.e==="1";ref()});
 d.q("#aOr").addEventListener("click",e=>{const b=e.target.closest("[data-o]");if(!b)return;or=b.dataset.o;d.el.querySelectorAll("#aOr button").forEach(x=>x.classList.toggle("on",x===b))});
 /* banco de donde salió / a donde entró (para Bancos · conciliación, migración 149) */
 let bk=m.banco||"";const bkP=()=>{const DL=(window.DIN&&DIN.lista())||{},L=DL.cuentas||[],PR=DL.personas||[];d.q("#aB").classList.toggle("hidden",!L.length&&!PR.length);d.q("#aBl").textContent=ent?"¿Entró a?":"¿Salió de?";
  d.q("#aBk").innerHTML=[`<button type="button" data-bk="" class="${bk?"":"on"}">Sin indicar</button>`].concat(PR.map(p=>{const k="efectivo:"+p.id;return `<button type="button" data-bk="${esc(k)}" class="${bk===k?"on":""}">Efectivo · ${esc(pNom(p))}</button>`})).concat(L.map(c=>{const k=c.banco+(c.numero?" · "+c.numero:"");return `<button type="button" data-bk="${esc(k)}" class="${bk===k?"on":""}">${esc(String(c.banco).replace(/^banco\s+/i,""))}${c.numero?" ·"+esc(c.numero):""}</button>`})).join("")};
 if(window.DIN)DIN.cargar().then(bkP).catch(()=>{});
 d.q("#aBk").addEventListener("click",e=>{const b=e.target.closest("[data-bk]");if(!b)return;bk=b.dataset.bk;d.el.querySelectorAll("#aBk button").forEach(x=>x.classList.toggle("on",x===b))});
 d.q("#aT").addEventListener("click",()=>{if(window.DIN&&DIN.lista())bkP()});
 const g=n=>d.q(`[name=${n}]`).value.trim();
 d.q("#aOk").onclick=async()=>{const mo=Number(g("mo"));if(!(mo>0)){d.q("#aE").textContent="Escribe un monto mayor a cero.";return}if(!g("f")){d.q("#aE").textContent="Elige la fecha.";return}if(!g("c")){d.q("#aE").textContent="Escribe en qué fue.";return}
  const row={tipo:ent?"ingreso":(m.tipo&&m.tipo!=="ingreso"?m.tipo:"gasto"),fecha:g("f"),monto:r2(mo),categoria:g("c"),descripcion:g("d")||null,origen:ent?"ventas":or,banco:bk||null};
  const ok=await espera(async()=>{const {error}=m.id?await db.from("fin_movimientos").update(row).eq("id",m.id):await db.from("fin_movimientos").insert({...row,metodo:bk&&!/^efectivo:/.test(bk)?"Transferencia":"Efectivo",creado_por:me.id});if(error)throw new Error(error.message);return true});
  if(ok){d.close();toast("Guardado");await refrescar()}};
 const del=d.q("#aDel");if(del)del.onclick=async()=>{if(!await pedirClave("Vas a eliminar este movimiento."))return;
  const ok=await espera(async()=>{const {error}=await db.from("fin_movimientos").delete().eq("id",m.id);if(error)throw new Error(error.message);return true});if(ok){d.close();toast("Eliminado");await refrescar()}}}


/* ---------- Cuentas: CxC (cuentas por cobrar) y CxP (cuentas por pagar), pedido del dueño 28 dic 2026 ---------- */
let DF="t";
function deudas(){
 const A=(S.D||[]).filter(d=>d.pend&&(d.k!=="c"||d.c.estado==="pendiente")),cc=A.filter(d=>!d.pag),cp=A.filter(d=>d.pag),sm=L=>L.reduce((s,d)=>s+(+d.debe||0),0);
 const P=DF==="c"?cc:DF==="p"?cp:A;
 const fl=`<div class="fcx" id="dF"><button type="button" id="dImg" class="dimg" title="Informe en imagen" aria-label="Informe en imagen">🖼️</button>${[["t","Todas",A.length,""],["c","CxC · Por cobrar",cc.length,$$(sm(cc))],["p","CxP · Por pagar",cp.length,$$(sm(cp))]].map(x=>`<button type="button" data-df="${x[0]}" class="${DF===x[0]?"on":""}"><span>${x[1]}</span>${x[3]?`<b>${x[3]}</b>`:`<b>${x[2]}</b>`}</button>`).join("")}</div>`;
 $("dFx").innerHTML=fl;$("dL").innerHTML=(!P.length?`<div class="empty">No hay cuentas pendientes.</div>`:P.map(d=>{const venc=d.vence&&d.vence<hoy(),pc=d.total>0?Math.min(100,Math.round(d.abon/d.total*100)):0;
  return `<div class="rw dc ${d.pag?"d-o":"d-c"}" data-dv="${d.key}"><div class="ti"><b><span>${d.pag?"CxP":"CxC"}</span> · ${esc(d.k==="c"?d.quien:(DAY.nom?DAY.nom(d.quien):d.quien))}</b><small>${esc(d.conc)}${d.k==="v"?" · cobro pendiente":""}${d.vence?" · vence "+fdate(d.vence):""}${venc?' · <span class="neg">vencida</span>':""}</small><div class="fbar"><i style="width:${pc}%"></i></div><small>${d.abon>0?`${d.pag?"Pagaste":"Abonó"} ${$$(d.abon)} de ${$$(d.total)}${d.n?" · "+d.n+(d.n===1?" abono":" abonos"):""}`:(d.pag?"Sin pagos todavía":"Sin abonos todavía")}</small></div><div class="am2"><b class="${d.pag?"neg":"pos"}">${$$(d.debe)}</b></div>${d.k==="c"?`<button class="btn sm" data-ab="${d.c.id}">${d.pag?"Abonar":"Cobrar"}</button>${ESP?`<button class="btn g sm" data-ed="${d.c.id}">Editar</button>`:""}`:`<button class="btn sm" data-abd="${d.key}">Abonar</button>`}</div>`}).join(""))}
$("dFx").addEventListener("click",e=>{const df=e.target.closest("[data-df]");if(df){DF=df.dataset.df;deudas()}});
$("dL").addEventListener("click",e=>{const be=e.target.closest("[data-ed]");if(be){if(!ESP)return;const c=S.C.find(x=>x.id===be.dataset.ed);if(!c)return;
 const d=modal(c.tipo==="pagar"?"Editar cuenta por pagar":"Editar cuenta por cobrar",`<div class="fg"><div class="full"><label>¿A quién?</label><input name="t" maxlength="80" value="${esc(c.tercero||"")}"></div><div><label>Monto total ($)</label><input name="m" type="number" min="0.01" step="0.01" inputmode="decimal" value="${c.monto}"></div><div><label>Vence <small>(opcional)</small></label><input name="v" type="date" value="${c.vence||""}"></div><div class="full"><label>Nota <small>(opcional)</small></label><input name="c" maxlength="120" value="${esc(c.concepto||"")}"></div></div><p class="hint">Ya se ha abonado ${$$(c.abonado)}.</p><div class="err2" id="edE" role="alert"></div>`,{foot:'<button class="btn g" id="edDel" style="color:var(--bad);margin-right:auto">Eliminar</button><button class="btn g" data-x>Cancelar</button><button class="btn" id="edOk">Guardar</button>'});
 const g=n=>d.q(`[name=${n}]`).value.trim();
 d.q("#edOk").onclick=async()=>{const mo=r2(Number(g("m")));if(!g("t")){d.q("#edE").textContent="Escribe a quién.";return}if(!(mo>0)||mo<c.abonado){d.q("#edE").textContent="El monto debe ser mayor a cero y no menor a lo ya abonado ("+$$(c.abonado)+").";return}
  const ok=await espera(async()=>{const upd={tercero:g("t"),monto:mo,vence:g("v")||null,concepto:g("c")||null};if(mo<=c.abonado+0.004)upd.estado="pagada";const {error}=await db.from("fin_cuentas").update(upd).eq("id",c.id);if(error)throw new Error(error.message);return true});if(ok){d.close();toast("Guardado");await refrescar()}};
 d.q("#edDel").onclick=async()=>{if(!await pedirClave("Vas a eliminar esta cuenta."))return;const ok=await espera(async()=>{const {error}=await db.from("fin_cuentas").delete().eq("id",c.id);if(error)throw new Error(error.message);return true});if(ok){d.close();toast("Eliminada");await refrescar()}};return}
 const bd=e.target.closest("[data-abd]");if(bd){const d=S.D.find(x=>x.key===bd.dataset.abd);if(d)abonar(d);return}
 const b=e.target.closest("[data-ab]");if(!b){const r=e.target.closest("[data-dv]");if(r){const d=S.D.find(x=>x.key===r.dataset.dv);if(d)ventana(d)}return}
 const c=S.C.find(x=>x.id===b.dataset.ab);if(c)abonarCuenta(c)});
function abonarCuenta(c){const sal=r2(c.monto-c.abonado),pag=c.tipo==="pagar";
 const d=modal(pag?"Abonar · cuenta por pagar":"Registrar cobro",`<p style="margin-top:0"><b>${esc(c.tercero)}</b> · saldo ${$$(sal)}</p><label>Monto ($)</label><input name="a" type="number" min="0.01" step="0.01" max="${sal}" value="${sal}" inputmode="decimal"><p class="hint">${pag?"Se anota como salida de las ventas.":"Se anota como entrada."}</p><div class="err2" id="abE" role="alert"></div>`,{foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="abOk">Guardar</button>'});
 d.q("#abOk").onclick=async()=>{const a=r2(Number(d.q("[name=a]").value));if(!(a>0)||a>sal){d.q("#abE").textContent="El monto debe ser mayor a cero y no pasar de "+$$(sal);return}
  const ok=await espera(async()=>{const {error}=await db.rpc("abonar_cuenta",{p_id:c.id,p_monto:a});if(error)throw new Error(error.message);return true});if(ok){d.close();toast("Guardado");await refrescar()}}}
/* Informe en imagen «A · estado de cuenta (tabla)» (elegido por el dueño el 30 dic 2026): «Me deben» (CxC) y «Le debo» (CxP) por separado */
async function imagenDeudas(L,pag){
 const W=640,KK=2,PX=28,fam='"DM Sans",Arial,sans-serif',col=pag?"#B3261E":"#2E7D4F";
 try{await document.fonts.ready}catch(e){}
 L=L.slice().sort((a,b)=>(+b.debe||0)-(+a.debe||0));
 const tot=r2(L.reduce((t,d)=>t+(+d.debe||0),0)),HH=124,TH=40,RH=58,FH=70,H=HH+TH+Math.max(1,L.length)*RH+FH+18;
 const cv=document.createElement("canvas");cv.width=W*KK;cv.height=H*KK;const x=cv.getContext("2d");x.scale(KK,KK);
 const esp=v=>{try{x.letterSpacing=v}catch(e){}};
 const cut=(t,mw)=>{t=String(t);if(x.measureText(t).width<=mw)return t;while(t.length>1&&x.measureText(t+"…").width>mw)t=t.slice(0,-1);return t+"…"};
 const txt=(t,a,b,f,c,al)=>{x.font=f;x.fillStyle=c;x.textAlign=al||"left";x.fillText(t,a,b)};
 x.fillStyle="#fff";x.fillRect(0,0,W,H);
 x.fillStyle="#662C42";x.fillRect(0,0,W,HH);
 esp("2px");txt("DAYMAR JEWELRY",PX,38,"700 11px "+fam,"#E2B45A");esp("0px");
 txt(pag?"Cuentas por pagar":"Cuentas por cobrar",PX,70,"700 25px "+fam,"#fff");
 const f=new Date(),fe=f.toLocaleDateString("es-SV",{day:"numeric",month:"short",year:"numeric"}).replace(".","");
 txt("Al "+fe,PX,95,"400 12.5px "+fam,"rgba(255,255,255,.82)");
 txt("TOTAL",W-PX,38,"600 11px "+fam,"rgba(255,255,255,.82)","right");
 txt($$(tot),W-PX,74,"700 31px "+fam,"#fff","right");
 txt(L.length+(L.length===1?" cuenta":" cuentas"),W-PX,95,"400 12px "+fam,"rgba(255,255,255,.82)","right");
 const cT=W-PX-196,cA=W-PX-98,cD=W-PX;let y=HH+28;
 esp("1px");["NOMBRE","TOTAL","ABONADO","DEBE"].forEach((h,i)=>txt(h,[PX,cT,cA,cD][i],y,"700 10.5px "+fam,"#8A7B80",i?"right":"left"));esp("0px");
 y=HH+TH;
 if(!L.length){txt("No hay cuentas pendientes.",PX,y+34,"400 14px "+fam,"#8A7B80")}
 L.forEach((d,i)=>{const nm=d.k==="c"?d.quien:(DAY.nom?DAY.nom(d.quien):d.quien),venc=d.vence&&d.vence<hoy();
  x.font="700 15px "+fam;txt(cut(nm,cT-PX-110),PX,y+25,"700 15px "+fam,"#2B1D22");
  x.font="400 12px "+fam;const sub=d.conc+(d.vence?" · vence "+fdate(d.vence):"");txt(cut(sub,cT-PX-110),PX,y+43,"400 12px "+fam,venc?"#B3261E":"#8A7B80");
  txt($$(d.total),cT,y+33,"400 13px "+fam,"#8A7B80","right");txt($$(d.abon),cA,y+33,"400 13px "+fam,"#8A7B80","right");
  txt($$(d.debe),cD,y+33,"700 15.5px "+fam,col,"right");
  x.fillStyle="#EEE7EA";x.fillRect(PX,y+RH-1,W-2*PX,1);y+=RH});
 y+=Math.max(0,(L.length?0:RH));
 txt(pag?"Total por pagar":"Total por cobrar",PX,y+40,"700 16px "+fam,"#2B1D22");txt($$(tot),W-PX,y+40,"700 17px "+fam,col,"right");
 return await new Promise(ok=>cv.toBlob(ok,"image/png"))}
$("dFx").addEventListener("click",e=>{if(e.target.closest("#dImg"))informeImg()});
function informeImg(){
 const A=(S.D||[]).filter(d=>d.pend&&(d.k!=="c"||d.c.estado==="pendiente")),cc=A.filter(d=>!d.pag),cp=A.filter(d=>d.pag),sm=L=>$$(L.reduce((s,d)=>s+(+d.debe||0),0));
 const m=modal("Informe en imagen",`<p class="hint" style="margin:0 0 12px">Elige cuál quieres. La imagen se copia para pegarla en WhatsApp.</p><div class="g2i" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button type="button" class="btn g" data-ii="c" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:76px;white-space:normal"><b style="display:block;font-size:16px">Cuentas por cobrar</b><small style="display:block;font-weight:500;opacity:.8">CxC · ${sm(cc)}</small></button><button type="button" class="btn g" data-ii="p" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:76px;white-space:normal"><b style="display:block;font-size:16px">Cuentas por pagar</b><small style="display:block;font-weight:500;opacity:.8">CxP · ${sm(cp)}</small></button></div>`,{foot:'<button class="btn g" data-x>Cerrar</button>'});
 m.el.addEventListener("click",e=>{const b=e.target.closest("[data-ii]");if(!b)return;const pag=b.dataset.ii==="p";m.close();
  const gen=imagenDeudas(pag?cp:cc,pag).then(bl=>{if(!bl)throw new Error("No se pudo generar la imagen");return bl});gen.catch(()=>{});copiarImagen(gen)})}
$("dNew").onclick=()=>{let pag=false;
 const d=modal("Nueva cuenta",`<div class="tp" id="dT"><button type="button" data-p="0" class="on">CxC · Por cobrar</button><button type="button" data-p="1">CxP · Por pagar</button></div><div class="fg"><div class="full"><label>¿A quién?</label><input name="t" maxlength="80"></div><div><label>Monto ($)</label><input name="m" type="number" min="0.01" step="0.01" inputmode="decimal"></div><div><label>Vence <small>(opcional)</small></label><input name="v" type="date"></div><div class="full"><label>Nota <small>(opcional)</small></label><input name="c" maxlength="120"></div></div><div class="err2" id="dE" role="alert"></div>`,{foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="dOk">Guardar</button>'});
 d.q("#dT").addEventListener("click",e=>{const b=e.target.closest("[data-p]");if(!b)return;pag=b.dataset.p==="1";d.el.querySelectorAll("#dT button").forEach(x=>x.classList.toggle("on",x===b))});
 d.q("#dOk").onclick=async()=>{const g=n=>d.q(`[name=${n}]`).value.trim(),mo=Number(g("m"));if(!g("t")){d.q("#dE").textContent="Escribe a quién.";return}if(!(mo>0)){d.q("#dE").textContent="Escribe un monto mayor a cero.";return}
  const ok=await espera(async()=>{const {error}=await db.from("fin_cuentas").insert({tipo:pag?"pagar":"cobrar",tercero:g("t"),concepto:g("c")||null,monto:r2(mo),vence:g("v")||null});if(error)throw new Error(error.message);return true});if(ok){d.close();toast("Guardado");await refrescar()}}};

/* ---------- Informes ---------- */
const mkey=d=>String(d).slice(0,7);
const mes=k=>{const [y,m]=k.split("-");return["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"][+m-1]+" "+y.slice(2)};
function porMes(){
 const o={};const g=k=>o[k]=o[k]||{e:0,s:0};
 S.V.forEach(x=>{g(mkey(x.mes)).e+=+x.ventas});
 S.M.forEach(m=>{const r=g(mkey(m.fecha));if(m.tipo==="ingreso")r.e+=+m.monto;else if(m.origen!=="propio")r.s+=+m.monto});
 return Object.keys(o).sort().map(k=>[k,o[k].e,o[k].s,o[k].e-o[k].s])}
function porCat(){const cat={};S.M.filter(esSal).forEach(m=>{const k=(m.categoria||"Otros").trim()||"Otros";cat[k]=(cat[k]||0)+ +m.monto});return Object.entries(cat).sort((a,b)=>b[1]-a[1])}
function informe(){
 const c=calc(),cats=porCat(),tot=cats.reduce((t,x)=>t+x[1],0),pm=porMes(),t=(rows)=>rows.map(r=>`<tr>${r.map((x,i)=>`<${i?"td class=\"n\"":"td"}>${x}</${i?"td":"td"}>`).join("")}</tr>`).join("");
 $("iDoc").innerHTML=`<h3>Informe de finanzas</h3><p class="mn">Del ${fdate(S.desde)} al ${fdate(S.hasta)}</p>
 <h4>Resumen</h4><table class="tb"><tbody>${t([["Entró (ventas y otros ingresos)",$$(c.entro)],["Salió de las ventas","−"+$$(c.salV)],["<b>Queda en caja</b>","<b>"+$n(c.queda)+"</b>"],["Inversión (crédito)",$$(c.puse)],["<b>Recuperado (caja − inversión)</b>","<b>"+$n(c.res)+"</b>"],["Cuentas por pagar (CxP)",$$(c.debo)],["Cuentas por cobrar (CxC)",$$(c.deben)]])}</tbody></table>
 <h4>En qué se fue el dinero</h4><table class="tb"><tbody>${cats.length?t(cats.map(([n,v])=>[esc(n),$$(v)+" · "+(tot?(v/tot*100).toFixed(0):0)+"%"])):'<tr><td>Sin salidas</td></tr>'}</tbody></table>
 <h4>Mes por mes</h4><table class="tb"><thead><tr><th>Mes</th><th class="n">Entró</th><th class="n">Salió</th><th class="n">Queda</th></tr></thead><tbody>${pm.length?t(pm.map(([k,e,s,q])=>[mes(k),$$(e),$$(s),$n(q)])):'<tr><td colspan="4">Sin datos</td></tr>'}</tbody></table>`}
$("iPr").onclick=()=>{document.body.classList.add("imp");setTimeout(()=>{window.print();document.body.classList.remove("imp")},50)};
$("iXls").onclick=()=>{const c=calc();excel("finanzas-informe",[
 {n:"Resumen",c:[["Concepto",38],["Monto",16,"money"]],f:[["Entró (ventas y otros ingresos)",c.entro],["Salió de las ventas",c.salV],["Queda en caja",c.queda],["Inversión",c.puse],["Recuperado",c.res],["Cuentas por pagar (CxP)",c.debo],["Cuentas por cobrar (CxC)",c.deben]]},
 {n:"Por categoría",c:[["Categoría",30],["Monto",14,"money"]],f:porCat()},
 {n:"Mes por mes",c:[["Mes",12],["Entró",14,"money"],["Salió",14,"money"],["Queda",14,"money"]],f:porMes().map(r=>[mes(r[0]),r[1],r[2],r[3]])},
 {n:"Movimientos",c:[["Fecha",12],["Entró / Salió",14],["En qué",26],["Nota",36],["Monto",12,"money"],["De dónde salió",20]],f:S.M.map(m=>[m.fecha,m.tipo==="ingreso"?"Entró":"Salió",m.categoria||"",m.descripcion||"",+m.monto,m.tipo==="ingreso"?"":(m.origen==="propio"?"Crédito":"De las ventas")])},
 {n:"CxC y CxP",c:[["Tipo",18],["Persona",26],["Nota",30],["Monto",12,"money"],["Abonado",12,"money"],["Saldo",12,"money"],["Vence",12]],f:S.C.filter(x=>x.estado==="pendiente").map(x=>[x.tipo==="pagar"?"CxP · Por pagar":"CxC · Por cobrar",x.tercero,x.concepto||"",+x.monto,+x.abonado,+x.monto-+x.abonado,x.vence||""])}])};

async function refrescar(){await espera(async()=>{await cargar();return true});pintar()}
$("aNew").onclick=()=>anotar();
/* Cuentas de banco para transferencias · opción «C · botón 🏦» elegida por el dueño (28 dic 2026).
   Se guardan en config_negocio.cuentas_banco ([{banco,tipo,numero,titular,logo}]) y cuentas_contacto ({correo,whatsapp});
   las cambia el dueño o un principal; cualquiera en Finanzas las copia. El logo de cada banco lo sube el dueño (imagen pequeña guardada en la lista).
   «Imagen» arma «Cuentas oficiales de DAYMAR JEWELRY» (diseño «3 · tarjetas de banco», elegido por el dueño). */
const BCOL=["#1f6f43","#1d4ea8","#6B2D3E","#C9973F","#d9822b","#4a6fa5"];
const bcol=t=>{let h=0;for(const ch of String(t||"B"))h=(h*31+ch.charCodeAt(0))>>>0;return BCOL[h%BCOL.length]};
const tipoTxt=c=>c.tipo?(c.tipo==="Otra"?"":"Cuenta de "+(c.tipo==="Ahorro"?"ahorro":c.tipo.toLowerCase())):"";
const txtCuenta=c=>[c.banco+(tipoTxt(c)?" · "+tipoTxt(c):""),"N.º "+c.numero,c.titular?"A nombre de: "+c.titular:""].filter(Boolean).join("\n");
async function copiarT(t,ok){try{await navigator.clipboard.writeText(t)}catch(e){const a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();try{document.execCommand("copy")}catch(e2){}a.remove()}toast(ok)}
async function leerBancos(){const {data,error}=await db.from("config_negocio").select("cuentas_banco,cuentas_contacto").eq("id",1).maybeSingle();if(error)throw error;
 return {L:Array.isArray(data&&data.cuentas_banco)?data.cuentas_banco:[],K:(data&&data.cuentas_contacto)||{}}}
async function guardarBancos(o){const {error}=await db.from("config_negocio").update(o).eq("id",1);if(error)throw new Error(/cuentas_/.test(error.message)?"Falta actualizar la base de datos. Intenta de nuevo en unos minutos.":error.message)}
/* logo del banco: la imagen que elige el dueño se reduce a 120 px (fondo blanco) para guardarla dentro de la lista */
const leerLogo=file=>new Promise((ok,ko)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const S=120,c=document.createElement("canvas");c.width=c.height=S;const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,S,S);
 const r=Math.min(S/im.width,S/im.height)*.92;x.drawImage(im,(S-im.width*r)/2,(S-im.height*r)/2,im.width*r,im.height*r);URL.revokeObjectURL(u);ok(c.toDataURL("image/png"))};im.onerror=()=>{URL.revokeObjectURL(u);ko(new Error("No se pudo leer la imagen"))};im.src=u});
/* logos «-mono» (sin fondo, de un solo color): versión blanca sobre colores oscuros (pedido del dueño 30 dic 2026) */
const lumC=h=>{h=String(h||"").replace("#","");if(h.length===3)h=h.replace(/./g,"$&$&");const n=parseInt(h.slice(0,6),16);if(isNaN(n))return 0;const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(n>>16&255)+.7152*f(n>>8&255)+.0722*f(n&255)};
const logoU=(c,fondo)=>/-mono\.png$/i.test(c.logo||"")&&lumC(fondo)<=.35?c.logo.replace(/-mono\.png$/i,"-mono-w.png"):c.logo;
const logoH=(c,cls)=>c.logo?`<img class="${cls} bkimg" src="${esc(logoU(c,c.color||"#fff"))}" alt="" style="background:${esc(c.color||"#fff")}">`:`<span class="${cls}" style="background:${esc(c.color||bcol(c.banco))}">${esc((c.banco||"B").trim()[0].toUpperCase())}</span>`;
/* Imagen «Cuentas oficiales de DAYMAR JEWELRY» · diseño «3 · tarjetas de banco» elegido por el dueño (28 dic 2026).
   Cada cuenta es una tarjeta con el color del banco (c.color) y su logo (c.logo: ancho = se dibuja tal cual; cuadrado = en un recuadro blanco con el nombre al lado). Dibujada en canvas. */
const oscuro=(h,f)=>{const n=parseInt(String(h||"#6B2D3E").replace("#",""),16);if(isNaN(n))return "#3a1520";const c=k=>Math.round(((n>>k)&255)*(1-f));return "rgb("+c(16)+","+c(8)+","+c(0)+")"};
async function imagenCuentas(L,K){
 const W=640,KK=2,P=24,fam='"DM Sans",Arial,sans-serif';
 const cargar=u=>new Promise(ok=>{if(!u)return ok(null);const im=new Image();const t=setTimeout(()=>ok(null),4000);im.onload=()=>{clearTimeout(t);ok(im)};im.onerror=()=>{clearTimeout(t);ok(null)};im.src=u});
 const [lg,...lgs]=await Promise.all([cargar("bancos/daymar.png"),...L.map(c=>cargar(logoU(c,c.color||bcol(c.banco))))]);
 const CH=196,GAP=14,HH=130,FH=(K.whatsapp||K.correo)?86:0,H=P+HH+L.length*(CH+GAP)+FH+58,cv=document.createElement("canvas");cv.width=W*KK;cv.height=H*KK;const x=cv.getContext("2d");x.scale(KK,KK);
 const rr=(a,b,w,h,r)=>{x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath()};
 const cut=(t,mw)=>{t=String(t);if(x.measureText(t).width<=mw)return t;while(t.length>1&&x.measureText(t+"…").width>mw)t=t.slice(0,-1);return t+"…"};
 const esp=v=>{try{x.letterSpacing=v}catch(e){}};
 x.fillStyle="#fff";x.fillRect(0,0,W,H);x.textBaseline="alphabetic";
 /* encabezado: logo DAYMAR + título */
 /* encabezado centrado: logo DAYMAR sin fondo + título (pedido del dueño, 28 dic 2026) */
 let y=P;x.textAlign="center";const lh=56;if(lg){const lw=lh*lg.width/lg.height;x.drawImage(lg,W/2-lw/2,y,lw,lh)}
 x.fillStyle="#2a1a20";x.font="700 23px "+fam;x.fillText("Cuentas oficiales DAYMAR JEWELRY",W/2,y+lh+36);
 x.fillStyle="#C9973F";x.font="700 13px "+fam;esp("2.5px");x.fillText("PAGOS POR TRANSFERENCIA",W/2,y+lh+58);esp("0px");x.textAlign="left";
 y+=HH;
 L.forEach((c,i)=>{const col=c.color||bcol(c.banco),cw=W-P*2;
  /* tarjeta clara (p. ej. blanca o gris) → letras oscuras para que se lean los números (pedido del dueño 30 dic 2026) */
  const lum=lumC(col);
  const claro=lum>.35,T1=claro?"#1f1a1c":"#fff",T2=claro?"rgba(31,26,28,.62)":"rgba(255,255,255,.72)",T3=claro?"rgba(31,26,28,.7)":"rgba(255,255,255,.85)";
  x.save();rr(P,y,cw,CH,22);x.clip();
  const g=x.createLinearGradient(P,y,P+cw,y+CH);g.addColorStop(0,col);g.addColorStop(1,oscuro(col,claro?.14:.42));x.fillStyle=g;x.fillRect(P,y,cw,CH);
  x.fillStyle=claro?"rgba(0,0,0,.04)":"rgba(255,255,255,.07)";x.beginPath();x.arc(P+cw-40,y+10,120,0,Math.PI*2);x.fill();x.beginPath();x.arc(P+cw-10,y+CH+30,90,0,Math.PI*2);x.fill();
  if(claro){rr(P+.5,y+.5,cw-1,CH-1,22);x.strokeStyle="rgba(0,0,0,.12)";x.lineWidth=1;x.stroke()}
  x.restore();
  const im=lgs[i],ix=P+22,iy=y+20;let nombre=true;
  if(im&&im.width/im.height>1.6){const h=46,w=Math.min(im.width*h/im.height,cw*.62);x.drawImage(im,ix,iy,w,w*im.height/im.width);nombre=false}
  else if(im){const s=46;x.save();rr(ix,iy,s,s,11);x.fillStyle="#fff";x.fill();x.clip();x.drawImage(im,ix,iy,s,s);x.restore()}
  if(nombre){x.fillStyle=T1;x.font="700 15px "+fam;esp("1.5px");x.fillText(cut(String(c.banco).toUpperCase(),cw*.6),im?ix+60:ix,iy+29);esp("0px")}
  const tp=c.tipo&&c.tipo!=="Otra"?c.tipo.toUpperCase():"";
  {x.textAlign="right";x.fillStyle=T3;x.font="700 12px "+fam;esp("1.5px");x.fillText("CUENTA BANCARIA",P+cw-22,iy+28);esp("0px");x.textAlign="left"}
  /* sin chip: letreros claros para que se vea que es un número de cuenta y no una tarjeta (pedido del dueño, 28 dic 2026) */
  x.fillStyle=T2;x.font="700 12px "+fam;esp("1.8px");x.fillText(tp?"NÚMERO DE CUENTA DE "+tp:"NÚMERO DE CUENTA",ix,y+108);esp("0px");
  x.fillStyle=T1;x.font="700 29px "+fam;esp("2px");x.fillText(cut(c.numero,cw-44),ix,y+142);esp("0px");
  if(c.titular){x.fillStyle=T2;x.font="700 12px "+fam;esp("1.5px");x.fillText("TITULAR",ix,y+174);const tw=x.measureText("TITULAR").width+10;
   x.fillStyle=T1;x.font="500 13.5px "+fam;esp("1px");x.fillText(cut(String(c.titular).toUpperCase(),cw-44-tw),ix+tw,y+174);esp("0px")}
  y+=CH+GAP});
 /* contacto */
 if(FH){const bw=(W-P*2-12)/2,cajita=(a,t,v)=>{rr(a,y,bw,66,14);x.fillStyle="#f6f1f2";x.fill();x.fillStyle="#7a6a70";x.font="400 13px "+fam;x.fillText(t,a+16,y+26);x.fillStyle="#2a1a20";x.font="700 16px "+fam;x.fillText(cut(v||"—",bw-32),a+16,y+50)};
  if(K.whatsapp&&K.correo){cajita(P,"WhatsApp",K.whatsapp);cajita(P+bw+12,"Correo",K.correo)}else{const w2=W-P*2;rr(P,y,w2,66,14);x.fillStyle="#f6f1f2";x.fill();x.fillStyle="#7a6a70";x.font="400 13px "+fam;x.fillText(K.whatsapp?"WhatsApp":"Correo",P+16,y+26);x.fillStyle="#2a1a20";x.font="700 16px "+fam;x.fillText(K.whatsapp||K.correo,P+16,y+50)}
  y+=FH}
 x.textAlign="center";x.fillStyle="#9a8a90";x.font="400 12.5px "+fam;x.fillText("Para transferencias bancarias · Envíanos tu comprobante",W/2,y+8);x.fillText("Solo usamos estas cuentas oficiales",W/2,y+26);
 return new Promise(ok=>cv.toBlob(ok,"image/png"))}
async function copiarImagen(gen,msg,nombre){msg=msg||"Imagen de las cuentas copiada";nombre=nombre||"cuentas-daymar.png";
 let copiado=false;
 if(navigator.clipboard&&window.ClipboardItem&&isSecureContext){try{await Promise.race([navigator.clipboard.write([new ClipboardItem({"image/png":gen})]),new Promise((_,ko)=>setTimeout(()=>ko(new Error("tiempo")),10000))]);copiado=true}catch(e){console.warn("copiar imagen:",e)}}
 if(copiado){toast(msg);return}
 let b;try{b=await gen}catch(e){toast("No se pudo generar la imagen. Intenta de nuevo.");return}
 const f=new File([b],nombre,{type:"image/png"});
 try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f]});toast("Imagen lista para compartir");return}}catch(e){if(e&&e.name==="AbortError")return}
 const a=document.createElement("a");a.download=nombre;a.href=URL.createObjectURL(b);document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast("La imagen fue descargada; puedes compartirla")}
async function bancos(){
 let L,K;try{({L,K}=await leerBancos())}catch(e){toast("No se pudieron cargar las cuentas: "+e.message);return}
 const m=modal("Cuentas para transferencia",'<div id="bkB"></div>',{foot:(ESP?'<button class="bkic bkplus" id="bkAdd" type="button" title="Agregar cuenta" aria-label="Agregar cuenta">+</button>':'')+'<span class="bksp"></span><button class="bkic" id="bkAll" type="button" title="Copiar" aria-label="Copiar">📋</button><button class="bkic" id="bkImg" type="button" title="Copiar imagen" aria-label="Copiar imagen">🖼️</button><button class="bkic bkwa" id="bkWa" type="button" title="WhatsApp" aria-label="WhatsApp"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5.1 5.2-1.4A9.9 9.9 0 1 0 12.04 2zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.1.8.83-3-.2-.31a8.2 8.2 0 1 1 6.97 3.84zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.79.97-.14.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.66.31 2.8 2.8 0 0 0-.87 2.08c0 1.22.89 2.4 1.01 2.57.12.16 1.75 2.67 4.24 3.75 1.58.68 2.2.74 2.99.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.16-.47-.28z"/></svg></button>'});
 m.el.classList.add("bkm");
 const pinta=()=>{const vac=!L.length,cont=[K.whatsapp?"WhatsApp "+K.whatsapp:"",K.correo||""].filter(Boolean).join(" · ");
  m.q("#bkB").innerHTML=(vac?'<p class="hint" style="margin:0 0 10px">Todavía no hay cuentas. Agrega las cuentas donde tus clientes te pueden transferir.</p>':"")+
   L.map((c,i)=>`<div class="bkr">${logoH(c,"bklg")}<span class="bkt"${ESP?` data-ed="${i}" role="button" tabindex="0"`:""}><b>${esc(c.banco)}${c.tipo&&c.tipo!=="Otra"?" · "+esc(c.tipo):""}</b><small>${esc(c.numero)}${c.titular?" · "+esc(c.titular):""}</small></span><button class="bkcp" type="button" data-cp="${i}" title="Copiar número" aria-label="Copiar número">⧉</button></div>`).join("")+
   (cont||ESP?`<div class="bkct"><span>✉️ ${cont?esc(cont):"Sin correo ni WhatsApp"}</span>${ESP?'<button type="button" id="bkCt">Cambiar</button>':""}</div>`:"")+
   (vac?(ESP?'<p class="hint">Toca + para agregar una cuenta.</p>':'<p class="hint">Pídele al dueño que las agregue.</p>'):"");
  ["#bkAll","#bkImg","#bkWa"].forEach(s=>m.q(s).disabled=vac)};
 const todas=()=>{const cont=[K.whatsapp?"WhatsApp: "+K.whatsapp:"",K.correo?"Correo: "+K.correo:""].filter(Boolean);
  return "Cuentas oficiales de DAYMAR JEWELRY:\n\n"+L.map(txtCuenta).join("\n\n")+(cont.length?"\n\nEnvíanos tu comprobante\n"+cont.join("\n"):"")};
 m.el.addEventListener("click",e=>{const cp=e.target.closest("[data-cp]");if(cp){const c=L[+cp.dataset.cp];copiarT(c.numero,"Número copiado: "+c.numero);return}
  const ed=e.target.closest("[data-ed]");if(ed){editar(+ed.dataset.ed);return}
  if(e.target.closest("#bkAdd"))editar(-1);if(e.target.closest("#bkCt"))contacto()});
 m.el.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.dataset.ed!=null)editar(+e.target.dataset.ed)});
 m.q("#bkAll").onclick=()=>copiarT(todas(),"Cuentas copiadas");
 m.q("#bkWa").onclick=()=>window.open("https://wa.me/?text="+encodeURIComponent(todas()),"_blank");
 /* la imagen se prepara mientras se pide copiar: Safari (iPhone) solo deja copiar si la copia se pide al tocar el botón */
 m.q("#bkImg").onclick=()=>{const gen=imagenCuentas(L,K).then(b=>{if(!b)throw new Error("No se pudo generar la imagen");return b});gen.catch(()=>{});copiarImagen(gen)};
 function contacto(){
  const f=modal("Contacto en la imagen",`<label class="fl">WhatsApp<input id="bkW" maxlength="30" inputmode="tel" value="${esc(K.whatsapp||"")}"></label>
   <label class="fl">Correo<input id="bkE" maxlength="80" type="email" value="${esc(K.correo||"")}"></label><p class="hint">Salen al pie de la imagen y del mensaje: «Envíanos tu comprobante».</p>`,
   {foot:'<button class="btn g" data-x type="button">Cancelar</button><button class="btn" id="bkOk" type="button">Guardar</button>'});
  f.el.classList.add("bkf");
  f.q("#bkOk").onclick=async()=>{const K2={whatsapp:f.q("#bkW").value.trim(),correo:f.q("#bkE").value.trim()};
   const ok=await espera(async()=>{await guardarBancos({cuentas_contacto:K2});return true},"Guardando…");if(ok){K=K2;f.close();pinta();toast("Contacto guardado")}}}
 function editar(i){const c=i>=0?L[i]:{banco:"",tipo:"Ahorro",numero:"",titular:"",logo:null,color:null};let logo=c.logo||null;
  const f=modal(i>=0?"Editar cuenta":"Nueva cuenta de banco",`<div class="bklo"><button type="button" id="bkLg" class="bklb" title="Logo del banco"></button><div><b>Logo del banco</b><small>Toca el cuadro y elige la imagen del logo</small><button type="button" class="bkq" id="bkLq">Quitar logo</button></div><input type="file" id="bkLf" accept="image/*" hidden></div>
   <label class="fl">Banco<input id="bkN" maxlength="60" placeholder="Nombre del banco" value="${esc(c.banco)}"></label>
   <div class="fl">Tipo de cuenta<div class="bkty" id="bkT" role="radiogroup" aria-label="Tipo de cuenta">${["Ahorro","Corriente","Otra"].map(t=>`<button type="button" role="radio" data-v="${t}" class="${t===(c.tipo||"Ahorro")?"on":""}" aria-checked="${t===(c.tipo||"Ahorro")}">${t}</button>`).join("")}</div></div>
   <label class="fl">Número de cuenta<input id="bkU" maxlength="40" inputmode="numeric" autocomplete="off" value="${esc(c.numero)}"></label>
   <label class="fl bkcl">Color de la tarjeta<input id="bkC" type="color" value="${esc(c.color||bcol(c.banco||"B"))}"></label>
   <label class="fl">A nombre de<input id="bkH" maxlength="80" placeholder="Titular de la cuenta" value="${esc(c.titular||"")}"></label>
   <p class="hint">Solo el número para recibir transferencias. Nunca escribas contraseñas, PIN ni datos de tarjetas.</p>`,
   {foot:`${i>=0?'<button class="btn g dn" id="bkDel" type="button">Eliminar</button>':""}<button class="btn g" data-x type="button">Cancelar</button><button class="btn" id="bkOk" type="button">Guardar</button>`});
  f.el.classList.add("bkf");
  const pl=()=>{f.q("#bkLg").innerHTML=logo?`<img src="${esc(logo)}" alt="">`:"+";f.q("#bkLg").style.background=logo?f.q("#bkC").value:"";f.q("#bkLq").hidden=!logo};pl();f.q("#bkC").oninput=pl;
  f.q("#bkT").onclick=ev=>{const b=ev.target.closest("[data-v]");if(!b)return;f.q("#bkT").querySelectorAll("button").forEach(x=>{const on=x===b;x.classList.toggle("on",on);x.setAttribute("aria-checked",on)})};
  f.q("#bkLg").onclick=()=>f.q("#bkLf").click();f.q("#bkLq").onclick=()=>{logo=null;pl()};
  f.q("#bkLf").onchange=async ev=>{const fl=ev.target.files[0];ev.target.value="";if(!fl)return;try{logo=await leerLogo(fl);pl()}catch(e){toast(e.message)}};
  f.q("#bkOk").onclick=async()=>{const n={banco:f.q("#bkN").value.trim(),tipo:(f.q("#bkT .on")||{dataset:{v:"Ahorro"}}).dataset.v,numero:f.q("#bkU").value.trim(),titular:f.q("#bkH").value.trim(),logo,color:f.q("#bkC").value};
   if(!n.banco||!n.numero){toast("Escribe el banco y el número de cuenta");return}
   const L2=L.slice();if(i>=0)L2[i]=n;else L2.push(n);
   const ok=await espera(async()=>{await guardarBancos({cuentas_banco:L2});return true},"Guardando…");if(ok){L=L2;f.close();pinta();toast("Cuenta guardada")}};
  const d=f.q("#bkDel");if(d)d.onclick=async()=>{if(!await UI.confirmar("Se quitará la cuenta de "+esc(c.banco)+" de la lista.",{titulo:"Eliminar cuenta",ok:"Eliminar",peligro:true}))return;
   const L2=L.filter((_,k)=>k!==i);const ok=await espera(async()=>{await guardarBancos({cuentas_banco:L2});return true},"Guardando…");if(ok){L=L2;f.close();pinta();toast("Cuenta eliminada")}}}
 pinta()}
$("bBank").onclick=bancos;
$("fBar").addEventListener("click",e=>{const b=e.target.closest("[data-q]");if(!b)return;S.q=b.dataset.q;refrescar()});
$("mSg").addEventListener("click",e=>{const b=e.target.closest("[data-t]");if(b){S.f=b.dataset.t;lista()}});
$("mQ").addEventListener("input",deb(lista,150));
$("mL").addEventListener("click",e=>{const rv=e.target.closest("[data-dv]");if(rv){const d=S.D.find(x=>x.key===rv.dataset.dv);if(d)ventana(d);return}if(!ESP)return;const r=e.target.closest("[data-id]");if(r)anotar(S.M.find(x=>x.id===r.dataset.id))});
$("mXls").onclick=()=>S.f==="abo"?excel("finanzas-abonos",[{n:"Abonos",c:[["Fecha",12],["Cliente",26],["Concepto",34],["Forma de pago",16],["Abono",12,"money"],["Le queda",12,"money"]],f:abonosPeriodo().map(({d,a,dia})=>[dia,d.quien,d.conc,a.met||"",a.m,a.queda])}]):excel("finanzas-movimientos",[{n:"Movimientos",c:[["Fecha",12],["Entró / Salió",14],["En qué",26],["Nota",36],["Monto",12,"money"],["De dónde salió",20]],f:S.VD.map(v=>[String(v.dia).slice(0,10),"Entró",(v.clase==="abono"?"Abono · venta #":"Venta #")+v.numero+(v.clase==="pagado"?" (falta entregar)":v.clase==="inicial"?" (pago inicial)":""),v.cliente||"",Math.round(+v.monto*100)/100,""]).concat((S.DV||[]).map(d=>[String(d.fecha).slice(0,10),+d.monto_nuevo-+d.monto_devuelto>0?"Entró":"Salió",(d.tipo==="cambio"?"Cambio #":"Devolución #")+d.numero,d.cliente_nombre||"",Math.abs(Math.round((+d.monto_nuevo-+d.monto_devuelto)*100)/100),""])).concat(S.M.map(m=>[m.fecha,m.tipo==="ingreso"?"Entró":"Salió",m.categoria||"",m.descripcion||"",+m.monto,m.tipo==="ingreso"?"":(m.origen==="propio"?"Crédito":"De las ventas")]))}]);
/* ---------- Bancos · conciliación bancaria (opción «A · lista con casillas», elegida por el dueño el 30 dic 2026; migración 149) ----------
   Por cuenta y mes: saldo según el banco, movimientos del sistema que entraron/salieron de esa cuenta (ventas y abonos con «Entró a»,
   entradas/salidas anotadas con su banco) con casilla «sale en el banco», cargos/abonos del estado de cuenta y «Cerrar mes». */
const MESES=["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const MES3=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const BN={i:0,mes:null,d:null,L:[]};
const bnKey=c=>c.banco+(c.numero?" · "+c.numero:"");
const bnLogo=c=>{const col=/^#[0-9a-f]{3,8}$/i.test(c.color||"")?c.color:"#6B2D3E";
 return c.logo?`<span class="bnl" style="background:${col}"><img src="${esc(logoU(c,col))}" alt=""></span>`:`<span class="bnl bni" style="background:${col}">${esc((c.banco||"?").replace(/^banco\s+/i,"").charAt(0).toUpperCase())}</span>`};
const bnMes=d=>{const [y,m]=String(d).split("-").map(Number);return MESES[m-1]+" "+y};
const bnDia=d=>{const [,m,dd]=String(d).slice(0,10).split("-").map(Number);return dd+" "+MES3[m-1]};
const bnN=n=>(n<0?"−":"")+$$(Math.abs(n));
/* Cuentas: bancos + efectivo de cada persona que recibe dinero (migración 150) + «Sin asignar» */
const pNom=p=>{const n=window.DAY&&DAY.nom?DAY.nom(p.nombre||""):(p.nombre||"");return n.split(" ")[0]||"Persona"};
const bnK=x=>x.ef?"efectivo:"+x.p.id:bnKey(x.c);
async function bancosCargar(){
 if(!BN.mes){const h=new Date();BN.mes=h.getFullYear()+"-"+String(h.getMonth()+1).padStart(2,"0")+"-01"}
 try{if(window.DIN){await DIN.cargar();const L=DIN.lista()||{};BN.L=((L.cuentas)||[]).map(c=>({c})).concat(((L.personas)||[]).map(p=>({ef:true,p})))}}catch(e){BN.L=[]}
 try{const [a,b]=await Promise.all([db.rpc("dinero_sin_asignar"),db.rpc("dinero_resumen")]);BN.sa=a.error?null:(a.data||[]);BN.rs=b.error?null:b.data}catch(e){BN.sa=null;BN.rs=null}
 if(!BN.L.length){BN.d=null;bancosPintar();return}
 if(BN.i!=="sa"&&BN.i>=BN.L.length)BN.i=0;
 if(BN.i==="sa"){BN.d=null;bancosPintar();return}
 /* sin vaciar la pantalla: lo que ya se ve se queda hasta que llegan los datos nuevos (antes parpadeaba al entrar a Bancos) */
 if(!$("bnB").children.length)$("bnB").innerHTML='<p class="hint">Cargando…</p>';
 const {data,error}=await db.rpc("banco_conc",{p_cuenta:bnK(BN.L[BN.i]),p_mes:BN.mes});
 if(error){$("bnB").innerHTML=`<div class="empty card">${/banco_conc|function/i.test(error.message)?"Falta aplicar la actualización de la base (migración 149).":esc(error.message)}</div>`;return}
 BN.d=data;bancosPintar()}
const bnIco=x=>x.ef?(x.p.avatar?`<span class="bnl bnp"><img src="${esc(x.p.avatar)}" alt=""></span>`:`<span class="bnl bni bnp">${esc(pNom(x.p).charAt(0).toUpperCase())}</span>`):bnLogo(x.c);
const bnNom=x=>x.ef?"Efectivo · "+esc(pNom(x.p)):esc(String(x.c.banco).replace(/^banco\s+/i,""))+(x.c.numero?" ·"+esc(x.c.numero):"");
/* «Dinero de Ernesto / Paola»: su efectivo + las cuentas de las que es titular (migración 151) */
const bnNorm=t=>String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/\s+/).filter(Boolean);
/* «Dinero de …»: el dueño y los principales tocan Efectivo o un banco para corregir cuánto hay (pedido del dueño 2 ene 2027).
   Se guarda como un movimiento «Ajuste de saldo» (banco_mov_guardar, que ya exige principal) por la diferencia; queda en la lista de esa cuenta. */
function bnFila(n,k,v,t){const P=window.DAY&&(DAY.principal||DAY.dueno);
 return P?`<button type="button" class="bndr bnaj" data-aj="${esc(k)}" data-av="${v}" data-at="${esc(t)}" title="Corregir cuánto hay"><span>${esc(n)} <i aria-hidden="true">✎</i></span><b>${bnN(v)}</b></button>`:`<div class="bndr"><span>${esc(n)}</span><b>${bnN(v)}</b></div>`}
async function bnAjuste(k,v,t){if(!(window.DAY&&(DAY.principal||DAY.dueno))){toast("Solo el dueño o un principal pueden corregirlo");return}
 const m=modal("Corregir saldo",`<p class="hint" style="margin-top:0">${esc(t)} · ahora dice <b>${$$(v)}</b></p><label class="fl">¿Cuánto hay de verdad?<input id="ajM" type="number" inputmode="decimal" step="0.01" value="${r2(v)}"></label><label class="fl">Motivo<input id="ajC" maxlength="90" placeholder="Ej.: conté el efectivo"></label><p class="hint">Se anota hoy como «Ajuste de saldo» por la diferencia y se ve en los movimientos de esa cuenta; tocarlo ahí lo deshace.</p><div class="err2" id="ajE" role="alert"></div>`,
  {foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="ajOk">Guardar</button>'});
 m.q("#ajOk").onclick=async()=>{const x=m.q("#ajM").value.trim(),E=m.q("#ajE");if(x===""||isNaN(+x)){E.textContent="Escribe el monto.";return}
  const dif=r2(+x-v);if(!dif){m.close();return}
  const mot=m.q("#ajC").value.trim(),c=("Ajuste de saldo: "+$$(v)+" → "+$$(+x)+(mot?" · "+mot:"")).slice(0,120);
  const ok=await espera(async()=>{const {error}=await db.rpc("banco_mov_guardar",{p_cuenta:k,p_fecha:hoy(),p_monto:dif,p_concepto:c,p_persona:null});if(error)throw new Error(error.message);return true});
  if(ok){m.close();toast("Saldo corregido ✓");await bancosCargar()}}}
/* «Pasar dinero» (pedido del dueño 2 ene 2027, diseño «C3 · paso a paso + comprobante», migración 162):
   1 ¿De dónde sale? · 2 ¿A dónde va? · 3 ¿Cuánto? → comprobante. Pasa entre el efectivo de cada persona y los bancos;
   el total no cambia (pasar_dinero guarda dos movimientos en banco_movs con el mismo grupo). Solo dueño o principal. */
function pdSaldo(x){const R=BN.rs||{};if(x.ef){const p=(R.personas||[]).find(y=>String(y.id)===String(x.p.id));return p?+p.efectivo||0:0}
 const c=(R.cuentas||[]).find(y=>y.cuenta===bnKey(x.c));return c?+c.saldo||0:0}
/* «Pasar dinero» va arriba, junto al botón 🏦 (pedido del dueño 2 ene 2027); solo dueño o principal */
(()=>{const b=document.getElementById("bPd");if(!b)return;const ver=()=>{if(window.DAY&&(DAY.principal||DAY.dueno))b.classList.remove("hidden")};ver();setTimeout(ver,1500);
 b.onclick=async()=>{if(!BN.L.length||!BN.rs)await bancosCargar();pasarDinero()}})();
async function pasarDinero(){if(!(window.DAY&&(DAY.principal||DAY.dueno))){toast("Solo el dueño o un principal pueden pasar dinero");return}
 const L=(BN.L||[]).map(x=>({x,k:bnK(x),s:pdSaldo(x)}));if(L.length<2){toast("Hace falta tener al menos dos cuentas");return}
 const S={paso:1,de:null,a:null,mo:"",nota:"",r:null};
 const m=modal("Pasar dinero",'<div id="pdB"></div>',{fijo:true});m.el.classList.add("pdm");
 const B=()=>m.q("#pdB"),item=o=>L.find(y=>y.k===o);
 const barra=n=>`<div class="pdst">${[1,2,3].map(i=>`<i class="${i<=n?"on":""}"></i>`).join("")}</div>`;
 const fila=(o,extra)=>`<button type="button" class="pdo" data-k="${esc(o.k)}">${bnIco(o.x)}<span class="pdn"><b>${bnNom(o.x)}</b><small>Tiene ${bnN(o.s)}</small></span>${extra||'<span class="pdgo">›</span>'}</button>`;
 const pinta=()=>{const de=item(S.de),a=item(S.a);
  if(S.paso===1){B().innerHTML=barra(1)+'<p class="pdq">¿De dónde sale?</p><div class="pdl">'+L.map(o=>fila(o)).join("")+'</div>';return}
  if(S.paso===2){B().innerHTML=barra(2)+`<button type="button" class="pdbk" data-bk>‹ Atrás</button><p class="pdq">¿A dónde va?</p><p class="pdsub">Sale de <b>${bnNom(de.x)}</b> · tiene ${bnN(de.s)}</p><div class="pdl">`+L.filter(o=>o.k!==S.de).map(o=>fila(o)).join("")+'</div>';return}
  if(S.paso===3){const mo=r2(+S.mo||0),ok=mo>0&&mo<=r2(de.s);
   B().innerHTML=barra(3)+`<button type="button" class="pdbk" data-bk>‹ Atrás</button><p class="pdq">¿Cuánto?</p>
    <div class="pdft"><div class="pdr">${bnIco(de.x)}<span class="pdn"><small>Sale de</small><b>${bnNom(de.x)}</b></span></div><button type="button" class="pdsw" data-sw title="Invertir" aria-label="Invertir">⇅</button><div class="pdr">${bnIco(a.x)}<span class="pdn"><small>Va a</small><b>${bnNom(a.x)}</b></span></div></div>
    <label class="pdam"><span>$</span><input id="pdM" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0.00" value="${esc(S.mo)}" aria-label="Monto"></label>
    <div class="pdqk">${[10,20,50].map(v=>`<button type="button" data-q="${v}">$${v}</button>`).join("")}<button type="button" data-q="todo">Todo</button></div>
    <p class="pdle" id="pdLe">${mo>r2(de.s)?`Solo hay ${bnN(de.s)} en ${bnNom(de.x)}`:mo>0?`Le quedan ${bnN(r2(de.s-mo))} · ${bnNom(a.x)} tendrá ${bnN(r2(a.s+mo))}`:`Tiene ${bnN(de.s)} para pasar`}</p>
    <input id="pdN" class="pdnt" maxlength="80" placeholder="Nota (opcional)" value="${esc(S.nota)}">
    <div class="err2" id="pdE" role="alert"></div>
    <button type="button" class="btn pdok" id="pdOk"${ok?"":" disabled"}>Pasar ${mo>0?$$(mo):""}</button>`;
   const M=m.q("#pdM");M.oninput=()=>{S.mo=M.value;const v=r2(+M.value||0),le=m.q("#pdLe"),b=m.q("#pdOk");
    le.textContent=v>r2(de.s)?`Solo hay ${$$(de.s)} en ${bnNom(de.x).replace(/&amp;/g,"&")}`:v>0?`Le quedan ${$$(r2(de.s-v))} · ${a.x.ef?"Efectivo · "+pNom(a.x.p):String(a.x.c.banco).replace(/^banco\s+/i,"")} tendrá ${$$(r2(a.s+v))}`:`Tiene ${$$(de.s)} para pasar`;
    b.disabled=!(v>0&&v<=r2(de.s));b.textContent="Pasar "+(v>0?$$(v):"")};
   m.q("#pdN").oninput=e=>{S.nota=e.target.value};return}
  const R=S.r,f=new Date(R.fecha);
  B().innerHTML=`<div class="pdrc"><div class="pdck">✓</div><p class="pdps">Pasaste</p><div class="pdbig">${$$(R.monto)}</div>
   <div class="pdrw">${bnIco(de.x)}<span class="pdn"><b>${bnNom(de.x)}</b><small>Sale de</small></span><span class="pdv"><small>quedan</small><b>${bnN(R.de_ahora)}</b></span></div>
   <div class="pdrw">${bnIco(a.x)}<span class="pdn"><b>${bnNom(a.x)}</b><small>Va a</small></span><span class="pdv"><small>ahora tiene</small><b>${bnN(R.a_ahora)}</b></span></div>
   <div class="pdrw pdrn"><span class="pdn"><small>Nota</small><b>${R.nota?esc(R.nota):"—"}</b></span><span class="pdv"><small>${esc(pdFecha(f))}</small><b>${esc(pdHora(f))}</b></span></div></div>
   <button type="button" class="btn g pdcp" id="pdImg">🖼️ Copiar comprobante</button><button type="button" class="btn pdok" data-x>Listo</button>`;
  m.q("#pdImg").onclick=()=>copiarImagen(pdImagen(R,de,a,f),"Comprobante copiado","pase-daymar.png")};
 B().addEventListener("click",async e=>{
  const k=e.target.closest("[data-k]");if(k){if(S.paso===1){S.de=k.dataset.k;if(S.a===S.de)S.a=null;S.paso=2}else{S.a=k.dataset.k;S.paso=3}pinta();if(S.paso===3)setTimeout(()=>{const M=m.q("#pdM");if(M&&!(innerWidth>=800&&matchMedia("(any-pointer:coarse)").matches))M.focus()},60);return}
  if(e.target.closest("[data-bk]")){S.paso--;pinta();return}
  if(e.target.closest("[data-sw]")){const t=S.de;S.de=S.a;S.a=t;pinta();return}
  const q=e.target.closest("[data-q]");if(q){const de=item(S.de);S.mo=q.dataset.q==="todo"?String(r2(de.s)):q.dataset.q;pinta();return}
  if(e.target.closest("#pdOk")&&S.paso===3){const mo=r2(+S.mo||0),E=m.q("#pdE");if(!(mo>0)){E.textContent="Escribe el monto.";return}
   const r=await espera(async()=>{const {data,error}=await db.rpc("pasar_dinero",{p_de:S.de,p_a:S.a,p_monto:mo,p_nota:S.nota.trim()||null});if(error)throw new Error(/pasar_dinero|function/i.test(error.message)?"Falta aplicar la actualización de la base (migración 162).":error.message);return data});
   if(r){S.r=r;S.paso=4;pinta();bancosCargar()}}});
 pinta()}
const pdFecha=f=>f.getDate()+" "+MES3[f.getMonth()]+" "+f.getFullYear();
const pdHora=f=>{let h=f.getHours(),mi=String(f.getMinutes()).padStart(2,"0");const am=h<12?"a. m.":"p. m.";h=h%12||12;return h+":"+mi+" "+am};
/* Comprobante en imagen (canvas), para copiar o mandar por WhatsApp */
function pdImagen(R,de,a,f){const W=720,H=640,cv=document.createElement("canvas"),k=2;cv.width=W*k;cv.height=H*k;const x=cv.getContext("2d");x.scale(k,k);
 const fam=getComputedStyle(document.body).fontFamily||"sans-serif",nom=o=>o.x.ef?"Efectivo · "+pNom(o.x.p):String(o.x.c.banco).replace(/^banco\s+/i,"")+(o.x.c.numero?" ·"+o.x.c.numero:"");
 x.fillStyle="#F5F2F3";x.fillRect(0,0,W,H);x.fillStyle="#fff";x.beginPath();if(x.roundRect)x.roundRect(32,32,W-64,H-64,24);else x.rect(32,32,W-64,H-64);x.fill();
 x.fillStyle="#6B2D3E";x.fillRect(32,32,W-64,8);
 x.textAlign="center";x.fillStyle="#6B2D3E";x.font="600 20px "+fam;x.fillText("DAYMAR JEWELRY",W/2,88);
 x.fillStyle="#2e7d4f";x.beginPath();x.arc(W/2,142,30,0,7);x.fill();x.strokeStyle="#fff";x.lineWidth=5;x.lineCap="round";x.beginPath();x.moveTo(W/2-13,143);x.lineTo(W/2-3,153);x.lineTo(W/2+14,132);x.stroke();
 x.fillStyle="#8a7a80";x.font="400 18px "+fam;x.fillText("Pasaste",W/2,208);x.fillStyle="#2a1d22";x.font="600 52px "+fam;x.fillText($$(R.monto),W/2,264);
 const fl=(y,t,s,l,v)=>{x.strokeStyle="#e6dde0";x.lineWidth=1;x.setLineDash([5,5]);x.beginPath();x.moveTo(72,y);x.lineTo(W-72,y);x.stroke();x.setLineDash([]);
  x.textAlign="left";x.fillStyle="#2a1d22";x.font="600 19px "+fam;x.fillText(t,72,y+38);x.fillStyle="#8a7a80";x.font="400 15px "+fam;x.fillText(s,72,y+62);
  x.textAlign="right";x.fillStyle="#8a7a80";x.font="400 15px "+fam;x.fillText(l,W-72,y+36);x.fillStyle="#2a1d22";x.font="600 19px "+fam;x.fillText(v,W-72,y+62)};
 fl(300,nom(de),"Sale de","quedan",bnN(R.de_ahora));fl(390,nom(a),"Va a","ahora tiene",bnN(R.a_ahora));fl(480,R.nota?String(R.nota).slice(0,40):"Sin nota","Nota",pdFecha(f),pdHora(f));
 x.textAlign="center";x.fillStyle="#9a8a90";x.font="400 13px "+fam;x.fillText("Movimiento interno · el total del negocio no cambia",W/2,H-56);
 return new Promise(ok=>cv.toBlob(ok,"image/png"))}
function bnResumen(){const R=BN.rs;if(!R||!(R.personas||[]).length)return "";const usadas=new Set();
 const cards=R.personas.map(p=>{const w=bnNorm(p.nombre),mias=(R.cuentas||[]).filter(c=>{const t=bnNorm(c.titular);return w.length&&w.every(x=>t.includes(x))});mias.forEach(c=>usadas.add(c.cuenta));
  const tot=(+p.efectivo||0)+mias.reduce((a,c)=>a+(+c.saldo||0),0);
  return `<div class="bnd"><div class="bndh">${bnIco({ef:true,p})}<span>Dinero de ${esc(pNom(p))}</span></div>${bnFila("Efectivo","efectivo:"+p.id,+p.efectivo||0,"Efectivo de "+pNom(p))}${mias.map(c=>bnFila(String(c.banco).replace(/^banco\s+/i,""),c.cuenta,+c.saldo||0,c.cuenta)).join("")}<div class="bndt"><span>Total</span><b>${bnN(tot)}</b></div></div>`});
 const otras=(R.cuentas||[]).filter(c=>!usadas.has(c.cuenta));
 if(otras.length)cards.push(`<div class="bnd"><div class="bndh"><span class="bnl bni bnp">🏦</span><span>Otras cuentas</span></div>${otras.map(c=>bnFila(String(c.banco).replace(/^banco\s+/i,""),c.cuenta,+c.saldo||0,c.cuenta)).join("")}<div class="bndt"><span>Total</span><b>${bnN(otras.reduce((a,c)=>a+(+c.saldo||0),0))}</b></div></div>`);
 /* Un solo total: efectivo de todos + todos los bancos, comparado con «Queda en caja» (pedido del dueño 2 ene 2027) */
 const tEf=R.personas.reduce((a,p)=>a+(+p.efectivo||0),0),tBk=(R.cuentas||[]).reduce((a,c)=>a+(+c.saldo||0),0),tT=r2(tEf+tBk);
 let cj=null;try{cj=r2(calc().queda)}catch(e){}const df=cj==null?null:r2(tT-cj);
 const tot=`<div class="card bntt"><div class="bntt1"><span>Total en efectivo y bancos</span><b>${bnN(tT)}</b></div><div class="bntt2"><span>Efectivo ${bnN(tEf)}</span><span>Bancos ${bnN(tBk)}</span></div>${cj==null?"":`<div class="bntt3"><span>Queda en caja <small>(Resumen)</small></span><b>${bnN(cj)}</b></div><div class="bntt4 ${Math.abs(df)<0.005?"ok":"neg"}">${Math.abs(df)<0.005?"✓ Coincide con la caja":(df>0?"Sobran ":"Faltan ")+bnN(Math.abs(df))+" frente a la caja"}</div>`}</div>`;
 return `<div class="bnds">${cards.join("")}</div>${tot}`}
function bnChips(){const sa=BN.sa||[];return `${bnResumen()}<div class="bnch">${BN.L.map((x,i)=>`<button type="button" class="bnc${i===BN.i?" on":""}" data-bc="${i}">${bnIco(x)}<span>${bnNom(x)}</span></button>`).join("")}${sa.length?`<button type="button" class="bnc bnsa${BN.i==="sa"?" on":""}" data-bc="sa"><span class="bnl bnq">!</span><span>Sin asignar · ${sa.length}</span></button>`:""}</div>`}
/* Cobros pasados sin «Lo recibió» / «Entró a» */
function bnSinAsignar(){const B=$("bnB"),A=BN.sa||[],P=window.DAY&&(DAY.principal||DAY.dueno);
 const g=f=>A.filter(f),ef=g(x=>x.metodo==="Efectivo"),bk=g(x=>x.metodo!=="Efectivo"&&x.metodo!=="Mixto"),sum=L=>L.reduce((a,x)=>a+(+x.monto||0),0);
 B.innerHTML=bnChips()+(A.length?`<div class="card bns"><div class="bns1"><div><small>COBROS SIN ASIGNAR</small><b class="bnbig">${$$(sum(A))}</b></div></div>
  <div class="bns3">Ventas y abonos a los que les falta quién recibió el efectivo o a qué cuenta entró. Asígnalos para que salgan en el efectivo de cada persona y en cada banco.</div>
  ${P?`<div class="bnall">${ef.length?`<button type="button" class="btn g sm" data-sall="ef">Todo el efectivo (${ef.length} · ${$$(sum(ef))}) →</button>`:""}${bk.length?`<button type="button" class="btn g sm" data-sall="bk">Todas las transferencias y tarjetas (${bk.length} · ${$$(sum(bk))}) →</button>`:""}</div>`:""}</div>
  <div class="card bnl0">${A.map((x,i)=>`<div class="bnr" data-si="${i}"><span class="bnt"><b>${esc(x.concepto)}</b><small>${bnDia(x.fecha)} · ${esc(x.metodo)}${x.metodo==="Mixto"?(x.recibio_id?" · falta la cuenta":x.cuenta?" · falta quién recibió el efectivo":""):""}</small></span><b class="pos">+${$$(+x.monto)}</b>${P?'<span class="bnas">Asignar</span>':""}</div>`).join("")}</div>`
  :`<div class="empty card">Todo el dinero ya tiene quién lo recibió o a qué cuenta entró ✓</div>`)}
/* Ventana para elegir quién recibió / a qué cuenta entró (uno o varios cobros) */
async function bnAsignar(L,metodo,titulo){if(!window.DIN)return;await DIN.cargar();
 const m=modal(titulo,`<p class="hint" style="margin-top:0">${L.length===1?esc(L[0].concepto)+" · "+$$(+L[0].monto):L.length+" cobros · "+$$(L.reduce((a,x)=>a+(+x.monto||0),0))}</p><div id="bsD">${DIN.html(metodo)}</div><div class="err2" id="bsE" role="alert"></div>`,
  {foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="bsOk">Guardar</button>'});
 m.q("#bsOk").onclick=async()=>{const d=DIN.leer(m.q("#bsD"));
  if((metodo==="Efectivo"||metodo==="Mixto")&&!d.recibio_id&&!L.every(x=>x.recibio_id)){m.q("#bsE").textContent="Elige quién recibió el efectivo.";return}
  if(metodo!=="Efectivo"&&!d.cuenta&&!L.every(x=>x.cuenta)){m.q("#bsE").textContent="Elige a qué cuenta entró.";return}
  const it=L.map(x=>({tipo:x.tipo,ref:x.ref,recibio_id:metodo==="Efectivo"||metodo==="Mixto"?d.recibio_id||null:null,cuenta:metodo!=="Efectivo"?d.cuenta||null:null}));
  const ok=await espera(async()=>{const {error}=await db.rpc("dinero_asignar",{p_items:it});if(error)throw new Error(error.message);return true});
  if(ok){m.close();toast(L.length===1?"Asignado ✓":L.length+" cobros asignados ✓");await bancosCargar()}}}
function bancosPintar(){const B=$("bnB"),pr=B.querySelector(".bnc.on")?.parentElement,sl=pr?pr.scrollLeft:0;bancosPintar0();
 /* deja visible la cuenta elegida moviendo solo la fila de cuentas (scrollIntoView movía también la página) */
 try{const o=B.querySelector(".bnc.on"),p=o&&o.parentElement;if(p){p.scrollLeft=sl;const a=o.getBoundingClientRect().left-p.getBoundingClientRect().left+p.scrollLeft,b=a+o.offsetWidth;if(a<p.scrollLeft)p.scrollLeft=a-8;else if(b>p.scrollLeft+p.clientWidth)p.scrollLeft=b-p.clientWidth+8}}catch(e){}}
function bancosPintar0(){const B=$("bnB");
 if(BN.i==="sa"){bnSinAsignar();return}
 if(!BN.L.length){B.innerHTML=`<div class="empty card">Todavía no hay cuentas de banco ni personas que reciban dinero. Agrega las cuentas con el botón 🏦 de arriba.</div>`;return}
 const d=BN.d;if(!d)return;const P=d.puede&&!d.cerrado,M=d.movs||[],nOk=M.filter(x=>x.ok).length,dif=d.diferencia==null?null:+d.diferencia;
 const mesN=MESES[+String(d.mes).slice(5,7)-1].toLowerCase(),EF=!!d.efectivo;
 B.innerHTML=`${bnChips()}
 <div class="bnm"><button type="button" data-bm="-1" aria-label="Mes anterior">‹</button><b>${bnMes(d.mes)}</b><button type="button" data-bm="1" aria-label="Mes siguiente">›</button></div>
 <div class="card bns"><div class="bns1"><div><small>${EF?"EFECTIVO QUE TIENE (CONTADO)":"SALDO SEGÚN EL BANCO"}</small><b class="bnbig">${d.saldo_banco==null?"—":bnN(+d.saldo_banco)}</b></div>${d.cerrado?'<span class="bnlock">🔒 Cerrado</span>':P?`<button type="button" class="btn g sm" id="bnSal">${d.saldo_banco==null?(EF?"Contar":"Escribir"):"Cambiar"}</button>`:""}</div>
  <div class="bns2"><span>${EF?"Debe tener":"Según el sistema"} <b>${bnN(+d.saldo_sistema)}</b></span>${dif==null?`<span class="mut">${EF?"Cuenta el efectivo y escríbelo":"Escribe el saldo de tu estado de cuenta"}</span>`:Math.abs(dif)<0.005?'<b class="pos">✓ Cuadra</b>':`<b class="neg">Diferencia ${dif>0?"+":"−"}${$$(Math.abs(dif))}</b>`}</div>
  <div class="bns3">${EF?`Tenía al empezar el mes ${bnN(+d.saldo_inicial)}${d.inicial_fijo?" · viene de los meses anteriores":""}`:`Saldo inicial ${bnN(+d.saldo_inicial)} · ${d.inicial_fijo?"del cierre del mes anterior":"primer mes conciliado"}`}</div></div>
 <div class="bnh"><span>${EF?"Movimientos · "+M.length:`Movimientos · ${nOk} de ${M.length} ✓`}</span>${P?`<button type="button" id="bnAdd">${EF?"+ Entrada o salida de efectivo":"+ Cargo o abono del banco"}</button>`:""}</div>
 ${M.length?`<div class="card bnl0">${M.map((x,i)=>`<div class="bnr${x.ok?"":" no"}" data-bi="${i}">${EF?"":`<span class="bncb${x.ok?" on":""}${x.tipo==="banco"?" fx":""}">${x.ok?"✓":""}</span>`}<span class="bnt"><b>${esc(x.concepto)}</b><small>${bnDia(x.fecha)}${x.detalle?" · "+esc(x.detalle):""}${x.antes?" · pendiente de antes":""}${x.otro?" · salió en el banco en "+MES3[+String(x.otro).slice(5,7)-1]:""}${!x.ok&&x.tipo!=="banco"&&!x.antes&&!x.otro?" · no aparece en el banco":""}</small></span><b class="${+x.monto<0?"neg":"pos"}">${+x.monto<0?"−":"+"}${$$(Math.abs(+x.monto))}</b></div>`).join("")}</div>`:`<div class="empty card">${EF?`No hay movimientos de efectivo en ${mesN}. Lo que esta persona recibe en efectivo y lo que anotes como «Salió de: Efectivo» sale aquí solo.`:`No hay movimientos de esta cuenta en ${mesN}. Las ventas y abonos con «Entró a» esta cuenta salen aquí solos.`}</div>`}
 <div class="bnf"><button type="button" class="btn g" id="bnXls"${M.length?"":" disabled"}>Exportar Excel</button>${d.puede?(d.cerrado?`<button type="button" class="btn g" id="bnAb">Abrir ${mesN} de nuevo</button>`:`<button type="button" class="btn" id="bnCe">Cerrar ${mesN}</button>`):""}</div>
 <p class="hint bnhint">${EF?"Suma el efectivo que recibió y resta lo que pagó con él. Cuenta el efectivo y escríbelo: si cuadra, puedes cerrar el mes.":"Marca ✓ lo que sí sale en tu estado de cuenta. Cuando la diferencia sea $0.00, cierra el mes: su saldo pasa como saldo inicial del mes siguiente."}</p>`}
function bnSaldo(){const d=BN.d;
 const EF=!!d.efectivo,m=modal(EF?"Efectivo contado":"Saldo del banco",`<div class="fg"><div class="full"><label>${EF?"Efectivo que tiene ahora":"Saldo que dice tu estado de cuenta al final de "+bnMes(d.mes).toLowerCase()} ($)</label><input id="bsV" type="number" step="0.01" inputmode="decimal" value="${d.saldo_banco==null?"":(+d.saldo_banco).toFixed(2)}" autofocus></div>
  ${d.inicial_fijo?"":`<div class="full"><label>${EF?"Tenía al empezar el mes":"Saldo al empezar el mes"} ($) <small>(solo la primera vez)</small></label><input id="bsI" type="number" step="0.01" inputmode="decimal" value="${(+d.saldo_inicial).toFixed(2)}"></div>`}</div><div class="err2" id="bsE" role="alert"></div>`,
  {foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="bsOk">Guardar</button>'});
 m.q("#bsOk").onclick=async()=>{const v=m.q("#bsV").value.trim(),ii=m.q("#bsI");if(v===""||isNaN(+v)){m.q("#bsE").textContent="Escribe el saldo.";return}
  const ok=await espera(async()=>{const {error}=await db.rpc("banco_mes_guardar",{p_cuenta:d.cuenta,p_mes:d.mes,p_saldo_banco:r2(+v),p_saldo_inicial:ii&&ii.value.trim()!==""?r2(+ii.value):null});if(error)throw new Error(error.message);return true});
  if(ok){m.close();await bancosCargar()}}}
function bnCargo(){const d=BN.d,hoy=ymd(new Date()),fin=new Date(+d.mes.slice(0,4),+d.mes.slice(5,7),0),f0=hoy.slice(0,7)===d.mes.slice(0,7)?hoy:ymd(fin);let sale=true;
 const EF=!!d.efectivo,CH=EF?["Depositó al banco","Entregó a otra persona","Recibió de otra persona","Faltante","Sobrante"]:["Comisión","Cargo por manejo","Intereses","Depósito","Retiro","Pago con tarjeta","Impuesto"];
 const m=modal(EF?"Movimiento de efectivo":"Movimiento del banco",`<div class="tp" id="bcT"><button type="button" data-s="1" class="on">${EF?"Salió":"Salió (cargo)"}</button><button type="button" data-s="0">${EF?"Entró":"Entró (abono)"}</button></div>
  <div class="fg"><div><label>Monto ($)</label><input id="bcM" type="number" min="0.01" step="0.01" inputmode="decimal" autofocus></div><div><label>Fecha</label><input id="bcF" type="date" value="${f0}"></div>
  <div class="full"><label>¿Qué fue?</label><input id="bcC" maxlength="120"><div class="chs">${CH.map(c=>`<button type="button" data-c="${c}">${c}</button>`).join("")}</div></div></div>
  ${EF?"":`<div class="full" id="bcQ"><label>¿Quién fue? <small>(si fue un retiro o un depósito)</small></label><div class="chs fbk"><button type="button" data-qp="" class="on">Nadie</button>${(((window.DIN&&DIN.lista())||{}).personas||[]).map(p=>`<button type="button" data-qp="${esc(p.id)}">${esc(pNom(p))}</button>`).join("")}</div></div>`}
  <p class="hint">${EF?"Solo lo que no está en el sistema. Los gastos anótalos en «📝 Anotar» con «Salió de: Efectivo».":"Solo lo que sale en tu estado de cuenta y no está en el sistema. Si alguien sacó o depositó el dinero, elige quién: se le suma o se le resta a su efectivo."}</p><div class="err2" id="bcE" role="alert"></div>`,
  {foot:'<button class="btn g" data-x>Cancelar</button><button class="btn" id="bcOk">Guardar</button>'});
 m.q("#bcT").addEventListener("click",e=>{const b=e.target.closest("[data-s]");if(!b)return;sale=b.dataset.s==="1";m.el.querySelectorAll("#bcT button").forEach(x=>x.classList.toggle("on",x===b))});
 m.el.querySelector(".chs").addEventListener("click",e=>{const b=e.target.closest("[data-c]");if(!b)return;m.q("#bcC").value=b.dataset.c;if(/^(Intereses|Depósito|Recibió de otra persona|Sobrante)$/.test(b.dataset.c)){sale=false;m.el.querySelectorAll("#bcT button").forEach(x=>x.classList.toggle("on",x.dataset.s==="0"))}});
 let qp="";const Q=m.q("#bcQ");if(Q)Q.addEventListener("click",e=>{const b=e.target.closest("[data-qp]");if(!b)return;qp=b.dataset.qp;Q.querySelectorAll("[data-qp]").forEach(x=>x.classList.toggle("on",x===b))});
 m.q("#bcOk").onclick=async()=>{const mo=+m.q("#bcM").value,f=m.q("#bcF").value,c=m.q("#bcC").value.trim(),E=m.q("#bcE");
  if(!(mo>0)){E.textContent="Escribe un monto mayor a cero.";return}if(!f){E.textContent="Elige la fecha.";return}if(!c){E.textContent="Escribe qué fue.";return}
  const ok=await espera(async()=>{const {error}=await db.rpc("banco_mov_guardar",{p_cuenta:d.cuenta,p_fecha:f,p_monto:r2(sale?-mo:mo),p_concepto:c,p_persona:qp||null});if(error)throw new Error(error.message);return true});
  if(ok){m.close();if(f.slice(0,7)!==d.mes.slice(0,7)){BN.mes=f.slice(0,7)+"-01"}await bancosCargar()}}}
$("bnB").addEventListener("click",async e=>{const d=BN.d;
 if(e.target.closest("[data-pd]")){await pasarDinero();return}
 const aj=e.target.closest("[data-aj]");if(aj){await bnAjuste(aj.dataset.aj,+aj.dataset.av||0,aj.dataset.at);return}
 const bc=e.target.closest("[data-bc]");if(bc){BN.i=bc.dataset.bc==="sa"?"sa":+bc.dataset.bc;await bancosCargar();return}
 if(BN.i==="sa"){const A=BN.sa||[];if(!(window.DAY&&(DAY.principal||DAY.dueno))){if(e.target.closest("[data-si]"))toast("Solo el dueño o un principal pueden asignar el dinero");return}
  const al=e.target.closest("[data-sall]");if(al){const ef=al.dataset.sall==="ef",L=A.filter(x=>ef?x.metodo==="Efectivo":x.metodo!=="Efectivo"&&x.metodo!=="Mixto");if(L.length)await bnAsignar(L,ef?"Efectivo":"Transferencia",ef?"¿Quién recibió este efectivo?":"¿A qué cuenta entró?");return}
  const si=e.target.closest("[data-si]");if(si){const x=A[+si.dataset.si];if(x)await bnAsignar([x],x.metodo==="Efectivo"||x.metodo==="Mixto"?x.metodo:"Transferencia","¿Dónde entró el dinero?")}return}
 const bm=e.target.closest("[data-bm]");if(bm){const [y,mm]=BN.mes.split("-").map(Number),n=new Date(y,mm-1+(+bm.dataset.bm),1);BN.mes=n.getFullYear()+"-"+String(n.getMonth()+1).padStart(2,"0")+"-01";await bancosCargar();return}
 if(!d)return;
 if(e.target.closest("#bnSal")){bnSaldo();return}
 if(e.target.closest("#bnAdd")){bnCargo();return}
 if(e.target.closest("#bnXls")){excel("conciliacion-"+String(d.cuenta).replace(/[^\w]+/g,"-")+"-"+d.mes.slice(0,7),[{n:"Conciliación",c:[["Fecha",12],["Concepto",36],["Detalle",26],["Monto",12,"money"],["En el banco",12]],
  f:[["","Saldo inicial","",+d.saldo_inicial,""]].concat((d.movs||[]).map(x=>[String(x.fecha).slice(0,10),x.concepto,x.detalle||"",+x.monto,x.ok?"Sí":"No"])).concat([["","Saldo según el sistema","",+d.saldo_sistema,""],["","Saldo según el banco","",d.saldo_banco==null?"":+d.saldo_banco,""],["","Diferencia","",d.diferencia==null?"":+d.diferencia,""]])}]);return}
 if(e.target.closest("#bnCe")){if(d.saldo_banco==null){toast("Escribe primero el saldo que dice el banco");bnSaldo();return}
  if(Math.abs(+d.diferencia)>=0.005){toast("Todavía no cuadra: diferencia de "+bnN(+d.diferencia));return}
  if(!await UI.confirmar(`¿Cerrar ${bnMes(d.mes).toLowerCase()}? El saldo ${bnN(+d.saldo_banco)} pasa como saldo inicial del mes siguiente y ya no se podrá marcar ni anotar en este mes.`,{ok:"Cerrar mes",titulo:"Cerrar mes"}))return;
  const ok=await espera(async()=>{const {error}=await db.rpc("banco_cerrar",{p_cuenta:d.cuenta,p_mes:d.mes,p_cerrar:true});if(error)throw new Error(error.message);return true});if(ok){toast("Mes cerrado ✓");await bancosCargar()}return}
 if(e.target.closest("#bnAb")){if(!await UI.confirmar(`¿Abrir ${bnMes(d.mes).toLowerCase()} de nuevo para corregir?`,{ok:"Abrir"}))return;
  const ok=await espera(async()=>{const {error}=await db.rpc("banco_cerrar",{p_cuenta:d.cuenta,p_mes:d.mes,p_cerrar:false});if(error)throw new Error(error.message);return true});if(ok)await bancosCargar();return}
 const r=e.target.closest("[data-bi]");if(!r)return;const x=(d.movs||[])[+r.dataset.bi];if(!x)return;
 if(!d.puede){toast("Solo el dueño o un principal pueden conciliar");return}if(d.cerrado){toast("Este mes está cerrado");return}
 if(x.tipo==="banco"){if(!await UI.confirmar(`¿Quitar «${esc(x.concepto)}» (${bnN(+x.monto)})? Se anotó del estado de cuenta.`,{ok:"Quitar",peligro:true}))return;
  const ok=await espera(async()=>{const {error}=await db.rpc("banco_mov_borrar",{p_id:x.ref});if(error)throw new Error(error.message);return true});if(ok)await bancosCargar();return}
 if(d.efectivo){if(/^(venta|abono|reserva)$/.test(x.tipo))await bnAsignar([{tipo:x.tipo,ref:x.ref,concepto:x.concepto,monto:x.monto}],"Efectivo","Cambiar quién lo recibió");return}
 if(x.otro){toast("Ya está marcado en otro mes");return}
 x.ok=!x.ok;bancosPintar();
 const {error}=await db.rpc("banco_marcar",{p_cuenta:d.cuenta,p_mes:d.mes,p_tipo:x.tipo,p_ref:x.ref,p_on:x.ok});
 if(error){toast(error.message);}await bancosCargar()});
const IC={res:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',mov:'<path d="M7 7h13l-3-3M17 17H4l3 3"/>',ban:'<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',cue:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',inf:'<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>'};
/* Celular: «+ Anotar» junto al título y, en Movimientos, el periodo en la misma fila que Buscar y Excel */
const cel=matchMedia("(max-width:799px)"),FT=$("fBar").parentNode;let TAB="res";
function acomodar(){const c=cel.matches,h=document.querySelector(".head"),fa=$("fAct"),fb=$("fBar");
 if(c&&fa.parentNode!==h){fa.classList.add("hact");h.appendChild(fa)}else if(!c&&fa.parentNode===h){fa.classList.remove("hact");FT.insertBefore(fa,fb.parentNode===FT?fb:null)}
 const ctl=document.querySelector("#p-mov .ctl");if(c&&TAB==="mov"){if(fb.parentNode!==ctl)ctl.insertBefore(fb,ctl.firstChild)}else if(fb.parentNode!==FT)FT.appendChild(fb);
 const L=c?["Todo","Año","Mes"]:["Todo","Este año","Este mes"];fb.querySelectorAll("[data-q]").forEach((b,i)=>{if(b.dataset.l!==L[i]){b.dataset.l=L[i];b.textContent=L[i]}})}
cel.addEventListener?cel.addEventListener("change",acomodar):cel.addListener(acomodar);
UI.pestanas([["res","Resumen",IC.res],["mov","Movimientos",IC.mov],["ban","Bancos",IC.ban],["cue","CxC / CxP",IC.cue],["inf","Informes",IC.inf]],k=>{TAB=k;acomodar();$("fBar").classList.toggle("hidden",k==="cue"||k==="ban");if(k==="ban")bancosCargar();$("dNew").classList.toggle("hidden",k!=="cue");$("iPr").classList.toggle("hidden",k!=="inf");$("iXls").classList.toggle("hidden",k!=="inf")});
await refrescar();
})();
