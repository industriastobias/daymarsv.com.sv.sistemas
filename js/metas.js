/* DAYMARSV · Metas del equipo: meta de la tienda y de cada persona por día, semana o mes.
   Diseño «C2 · Ranking sin colores», elegido por el dueño el 28 dic 2026 (migración 122). */
(async()=>{
"use strict";
const {db,esc,toast,mountSide,requireSession}=DAY;
const nom=DAY.nom||(x=>x||"");
const $=i=>document.getElementById(i);
const me=await requireSession();if(!me)return;if(me.rol!=="admin"){location.replace("menu.html");return}
mountSide($("side"),"metas",me.rol);$("app").classList.remove("hidden");
const ESP=DAY.principal===true||DAY.dueno===true||me.principal===true;
const $$=n=>"$"+(+n||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const rpc=async(fn,args)=>{const {data,error}=await db.rpc(fn,args);if(error)throw new Error(error.message);return data};
const espera=async(fn,txt)=>{const o=$("ov"),casa=o.parentNode;const dl=[...document.querySelectorAll("dialog[open]")].pop();
 $("ovT").textContent=txt||"Procesando…";if(dl){dl.appendChild(o);o.classList.add("endlg")}o.classList.add("on");
 try{return await fn()}catch(e){console.error(e);toast(/failed to fetch|networkerror|load failed/i.test(e&&e.message||"")?"Se perdió la conexión con el sistema. Revisa tu internet e intenta de nuevo.":(e.message||"Ocurrió un error"));return undefined}
 finally{o.classList.remove("on","endlg");if(o.parentNode!==casa)casa.appendChild(o)}};
function modal(title,html,o){o=o||{};
 const d=document.createElement("dialog");d.tabIndex=-1;
 d.innerHTML=`<div class="dh"><h2>${title}</h2><button class="x" type="button" data-x aria-label="Cerrar">×</button></div><div class="db">${html}</div>${o.foot?`<div class="df">${o.foot}</div>`:""}`;
 document.body.appendChild(d);
 const api={el:d,q:s=>d.querySelector(s),close:()=>{try{d.close()}catch(e){}d.remove()}};
 d.addEventListener("click",e=>{if(e.target.closest("[data-x]"))api.close()});
 d.addEventListener("cancel",e=>{e.preventDefault();api.close()});
 d.showModal();try{d.focus({preventScroll:true})}catch(e){}return api}

const TT={dia:"Meta de hoy",semana:"Meta de la semana",mes:"Meta del mes"};
let PER=sessionStorage.getItem("dms_metas_p")||"mes",DATA=null,HIS=null,SEL=null;
const ini=n=>{const p=nom(n||"").split(/\s+/).filter(Boolean);return ((p[0]||"?")[0]+(p[1]?p[1][0]:"")).toUpperCase()};
const av=u=>u.avatar?`<img class="mav" src="${esc(u.avatar)}" alt="" loading="lazy">`:`<span class="mav">${esc(ini(u.nombre))}</span>`;
const pc=(v,m)=>m>0?Math.round(v/m*100):null;
const quedan=()=>{if(!DATA||PER==="dia"||!DATA.hasta)return "";const d=Math.ceil((new Date(String(DATA.hasta).slice(0,10)+"T23:59:59")-Date.now())/864e5);return d<=1?" · último día":" · quedan "+d+" días"};
/* fechas del periodo (meta del mes con calendario «del … al …», migración 127) */
const MES=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const fd=x=>{const [y,m,d]=String(x).slice(0,10).split("-");return (+d)+" "+MES[+m-1]};
const ymdL=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const mes0=()=>{const n=new Date();return [ymdL(new Date(n.getFullYear(),n.getMonth(),1)),ymdL(new Date(n.getFullYear(),n.getMonth()+1,0))]};
const esMes=(a,b)=>{const [x,y]=mes0();return a===x&&b===y};
const perTxt=(a,b)=>a&&b&&!esMes(String(a).slice(0,10),String(b).slice(0,10))?"Del "+fd(a)+" al "+fd(b):"";

/* Metas anteriores «C · gráfica por mes» (elegida por el dueño el 2 ene 2027, migración 163) */
const MESL=["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DSEM=["dom","lun","mar","mié","jue","vie","sáb"];
const dt=x=>{const [y,m,d]=String(x).slice(0,10).split("-").map(Number);return new Date(y,m-1,d)};
const lblP=(p,act)=>{const d=dt(p.desde);if(PER==="mes")return MES[d.getMonth()].replace(/^./,c=>c.toUpperCase());if(PER==="dia")return act?"Hoy":DSEM[d.getDay()]+" "+d.getDate();return act?"Esta":fd(p.desde)};
const titP=p=>{const d=dt(p.desde);if(PER==="mes")return MESL[d.getMonth()]+" "+d.getFullYear();if(PER==="dia")return ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"][d.getDay()]+" "+fd(p.desde);return "Semana del "+fd(p.desde)+" al "+fd(p.hasta)};
function periodos(){const t=DATA.tienda||{};return (HIS||[]).concat([{desde:DATA.desde,hasta:DATA.hasta,meta:t.meta,vendido:t.vendido,actual:true}])}
function grafica(){if(!HIS)return "";const L=periodos(),s=SEL===null?L.length-1:SEL;
 const mx=Math.max(1,...L.map(p=>Math.max(+p.vendido||0,+p.meta||0)));
 const nom2={dia:"últimos 7 días",semana:"últimas 6 semanas",mes:"últimos 6 meses"}[PER];
 return `<div class="mcd mgr"><div class="mlb">Lo vendido vs. meta · ${nom2}</div><div class="mgc">${L.map((p,i)=>{const v=+p.vendido||0,m=+p.meta||0;
  return `<button type="button" class="mgb${i===s?" on":""}" data-sel="${i}" aria-label="${esc(titP(p))}: ${$$(v)}${m?" de "+$$(m):""}"><span class="mgv">${v>0?(v>=1000?"$"+(v/1000).toFixed(1)+"k":"$"+Math.round(v)):""}</span><span class="mgw">${m?`<i class="mgm" style="bottom:${m/mx*100}%"></i>`:""}<i class="mgs${m&&v>=m?" ok":""}" style="height:${Math.max(v>0?2:0,v/mx*100)}%"></i></span><span class="mgl">${esc(lblP(p,p.actual))}</span></button>`}).join("")}</div>
  <div class="mgy"><span><i class="mgk"></i>Vendido</span><span><i class="mgk mgd"></i>Meta</span><span class="mgh">Toca una barra para ver ese periodo</span></div></div>`}
function pintarPasado(p){
 const tm=+p.meta||0,tv=+p.vendido||0,tp=pc(tv,tm);
 const tienda=`<div class="mcd"><div class="mlb">${esc(titP(p))} · Tienda ${tm?(tv>=tm?'<span class="mok mcu">Cumplió ✓</span>':'<span class="mok mno">No cumplió</span>'):""}</div><div class="mtp"><b>${$$(tv)}</b>${tp!==null?`<b>${tp}%</b>`:""}</div>${tm?`<div class="mbr big"><i style="width:${Math.min(100,tp)}%"></i></div><div class="mft mlb"><span>de ${$$(tm)}</span><span>${tv>=tm?"pasó por "+$$(tv-tm):"faltaron "+$$(tm-tv)}</span></div>`:`<div class="mlb">Sin meta guardada${tv>0?" · solo lo vendido":""}</div>`}</div>`;
 const E=(p.equipo||[]).map(u=>({...u,m:+u.meta||0,v:+u.vendido||0})).map(u=>({...u,p:pc(u.v,u.m)}));
 E.sort((a,b)=>((b.p??-1)-(a.p??-1))||(b.v-a.v));
 const con=E.filter(u=>u.m>0),sin=E.filter(u=>!u.m&&u.v>0);
 const fila=(u,i)=>`<div class="mrw mtap" data-u="${esc(u.id)}" role="button" tabindex="0"><span class="mpo">${i===0&&u.p>0?"👑":i+1}</span>${av(u)}<div class="mtx"><b>${esc(nom(u.nombre))}</b>${u.p>=100?'<span class="mok mcu">Cumplió ✓</span>':""}<div class="mlb">${$$(u.v)} de ${$$(u.m)}${u.v<u.m?" · faltaron "+$$(u.m-u.v):""}</div><div class="mbr"><i class="${u.p>=100?"ok":""}" style="width:${Math.min(100,u.p)}%"></i></div></div><span class="mpc">${u.p}%</span></div>`;
 const rank=con.length?`<div class="mcd mrk"><div class="mlb">Ranking del equipo · ${esc(titP(p))}</div>${con.map(fila).join("")}</div>`:"";
 const otros=sin.length?`<div class="mcd mrk"><div class="mlb">${con.length?"Vendieron sin meta":"Lo que vendió cada quien · sin meta guardada"}</div>${sin.map(u=>`<div class="mrw mtap" data-u="${esc(u.id)}" role="button" tabindex="0">${av(u)}<div class="mtx"><b>${esc(nom(u.nombre))}</b></div><span class="mpc">${$$(u.v)}</span></div>`).join("")}</div>`:"";
 const vac=!con.length&&!sin.length?`<div class="mcd mvac">Nadie vendió en este periodo.</div>`:"";
 $("mL").innerHTML=`<div class="mc1">${grafica()}${tienda}<button class="mbt" id="mHoy" type="button">Volver a ${{dia:"hoy",semana:"esta semana",mes:"este mes"}[PER]}</button></div><div class="mc2"><h3 class="mh4">Equipo</h3>${rank}${otros}${vac}</div>`;
 $("mHoy").onclick=()=>{SEL=null;pintar()};
 $("mL").querySelectorAll("[data-u]").forEach(r=>{const u=E.find(x=>x.id===r.dataset.u);r.onclick=()=>ventasDe(u,p);r.onkeydown=e=>{if(e.key==="Enter")ventasDe(u,p)}})}
function pintar(){
 $("mP").querySelectorAll("[data-p]").forEach(b=>b.classList.toggle("on",b.dataset.p===PER));
 const PL=periodos();if(HIS&&SEL!==null&&SEL<PL.length-1){pintarPasado(PL[SEL]);return}
 const t=DATA.tienda||{},tm=+t.meta||0,tv=+t.vendido||0,tp=pc(tv,tm);
 const tienda=`<div class="mcd"><div class="mlb">${PER==="mes"&&perTxt(t.desde,t.hasta)?"Meta del periodo":TT[PER]} · Tienda</div>${PER==="mes"&&perTxt(t.desde,t.hasta)?`<div class="mau">📅 ${perTxt(t.desde,t.hasta)}</div>`:""}${t.auto?`<div class="mau">Automática · según la meta del mes</div>`:""}${t.suma?`<div class="mau">Suma de las metas del equipo</div>`:""}<div class="mtp"><b>${$$(tv)}</b>${tp!==null?`<b>${tp}%</b>`:""}</div>${tm?`<div class="mbr big"><i style="width:${Math.min(100,tp)}%"></i></div><div class="mft mlb"><span>de ${$$(tm)}</span><span>${tv>=tm?"¡Meta cumplida! 🎉":"faltan "+$$(tm-tv)}${quedan()}</span></div>`:`<div class="mlb">Sin meta definida${ESP?" · toca «Poner metas»":""}</div>`}</div>`;
 const E=(DATA.equipo||[]).map(u=>({...u,m:+u.meta||0,v:+u.vendido||0})).map(u=>({...u,p:pc(u.v,u.m)}));
 E.sort((a,b)=>((b.p??-1)-(a.p??-1))||(b.v-a.v));
 const con=E.filter(u=>u.m>0),sin=E.filter(u=>!u.m&&u.v>0);
 const fila=(u,i)=>`<div class="mrw mtap" data-u="${esc(u.id)}" role="button" tabindex="0"><span class="mpo">${i===0&&u.p>0?"👑":i+1}</span>${av(u)}<div class="mtx"><b>${esc(nom(u.nombre))}</b>${u.p>=100?'<span class="mok">Cumplida</span>':""}<div class="mlb">${$$(u.v)} de ${$$(u.m)}${u.v<u.m?" · faltan "+$$(u.m-u.v):""}</div>${u.auto?`<div class="mau">Automática · según su meta del mes</div>`:""}${PER==="mes"&&perTxt(u.desde,u.hasta)&&perTxt(u.desde,u.hasta)!==perTxt(t.desde,t.hasta)?`<div class="mau">📅 ${perTxt(u.desde,u.hasta)}</div>`:""}<div class="mbr"><i class="${u.p>=100?"ok":""}" style="width:${Math.min(100,u.p)}%"></i></div></div><span class="mpc">${u.p}%</span></div>`;
 const vacio={dia:"Nadie tiene meta de hoy todavía.",semana:"Nadie tiene meta de la semana todavía.",mes:"Nadie tiene meta del mes todavía."}[PER];
 const rank=con.length?`<div class="mcd mrk"><div class="mlb">Ranking del equipo · por % de su meta</div>${con.map(fila).join("")}</div>`:`<div class="mcd mvac">${vacio}</div>`;
 const otros=sin.length?`<div class="mcd mrk"><div class="mlb">Vendieron sin meta</div>${sin.map(u=>`<div class="mrw mtap" data-u="${esc(u.id)}" role="button" tabindex="0">${av(u)}<div class="mtx"><b>${esc(nom(u.nombre))}</b></div><span class="mpc">${$$(u.v)}</span></div>`).join("")}</div>`:"";
 const bot=ESP?`<button class="mbt" id="mEd" type="button">✏️ Poner metas</button>`:`<p class="msm">Solo el dueño o un principal pone las metas.</p>`;
 const nota=PER!=="mes"?`<p class="msm mnt">Si alguien no tiene meta ${PER==="dia"?"del día":"de la semana"} pero sí del mes (o del periodo), se calcula sola: lo que le falta repartido en los días que quedan.</p>`:"";
 $("mL").innerHTML=`<div class="mc1">${grafica()}${tienda}${bot}${nota}</div><div class="mc2"><h3 class="mh4">Equipo</h3>${rank}${otros}</div>`;
 if($("mEd"))$("mEd").onclick=editar;
 $("mL").querySelectorAll("[data-u]").forEach(r=>{const u=E.find(x=>x.id===r.dataset.u);r.onclick=()=>ventasDe(u);r.onkeydown=e=>{if(e.key==="Enter")ventasDe(u)}})}

/* Ventas de una persona en el periodo (pedido del dueño 30 dic 2026): lo que suma a su meta */
const CL={pagado:"Pagado · falta entregar",inicial:"Pago inicial",abono:"Abono"};
const hora=x=>{const d=new Date(x);return fd(ymdL(d))+" · "+d.toLocaleTimeString("es-SV",{hour:"numeric",minute:"2-digit"})};
async function ventasDe(u,pp){if(!u)return;
 const a=pp?String(pp.desde).slice(0,10):String((PER==="mes"&&u.desde)||DATA.desde).slice(0,10),b=pp?String(pp.hasta).slice(0,10):String((PER==="mes"&&u.hasta)||DATA.hasta).slice(0,10);
 const L=await espera(()=>rpc("metas_ventas_persona",{p_usuario:u.id,p_desde:a,p_hasta:b}),"Cargando ventas…");if(!L)return;
 const tot=L.reduce((t,v)=>t+ +v.cuenta,0),per=pp?titP(pp):{dia:"Hoy",semana:"Esta semana",mes:perTxt(a,b)||"Este mes"}[PER];
 const it=v=>{const cs=String(v.clases||"").split(",").filter(c=>CL[c]),pr=(v.productos||[]).map(p=>(+p.cantidad>1?p.cantidad+"× ":"")+p.nombre).join(", ");
  return `<div class="mvr"><div class="mtx"><b>Venta #${esc(v.numero)}${v.cliente?" · "+esc(nom(v.cliente)):""}</b><div class="mlb">${esc(hora(v.fecha))}${v.metodo?" · "+esc(v.metodo):""}</div>${pr?`<div class="mvp">${esc(pr)}</div>`:""}${cs.length?`<span class="mvt">${cs.map(c=>CL[c]).join(" + ")}</span>`:""}</div><div class="mva"><b>${$$(v.cuenta)}</b>${Math.abs(+v.cuenta-+v.total)>0.004?`<small>de ${$$(v.total)}</small>`:""}</div></div>`};
 modal(esc(nom(u.nombre)),`<div class="mvh">${av(u)}<div class="mtx"><div class="mlb">${esc(per)}</div><b>${$$(tot)}</b><div class="mlb">${L.length} ${L.length===1?"venta":"ventas"}${u.m?" · meta "+$$(u.m):""}</div></div></div>${L.length?L.map(it).join(""):`<div class="mvac">No tiene ventas en este periodo.</div>`}<p class="msm">Suma lo cobrado: ventas completadas, lo ya pagado en Pendientes y cada abono el día que se recibió.</p>`)}

async function cargar(){const [a,h]=await Promise.all([rpc("metas_avance",{p_tipo:PER}),db.rpc("metas_historia",{p_tipo:PER,p_n:PER==="dia"?6:5}).then(r=>r,()=>({error:1}))]);
 DATA=a;HIS=h&&!h.error&&h.data&&h.data.periodos||null;SEL=null;pintar()}
$("mL").addEventListener("click",e=>{const b=e.target.closest("[data-sel]");if(!b)return;const i=+b.dataset.sel,L=periodos();SEL=i>=L.length-1?null:i;pintar()});

async function editar(){
 let EQ=[];const TI={};
 const ok0=await espera(async()=>{EQ=await rpc("metas_equipo",{})||[];const {data}=await db.from("metas_venta").select("tipo,monto,desde,hasta");(data||[]).forEach(m=>{TI[m.tipo]=+m.monto;if(m.tipo==="mes"&&m.desde&&m.hasta)TI.per=[m.desde,m.hasta]});return true},"Cargando…");
 if(!ok0)return;
 let P=PER;const val={};
 const u0=EQ.find(u=>u.mes&&u.desde&&u.hasta),PER0=TI.per||(u0?[u0.desde,u0.hasta]:mes0());let PD=PER0.slice();
 const m=modal("Poner metas",`<div class="mfm"><div class="mseg" id="mfP"><button type="button" data-p="dia">Por día</button><button type="button" data-p="semana">Por semana</button><button type="button" data-p="mes">Por mes / periodo</button></div><div class="mfd hidden" id="mfD"><label>📅 Periodo de la meta</label><div class="mfdr"><span>Del</span><input type="date" id="mfD0"><span>al</span><input type="date" id="mfD1"></div><div class="mfdq"><button type="button" data-q="mes">Este mes</button><button type="button" data-q="sig">Mes siguiente</button><button type="button" data-q="30">30 días desde hoy</button></div><small id="mfDn"></small></div><p class="msm">Deja vacío o en 0 para quitar la meta.</p><div id="mfL"></div></div>`,{foot:`<button class="btn g" type="button" data-x>Cancelar</button><button class="btn" type="button" id="mfOk">Guardar</button>`});
 const antes=(t,k)=>k==="tienda"?(TI[t]||0):(+((EQ.find(u=>u.id===k)||{})[t])||0);
 const leer=()=>m.el.querySelectorAll("#mfL input").forEach(i=>{val[P+"|"+i.dataset.u]=i.value});
 const ver=k=>{const x=val[P+"|"+k];return x!==undefined?x:(antes(P,k)||"")};
 const inp=k=>`<input type="number" inputmode="decimal" min="0" step="0.01" data-u="${k}" value="${ver(k)}" placeholder="$0.00">`;
 const dTxt=()=>{const [a,b]=PD,n=a&&b?Math.round((new Date(b)-new Date(a))/864e5)+1:0;m.q("#mfDn").textContent=n>0?n+(n===1?" día":" días")+" · Hoy y Semana se calculan con estas fechas":"Elige las dos fechas";m.q("#mfD0").value=a||"";m.q("#mfD1").value=b||""};
 m.q("#mfD0").onchange=e=>{PD[0]=e.target.value;dTxt()};m.q("#mfD1").onchange=e=>{PD[1]=e.target.value;dTxt()};
 m.q("#mfD").querySelector(".mfdq").onclick=e=>{const b=e.target.closest("[data-q]");if(!b)return;const n=new Date();
  if(b.dataset.q==="mes")PD=mes0();else if(b.dataset.q==="sig")PD=[ymdL(new Date(n.getFullYear(),n.getMonth()+1,1)),ymdL(new Date(n.getFullYear(),n.getMonth()+2,0))];else PD=[ymdL(n),ymdL(new Date(n.getFullYear(),n.getMonth(),n.getDate()+29))];dTxt()};
 dTxt();
 const lista=()=>{m.q("#mfP").querySelectorAll("[data-p]").forEach(b=>b.classList.toggle("on",b.dataset.p===P));m.q("#mfD").classList.toggle("hidden",P!=="mes");
  m.q("#mfL").innerHTML=`<div class="mfr"><span class="mav">🏪</span><span>Tienda (total)<small class="mfsu" id="mfSu"></small></span>${inp("tienda")}</div>`+EQ.map(u=>`<div class="mfr">${av(u)}<span>${esc(nom(u.nombre))}</span>${inp(u.id)}</div>`).join("")};
 lista();
 /* la meta de la tienda suma sola las metas de cada persona (si la de la tienda es menor) */
 const sumar=()=>{const T=m.q('#mfL input[data-u="tienda"]');if(!T)return;let t=0;m.el.querySelectorAll('#mfL input[data-u]:not([data-u="tienda"])').forEach(i=>t+=Math.max(0,+i.value||0));t=Math.round(t*100)/100;
  m.q("#mfSu").textContent=t>0?"Suma del equipo: "+$$(t):"";
  /* sigue la suma (sube y baja) mientras no escribas a mano en la tienda; si escribes una meta mayor, se respeta */
  if(t>0&&(!mano[P]||(+T.value||0)<t))T.value=String(t)};
 const mano={};
 m.q("#mfL").addEventListener("input",e=>{if(e.target.dataset.u==="tienda")mano[P]=true;else sumar()});
 m.q("#mfL").addEventListener("change",e=>{if(e.target.dataset.u==="tienda")sumar()});
 sumar();
 m.q("#mfP").onclick=e=>{const b=e.target.closest("[data-p]");if(!b)return;leer();P=b.dataset.p;lista();sumar()};
 m.q("#mfOk").onclick=async()=>{leer();
  if(!PD[0]||!PD[1]){toast("Elige las dos fechas del periodo");return}
  if(PD[1]<PD[0]){toast("La fecha «al» debe ser después de «del»");return}
  const cambioPer=PD[0]!==PER0[0]||PD[1]!==PER0[1],fx=esMes(PD[0],PD[1])?{p_desde:null,p_hasta:null}:{p_desde:PD[0],p_hasta:PD[1]};
  /* si cambió el periodo, se vuelven a guardar todas las metas del mes con las fechas nuevas */
  if(cambioPer){if(val["mes|tienda"]===undefined&&TI.mes)val["mes|tienda"]=String(TI.mes);EQ.forEach(u=>{if(val["mes|"+u.id]===undefined&&+u.mes)val["mes|"+u.id]=String(u.mes)})}
  const ok=await espera(async()=>{
   for(const k of Object.keys(val)){const [t,u]=k.split("|"),n=Math.max(0,Math.round((+val[k]||0)*100)/100);if(n===antes(t,u)&&!(t==="mes"&&cambioPer&&n>0))continue;
    const f=t==="mes"?fx:{};
    if(u==="tienda")await rpc("guardar_meta_venta",Object.assign({p_tipo:t,p_monto:n},f));else await rpc("guardar_meta_usuario",Object.assign({p_usuario:u,p_tipo:t,p_monto:n},f))}
   return true},"Guardando…");
  if(ok){m.close();toast("Metas guardadas");await espera(cargar,"Actualizando…")}}}

$("mP").onclick=e=>{const b=e.target.closest("[data-p]");if(!b||b.dataset.p===PER)return;PER=b.dataset.p;sessionStorage.setItem("dms_metas_p",PER);espera(cargar,"Cargando…")};
try{await cargar()}catch(e){$("mL").innerHTML=`<div class="mvac">No se pudieron cargar las metas: ${esc(e.message||e)}</div>`}
})();
