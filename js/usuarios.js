/* DAYMAR-SHOP · Usuarios: cuentas del equipo (diseño «3 · Tarjetas del equipo»), invitaciones y roles.
   Solo el administrador principal (o el dueño) puede cambiar algo. */
(async()=>{
"use strict";
const {db,esc,toast,mountSide,requireSession}=DAY;
const {$,fdate,rpc,espera,confirmar,pedirClave,modal}=UI;
const me=await requireSession();if(!me)return;
if(me.rol!=="admin"){location.replace("menu.html");return}
const PRINCIPAL="aehtobias@gmail.com",DOM="@daymarjewelry.com";
let EMAIL="";try{EMAIL=(await db.auth.getSession()).data.session.user.email.toLowerCase()}catch(e){}
const DUENO=DAY.dueno===true||EMAIL===PRINCIPAL;/* solo el dueño nombra o quita principales */
const ESP=DUENO||(me.rol==="admin"&&me.principal===true);
mountSide($("side"),"usuarios",me.rol);$("app").classList.remove("hidden");$("bnav").remove();
document.querySelector("main").style.paddingBottom="30px";
$("inv").classList.add("hidden");/* la invitación por correo se abre desde «+ Nueva cuenta» */
let U=[],I=[],AL={};/* AL = correo extra o usuario corto de cada dueño/principal (migración 130) */
async function cargar(){
 const [a,b]=await Promise.all([db.from("profiles").select("*").order("created_at"),db.from("invitaciones").select("*").eq("usada",false).order("created_at",{ascending:false})]);
 if(a.error)throw new Error(a.error.message);U=a.data||[];I=b.data||[];
 AL={};if(ESP){const r=await db.rpc("accesos_alternos_lista");if(!r.error)(r.data||[]).forEach(x=>AL[x.usuario_id]=x.alias)}}
const esDueno=u=>(u.email||"").toLowerCase()===PRINCIPAL;
const otroPri=u=>u.principal&&u.rol==="admin";
const puede=u=>ESP&&!esDueno(u)&&(DUENO||!otroPri(u));
/* contraseña al azar fácil de dictar: sin letras que se confunden (l/1, O/0) */
function genClave(){const L="abcdefghjkmnpqrstuvwxyz",N="23456789",a=new Uint32Array(8);crypto.getRandomValues(a);
 const p=i=>(i%2?N:L)[a[i]%(i%2?N.length:L.length)];return p(0).toUpperCase()+p(2)+p(4)+p(1)+p(3)+"-"+p(6)+p(5)+p(7)+p(3)}
let FIL="";
function pintar(){
 const ad=U.filter(u=>u.rol==="admin"&&u.activo).length,ve=U.filter(u=>u.rol==="vendedor"&&u.activo).length;
 $("uKpi").innerHTML=`<div><span>Administradores</span><b>${ad}</b></div><div><span>Vendedores</span><b>${ve}</b></div><div><span>Invitaciones</span><b>${I.length}</b></div>`;
 $("uF").querySelectorAll("[data-f]").forEach(b=>b.classList.toggle("on",b.dataset.f===FIL));
 $("iWrap").classList.toggle("hidden",!I.length);
 $("iList").innerHTML=I.map(i=>`<div class="rw"><div class="th ph">✉</div><div class="ti"><b>${esc(i.email)}</b><small>${i.rol==="admin"?"Administrador":"Vendedor"}${i.nombre?" · "+esc(i.nombre):""} · invitado ${fdate(i.created_at)}</small></div><span class="bd or">Esperando registro</span>${ESP?`<button class="btn g sm" data-qi="${esc(i.email)}" style="color:var(--bad)">Quitar</button>`:""}</div>`).join("");
 /* el dueño primero, luego las cuentas activas y al final las desactivadas (cada grupo por fecha de alta) */
 const rk=u=>esDueno(u)?0:otroPri(u)?1:u.rol==="admin"?2:3;/* arriba el dueño y los principales, luego administradores y vendedores */
 const orden=[...U].sort((a,b)=>((b.activo?1:0)-(a.activo?1:0))||(rk(a)-rk(b)));
 const vis=orden.filter(u=>!FIL||(FIL==="off"?!u.activo:u.activo&&u.rol===FIL));
 $("uList").innerHTML=vis.length?vis.map(u=>{const pr=esDueno(u),ok=puede(u),yo=u.id===me.id;
  const bdg=!DUENO?"":pr?'<span class="bd ok">Dueño</span>':otroPri(u)?'<span class="bd ok">Principal</span>':"";
  const rol=`<span class="bd ${u.rol==="admin"?"pu":"bl2"}">${u.rol==="admin"?"Administrador":"Vendedor"}</span>`;
  const est=u.activo?"":'<span class="bd mu">Desactivada</span>';
  const nm=u.modulos_ocultos&&Array.isArray(u.modulos_ocultos)?u.modulos_ocultos.length:0,btns=[];
  if(ok&&!yo)btns.push(`<button type="button" data-pw="${u.id}" title="Contraseña" aria-label="Contraseña de ${esc(u.nombre)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></svg></button>`);
  if(ok&&u.rol!=="admin")btns.push(`<button type="button" data-perm="${u.id}" title="Permisos" aria-label="Permisos de ${esc(u.nombre)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>${nm?`<i>${nm}</i>`:""}</button>`);
  const ed=ESP&&(yo||(!pr&&(DUENO||!otroPri(u))));
  if(ed)btns.push(`<button type="button" data-ed="${u.id}" title="Nombre y foto" aria-label="Nombre y foto de ${esc(u.nombre)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>`);
  const alt=ESP&&u.activo&&u.rol==="admin"&&(pr||otroPri(u))&&(DUENO||yo);
  if(alt)btns.push(`<button type="button" data-alt="${u.id}" title="Correo extra para entrar" aria-label="Correo extra para entrar de ${esc(u.nombre)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/></svg></button>`);
  if(ESP&&!pr&&!yo)btns.push(`<button type="button" data-mas="${u.id}" title="Más opciones" aria-label="Más opciones de ${esc(u.nombre)}">•••</button>`);
  return `<div class="uk${u.activo?"":" off"}"><div class="av">${u.avatar?`<img src="${esc(u.avatar)}" alt="">`:esc((u.nombre||"?")[0].toUpperCase())}</div>
   <b>${esc(u.nombre)}</b>${u.codigo?`<span class="ucod" title="Código de identificación">ID ${esc(u.codigo)}</span>`:""}<div class="bds">${rol}${bdg}${est}</div><small>${esc(u.email||"sin correo")}</small>${AL[u.id]?`<small class="ualt" title="También entra con este">${esc(AL[u.id])}</small>`:""}<small>desde ${fdate(u.created_at)}</small>
   ${btns.length?`<div class="ib">${btns.join("")}</div>`:""}</div>`}).join(""):`<div class="empty">No hay cuentas aquí.</div>`}
/* ---- + Nueva cuenta (sin correo real) ---- */
if(ESP){
 $("nCta").innerHTML=`<details class="ncta" id="nDet"><summary>+ Nueva cuenta <small>para tu equipo</small></summary>
  <p class="hint" style="margin:8px 0 0">Entran con el usuario y la contraseña que tú les das. No necesitan correo real.</p>
  <label for="nNom">Nombre</label><input id="nNom" maxlength="60" autocomplete="off" placeholder="Ej.: Carla Pérez">
  <label for="nUsr">Usuario</label><div class="uem"><input id="nUsr" maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="vendedor1"><span>${DOM}</span></div>
  <div class="n2"><div><label for="nRol">Rol</label><select id="nRol"><option value="vendedor">Vendedor</option><option value="admin">Administrador</option></select></div>
  <div><label for="nPw">Contraseña</label><div class="pwx"><input id="nPw" autocomplete="new-password" autocapitalize="none" spellcheck="false" maxlength="72"><button type="button" class="gen" id="nGen">Generar</button></div></div></div>
  <button class="btn" id="nAdd" type="button" style="width:100%;margin-top:14px">Crear cuenta</button>
  <button type="button" class="ninv" id="nInv">¿Tiene correo real? Invitar por correo</button></details>`;
 $("nPw").value=genClave();$("nGen").onclick=()=>{$("nPw").value=genClave()};
 $("nUsr").addEventListener("input",e=>{const v=e.target.value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/@.*$/,"").replace(/[^a-z0-9._-]/g,"");if(v!==e.target.value)e.target.value=v});
 $("nInv").onclick=()=>{$("inv").classList.toggle("hidden");if(!$("inv").classList.contains("hidden"))$("inv").scrollIntoView({behavior:"smooth",block:"start"})};
 $("nAdd").onclick=async()=>{const nom=$("nNom").value.trim(),usr=$("nUsr").value.trim(),rol=$("nRol").value,pw=$("nPw").value;
  if(!nom){toast("Escribe el nombre de la persona");$("nNom").focus();return}
  if(!/^[a-z0-9][a-z0-9._-]{1,29}$/.test(usr)){toast("El usuario debe tener de 2 a 30 letras o números, sin espacios");$("nUsr").focus();return}
  if(pw.length<8){toast("La contraseña debe tener al menos 8 caracteres");$("nPw").focus();return}
  const ok=await espera(async()=>{await rpc("crear_cuenta_equipo",{p_nombre:nom,p_usuario:usr,p_rol:rol,p_clave:pw});return true});
  if(!ok)return;
  $("nNom").value="";$("nUsr").value="";$("nPw").value=genClave();$("nDet").open=false;$("nCta").classList.add("hidden");
  await cargar();pintar();tarjetaAcceso(nom,usr+DOM,pw,"Cuenta creada ✓")};
}
/* Tarjeta con los datos para entrar: copiar o mandar por WhatsApp */
function tarjetaAcceso(nom,mail,pw,titulo){
 const txt=`Hola ${nom}, estos son tus datos para entrar al sistema DAYMARSV:\nUsuario: ${mail}\nContraseña: ${pw}\nEntra aquí: ${new URL("index.html",location.href).href}`;
 const m=modal(esc(titulo),`<p class="hint" style="margin:0 0 10px">Dale estos datos a <b>${esc(nom)}</b>. Por seguridad, no se vuelven a mostrar.</p>
  <div class="acard"><small>Usuario</small><div>${esc(mail)}</div><small>Contraseña</small><div style="letter-spacing:.04em">${esc(pw)}</div></div>`,
  {foot:`<button class="btn g" id="aCp">Copiar</button><button class="btn g" id="aWa">WhatsApp</button><button class="btn" data-x>Listo</button>`,fijo:true});
 m.q("#aCp").onclick=async()=>{try{await navigator.clipboard.writeText(txt);toast("Datos copiados")}catch(e){toast("No se pudo copiar")}};
 m.q("#aWa").onclick=()=>{window.open("https://wa.me/?text="+encodeURIComponent(txt),"_blank","noopener")}}
/* ---- invitaciones por correo (como antes) ---- */
$("iAdd").onclick=async()=>{const em=$("iEm").value.trim().toLowerCase(),rol=$("iRol").value;
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){toast("Escribe un correo válido");return}
 const ok=await espera(async()=>{await rpc("invitar_usuario",{p_email:em,p_rol:rol,p_nombre:$("iNom").value.trim()||null});return true});
 if(ok){$("iEm").value="";$("iNom").value="";toast("Invitación creada. Ya puede crear su cuenta con ese correo.");await cargar();pintar()}};
$("iList").addEventListener("click",async e=>{const b=e.target.closest("[data-qi]");if(!b)return;
 if(!await confirmar("Se quitará la invitación de <b>"+esc(b.dataset.qi)+"</b>. Ya no podrá crear su cuenta.",{titulo:"Quitar invitación",ok:"Quitar",peligro:true}))return;
 const ok=await espera(async()=>{await rpc("quitar_invitacion",{p_email:b.dataset.qi});return true});if(ok){await cargar();pintar()}});
/* ---- acciones de cada persona ---- */
async function accion(tipo,u){
 if(tipo==="pri"){const si=!u.principal;
  if(!await confirmar(si?`<b>${esc(u.nombre)}</b> tendrá tus mismos poderes: Finanzas, borrar Actividad y facturas, Conteo físico, usuarios, roles, permisos y cerrar sesiones.<p class="pw">Solo tú podrás quitarle el principal. Nadie podrá cambiar tu cuenta.</p>`:`<b>${esc(u.nombre)}</b> seguirá siendo administrador, pero ya no tendrá los poderes del principal.`,{titulo:si?"Nombrar principal":"Quitar principal",ok:si?"Nombrar principal":"Quitar principal",peligro:!si}))return;
  if(si&&!await pedirClave("Vas a darle a "+u.nombre+" los poderes del administrador principal.",{siempre:true}))return;
  const ok=await espera(async()=>{await rpc("marcar_principal",{p_id:u.id,p_si:si});return true});
  if(ok){toast(si?u.nombre+" ahora es principal. Se aplica cuando recargue el sistema.":"Ya no es principal");await cargar();pintar()}return}
 if(tipo==="perm"){const oc=new Set(Array.isArray(u.modulos_ocultos)?u.modulos_ocultos:[]);
  const mods=DAY.GRUPOS.flatMap(g=>g.m.filter(m=>!m.adm&&!m.pri).map(m=>({...m,g:g.t})));
  const d=document.createElement("dialog");d.style.cssText="border:0;border-radius:16px;padding:0;width:min(460px,94vw);max-height:88vh;background:var(--card);color:var(--ink);box-shadow:0 20px 60px rgba(0,0,0,.35)";
  d.innerHTML=`<style>dialog::backdrop{background:rgba(0,0,0,.55)}</style><form method="dialog" style="padding:18px;display:grid;gap:10px"><h3 style="margin:0">Permisos de ${esc(u.nombre)}</h3><p class="hint" style="margin:0">Marca lo que esta persona puede ver y abrir. Los módulos solo para administradores no aparecen aquí: ya están bloqueados para vendedores.</p><div style="max-height:50vh;overflow:auto;display:grid;gap:4px">${mods.map(m=>`<label style="display:flex;gap:10px;align-items:center;padding:6px 4px"><input type="checkbox" data-k="${m.k}" ${oc.has(m.k)?"":"checked"}> <span>${esc(m.n)} <small style="color:var(--mute)">· ${esc(m.g)}</small></span></label>`).join("")}</div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn g" value="x">Cancelar</button><button class="btn" id="pOk" value="ok">Guardar</button></div></form>`;
  document.body.appendChild(d);d.showModal();d.addEventListener("close",()=>d.remove());
  d.querySelector("#pOk").onclick=async ev=>{ev.preventDefault();const ocultos=[...d.querySelectorAll("input[data-k]")].filter(x=>!x.checked).map(x=>x.dataset.k);
   const ok=await espera(async()=>{await rpc("guardar_modulos_usuario",{p_id:u.id,p_ocultos:ocultos});return true});
   if(ok){d.close();toast("Permisos guardados. Se aplican la próxima vez que "+u.nombre+" abra o recargue el sistema.");await cargar();pintar()}};return}
 if(tipo==="pw"){
  const m=modal("Contraseña de "+esc(u.nombre),`<p class="hint" style="margin:0 0 10px">Ponle una contraseña nueva a <b>${esc(u.nombre)}</b>. Se cerrará su sesión en todos sus dispositivos y entrará con la nueva.</p>
   <label for="cPw" style="display:block;font-size:13px;color:var(--mute);margin-bottom:4px">Contraseña nueva</label><div class="pwx"><input id="cPw" autocomplete="new-password" autocapitalize="none" spellcheck="false" maxlength="72" style="width:100%;box-sizing:border-box"><button type="button" class="gen" id="cGen">Generar</button></div>`,
   {foot:`<button class="btn g" data-x>Cancelar</button><button class="btn" id="cOk">Cambiar contraseña</button>`});
  m.q("#cPw").value=genClave();m.q("#cGen").onclick=()=>{m.q("#cPw").value=genClave()};
  m.q("#cOk").onclick=async()=>{const pw=m.q("#cPw").value;if(pw.length<8){toast("La contraseña debe tener al menos 8 caracteres");return}
   m.close();if(!await pedirClave("Vas a cambiar la contraseña de "+u.nombre+".",{siempre:true}))return;
   const ok=await espera(async()=>{await rpc("cambiar_clave_equipo",{p_id:u.id,p_clave:pw});return true});
   if(ok){toast("Contraseña cambiada");tarjetaAcceso(u.nombre,u.email||"",pw,"Contraseña nueva ✓")}};return}
 if(tipo==="ses"){
  if(!await confirmar(`Se cerrará la sesión de <b>${esc(u.nombre)}</b> en todos sus dispositivos. Podrá volver a entrar con su clave.`,{titulo:"Cerrar sesión",ok:"Cerrar sesión",peligro:true}))return;
  const ok=await espera(async()=>{await rpc("cerrar_sesion_usuario",{p_id:u.id});return true});if(ok)toast("Sesión de "+u.nombre+" cerrada");return}
 if(tipo==="rol"){const nr=u.rol==="admin"?"vendedor":"admin";
  if(!await pedirClave("Vas a cambiar el rol de "+u.nombre+" a "+(nr==="admin"?"administrador":"vendedor")+".",{siempre:true}))return;
  const ok=await espera(async()=>{await rpc("cambiar_rol_usuario",{p_id:u.id,p_rol:nr});return true});if(ok){toast("Rol actualizado");await cargar();pintar()}return}
 if(tipo==="del"){
  const en=localStorage.getItem("dms_lang")==="en",qn=`<b>${esc(u.nombre)}</b>${u.email?" ("+esc(u.email)+")":""}`;
  if(!await confirmar(en?`The account of ${qn} will be deleted. They will no longer be able to sign in and will disappear from Users.<br><br>Their sales, expenses and activity <b>are kept</b>. This cannot be undone.`:`Se eliminará la cuenta de ${qn}. Ya no podrá entrar y desaparece de Usuarios.<br><br>Sus ventas, gastos y actividad <b>se conservan</b>. Esto no se puede deshacer.`,{titulo:"Eliminar cuenta",ok:"Eliminar",peligro:true}))return;
  if(!await pedirClave((en?"You are about to delete the account of ":"Vas a eliminar la cuenta de ")+u.nombre+".",{siempre:true}))return;
  const ok=await espera(async()=>{await rpc("eliminar_cuenta_equipo",{p_id:u.id});return true});if(ok){toast("Cuenta eliminada");await cargar();pintar()}return}
 if(tipo==="act"){
  if(!await confirmar(u.activo?`<b>${esc(u.nombre)}</b> ya no podrá entrar al sistema. Sus ventas se conservan.`:`<b>${esc(u.nombre)}</b> podrá volver a entrar.`,{titulo:u.activo?"Desactivar cuenta":"Activar cuenta",ok:u.activo?"Desactivar":"Activar",peligro:u.activo}))return;
  const ok=await espera(async()=>{await rpc("activar_usuario",{p_id:u.id,p_activo:!u.activo});return true});if(ok){toast(u.activo?"Cuenta desactivada":"Cuenta activada");await cargar();pintar()}}}
/* ••• : el resto de opciones en una ventanita */
function masOpciones(u){const ok=puede(u),op=[];
 if(DUENO&&u.rol==="admin"&&u.activo)op.push(["pri",otroPri(u)?"Quitar principal":"Nombrar principal"]);
 if(ok)op.push(["rol","Hacer "+(u.rol==="admin"?"vendedor":"administrador")]);
 op.push(["ses","Cerrar sesión"]);
 if(ok)op.push(["act",u.activo?"Desactivar cuenta":"Activar cuenta"]);
 if(ok&&u.id!==me.id)op.push(["del","Eliminar cuenta"]);
 const m=modal(esc(u.nombre),`<div class="mlist">${op.map(([k,t])=>`<button class="btn g" data-op="${k}"${(k==="act"&&u.activo)||k==="del"?' style="color:var(--bad)"':""}>${esc(t)}</button>`).join("")}</div>`);
 m.el.addEventListener("click",e=>{const b=e.target.closest("[data-op]");if(!b)return;m.close();accion(b.dataset.op,u)})}
$("uF").addEventListener("click",e=>{const b=e.target.closest("[data-f]");if(!b)return;FIL=b.dataset.f;pintar()});
if(ESP){const nb=document.createElement("button");nb.className="btn";nb.type="button";nb.id="uNew";nb.textContent="+ Nueva";document.querySelector(".head .hact").appendChild(nb);
 nb.onclick=()=>{const c=$("nCta"),d=$("nDet");const ab=c.classList.contains("hidden");c.classList.toggle("hidden",!ab);if(d)d.open=ab;if(ab){c.scrollIntoView({behavior:"smooth",block:"start"});setTimeout(()=>{try{$("nNom").focus()}catch(e){}},250)}}}
/* Nombre y foto de otra persona (dueño o principal; migración 131). La foto se recorta cuadrada a 240 px */
function editarPerfil(u){let foto=null,quitar=false;
 const av=()=>foto?`<img src="${foto}" alt="">`:(!quitar&&u.avatar)?`<img src="${esc(u.avatar)}" alt="">`:esc((u.nombre||"?")[0].toUpperCase());
 const m=modal("Nombre y foto",`<div style="display:flex;align-items:center;gap:14px;margin-bottom:12px"><div class="av" id="edAv" style="width:72px;height:72px;font-size:28px;flex:none">${av()}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn g sm" id="edF" type="button">Cambiar foto</button><button class="btn g sm" id="edQ" type="button">Quitar foto</button><input type="file" id="edFile" accept="image/*" hidden></div></div>
  <label for="edN">Nombre</label><input id="edN" maxlength="60" value="${esc(u.nombre||"")}" autocomplete="off">
  ${u.codigo?`<p class="hint" style="margin:8px 0 0">Código de identificación: <b>${esc(u.codigo)}</b></p>`:""}
  <div id="edE" role="alert" style="color:var(--bad);min-height:18px;margin-top:6px"></div>
  <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px"><button class="btn g" data-x type="button">Cancelar</button><button class="btn" id="edG" type="button">Guardar</button></div>`);
 const q=x=>m.el.querySelector(x),pinta=()=>{q("#edAv").innerHTML=av()};
 q("#edF").onclick=()=>q("#edFile").click();q("#edQ").onclick=()=>{foto=null;quitar=true;pinta()};
 q("#edFile").onchange=function(){const f=this.files[0];if(!f)return;const im=new Image();
  im.onload=()=>{const c=document.createElement("canvas");c.width=c.height=240;const x=c.getContext("2d"),k=Math.min(im.width,im.height);
   x.fillStyle="#efe7e4";x.fillRect(0,0,240,240);x.drawImage(im,(im.width-k)/2,(im.height-k)/2,k,k,0,0,240,240);foto=c.toDataURL("image/jpeg",.85);quitar=false;pinta()};
  im.onerror=()=>{q("#edE").textContent="No se pudo leer esa imagen."};im.src=URL.createObjectURL(f)};
 m.el.querySelectorAll("[data-x]").forEach(b=>b.onclick=()=>m.close());
 q("#edG").onclick=async()=>{const n=q("#edN").value.trim();q("#edE").textContent="";if(!n){q("#edE").textContent="Escribe el nombre.";return}
  const nom=DAY.nom?DAY.nom(n):n;q("#edG").disabled=true;
  const r=await db.rpc("editar_perfil_equipo",{p_id:u.id,p_nombre:nom,p_avatar:foto,p_quitar_avatar:quitar});q("#edG").disabled=false;
  if(r.error){q("#edE").textContent=r.error.message;return}
  if(u.id===me.id&&DAY.me){DAY.me.nombre=nom;if(foto)DAY.me.avatar=foto;if(quitar)DAY.me.avatar=null}
  m.close();toast("Guardado");await cargar();pintar()}}
/* Correo extra o usuario corto para entrar (solo dueño y principales; misma cuenta y contraseña) */
function accesoExtra(u){const v=AL[u.id]||"";
 const m=modal("Correo extra para entrar",`<p class="hint" style="margin:0 0 10px"><b>${esc(u.nombre)}</b> podrá iniciar sesión escribiendo su correo de siempre <b>o</b> este correo extra o usuario corto, con la <b>misma contraseña</b>. Es la misma cuenta.</p>
  <label for="altI">Correo extra o usuario</label><input id="altI" value="${esc(v)}" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Ej.: ernesto o otro@correo.com">
  <p class="hint" style="margin:6px 0 0">Sin espacios. Los correos del sistema (facturas, recuperar contraseña) siguen llegando a ${esc(u.email||"su correo principal")}.</p>
  <div class="err2" id="altE" role="alert" style="color:var(--bad);min-height:18px;margin-top:6px"></div>
  <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px">${v?'<button class="btn g" id="altQ" style="color:var(--bad);margin-right:auto">Quitar</button>':""}<button class="btn g" data-x>Cancelar</button><button class="btn" id="altG">Guardar</button></div>`);
 const g=async q=>{const val=q?"":m.el.querySelector("#altI").value.trim();m.el.querySelector("#altE").textContent="";
  if(!q&&!val){m.el.querySelector("#altE").textContent="Escribe el correo extra o el usuario.";return}
  const r=await db.rpc("guardar_acceso_alterno",{p_usuario:u.id,p_alias:val});
  if(r.error){m.el.querySelector("#altE").textContent=r.error.message;return}
  m.close();toast(q?"Acceso extra quitado":"Listo: ya puede entrar con «"+r.data+"»");await cargar();pintar()};
 m.el.querySelector("#altG").onclick=()=>g(false);const qb=m.el.querySelector("#altQ");if(qb)qb.onclick=()=>g(true);
 m.el.querySelectorAll("[data-x]").forEach(b=>b.onclick=()=>m.close());
 setTimeout(()=>{try{m.el.querySelector("#altI").focus()}catch(e){}},200)}
$("uList").addEventListener("click",e=>{const ed=e.target.closest("[data-ed]");if(ed){const u=U.find(x=>x.id===ed.dataset.ed);if(u)editarPerfil(u);return}
 const a=e.target.closest("[data-alt]");if(a){const u=U.find(x=>x.id===a.dataset.alt);if(u)accesoExtra(u);return}
 const b=e.target.closest("[data-pw],[data-perm],[data-mas]");if(!b)return;
 const id=b.dataset.pw||b.dataset.perm||b.dataset.mas,u=U.find(x=>x.id===id);if(!u)return;
 if(b.dataset.mas)masOpciones(u);else accion(b.dataset.pw?"pw":"perm",u)});
if(ESP){const bt=document.createElement("button");bt.className="btn g sm";bt.id="cTodas";bt.style.cssText="color:var(--bad);margin:0 0 10px";bt.textContent="Cerrar la sesión de todos los demás";$("uPie").appendChild(bt);
 bt.onclick=async()=>{if(!await confirmar("Se cerrará la sesión de <b>todas las demás personas</b> en todos sus dispositivos. La tuya no se cierra.",{titulo:"Cerrar todas las sesiones",ok:"Cerrar todas",peligro:true}))return;
  const ok=await espera(async()=>{await rpc("cerrar_todas_sesiones");return true});if(ok)toast("Sesiones cerradas")}}
await espera(async()=>{await cargar()},"Cargando usuarios…");pintar();
})();
