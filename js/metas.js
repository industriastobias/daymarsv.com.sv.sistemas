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
let PER=sessionStorage.getItem("dms_metas_p")||"mes",DATA=null;
const ini=n=>{const p=nom(n||"").split(/\s+/).filter(Boolean);return ((p[0]||"?")[0]+(p[1]?p[1][0]:"")).toUpperCase()};
const av=u=>u.avatar?`<img class="mav" src="${esc(u.avatar)}" alt="" loading="lazy">`:`<span class="mav">${esc(ini(u.nombre))}</span>`;
const pc=(v,m)=>m>0?Math.round(v/m*100):null;
const quedan=()=>{if(!DATA||PER==="dia")return "";const d=Math.ceil((new Date(DATA.hasta)-Date.now())/864e5);return d<=1?" · último día":" · quedan "+d+" días"};

function pintar(){
 $("mP").querySelectorAll("[data-p]").forEach(b=>b.classList.toggle("on",b.dataset.p===PER));
 const t=DATA.tienda||{},tm=+t.meta||0,tv=+t.vendido||0,tp=pc(tv,tm);
 const tienda=`<div class="mcd"><div class="mlb">${TT[PER]} · Tienda</div>${t.auto?`<div class="mau">Automática · según la meta del mes</div>`:""}${t.suma?`<div class="mau">Suma de las metas del equipo</div>`:""}<div class="mtp"><b>${$$(tv)}</b>${tp!==null?`<b>${tp}%</b>`:""}</div>${tm?`<div class="mbr big"><i style="width:${Math.min(100,tp)}%"></i></div><div class="mft mlb"><span>de ${$$(tm)}</span><span>${tv>=tm?"¡Meta cumplida! 🎉":"faltan "+$$(tm-tv)}${quedan()}</span></div>`:`<div class="mlb">Sin meta definida${ESP?" · toca «Poner metas»":""}</div>`}</div>`;
 const E=(DATA.equipo||[]).map(u=>({...u,m:+u.meta||0,v:+u.vendido||0})).map(u=>({...u,p:pc(u.v,u.m)}));
 E.sort((a,b)=>((b.p??-1)-(a.p??-1))||(b.v-a.v));
 const con=E.filter(u=>u.m>0),sin=E.filter(u=>!u.m&&u.v>0);
 const fila=(u,i)=>`<div class="mrw"><span class="mpo">${i===0&&u.p>0?"👑":i+1}</span>${av(u)}<div class="mtx"><b>${esc(nom(u.nombre))}</b>${u.p>=100?'<span class="mok">Cumplida</span>':""}<div class="mlb">${$$(u.v)} de ${$$(u.m)}${u.v<u.m?" · faltan "+$$(u.m-u.v):""}</div>${u.auto?`<div class="mau">Automática · según su meta del mes</div>`:""}<div class="mbr"><i class="${u.p>=100?"ok":""}" style="width:${Math.min(100,u.p)}%"></i></div></div><span class="mpc">${u.p}%</span></div>`;
 const vacio={dia:"Nadie tiene meta de hoy todavía.",semana:"Nadie tiene meta de la semana todavía.",mes:"Nadie tiene meta del mes todavía."}[PER];
 const rank=con.length?`<div class="mcd mrk"><div class="mlb">Ranking del equipo · por % de su meta</div>${con.map(fila).join("")}</div>`:`<div class="mcd mvac">${vacio}</div>`;
 const otros=sin.length?`<div class="mcd mrk"><div class="mlb">Vendieron sin meta</div>${sin.map(u=>`<div class="mrw">${av(u)}<div class="mtx"><b>${esc(nom(u.nombre))}</b></div><span class="mpc">${$$(u.v)}</span></div>`).join("")}</div>`:"";
 const bot=ESP?`<button class="mbt" id="mEd" type="button">✏️ Poner metas</button>`:`<p class="msm">Solo el dueño o un principal pone las metas.</p>`;
 const nota=PER!=="mes"?`<p class="msm mnt">Si alguien no tiene meta ${PER==="dia"?"del día":"de la semana"} pero sí del mes, se calcula sola: lo que le falta del mes repartido en los días que quedan.</p>`:"";
 $("mL").innerHTML=`<div class="mc1">${tienda}${bot}${nota}</div><div class="mc2"><h3 class="mh4">Equipo</h3>${rank}${otros}</div>`;
 if($("mEd"))$("mEd").onclick=editar}

async function cargar(){DATA=await rpc("metas_avance",{p_tipo:PER});pintar()}

async function editar(){
 let EQ=[];const TI={};
 const ok0=await espera(async()=>{EQ=await rpc("metas_equipo",{})||[];const {data}=await db.from("metas_venta").select("tipo,monto");(data||[]).forEach(m=>TI[m.tipo]=+m.monto);return true},"Cargando…");
 if(!ok0)return;
 let P=PER;const val={};
 const m=modal("Poner metas",`<div class="mfm"><div class="mseg" id="mfP"><button type="button" data-p="dia">Por día</button><button type="button" data-p="semana">Por semana</button><button type="button" data-p="mes">Por mes</button></div><p class="msm">Deja vacío o en 0 para quitar la meta.</p><div id="mfL"></div></div>`,{foot:`<button class="btn g" type="button" data-x>Cancelar</button><button class="btn" type="button" id="mfOk">Guardar</button>`});
 const antes=(t,k)=>k==="tienda"?(TI[t]||0):(+((EQ.find(u=>u.id===k)||{})[t])||0);
 const leer=()=>m.el.querySelectorAll("#mfL input").forEach(i=>{val[P+"|"+i.dataset.u]=i.value});
 const ver=k=>{const x=val[P+"|"+k];return x!==undefined?x:(antes(P,k)||"")};
 const inp=k=>`<input type="number" inputmode="decimal" min="0" step="0.01" data-u="${k}" value="${ver(k)}" placeholder="$0.00">`;
 const lista=()=>{m.q("#mfP").querySelectorAll("[data-p]").forEach(b=>b.classList.toggle("on",b.dataset.p===P));
  m.q("#mfL").innerHTML=`<div class="mfr"><span class="mav">🏪</span><span>Tienda (total)</span>${inp("tienda")}</div>`+EQ.map(u=>`<div class="mfr">${av(u)}<span>${esc(nom(u.nombre))}</span>${inp(u.id)}</div>`).join("")};
 lista();
 m.q("#mfP").onclick=e=>{const b=e.target.closest("[data-p]");if(!b)return;leer();P=b.dataset.p;lista()};
 m.q("#mfOk").onclick=async()=>{leer();
  const ok=await espera(async()=>{
   for(const k of Object.keys(val)){const [t,u]=k.split("|"),n=Math.max(0,Math.round((+val[k]||0)*100)/100);if(n===antes(t,u))continue;
    if(u==="tienda")await rpc("guardar_meta_venta",{p_tipo:t,p_monto:n});else await rpc("guardar_meta_usuario",{p_usuario:u,p_tipo:t,p_monto:n})}
   return true},"Guardando…");
  if(ok){m.close();toast("Metas guardadas");await espera(cargar,"Actualizando…")}}}

$("mP").onclick=e=>{const b=e.target.closest("[data-p]");if(!b||b.dataset.p===PER)return;PER=b.dataset.p;sessionStorage.setItem("dms_metas_p",PER);espera(cargar,"Cargando…")};
try{await cargar()}catch(e){$("mL").innerHTML=`<div class="mvac">No se pudieron cargar las metas: ${esc(e.message||e)}</div>`}
})();
