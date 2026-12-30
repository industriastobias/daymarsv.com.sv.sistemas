/* DAYMARSV · ¿Dónde entró el dinero? (opción «B · un menú más, igual a Pago», elegida por el dueño el 30 dic 2026; migración 144)
   Menú «Lo recibió» (efectivo: solo el dueño o un principal) o «Entró a» (transferencia/tarjeta: cuentas de banco de Finanzas).
   Uso: DIN.html(metodo) → HTML; DIN.leer(caja) → {recibio_id, cuenta}; DIN.cargar() antes de pintar. */
(()=>{"use strict";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nom=x=>(window.DAY&&DAY.nom?DAY.nom(x):x)||"";
let D=null,pr=null;
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){}};
async function cargar(){if(D)return D;if(pr)return pr;
 pr=(async()=>{try{const {data,error}=await DAY.db.rpc("dinero_destinos");if(!error&&data)D={personas:data.personas||[],cuentas:data.cuentas||[]}}catch(e){}
  if(!D)D={personas:[],cuentas:[]};return D})();return pr}
const cta=c=>c.banco+(c.numero?" · "+c.numero:"");
const ini=n=>{const p=nom(n).split(/\s+/).filter(Boolean);return ((p[0]||"?")[0]+(p[1]?p[1][0]:"")).toUpperCase()};
const icoP=p=>p.avatar?`<img class="dnav" src="${esc(p.avatar)}" alt="">`:`<span class="dnav">${esc(ini(p.nombre))}</span>`;
const lumC=h=>{h=String(h||"").replace("#","");if(h.length===3)h=h.replace(/./g,"$&$&");const n=parseInt(h.slice(0,6),16);if(isNaN(n))return 0;const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(n>>16&255)+.7152*f(n>>8&255)+.0722*f(n&255)};
const colC=c=>/^#[0-9a-f]{3,8}$/i.test(c.color||"")?c.color:"#6B2D3E";
const icoC=c=>/^(bancos\/[\w.-]+\.(png|jpe?g|webp)|data:image\/[a-z]+;base64,[\w+/=]+|https:\/\/[^"'<> ]+)$/i.test(c.logo||"")
 ?`<span class="dnbk dnlg" style="background:${colC(c)}"><img src="${/-mono\.png$/i.test(c.logo)&&lumC(colC(c))<=.35?c.logo.replace(/-mono\.png$/i,"-mono-w.png"):c.logo}" alt=""></span>`
 :`<span class="dnbk dnin" style="background:${colC(c)}">${esc((c.banco||"?").replace(/^banco\s+/i,"").charAt(0).toUpperCase())}</span>`;
/* opciones según el tipo: "cash" = personas, "bank" = cuentas */
function ops(k){if(!D)return [];
 return k==="cash"?D.personas.map(p=>({v:"p:"+p.id,t:nom(p.nombre),i:icoP(p)})):D.cuentas.map(c=>({v:"c:"+cta(c),t:cta(c),i:icoC(c)}))}
function elegido(k){const L=ops(k);if(!L.length)return null;const g=LS("dms_dn_"+k);
 const me=DAY.me&&DAY.me.id;return L.find(o=>o.v===g)||(k==="cash"&&me&&L.find(o=>o.v==="p:"+me))||L[0]}
function uno(k,lab){const L=ops(k);if(!L.length)return "";const s=elegido(k);
 return `<div class="vdd dnd" data-dn="${k}"><button type="button" class="vdt" data-dnt aria-haspopup="listbox" aria-expanded="false"><span class="vdi" data-dni>${s.i}</span><span class="vdx"><small>${lab}</small><b data-dnv>${esc(s.t)}</b></span><em aria-hidden="true">▾</em></button>
  <div class="vpop" role="listbox">${L.map(o=>`<button type="button" data-dno="${esc(o.v)}"${o.v===s.v?' class="on"':""}><span class="vdi">${o.i}</span><span class="vdx"><b>${esc(o.t)}</b></span></button>`).join("")}</div></div>`}
/* metodo: Efectivo | Transferencia | Tarjeta | Mixto | todo (contra entrega: puede ser cualquiera) */
function html(metodo){if(!D)return "";
 if(metodo==="Efectivo")return `<div class="dnw">${uno("cash","Lo recibió")}</div>`;
 if(metodo==="Mixto")return `<div class="dnw dn2">${uno("cash","Efectivo lo recibió")}${uno("bank","Lo demás entró a")}</div>`;
 return `<div class="dnw">${uno("bank","Entró a")}</div>`}
function leer(caja){const o={recibio_id:null,cuenta:null};if(!caja)return o;
 caja.querySelectorAll(".dnd").forEach(d=>{const on=d.querySelector(".vpop .on");if(!on)return;const v=on.dataset.dno;
  if(v.startsWith("p:"))o.recibio_id=v.slice(2);else if(v.startsWith("c:"))o.cuenta=v.slice(2)});return o}
const hay=o=>!!(o&&(o.recibio_id||o.cuenta));
/* abre/cierra los menús y marca la opción (una vez por documento) */
let ligado=false;
function ligar(){if(ligado)return;ligado=true;
 const cerrar=x=>document.querySelectorAll(".dnd.op").forEach(d=>{if(d!==x){d.classList.remove("op");d.querySelector("[data-dnt]").setAttribute("aria-expanded","false")}});
 document.addEventListener("click",e=>{const t=e.target.closest("[data-dnt]");
  if(t){const d=t.closest(".dnd"),ab=!d.classList.contains("op");cerrar(d);d.classList.toggle("op",ab);t.setAttribute("aria-expanded",String(ab));return}
  const b=e.target.closest("[data-dno]");
  if(b){const d=b.closest(".dnd");d.querySelectorAll("[data-dno]").forEach(x=>x.classList.toggle("on",x===b));
   d.querySelector("[data-dnv]").textContent=b.querySelector(".vdx b").textContent;d.querySelector("[data-dni]").innerHTML=b.querySelector(".vdi").innerHTML;
   LS("dms_dn_"+d.dataset.dn,b.dataset.dno);cerrar(null);return}
  if(!e.target.closest(".dnd"))cerrar(null)},true);
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.querySelector(".dnd.op")){e.stopPropagation();e.preventDefault();cerrar(null)}},true)}
/* estilos propios (por si la página no carga almacen.css) */
function css(){if(document.getElementById("dnCss"))return;const s=document.createElement("style");s.id="dnCss";s.textContent=`
.dnw{margin:0 0 10px}.dnw.dn2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.dnd{position:relative;min-width:0}
.dnd .vdt{width:100%;display:flex;align-items:center;gap:8px;border:1px solid var(--line);background:var(--card,#fff);color:var(--ink);border-radius:10px;padding:8px 10px;min-height:48px;text-align:left;cursor:pointer;font:inherit}
.dnd.op .vdt{border-color:var(--wine);box-shadow:0 0 0 1px var(--wine) inset}
.dnd .vdx{display:flex;flex-direction:column;min-width:0;flex:1}.dnd .vdx small{font-size:11px;color:var(--mute);font-weight:700}
.dnd .vdt .vdx b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}
.dnd .vdt em{font-style:normal;color:var(--mute);font-size:12px}
.dnd .vpop{display:none;position:absolute;left:0;top:calc(100% + 6px);z-index:40;min-width:100%;width:max-content;max-width:min(300px,86vw);background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:5px;box-shadow:0 10px 28px rgba(0,0,0,.18)}
.dnd.op .vpop{display:block}
.dnd .vpop button{width:100%;display:flex;align-items:center;gap:10px;border:0;background:none;color:var(--ink);padding:9px 10px;border-radius:10px;text-align:left;cursor:pointer;font:inherit;min-height:42px}
.dnd .vpop button.on{background:color-mix(in srgb,var(--wine) 14%,transparent)}.dnd .vpop button.on b{color:var(--wine)}
.dnav{width:24px;height:24px;border-radius:50%;display:inline-grid;place-items:center;font-size:10px;font-weight:800;background:#c9973f;color:#fff;object-fit:cover;flex:none}
.dnbk{width:46px;height:30px;border-radius:7px;display:inline-grid;place-items:center;flex:none;overflow:hidden;box-shadow:0 0 0 1px rgba(255,255,255,.12) inset}.dnlg{padding:2px;box-sizing:border-box}.dnlg img{border-radius:4px}.dnlg img{max-width:100%;max-height:100%;object-fit:contain;display:block}.dnin{color:#fff;font-weight:800;font-size:13px}
.dn2 .dnd:last-child .vpop{left:auto;right:0}
@media(max-width:420px){.dnw.dn2{gap:8px}}`;document.head.appendChild(s)}
css();ligar();
window.DIN={cargar,html,leer,hay,lista:()=>D};
})();
