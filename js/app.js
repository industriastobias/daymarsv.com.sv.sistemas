/* DAYMAR-SHOP · funciones compartidas (conexión, sesión y utilidades) */
(function(){
/* El sistema es solo en español (el dueño quitó el inglés el 30 dic 2026) */
try{localStorage.removeItem("dms_lang")}catch(e){}
/* Tablet grande (pantalla táctil de 1000 px o más): se agranda todo un poco, si no se ve muy pequeño (pedido del dueño 29 dic 2026) */
try{const vpT=()=>{const m=document.querySelector('meta[name="viewport"]');const ua=navigator.userAgent||"",tac=matchMedia("(any-pointer:coarse)").matches||navigator.maxTouchPoints>0;if(!m||!tac||/Windows|CrOS/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints<2))return;const fit=/viewport-fit=cover/.test(m.content)?", viewport-fit=cover":"";const a=screen.width,b=screen.height,lan=screen.orientation&&screen.orientation.type?/landscape/.test(screen.orientation.type):matchMedia("(orientation:landscape)").matches,w=lan?Math.max(a,b):Math.min(a,b),tb=Math.min(a,b)>=600;
 /* tamaño elegido en Configuración → Apariencia (solo este dispositivo; pedido del dueño 31 dic 2026) */
 let op=1;try{op=parseFloat(localStorage.getItem("dms_tam"))||1}catch(e){}if(!(op>=.7&&op<=1.6))op=1;
 const f=Math.round((tb?(w>=1200?1.15:w>=1000?1.08:1):1)*op*100)/100;const c=f!==1&&w>0?"width="+Math.round(w/f)+fit+", interactive-widget=resizes-content":"width=device-width, initial-scale=1"+fit;if(m.content!==c)m.content=c;const de=document.documentElement;de.style.zoom="";de.style.removeProperty("--zf");if(f!==1)setTimeout(()=>{const q=innerWidth/(w/f);if(q>1.15||q<.87){const z=Math.max(.6,Math.min(1.6,q));de.style.zoom=String(z);de.style.setProperty("--zf",String(z))}},120)};window.__vpT=vpT;vpT();addEventListener("orientationchange",()=>setTimeout(vpT,250))}catch(e){}
const CFG={url:"https://itafqiemoulcztmhfqah.supabase.co",key:"sb_publishable_gkdG2OvACj7eGxaa5JSsLw_wO7w0bEB"};
/* Ninguna consulta puede quedarse colgada para siempre: a los 30 s se corta y la pantalla vuelve a responder (las subidas de archivos quedan fuera) */
/* Las peticiones de inicio de sesión (/auth/) tampoco se cortan: si se corta una renovación a medias, Supabase invalida la sesión y hay que volver a entrar */
const fetchLimite=(u,o)=>{const url=String(u&&u.url||u);if(/\/(storage|auth)\/v1\//.test(url))return fetch(u,o);
 const c=new AbortController(),t=setTimeout(()=>c.abort(),30000);if(o&&o.signal){if(o.signal.aborted)c.abort();else o.signal.addEventListener("abort",()=>c.abort())}
 return fetch(u,{...(o||{}),signal:c.signal}).finally(()=>clearTimeout(t))};
const db=supabase.createClient(CFG.url,CFG.key,{global:{fetch:fetchLimite}});
/* Fotos en Cloudflare R2 (opcional). Vacío = se siguen guardando en Supabase. Ver cloudflare/LEEME.md */
const R2={worker:"https://daymar-fotos.daymarsv.workers.dev",publico:"https://daymar-fotos.daymarsv.workers.dev/f"};
const sesionToken=async()=>{const s=(await db.auth.getSession()).data.session;if(!s)throw new Error("Tu sesión expiró. Vuelve a entrar.");return s.access_token};
const fotosAlm={
 r2:()=>!!R2.worker,
 url:path=>R2.worker?R2.publico.replace(/\/$/,"")+"/"+path:db.storage.from("productos").getPublicUrl(path).data.publicUrl,
 async subirSupabase(path,blob){const {error}=await db.storage.from("productos").upload(path,blob,{contentType:"image/jpeg"});if(error)throw new Error(error.message);return db.storage.from("productos").getPublicUrl(path).data.publicUrl},
 async subir(path,blob){
  if(!R2.worker)return fotosAlm.subirSupabase(path,blob);
  try{return await fotosAlm.subirR2(path,blob)}catch(e){console.warn("R2 falló, se guarda en Supabase:",e.message);return fotosAlm.subirSupabase(path,blob)}},
 async subirR2(path,blob){
  const r=await fetch(R2.worker.replace(/\/$/,"")+"/subir?path="+encodeURIComponent(path),{method:"POST",headers:{Authorization:"Bearer "+await sesionToken(),"Content-Type":blob.type||"image/jpeg"},body:blob});
  if(!r.ok){let m="";try{m=(await r.json()).error}catch(e){}throw new Error(m||"No se pudo subir la foto ("+r.status+")")}
  return fotosAlm.url(path)},
 async quitar(paths){paths=(paths||[]).filter(Boolean);if(!paths.length)return;
  /* se borra en los dos lugares: lo que no exista allí simplemente se ignora */
  try{await db.storage.from("productos").remove(paths)}catch(e){}
  if(R2.worker)try{await fetch(R2.worker.replace(/\/$/,"")+"/borrar",{method:"POST",headers:{Authorization:"Bearer "+await sesionToken(),"Content-Type":"application/json"},body:JSON.stringify({paths})})}catch(e){}}
};
/* Importa el catálogo de la tienda en línea (products.js) al sistema. Solo administrador principal. */
const TIENDA_BASE="https://industriastobias.github.io/klohesvtiendaonline/";
async function leerCatalogoTienda(){
 const r=await fetch(TIENDA_BASE+"products.js?t="+Date.now(),{cache:"no-store"});if(!r.ok)throw new Error("No se pudo leer la tienda ("+r.status+")");
 const txt=await r.text();
 /* se ejecuta aislado en un Worker (sin acceso a tu sesión ni a la página) */
 const src="try{"+txt+";postMessage({ok:true,p:JSON.parse(JSON.stringify(products))})}catch(e){postMessage({ok:false,e:String(e)})}";
 const w=new Worker(URL.createObjectURL(new Blob([src],{type:"text/javascript"})));
 const res=await new Promise((ok,ko)=>{const t=setTimeout(()=>{w.terminate();ko(new Error("La lectura tardó demasiado"))},15000);w.onmessage=e=>{clearTimeout(t);w.terminate();ok(e.data)};w.onerror=e=>{clearTimeout(t);w.terminate();ko(new Error("No se pudo leer products.js"))}});
 if(!res.ok||!Array.isArray(res.p))throw new Error(res.e||"products.js no tiene el formato esperado");
 return res.p}
function fotosTienda(p){
 const fina=/^joyer[ií]a fina$/i.test(String(p.category||"").trim());
 const L=Array.isArray(p.images)&&p.images.length?p.images:[p.barcode+".jpg"];
 const out=L.map((im,i)=>{let x=String(im).trim();if(/^https?:/i.test(x))return x;
  if(!fina)return TIENDA_BASE+"generalimg/"+encodeURIComponent(x.includes("/")?x.split("/").pop():x);
  x=x.replace(/^prodimg\//i,"").replace(/_(\d+)(\.[^.]+)$/i,".$1$2");
  if(i===0&&x.toLowerCase()===String(p.barcode).toLowerCase()+".jpg")x=p.barcode+".1.jpg";
  return TIENDA_BASE+"prodimg/"+encodeURIComponent(x)});
 return [...new Set(out)]}
/* ---------- Avisos de pedidos en línea (notificaciones) ---------- */
const PUSH={pub:"BGZA-VjRlPkG10Mby0694GzuiI_nz2qEEB0bYxpuRD8sr2ucHdJCSzY_1ecYXyVCTjvJk_S_9vpCVwjwZwxS5Xw",worker:"https://daymar-push.daymarsv.workers.dev"};
const u8=b=>{b=b.replace(/-/g,"+").replace(/_/g,"/");b+="=".repeat((4-b.length%4)%4);const r=atob(b),u=new Uint8Array(r.length);for(let i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u};
const esIOS=()=>/iPhone|iPad/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const instalada=()=>matchMedia("(display-mode: standalone)").matches||matchMedia("(display-mode: fullscreen)").matches||navigator.standalone===true;
async function suscripcionActual(){try{const reg=await navigator.serviceWorker.ready;return await reg.pushManager.getSubscription()}catch(e){return null}}
async function regWorker(j,quitar){try{const {data}=await db.auth.getSession();const t=data&&data.session&&data.session.access_token;if(!t)return;
 await fetch(PUSH.worker+"/registrar",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+t},body:JSON.stringify({endpoint:j.endpoint,p256dh:j.keys&&j.keys.p256dh,auth:j.keys&&j.keys.auth,quitar:!!quitar})})}catch(e){}}
async function pintarAvisos(q){
 const box=q("#cfPush");if(!box)return;const adm=DAY.me&&DAY.me.rol==="admin";
 if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){box.innerHTML='<p class="cf-m" style="margin:0">Este navegador no permite avisos.'+(esIOS()?" En iPhone hay que instalar la app primero: Compartir → Agregar a pantalla de inicio, y abrirla desde el ícono.":"")+"</p>";return}
 if(esIOS()&&!instalada()){box.innerHTML='<p class="cf-m" style="margin:0">En iPhone los avisos solo funcionan con la app instalada: toca Compartir → <b>Agregar a pantalla de inicio</b>, abre el sistema desde ese ícono y vuelve aquí.</p>';return}
 if(Notification.permission==="granted"&&!(await suscripcionActual()))await renovarAvisos();
 const sub=await suscripcionActual(),perm=Notification.permission;
 if(perm==="denied"){box.innerHTML='<p class="cf-m" style="margin:0">Los avisos están bloqueados en este navegador. Actívalos en los permisos del sitio (candado junto a la dirección) y vuelve aquí.</p>';return}
 const n=await db.rpc("mis_dispositivos_push").then(r=>r.data||0,()=>0);
 box.innerHTML=`<p class="cf-m" style="margin:0 0 10px">${sub?"Los avisos están <b>activados</b> en este dispositivo.":(adm?"Recibe una notificación en este dispositivo cuando llegue un pedido en línea o te asignen una tarea.":"Recibe una notificación en este dispositivo cuando te asignen una tarea.")} Dispositivos con avisos: ${n}.</p>`+
  (sub?'<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn g s" id="cfAvT">Probar aviso</button><button type="button" class="btn g s" id="cfAvOff">Desactivar aquí</button></div>':'<button type="button" class="btn s" id="cfAvOn">Activar avisos en este dispositivo</button>');
 if(sub)regWorker(sub.toJSON());
 const on=q("#cfAvOn"),off=q("#cfAvOff"),pr=q("#cfAvT");
 if(on)on.onclick=async()=>{on.disabled=true;try{
  const p=await Notification.requestPermission();if(p!=="granted"){toast("No se dieron permisos para los avisos");return pintarAvisos(q)}
  const reg=await navigator.serviceWorker.ready;const s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(PUSH.pub)});const j=s.toJSON();
  const r=await db.rpc("guardar_suscripcion_push",{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_dispositivo:(esIOS()?"iPhone":/Android/.test(navigator.userAgent)?"Android":"Computadora")});
  if(r.error)throw new Error(r.error.message);await regWorker(j);toast("Avisos activados");pintarAvisos(q)}catch(e){toast("No se pudo activar: "+(e.message||e));on.disabled=false}};
 if(off)off.onclick=async()=>{try{const s=await suscripcionActual();if(s){await regWorker(s.toJSON(),true);await db.rpc("quitar_suscripcion_push",{p_endpoint:s.endpoint});await s.unsubscribe()}toast("Avisos desactivados");pintarAvisos(q)}catch(e){toast("No se pudo desactivar")}};
 if(pr)pr.onclick=async()=>{pr.disabled=true;try{const r=await db.rpc("probar_aviso",{p_endpoint:sub.endpoint});if(r.error)throw r.error;toast(r.data?"Aviso enviado: míralo en tus notificaciones":"Este dispositivo no está registrado. Toca «Desactivar aquí» y vuelve a activarlo.")}catch(e){toast("No se pudo enviar el aviso")}pr.disabled=false}}
/* Al abrir la app: si este dispositivo tiene avisos permitidos, vuelve a guardar su suscripción (o crea una nueva si se perdió). */
async function renovarAvisos(){try{
 if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)||Notification.permission!=="granted")return;
 /* Cada vez que se abre la app: si el teléfono perdió la suscripción (Chrome en Android a veces la borra), se crea otra sola sin preguntar */
 const reg=await navigator.serviceWorker.ready;let s=await reg.pushManager.getSubscription();
 if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(PUSH.pub)});
 const j=s.toJSON(),hoy=new Date().toDateString(),clave=hoy+"|"+j.endpoint;
 if(localStorage.getItem("dms_push_ok")===clave)return;   /* ya guardada hoy con este mismo endpoint */
 const r=await db.rpc("guardar_suscripcion_push",{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_dispositivo:(esIOS()?"iPhone":/Android/.test(navigator.userAgent)?"Android":"Computadora")});
 if(!r.error){localStorage.setItem("dms_push_ok",clave);regWorker(j)}}catch(e){}}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&window.DAY&&DAY.me)renovarAvisos()});
async function importarTienda(btn){
 const t0=btn.textContent;btn.disabled=true;btn.textContent="Leyendo la tienda…";
 try{
  const P=await leerCatalogoTienda();
  const vistos=new Set(),items=[];let rep=0;
  P.forEach(p=>{const b=String(p.barcode||"").trim();if(!b||vistos.has(b)){rep++;return}vistos.add(b);items.push({name:p.name,price:p.price,stock:p.stock,barcode:b,category:p.category,description:p.description||null,imgs:fotosTienda(p)})});
  const conStock=items.filter(i=>+i.stock>0).length,uds=items.reduce((t,i)=>t+(+i.stock||0),0);
  btn.textContent=t0;
  const txt="Se importarán "+items.length+" productos de la tienda: "+conStock+" con stock ("+uds+" unidades) y "+(items.length-conStock)+" agotados."+(rep?" ("+rep+" repetidos o sin código se omiten.)":"")+"\n\nIMPORTANTE: se BORRARÁN los productos que hoy tienes en el sistema. Los que aparecen en alguna venta (completada o pendiente) no se borran: quedan ocultos para conservar tus ventas y facturas. Las ventas, facturas y clientes no se tocan. Esto no se puede deshacer.\n\nPara confirmar escribe IMPORTAR:";
  const v=await input(txt,"",{titulo:"Importar productos de la tienda",ok:"Importar",peligro:true});
  if(v===null||String(v).trim().toUpperCase()!=="IMPORTAR"){if(v!==null)await say("No se escribió IMPORTAR. No se cambió nada.");return}
  btn.textContent="Importando…";
  const r=await db.rpc("importar_productos_tienda",{p_items:items,p_limpiar:true});
  if(r.error)throw new Error(r.error.message);const d=r.data||{};
  await say("Listo. Importados: "+d.importados+" productos con "+d.fotos+" fotos. Borrados del sistema: "+d.borrados+". Ocultos por tener ventas: "+d.ocultos+"."+(d.omitidos?" Omitidos: "+d.omitidos+(d.omitidos_codigos&&d.omitidos_codigos.length?" ("+d.omitidos_codigos.slice(0,8).join(", ")+")":"")+".":"")+" Recarga la página. Las fotos siguen en la tienda; usa «Pasar fotos a Cloudflare» para copiarlas.",{titulo:"Importación terminada"})
 }catch(e){await say("No se pudo importar: "+e.message+". No se cambió nada.")}
 finally{btn.disabled=false;btn.textContent=t0}}
/* Regenera una sola vez todos los códigos de barras (productos y colores). Guarda los anteriores. */
async function regenerarBarras(btn){
 const t0=btn.textContent;
 try{
  const v=await input("Se cambiará el código de barras de TODOS los productos (en stock, agotados y ocultos) y de sus colores. Solo se puede hacer UNA vez.\n\nOJO: las etiquetas ya impresas dejarán de funcionar, los enlaces de WhatsApp y las fotos de la tienda que usan el código anterior se rompen, y los pedidos en línea pendientes con códigos viejos no encontrarán el producto.\n\nEscribe REGENERAR para continuar.","",{titulo:"Regenerar códigos de barras",ok:"Regenerar",peligro:true});
  if(v===null||String(v).trim().toUpperCase()!=="REGENERAR"){if(v!==null)await say("No se escribió REGENERAR. No se cambió nada.");return}
  btn.disabled=true;btn.textContent="Regenerando…";
  const r=await db.rpc("regenerar_codigos_barras_una_vez");if(r.error)throw new Error(r.error.message);const d=r.data||{};
  await say("Listo. Códigos nuevos: "+d.productos+" productos y "+d.variantes+" colores. Recarga las páginas del sistema para verlos.")
 }catch(e){await say("No se pudo regenerar: "+e.message+". No se cambió nada.")}
 finally{btn.disabled=false;btn.textContent=t0}}
/* Pasa a R2 las fotos que hoy están en Supabase y actualiza sus enlaces. No borra nada de Supabase. */
async function pasarFotosR2(btn){
 if(!R2.worker){await say("Cloudflare R2 todavía no está conectado. Sigue la guía cloudflare/LEEME.md y pide a Claude que lo conecte.");return}
 if(!await ask("Se copiarán a Cloudflare R2 las fotos que están en Supabase y los productos pasarán a usar las nuevas direcciones. Las fotos originales NO se borran de Supabase todavía (puedes liberarlas después). Puede tardar unos minutos; no cierres la página.",{titulo:"Pasar fotos a Cloudflare",ok:"Empezar"}))return;
 const t0=btn.textContent;btn.disabled=true;
 const marca="/object/public/productos/",srcDe={},rutaDe=u=>{if((u||"").startsWith(TIENDA_BASE)){const p="tienda/"+decodeURIComponent(u.slice(TIENDA_BASE.length).split("?")[0]);srcDe[p]=u;return p}const i=(u||"").indexOf(marca);return i<0?null:decodeURIComponent(u.slice(i+marca.length).split("?")[0])};
 try{
  const R=[];for(let f=0;;f+=1000){const {data,error}=await db.from("producto_imagenes").select("id,producto_id,url,thumb_url").range(f,f+999);if(error)throw new Error(error.message);R.push(...data);if(data.length<1000)break}
  const rutas=new Set();R.forEach(r=>{[r.url,r.thumb_url].forEach(u=>{const p=rutaDe(u);if(p)rutas.add(p)})});
  const L=[...rutas];let hechas=0,fallas=0;
  const pool=async(n)=>{let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<L.length){const p=L[i++];
    try{const r=await fetch(srcDe[p]||db.storage.from("productos").getPublicUrl(p).data.publicUrl);if(!r.ok)throw new Error("origen "+r.status);const b=await r.blob();await fotosAlm.subirR2(p,b.type?b:new Blob([b],{type:"image/jpeg"}))}catch(e){fallas++;rutas.delete(p)}
    hechas++;btn.textContent="Copiando… "+hechas+"/"+L.length}}))};
  await pool(4);
  let act=0;
  for(const r of R){const pu=rutaDe(r.url),pt=rutaDe(r.thumb_url),ok=(p)=>!p||rutas.has(p);if(!ok(pu)||!ok(pt)||(!pu&&!pt))continue;
   const nu=pu?fotosAlm.url(pu):r.url,nt=pt?fotosAlm.url(pt):r.thumb_url;
   const e1=await db.from("producto_imagenes").update({url:nu,thumb_url:nt,...(pu?{path:pu}:{}),...(pt?{thumb_path:pt}:{})}).eq("id",r.id);if(e1.error)throw new Error(e1.error.message);
   if(r.thumb_url&&nt!==r.thumb_url){const e2=await db.from("productos").update({foto_url:nt}).eq("id",r.producto_id).eq("foto_url",r.thumb_url);if(e2.error)throw new Error(e2.error.message)}
   act++}
  await say("Listo: "+(L.length-fallas)+" de "+L.length+" archivos copiados a Cloudflare y "+act+" fotos actualizadas."+(fallas?" "+fallas+" no se pudieron copiar y siguen en Supabase.":"")+" Revisa que las fotos se vean bien en el sistema y en la tienda; después podrás borrar las originales de Supabase.",{titulo:"Fotos pasadas"})
 }catch(e){await say("Se detuvo: "+e.message+". Lo que ya se copió no se pierde; puedes volver a intentarlo.")}
 finally{btn.disabled=false;btn.textContent=t0}}
/* Fotos más rápidas: crea una miniatura liviana (480 px) de cada foto de producto que no la tenga.
   Las listas, tarjetas y la tienda usan la miniatura; la foto grande no se toca (se usa al abrir el producto). */
async function crearMiniaturas(btn){
 if(!R2.worker){await say("Cloudflare R2 todavía no está conectado.");return}
 const t0=btn.textContent;btn.disabled=true;btn.textContent="Revisando fotos…";
 try{
  const R=[];for(let f=0;;f+=1000){const {data,error}=await db.from("producto_imagenes").select("id,producto_id,url,thumb_url,path,thumb_path").range(f,f+999);if(error)throw new Error(error.message);R.push(...data);if(data.length<1000)break}
  const L=R.filter(r=>r.url&&(!r.thumb_url||r.thumb_url===r.url));
  if(!L.length){await say("Todas tus fotos ya tienen miniatura. Las listas y la tienda ya cargan la versión liviana.",{titulo:"Fotos más rápidas"});return}
  btn.textContent=t0;
  if(!await ask("Se creará una miniatura liviana para "+L.length+" foto"+(L.length===1?"":"s")+". Las listas, el punto de venta y la tienda cargarán mucho más rápido. Las fotos grandes no se tocan. Puede tardar unos minutos; no cierres la página.",{titulo:"Fotos más rápidas",ok:"Empezar"}))return;
  const base=R2.publico.replace(/\/$/,"")+"/";
  const mini=async b=>{const im=await createImageBitmap(b);const s=Math.min(1,480/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(im.width*s));c.height=Math.max(1,Math.round(im.height*s));
   const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality="high";x.drawImage(im,0,0,c.width,c.height);if(im.close)im.close();
   return await new Promise(ok=>c.toBlob(ok,"image/jpeg",.8))};
  const ruta=r=>{let p=r.path||(String(r.url).startsWith(base)?decodeURIComponent(String(r.url).slice(base.length).split("?")[0]):null);if(!p)p="mini/"+r.producto_id+"/"+r.id+".jpg";return p.replace(/(_t)?\.(jpe?g|png|webp)$/i,"")+"_t.jpg"};
  let hechas=0,fallas=0,act=0,i=0;
  await Promise.all(Array.from({length:3},async()=>{while(i<L.length){const r=L[i++];
   try{const res=await fetch(r.url,{cache:"no-store"});if(!res.ok)throw new Error("origen "+res.status);
    const b=await mini(await res.blob());if(!b)throw new Error("sin imagen");
    const tp=ruta(r),tu=await fotosAlm.subirR2(tp,b);
    const e1=await db.from("producto_imagenes").update({thumb_url:tu,thumb_path:tp}).eq("id",r.id);if(e1.error)throw new Error(e1.error.message);
    for(const viejo of [...new Set([r.thumb_url,r.url].filter(Boolean))]){const e2=await db.from("productos").update({foto_url:tu}).eq("id",r.producto_id).eq("foto_url",viejo);if(e2.error)throw new Error(e2.error.message)}
    act++}catch(e){fallas++}
   hechas++;btn.textContent="Creando miniaturas… "+hechas+"/"+L.length}}));
  await say("Listo: "+act+" miniatura"+(act===1?"":"s")+" creada"+(act===1?"":"s")+"."+(fallas?" "+fallas+" no se pudieron crear (puedes volver a intentarlo).":"")+" Recarga las páginas para ver las fotos más rápido.",{titulo:"Fotos más rápidas"})
 }catch(e){await say("Se detuvo: "+e.message+". Lo que ya se hizo no se pierde; puedes volver a intentarlo.")}
 finally{btn.disabled=false;btn.textContent=t0}}
/* Nombres de personas: primera letra de cada nombre y apellido en mayúscula, las demás en minúscula (pedido del dueño, 27 dic 2026). Solo cambia cómo se ve. */
const nom=s=>{const t=String(s==null?"":s).trim().replace(/\s+/g," ");if(!t||/@|\d{3}/.test(t))return t;if(/^clientes varios$/i.test(t))return "Clientes varios";return t.toLocaleLowerCase("es").replace(/(^|[\s\-'’(])(\p{L})/gu,(m,a,b)=>a+b.toLocaleUpperCase("es")).replace(/ (De|Del|La|Las|Los|Y|E)(?= )/g,(m,w)=>" "+w.toLowerCase())};
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $$=n=>"$"+Number(n||0).toLocaleString("es-SV",{minimumFractionDigits:2,maximumFractionDigits:2});
const ymd=d=>d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2);
const toast=t=>{const e=document.getElementById("toast");if(!e)return;e.textContent=t;e.classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("on"),3000)};
try{const th=localStorage.getItem("dms_th");if(th)document.documentElement.dataset.theme=th}catch(e){}
const barraColor=()=>{try{const r=document.documentElement,dk=r.dataset.theme?r.dataset.theme==="dark":matchMedia("(prefers-color-scheme:dark)").matches;const m=document.querySelector('meta[name="theme-color"]');if(m&&!m.media)m.content=dk?"#141F55":"#F5F2F3"}catch(e){}};barraColor();try{new MutationObserver(barraColor).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});matchMedia("(prefers-color-scheme:dark)").addEventListener("change",barraColor)}catch(e){}
/* Limpieza de las pruebas de pantalla completa (28 dic 2026; la app volvió a modo normal «standalone») */
try{["dms_cutout","dms_diag"].forEach(k=>localStorage.removeItem(k));sessionStorage.removeItem("dms_cut_rl")}catch(e){}
const toggleTheme=()=>{const r=document.documentElement,dk=r.dataset.theme?r.dataset.theme==="dark":matchMedia("(prefers-color-scheme:dark)").matches;r.dataset.theme=dk?"light":"dark";try{localStorage.setItem("dms_th",r.dataset.theme)}catch(e){}};
/* Iconos (líneas finas) y grupos del menú. ok = ya conectado a la base de datos · adm = solo administrador */
const ICON={
 tareas:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM8.5 13l2 2 4-4.5"/>',
 dte:'<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 15h5M10 18h3"/><circle cx="7" cy="17" r="3.2"/><path d="M5.6 17l1 1 1.8-2"/>',
 grafica:'<path d="M4 20V4M4 20h16"/><rect x="7.5" y="11" width="3" height="6" rx=".6"/><rect x="12.5" y="7" width="3" height="10" rx=".6"/><rect x="17.5" y="13" width="2.5" height="4" rx=".6"/>',
 tienda:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
 meta:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
 guia:'<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
 kardex:'<path d="M7 4v14M7 18l-3-3M7 18l3-3M17 20V6M17 6l-3 3M17 6l3 3"/>',
inbox:'<path d="M3 13l2.5-8h13L21 13v6H3z"/><path d="M3 13h5l1.5 3h5l1.5-3h5"/>',
image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 9"/>',
book:'<path d="M4 4h6a3 3 0 013 3v13a2 2 0 00-2-2H4z"/><path d="M20 4h-6a3 3 0 00-1 .2V20a2 2 0 012-2h5z"/>',
shield:'<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
pulse:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
 globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"/>',
 hourglass:'<path d="M6 3h12M6 21h12M7 3v3.5a5 5 0 002 4 5 5 0 01-2 4V21M17 3v3.5a5 5 0 01-2 4 5 5 0 012 4V21"/>',
 preventa:'<path d="M12 3.5l2.4 5 5.4.7-4 3.8 1 5.4L12 15.8l-4.8 2.6 1-5.4-4-3.8 5.4-.7z"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
 cart:'<circle cx="9" cy="20" r="1.2"/><circle cx="18" cy="20" r="1.2"/><path d="M2 3h3l2.7 12.4a1 1 0 001 .8h9.7a1 1 0 001-.8L21 7H6"/>',
 box:'<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
 store:'<path d="M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9c0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0"/>',
 users:'<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0112 0v1M17 4a4 4 0 010 8M22 21v-1a5 5 0 00-4-4.9"/>',
 tag:'<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
 receipt:'<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
 quote:'<path d="M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
 sale:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M8 16h2M12 16h2"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4"/>',
 chip:'<rect x="7" y="7" width="10" height="10" rx="1"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
 bank:'<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18"/>',
 stock:'<path d="M3 9l9-6 9 6v12H3z"/><path d="M8 21v-7h8v7"/>',
 home:'<path d="M3 12l9-9 9 9M5 10v10h14V10"/>',
 undo:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 sliders:'<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'};
const GRUPOS=[
 {t:"Vender",m:[{k:"almacenamiento",n:"Punto de venta",i:"sale",h:"almacenamiento.html",ok:1},{k:"compra",n:"Compra",i:"cart",h:"compra.html",ok:1,adm:1},{k:"pendientes",n:"Pendientes",i:"hourglass",h:"pendientes.html",ok:1},{k:"pedidos",n:"Pedidos en línea",i:"inbox",h:"pedidos.html",ok:1},{k:"preventa",n:"Preventa",i:"preventa",h:"preventa.html",ok:1},{k:"ventas",n:"Historial de ventas",i:"clock",h:"ventas.html",ok:1},{k:"facturas",n:"Facturas",i:"receipt",h:"almacenamiento.html#fac",ok:1},{k:"clientes",n:"Clientes",i:"users",h:"clientes.html",ok:1},{k:"devoluciones",n:"Devoluciones",i:"undo",h:"devoluciones.html",ok:1,adm:1}]},
 {t:"Almacén",m:[{k:"inventario",n:"Inventario",i:"box",h:"reportes.html",ok:1},{k:"fotos",n:"Fotos",i:"image",h:"fotos.html",ok:1,adm:1},{k:"catalogo",n:"Catálogo",i:"book",h:"catalogo.html",ok:1},{k:"equipo",n:"Equipo y tareas",i:"tareas",h:"equipo.html",ok:1},{k:"dashboard",n:"Dashboard",i:"grafica",h:"dashboard.html",ok:1,adm:1},{k:"kardex",n:"Kardex",i:"kardex",h:"kardex.html",ok:1,adm:1},{k:"cotizacion",n:"Cotización",i:"quote",h:"cotizacion.html",ok:1,adm:1},{k:"correos",n:"Correos enviados",i:"mail",h:"correos.html",ok:1,adm:1},{k:"conteo",n:"Conteo físico",i:"stock",h:"conteo.html",ok:1,adm:1,pri:1}]},
 {t:"Negocio",m:[{k:"descuentos",n:"Descuentos",i:"tag",h:"descuentos.html",ok:1,adm:1},{k:"finanzas",n:"Finanzas",i:"bank",h:"finanzas.html",ok:1,adm:1},{k:"metas",n:"Metas",i:"meta",h:"metas.html",ok:1,adm:1},{k:"guias",n:"Guías",i:"guia",h:"guias.html",ok:1,adm:1},{k:"actividad",n:"Actividad",i:"pulse",h:"actividad.html",ok:1,adm:1},{k:"tienda",n:"Tienda en línea",i:"tienda",h:"https://industriastobias.github.io/klohesvtiendaonline/",ext:1,ok:1,adm:1}]}];
const svg=k=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
/* Permisos por módulo: un vendedor no ve (ni abre) los módulos que el administrador principal le ocultó */
const ocultoPara=(k,perfil)=>{const p=perfil||DAY.me;return !!(p&&p.rol!=="admin"&&Array.isArray(p.modulos_ocultos)&&p.modulos_ocultos.includes(k))};
const moduloDePagina=()=>{const f=location.pathname.split("/").pop()||"index.html";const m=GRUPOS.flatMap(g=>g.m).find(x=>x.h===f);return m?m.k:(f==="ventas.html"?"ventas":"")};
const visibles=(g,rol)=>g.m.filter(m=>(!m.adm||rol==="admin")&&(!m.pri||DAY.principal)&&!ocultoPara(m.k));
const enlace=(m,c,on)=>`<a class="${c||""}${m.ok?"":" off"}${on===m.k?" on":""}" href="${m.ok?m.h:"#"}"${m.ext?' target="_blank" rel="noopener"':""} ${m.ok?"":`data-n="${esc(m.n)}"`}>${svg(m.i)}<span>${esc(m.n)}</span>${m.k==="pedidos"||m.k==="pendientes"||m.k==="equipo"?`<em class="nbd hidden" data-nbd="${m.k}"></em>`:""}</a>`;
/* Ventanas propias (reemplazan los avisos feos del navegador) */
function dlgCss(){if(document.getElementById("dayDlgCss"))return;const st=document.createElement("style");st.id="dayDlgCss";
 st.textContent='dialog.dday{border:0;border-radius:16px;padding:0;margin:auto;max-height:calc(100dvh - 24px);overflow-y:auto;width:min(420px,92vw);background:var(--card,#fff);color:var(--ink,#2a1a1f);box-shadow:0 20px 60px rgba(0,0,0,.35)}dialog.dday::backdrop{background:rgba(0,0,0,.55)}dialog.dday .dd-h{padding:18px 20px 2px;font:700 18px "Bricolage Grotesque",system-ui,sans-serif;margin:0}dialog.dday .dd-b{padding:6px 20px 12px;font:15px/1.5 "DM Sans",system-ui,sans-serif;white-space:pre-line}dialog.dday input{width:100%;box-sizing:border-box;margin-top:10px;padding:10px 12px;border:1px solid var(--line,#ddd);border-radius:10px;font:inherit;background:var(--card,#fff);color:inherit}dialog.dday .dd-f{display:flex;gap:8px;justify-content:flex-end;padding:8px 20px 18px;flex-wrap:wrap}dialog.dday button{min-height:42px;padding:8px 18px;border-radius:10px;font:700 14px "DM Sans",system-ui,sans-serif;cursor:pointer;border:1px solid var(--line,#ddd);background:none;color:var(--wine,#6B2D3E)}dialog.dday button.pr{background:var(--wine,#6B2D3E);border-color:var(--wine,#6B2D3E);color:#fff}dialog.dday button.dg{background:#B3261E;border-color:#B3261E;color:#fff}';
 document.head.appendChild(st)}
function dlg(titulo,texto,o){o=o||{};dlgCss();
 return new Promise(res=>{const d=document.createElement("dialog");d.className="dday";
  d.innerHTML=`<h2 class="dd-h">${esc(titulo)}</h2><div class="dd-b">${esc(texto)}${o.input?`<input type="${o.tipo||"text"}" value="${esc(o.def||"")}" autocomplete="${o.tipo==="password"?"current-password":"off"}">`:""}</div><div class="dd-f">${o.aviso?"":'<button type="button" data-n>'+esc(o.no||"Cancelar")+'</button>'}<button type="button" class="${o.peligro?"dg":"pr"}" data-y>${esc(o.ok||"Aceptar")}</button></div>`;
  document.body.appendChild(d);let hecho=false;
  const fin=v=>{if(hecho)return;hecho=true;try{d.close()}catch(e){}d.remove();res(v)};
  const inp=d.querySelector("input");
  d.querySelector("[data-y]").onclick=()=>fin(o.input?inp.value:true);
  const n=d.querySelector("[data-n]");if(n)n.onclick=()=>fin(o.input?null:false);
  d.addEventListener("cancel",e=>{e.preventDefault();fin(o.aviso?true:o.input?null:false)});
  if(inp)inp.addEventListener("keydown",e=>{if(e.key==="Enter")fin(inp.value)});
  d.showModal();setTimeout(()=>(inp||d.querySelector("[data-y]")).focus(),40)})}
const ask=(t,o)=>dlg((o&&o.titulo)||"Confirmar",t,o);
const say=(t,o)=>dlg((o&&o.titulo)||"Aviso",t,Object.assign({aviso:true},o));
const input=(t,def,o)=>dlg((o&&o.titulo)||"Escribe un valor",t,Object.assign({input:true,def:def},o));
/* Modo kiosco (todas las páginas): pantalla simple y grande para el mostrador; salir pide la contraseña */
/* Al cambiar de página el navegador sale de pantalla completa y solo deja volver con un toque: se vuelve a pedir en el primer toque */
let _pc=false;
function armarPantallaCompleta(){
 if(_pc)return;_pc=true;
 const quiere=()=>document.body.classList.contains("kiosco")&&!document.fullscreenElement&&!navigator.standalone&&!matchMedia("(display-mode: fullscreen)").matches&&!matchMedia("(display-mode: standalone)").matches&&document.documentElement.requestFullscreen;
 const go=()=>{if(quiere())document.documentElement.requestFullscreen().catch(()=>{})};
 ["click","touchend","keydown"].forEach(ev=>document.addEventListener(ev,go,{capture:true,passive:true}));
 setTimeout(()=>{if(quiere())toast("Toca la pantalla para volver a pantalla completa")},900);
}
async function kiosco(on,quiet){
 document.body.classList.toggle("kiosco",on);PREF("dms_kiosco",on?"1":"0");
 let x=document.getElementById("kSal");
 if(on&&!x){x=document.createElement("button");x.id="kSal";x.type="button";x.className="btn g";x.textContent="Salir del kiosco";document.body.appendChild(x);
  x.onclick=async()=>{const p=await dlg("Salir del modo kiosco","Escribe tu contraseña para salir:",{input:true,tipo:"password",ok:"Salir"});if(p===null||p==="")return;
   const r=await db.auth.signInWithPassword({email:DAY.email,password:p});if(r.error){toast("Contraseña incorrecta");return}kiosco(false)}}
 if(!on&&x)x.remove();
 try{if(on){if(!quiet&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{})}else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})}catch(e){}
 if(on)armarPantallaCompleta();
 document.dispatchEvent(new CustomEvent("kiosco",{detail:on}));
 if(!quiet)toast(on?"Modo kiosco activado":"Modo kiosco desactivado")}
const salir=()=>ask("¿Quieres cerrar tu sesión?",{titulo:"Cerrar sesión",ok:"Cerrar sesión"}).then(o=>{if(o)logout()});
/* Preferencias de este dispositivo (se guardan en el navegador) */
const PREF=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
const avatarHTML=(p,c)=>`<span class="av ${c||""}">${p&&p.avatar?`<img src="${esc(p.avatar)}" alt="">`:esc(((p&&p.nombre)||"?").trim().charAt(0).toUpperCase()||"?")}</span>`;
function aplicarPrefs(){
 const sh=document.querySelector(".shell"),ocultar=PREF("dms_nosd")==="1";
 if(sh)sh.classList.toggle("nosd",ocultar);
 let o=document.getElementById("sdOpen");
 if(ocultar&&sh){if(!o){o=document.createElement("button");o.id="sdOpen";o.type="button";o.setAttribute("aria-label","Mostrar el menú lateral");o.title="Mostrar el menú";o.innerHTML=svg("menu");o.onclick=()=>{PREF("dms_nosd","0");aplicarPrefs()};document.body.appendChild(o)}}
 else if(o)o.remove()}
function pintarUsr(){const b=document.getElementById("cfg1");if(!b||!DAY.me)return;b.innerHTML=avatarHTML(DAY.me)+`<span class="un"><b>${esc(DAY.me.nombre)}</b><small>Configuración</small></span>`}
/* Menú lateral de escritorio (en el celular se oculta y se navega desde el menú principal) */

/* Número de pedidos en línea por atender (menú lateral y tarjetas del menú) */
async function refrescarBadges(){try{
 const poner=(k,n)=>document.querySelectorAll(`[data-nbd=${k}]`).forEach(e=>{e.textContent=n>99?"99+":n;e.classList.toggle("hidden",!n)});
 if(document.querySelector("[data-nbd=pedidos]")){const {count,error}=await db.from("pedidos_linea").select("id",{count:"exact",head:true}).eq("estado","nuevo");if(!error){poner("pedidos",count||0);const prev=window.__nbPrev;window.__nbPrev=count||0;
  if(prev!==undefined&&(count||0)>prev&&document.visibilityState==="visible"){try{toast("Nuevo pedido en línea");if("Notification" in window&&Notification.permission==="granted"){const reg=await navigator.serviceWorker.ready;reg.showNotification("Nuevo pedido en línea",{body:"Tienes "+count+" pedido"+(count===1?"":"s")+" por atender",icon:"favicon-192.png",badge:"badge-96.png",data:{url:"pedidos.html"},tag:"pedido-nuevo"})}}catch(e){}}}}
 if(document.querySelector("[data-nbd=pendientes]")){const {count,error}=await db.from("ventas").select("id",{count:"exact",head:true}).eq("estado","pendiente");if(!error)poner("pendientes",count||0)}
 /* Equipo y tareas: tareas abiertas asignadas a quien está usando el sistema */
 if(document.querySelector("[data-nbd=equipo]")&&DAY.me){const {count,error}=await db.from("tareas").select("id",{count:"exact",head:true}).eq("asignado_a",DAY.me.id).neq("estado","hecha");if(!error)poner("equipo",count||0)}
 }catch(e){}}
if(!window.__nbT){window.__nbT=setInterval(refrescarBadges,30000)}
function mountSide(el,activo,rol){
 el.innerHTML=`<div class="sbar"><div class="brand">DAYMAR<i>SV</i></div><button type="button" class="hb" id="hb1" aria-label="Ocultar el menú" title="Ocultar el menú">${svg("menu")}</button></div><nav><a href="menu.html" class="${activo==="menu"?"on":""}">${svg("home")}<span>Inicio</span></a>`+
  GRUPOS.filter(g=>visibles(g,rol).length).map(g=>`<div class="sg">${g.t}</div>`+visibles(g,rol).map(m=>enlace(m,"",activo)).join("")).join("")+`</nav><div class="usr"><button type="button" class="ub" id="cfg1" aria-label="Configuración"></button></div><button class="lo" id="lo1">Cerrar sesión</button>`;
 el.querySelector("#lo1").onclick=salir;
 el.querySelector("#cfg1").onclick=abrirConfig;
 el.querySelector("#hb1").onclick=()=>{PREF("dms_nosd","1");aplicarPrefs()};
 el.addEventListener("click",e=>{const a=e.target.closest("[data-n]");if(a){e.preventDefault();toast(a.dataset.n+" se conectará a la base de datos pronto.")}});
 pintarUsr();aplicarPrefs();setTimeout(refrescarBadges,50)}
/* Ventana de configuración: nombre, foto, tema y opciones del menú */
const TABLAS_RESPALDO=["productos","categorias","producto_imagenes","producto_variantes","reservas","reserva_abonos","cot_lotes","cot_items","proveedores","clientes","ventas","venta_items","movimientos_stock","facturas","factura_items","devoluciones","devolucion_items","fin_movimientos","fin_cuentas","fin_banco","capital_movs","cierres_caja","promo_codigos","descuentos_programados","config_negocio","profiles","invitaciones","bitacora","accesos"];
async function respaldo(){
 if(!await ask("Se descargará un archivo ZIP con una copia de todos tus datos (productos, ventas, clientes, finanzas…). Contiene información del negocio y de tus clientes: guárdalo en un lugar seguro.",{titulo:"Descargar respaldo",ok:"Descargar"}))return;
 toast("Preparando respaldo… puede tardar un momento");
 try{if(!window.JSZip)await new Promise((ok,ko)=>{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";s.onload=ok;s.onerror=()=>ko(new Error("No se pudo cargar la librería. Revisa tu conexión."));document.head.appendChild(s)});
  const zip=new JSZip(),res=[];
  for(const t of TABLAS_RESPALDO){try{const rows=[];for(let f=0;;f+=1000){const r=await db.from(t).select("*").order("id").range(f,f+999);if(r.error)throw new Error(r.error.message);rows.push(...r.data);if(r.data.length<1000)break}
    zip.file(t+".json",JSON.stringify(rows,null,1));res.push(t+": "+rows.length+" registros")}catch(e){res.push(t+": no se pudo leer ("+(e.message||"error")+")")}}
  const fch=new Date().toISOString();
  zip.file("LEEME.txt","Respaldo de DAYMAR-SHOP\nGenerado: "+fch+"\nPor: "+(DAY.me?DAY.me.nombre:"")+"\n\nContenido:\n"+res.join("\n")+"\n\nNota: las fotos de productos no van dentro del ZIP; los archivos traen su dirección (url) y siguen guardadas en el sistema.\nLos datos están en formato JSON (se abren con cualquier editor de texto).\n");
  const blob=await zip.generateAsync({type:"blob",compression:"DEFLATE"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="respaldo-daymar-"+fch.slice(0,10)+".zip";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  try{localStorage.setItem("dms_backup",fch)}catch(e){}toast("Respaldo descargado")}
 catch(e){await say("No se pudo crear el respaldo: "+e.message)}}
async function borrarFotos(names,paso){
 for(let i=0;i<names.length;i+=50){const e=await db.storage.from("productos").remove(names.slice(i,i+50));if(e.error)throw new Error(e.error.message);paso&&paso(Math.min(i+50,names.length),names.length)}}
async function liberarFotos(btn){
 btn.disabled=true;const t0=btn.textContent;
 try{const r=await db.rpc("fotos_sobrantes",{p_todas:false});if(r.error)throw new Error(r.error.message);const L=r.data||[];
  if(!L.length){await say("No hay fotos sobrantes. Todo el espacio de fotos lo usan tus productos.");return}
  if(!await ask("Hay "+L.length+" archivos de foto que ya no pertenecen a ningún producto. ¿Borrarlos para liberar espacio? Las fotos de tus productos no se tocan."))return;
  await borrarFotos(L,(a,b)=>{btn.textContent="Borrando… "+a+"/"+b});
  await say("Listo. Se borraron "+L.length+" archivos de foto sobrantes. Cierra y abre Configuración para ver el espacio actualizado.")}
 catch(e){await say("No se pudo liberar el espacio: "+e.message)}
 finally{btn.disabled=false;btn.textContent=t0}}
async function vaciarDatos(){
 const OPC=[["productos","Productos e inventario","incluye fotos, descuentos y códigos promo; exige borrar también las ventas"],["ventas","Ventas, devoluciones, facturas y cierres de caja","la numeración vuelve a #1"],["clientes","Clientes",""],["reservas","Reservas","apartados de clientes y sus abonos"],["cotizaciones","Cotizaciones","lotes de mercancía y sus productos"],["proveedores","Proveedores",""],["finanzas","Finanzas","movimientos, cuentas por cobrar y pagar, banco y capital"],["historial","Historial de Actividad e inicios de sesión",""]];
 dlgCss();const d=document.createElement("dialog");d.className="dday";
 d.innerHTML=`<h2 class="dd-h" style="color:var(--bad)">Vaciar datos de prueba</h2><div class="dd-b"><p style="margin:0 0 8px">Marca lo que quieres <b>borrar para siempre</b>. No se puede deshacer. <b>No se borran</b> usuarios, invitaciones, categorías ni los datos de tu negocio.</p>
  ${OPC.map(o=>`<label style="display:flex;gap:8px;align-items:flex-start;margin:8px 0;text-align:left"><input type="checkbox" data-k="${o[0]}" checked style="width:20px;height:20px;flex:none;margin-top:2px"><span><b>${o[1]}</b>${o[2]?`<br><small style="color:var(--mute)">${o[2]}</small>`:""}</span></label>`).join("")}
  <p style="margin:12px 0 4px">Para confirmar, escribe <b>BORRAR TODO</b>:</p><input type="text" id="vcT" autocomplete="off" placeholder="BORRAR TODO"><div class="err" id="vcE" role="alert"></div></div>
  <div class="dd-f"><button type="button" data-n>Cancelar</button><button type="button" class="dg" id="vcOk">Borrar</button></div>`;
 document.body.appendChild(d);const q=s=>d.querySelector(s),cerrar=()=>{try{d.close()}catch(e){}d.remove()};
 const sync=()=>{if(q('[data-k=productos]').checked){q('[data-k=ventas]').checked=true;q('[data-k=ventas]').disabled=true}else q('[data-k=ventas]').disabled=false};
 d.addEventListener("change",sync);sync();q("[data-n]").onclick=cerrar;d.addEventListener("cancel",e=>{e.preventDefault();cerrar()});
 q("#vcOk").onclick=async()=>{const op={};d.querySelectorAll("[data-k]").forEach(c=>op[c.dataset.k]=c.checked);
  if(!Object.values(op).some(Boolean)){q("#vcE").textContent="No marcaste nada.";return}
  if(q("#vcT").value.trim()!=="BORRAR TODO"){q("#vcE").textContent="Escribe exactamente BORRAR TODO.";return}
  q("#vcOk").disabled=true;q("#vcE").textContent="Borrando…";
  try{
   if(op.productos){let paths=null;const fs=await db.rpc("fotos_sobrantes",{p_todas:true});if(!fs.error&&Array.isArray(fs.data))paths=fs.data;
    if(!paths){paths=[];for(let f=0;;f+=1000){const r=await db.from("producto_imagenes").select("path,thumb_path").range(f,f+999);if(r.error)throw new Error(r.error.message);r.data.forEach(x=>{if(x.path)paths.push(x.path);if(x.thumb_path)paths.push(x.thumb_path)});if(r.data.length<1000)break}}
    await borrarFotos(paths)}
   const r=await db.rpc("reiniciar_datos",{p_opciones:op,p_confirmacion:"BORRAR TODO"});if(r.error)throw new Error(r.error.message);
   cerrar();await say("Listo. Los datos que marcaste se borraron. Ya puedes empezar con los reales.");location.reload()}
  catch(e){q("#vcOk").disabled=false;q("#vcE").textContent="No se pudo borrar: "+e.message}}
 d.showModal()}
function abrirConfig(){
 if(document.querySelector("dialog.cfgd"))return;
 const me=DAY.me||{nombre:"",avatar:null};let foto=me.avatar||null,quitar=false,nueva=false;
 const d=document.createElement("dialog");d.className="cfgd";
 const IC={us:'<circle cx="9" cy="8" r="3.5"/><path d="M2 21v-1a7 7 0 0114 0v1M17 4.5a3.5 3.5 0 010 7M22 21v-1a6 6 0 00-4-5.6"/>',perfil:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 8 0 0116 0v1"/>',ap:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',pa:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',dt:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',cu:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>'};
 const ti=k=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
 const sw=(id,t,s)=>`<label class="cf-sw" for="${id}"><span><b>${t}</b><small>${s}</small></span><input type="checkbox" id="${id}" role="switch"></label>`;
 d.innerHTML=`<div class="cf-h"><div><h2>Configuración</h2><small>Tu perfil y las preferencias de este dispositivo</small></div><button type="button" class="x" data-x aria-label="Cerrar">×</button></div>
 <div class="cf-w"><nav class="cf-n" role="tablist" aria-label="Secciones">
  <button type="button" role="tab" data-t="perfil" class="on">${ti("perfil")}<span>Mi perfil</span></button>
  <button type="button" role="tab" data-t="ap">${ti("ap")}<span>Apariencia</span></button>
  ${me.rol==="admin"?`<button type="button" role="tab" data-t="us">${ti("us")}<span>Usuarios</span></button>`:""}
  ${me.rol==="admin"?`<button type="button" role="tab" data-t="dt">${ti("dt")}<span>Datos</span></button>`:""}
  <button type="button" role="tab" data-t="cu">${ti("cu")}<span>Cuenta</span></button></nav>
 <div class="cf-b">
  <section class="cf-s" data-s="perfil"><h3>Mi perfil</h3><div class="cf-p"><span id="cfAv"></span><div class="cf-ab"><button type="button" class="btn g s" id="cfFoto">Cambiar foto</button><button type="button" class="btn g s" id="cfQuit">Quitar foto</button><input type="file" id="cfFile" accept="image/*" hidden></div></div><div id="cfZw" class="hidden cf-z"><label for="cfZ">Acercar</label><input type="range" id="cfZ" min="1" max="4" step="0.02" value="1"><small class="cf-m">La foto llena todo el círculo. Arrastra para encuadrar tu cara y usa el control para acercar.</small></div>
  <label for="cfN">Nombre</label><input id="cfN" maxlength="60" autocomplete="name" value="${esc(me.nombre)}"><small class="cf-m">Aparece en el saludo y en tus ventas.</small><h3 style="margin-top:22px">Avisos en este dispositivo</h3><div class="cf-card" id="cfPush"><p class="cf-m" style="margin:0">Revisando…</p></div></section>
  <section class="cf-s hidden" data-s="ap"><h3>Apariencia</h3><label for="cfT">Tema</label><select id="cfT"><option value="auto">Automático (como tu dispositivo)</option><option value="light">Claro</option><option value="dark">Oscuro</option></select><small class="cf-m">Se guarda solo en este dispositivo.</small><div id="cfTamW" class="hidden" style="margin-top:16px"><label for="cfTam">Tamaño de letras y botones</label><select id="cfTam"><option value="0.85">Pequeño</option><option value="0.93">Un poco pequeño</option><option value="1">Normal</option><option value="1.1">Un poco grande</option><option value="1.2">Grande</option></select><small class="cf-m">Se ve al momento y se guarda solo en este celular o tablet.</small></div></section>
  ${me.rol==="admin"?`<section class="cf-s hidden" data-s="us"><h3>Usuarios</h3><div class="cf-card"><p class="cf-m" style="margin:0 0 12px">Equipo, roles e invitaciones. Solo el dueño o un principal puede crear cuentas o cambiar roles.</p><a class="btn" href="usuarios.html">Administrar usuarios</a></div></section>`:""}
  ${me.rol==="admin"?`<section class="cf-s hidden" data-s="dt"><h3>Valor del inventario</h3><div class="cfv" id="cfInv"><p class="cf-m" style="margin:0">Cargando categorías…</p></div><h3>Espacio usado</h3><div class="cf-card" id="cfEsp"><p class="cf-m" style="margin:0">Calculando…</p></div><h3>Respaldo</h3><div class="cf-card"><p class="cf-m" id="cfBkT" style="margin:0 0 10px"></p><button type="button" class="btn g s" id="cfBk">Descargar respaldo de datos</button></div>
   <div id="cfDz"></div></section>`:""}
  <section class="cf-s hidden" data-s="cu"><h3>Cuenta</h3><div class="cf-card"><small class="cf-m" style="margin:0">Sesión iniciada como</small><b style="word-break:break-all">${esc(DAY.email||"")}</b><small class="cf-m">${me.rol==="admin"?"Administrador":"Vendedor"}</small>${me.codigo?`<small class="cf-m">Código de identificación: <b>${esc(me.codigo)}</b></small>`:""}</div>
   <button type="button" class="btn g" id="cfOut" style="margin-top:12px">Cerrar sesión</button></section>
  <div class="err" id="cfE" role="alert"></div></div></div>
  <div class="cf-f"><span style="flex:1"></span><button type="button" class="btn g" data-x>Cancelar</button><button type="button" class="btn" id="cfOk">Guardar cambios</button></div>`;
 d.querySelector(".cf-n").addEventListener("click",e=>{const b=e.target.closest("[data-t]");if(!b)return;d.querySelectorAll(".cf-n button").forEach(x=>x.classList.toggle("on",x===b));d.querySelectorAll(".cf-s").forEach(s=>s.classList.toggle("hidden",s.dataset.s!==b.dataset.t))});
 document.body.appendChild(d);
 const q=s=>d.querySelector(s),cerrar=()=>{try{d.close()}catch(e){}d.remove()};
let im=null,z=1,ox=0,oy=0;const cv=document.createElement("canvas");cv.width=cv.height=240;cv.className="cfcv";cv.title="Arrastra para mover";
 const dibujar=()=>{const x=cv.getContext("2d"),sc=240/Math.min(im.width,im.height)*z,w=im.width*sc,h=im.height*sc,mx=(w-240)/2,my=(h-240)/2;ox=Math.max(-mx,Math.min(mx,ox));oy=Math.max(-my,Math.min(my,oy));x.fillStyle="#efe7e4";x.fillRect(0,0,240,240);x.drawImage(im,120-w/2+ox,120-h/2+oy,w,h)};
 const pAv=()=>{const a=q("#cfAv");if(im){if(cv.parentNode!==a){a.innerHTML="";a.appendChild(cv)}q("#cfZw").classList.remove("hidden")}else{a.innerHTML=avatarHTML({nombre:q("#cfN").value||me.nombre,avatar:foto},"big");q("#cfZw").classList.add("hidden")}};
 q("#cfT").value=PREF("dms_th")||"auto";pAv();
 /* tamaño por dispositivo (celular o tablet); en computadora se usa el zoom del navegador */
 try{const ua=navigator.userAgent||"";if((matchMedia("(any-pointer:coarse)").matches||navigator.maxTouchPoints>0)&&!/Windows|CrOS/.test(ua)&&!(/Macintosh/.test(ua)&&navigator.maxTouchPoints<2)){q("#cfTamW").classList.remove("hidden");const s=q("#cfTam"),v=String(parseFloat(localStorage.getItem("dms_tam"))||1);s.value=[...s.options].some(o=>o.value===v)?v:"1";s.addEventListener("change",()=>{try{if(s.value==="1")localStorage.removeItem("dms_tam");else localStorage.setItem("dms_tam",s.value)}catch(e){}if(window.__vpT)window.__vpT()})}}catch(e){}
 q("#cfN").addEventListener("input",pAv);
 d.addEventListener("click",e=>{if(e.target.closest("[data-x]"))cerrar()});d.addEventListener("cancel",e=>{e.preventDefault();cerrar()});
 q("#cfFoto").onclick=()=>q("#cfFile").click();
q("#cfQuit").onclick=()=>{foto=null;quitar=true;nueva=false;im=null;pAv()};
q("#cfFile").onchange=function(){const f=this.files[0];if(!f)return;const t=new Image();
  t.onload=()=>{im=t;z=1;ox=oy=0;q("#cfZ").value=1;nueva=true;quitar=false;pAv();dibujar()};
  t.onerror=()=>{q("#cfE").textContent="No se pudo leer esa imagen."};t.src=URL.createObjectURL(f)};
 q("#cfZ").addEventListener("input",()=>{z=+q("#cfZ").value;if(im)dibujar()});
 let dr=null;cv.addEventListener("pointerdown",e=>{dr=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)});
 cv.addEventListener("pointermove",e=>{if(!dr||!im)return;const k=240/cv.clientWidth;ox+=(e.clientX-dr[0])*k;oy+=(e.clientY-dr[1])*k;dr=[e.clientX,e.clientY];dibujar()});
 ["pointerup","pointercancel"].forEach(n=>cv.addEventListener(n,()=>{dr=null}));
 if(q("#cfPush"))pintarAvisos(q);
 /* Valor del inventario · opción «B · dos grupos» (elegida por el dueño): Suman / No suman, se toca la categoría para pasarla al otro grupo */
 if(q("#cfInv"))Promise.all([db.from("categorias").select("nombre").order("nombre"),DAY.catsSinValor(true),(async()=>{const out=[];for(let i=0;i<20;i++){const {data,error}=await db.from("productos").select("precio_venta,descuento_pct,stock,categorias(nombre)").eq("activo",true).range(i*1000,i*1000+999);if(error||!data)break;out.push(...data);if(data.length<1000)break}return out})().catch(()=>[])]).then(([r,sv,P])=>{const e=q("#cfInv");if(!e)return;const L=(r.data||[]).map(c=>c.nombre);
  if(!L.length){e.innerHTML='<p class="cf-m" style="margin:0">Todavía no hay categorías.</p>';return}
  const V={};let sinCat=0;(P||[]).forEach(p=>{const v=Math.round((+p.precio_venta||0)*(1-(+p.descuento_pct||0)/100)*100)/100*(+p.stock>0?+p.stock:0);const k=p.categorias&&p.categorias.nombre?p.categorias.nombre.trim().toLowerCase():"";if(k)V[k]=(V[k]||0)+v;else sinCat+=v});
  const val=n=>V[n.trim().toLowerCase()]||0,no=new Set(L.filter(n=>sv.has(n.trim().toLowerCase())));
  const pinta=()=>{const O=L.slice().sort((a,b)=>val(b)-val(a)||a.localeCompare(b,"es")),si=O.filter(n=>!no.has(n)),nn=O.filter(n=>no.has(n));
   const ts=si.reduce((s,n)=>s+val(n),0)+sinCat,tn=nn.reduce((s,n)=>s+val(n),0),pc=ts+tn>0?ts/(ts+tn)*100:100;
   const chip=(n,i)=>`<button type="button" data-i="${i}">${esc(n)} <small>${$$(val(n))}</small></button>`;
   e.innerHTML=`<div class="cfv-tot"><small>Valor del inventario</small><b>${$$(ts)}</b><em>Suman ${si.length} de ${L.length} categorías · sin contar ${$$(tn)}</em><div class="cfv-bar"><i style="width:${pc.toFixed(1)}%"></i></div></div>
    <div class="cfv-g"><h4><span>Suman al valor</span><span>${$$(ts)}</span></h4><p>Toca una categoría para sacarla.</p><div class="cfv-ch si">${si.map(n=>chip(n,L.indexOf(n))).join("")}${sinCat>0?`<button type="button" class="fijo" disabled>Sin categoría <small>${$$(sinCat)}</small></button>`:""}${!si.length&&!(sinCat>0)?'<p class="cf-m" style="margin:0">Ninguna categoría suma.</p>':""}</div></div>
    <div class="cfv-g"><h4><span>No suman</span><span>${$$(tn)}</span></h4><p>Toca una categoría para volver a sumarla.</p><div class="cfv-ch no">${nn.length?nn.map(n=>chip(n,L.indexOf(n))).join(""):'<p class="cf-m" style="margin:0">Ninguna: todas las categorías suman.</p>'}</div></div>`};
  pinta();
  e.onclick=async ev=>{const b=ev.target.closest("button[data-i]");if(!b||e.dataset.busy)return;const n=L[+b.dataset.i];if(n==null)return;
   const antes=no.has(n);if(antes)no.delete(n);else no.add(n);pinta();e.dataset.busy="1";
   try{const {error}=await db.from("config_negocio").update({cats_sin_valor:[...no]}).eq("id",1);if(error){if(antes)no.add(n);else no.delete(n);pinta();toast(error.message.includes("cats_sin_valor")?"Falta aplicar la migración 068.":error.message);return}await DAY.catsSinValor(true);toast("Guardado")}finally{delete e.dataset.busy}}});
 if(q("#cfEsp"))db.rpc("uso_espacio").then(r=>{const e=q("#cfEsp");if(!e)return;if(r.error||!r.data){e.innerHTML='<p class="cf-m" style="margin:0">No se pudo calcular el espacio (falta aplicar la migración 016).</p>';return}
  const d=r.data,MB=1048576,fm=b=>b>=1073741824?(b/1073741824).toFixed(2)+" GB":(b/MB).toFixed(b<10*MB?1:0)+" MB",barra=(t,u,lim)=>{const p=Math.min(100,u/lim*100);return `<div style="margin:0 0 12px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px"><b>${t}</b><span>${fm(u)} de ${fm(lim)} · ${p<1?"menos de 1":Math.round(p)}%</span></div><div style="height:8px;border-radius:99px;background:var(--bg);border:1px solid var(--line);overflow:hidden;margin-top:4px"><i style="display:block;height:100%;width:${Math.max(p,1)}%;background:${p>85?"var(--bad)":p>60?"var(--warn)":"linear-gradient(90deg,var(--wine),var(--gold))"}"></i></div></div>`};
  e.innerHTML=barra("Base de datos",d.db_bytes,500*MB)+barra("Fotos",d.storage_bytes,1024*MB)+`<p class="cf-m" style="margin:0">${d.productos} productos · ${d.fotos} archivos de foto · ${d.ventas} ventas${d.ventas_completadas==null?"":` (${d.ventas_completadas} completadas · ${d.ventas_anuladas} anuladas · ${d.ventas_pendientes} pendientes)`} · ${d.clientes} clientes. Límites del plan gratis de Supabase.</p>`});
 const bk=q("#cfBk");if(bk){const t=()=>{let u=null;try{u=localStorage.getItem("dms_backup")}catch(e){}q("#cfBkT").textContent=u?"Último respaldo en este dispositivo: "+new Date(u).toLocaleString("es-SV",{dateStyle:"medium",timeStyle:"short"}):"Aún no has descargado un respaldo desde este dispositivo."};t();
  bk.onclick=async()=>{bk.disabled=true;try{await respaldo();t()}finally{bk.disabled=false}}}
 db.rpc("es_principal").then(r=>{if(r&&r.data===true){q("#cfDz").innerHTML=`${R2.worker?`<h3>Fotos</h3><div class="cf-card"><p class="cf-m" style="margin:0 0 10px">Cloudflare R2 está conectado: las fotos nuevas se guardan allí. Las anteriores siguen en Supabase hasta que las pases.</p><button type="button" class="btn g s" id="cfR2">Pasar fotos a Cloudflare</button></div>`:""}<h3 style="color:var(--bad)">Zona peligrosa</h3><div class="cf-card cf-bad"><p class="cf-m" style="margin:0 0 10px">Vaciar los datos de prueba para empezar con los reales. No se puede deshacer. Solo el administrador principal.</p><button type="button" class="btn g s" id="cfVac" style="color:var(--bad)">Vaciar datos…</button></div>`;q("#cfVac").onclick=()=>{cerrar();vaciarDatos()};if(q("#cfR2"))q("#cfR2").onclick=()=>pasarFotosR2(q("#cfR2"))}},()=>{});
 q("#cfOut").onclick=salir;
 q("#cfOk").onclick=async()=>{const nom=q("#cfN").value.trim();q("#cfE").textContent="";if(im&&nueva)foto=cv.toDataURL("image/jpeg",.85);
  if(!nom){q("#cfE").textContent="Escribe tu nombre.";return}
  const t=q("#cfT").value;try{if(t==="auto")localStorage.removeItem("dms_th");else localStorage.setItem("dms_th",t)}catch(e){}
  if(t==="auto")delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=t;
  if(PREF("dms_nosd")==="1"){PREF("dms_nosd","0");aplicarPrefs()}
  if(nom!==me.nombre||nueva||quitar){q("#cfOk").disabled=true;
   const {error}=await db.rpc("actualizar_mi_perfil",{p_nombre:nom,p_avatar:nueva?foto:null,p_quitar_avatar:quitar});q("#cfOk").disabled=false;
   if(error){q("#cfE").textContent=/function|actualizar_mi_perfil/i.test(error.message)?"Falta correr migracion_perfil.sql en Supabase para guardar nombre y foto.":error.message;return}
   DAY.me.nombre=nom;DAY.me.avatar=quitar?null:nueva?foto:DAY.me.avatar;pintarUsr();window.dispatchEvent(new CustomEvent("day:perfil"))}
  cerrar();toast("Configuración guardada")};
 d.showModal()}
/* Al cerrar sesión, este dispositivo deja de recibir los avisos de esta cuenta (seguridad, 30 dic 2026) */
async function logout(){try{await Promise.race([(async()=>{const s=await suscripcionActual();if(s){const j=s.toJSON();await regWorker(j,true);await db.rpc("quitar_suscripcion_push",{p_endpoint:s.endpoint});await s.unsubscribe()}})(),new Promise(r=>setTimeout(r,2500))])}catch(e){}try{localStorage.removeItem("dms_push_ok")}catch(e){}await db.auth.signOut();location.replace("index.html")}
/* Si no hay sesión, manda al login. Devuelve el perfil del usuario. */
/* La sesión no vence sola: dura hasta que la persona cierre sesión o el administrador principal la cierre (profiles.sesion_desde) */
const sesionCerrada=(perfil,ses)=>{const f=Date.parse(perfil&&perfil.sesion_desde||""),t=Date.parse(ses&&ses.user&&ses.user.last_sign_in_at||"");return isFinite(f)&&isFinite(t)&&f>t};
async function cerrarPorAdmin(){try{await db.auth.signOut()}catch(e){}location.replace("index.html?e=cerrada")}
/* Si el teléfono acaba de despertar o la señal está floja, la renovación de la sesión puede fallar un momento.
   Mientras la sesión siga guardada en el dispositivo, se reintenta en vez de mandar al inicio de sesión. */
const LS_SES="sb-"+CFG.url.split("//")[1].split(".")[0]+"-auth-token";
const sesGuardada=()=>{try{return !!localStorage.getItem(LS_SES)}catch(e){return false}};
const espera=ms=>new Promise(r=>setTimeout(r,ms));
async function sesionActual(){for(let i=0;i<4;i++){let s=null;try{s=(await db.auth.getSession()).data.session}catch(e){}if(s)return s;if(!sesGuardada())return null;if(i<3)await espera(1000*(i+1))}return sesGuardada()?"red":null}
function sinConexion(){document.body.innerHTML='<div style="min-height:100vh;display:grid;place-items:center;padding:24px;font-family:DM Sans,system-ui,sans-serif;text-align:center;background:var(--bg,#f6f1f2);color:var(--ink,#2a1a1f)"><div><h2 style="margin:0 0 8px">Sin conexión</h2><p style="margin:0 0 18px;color:#7a6a6f">No se pudo conectar con el sistema. Tu sesión sigue abierta: revisa tu internet y vuelve a intentar.</p><button class="btn" style="padding:12px 22px;border-radius:999px;border:0;background:#6B2D3E;color:#fff;font:inherit;font-weight:700" onclick="location.reload()">Reintentar</button></div></div>'}
async function requireSession(){
 const ses=await sesionActual();
 if(ses==="red"){sinConexion();return null}
 if(!ses){location.replace("index.html");return null}
 const data={session:ses};
 let r;for(let i=0;i<3;i++){r=await db.from("profiles").select("*").eq("id",ses.user.id).single();if(!r.error||r.error.code==="PGRST116")break;await espera(1500*(i+1))}
 if(r.error&&r.error.code!=="PGRST116"){sinConexion();return null}
 if(!r.data||!r.data.activo){await db.auth.signOut();location.replace("index.html?e=perfil");return null}
 if(sesionCerrada(r.data,data.session)){await cerrarPorAdmin();return null}
 {const mk=moduloDePagina();if(mk&&ocultoPara(mk,r.data)){location.replace("menu.html");return null}}
 const vigilar=async()=>{try{const {data:d}=await db.auth.getSession();if(!d.session)return;const p=await db.from("profiles").select("activo,sesion_desde").eq("id",d.session.user.id).single();if(p.data&&(!p.data.activo||sesionCerrada(p.data,d.session)))cerrarPorAdmin()}catch(e){}};
 setInterval(vigilar,60000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)vigilar()});
 DAY.me=r.data;DAY.email=data.session.user.email;DAY.dueno=r.data.rol==="admin"&&String(DAY.email).toLowerCase()==="aehtobias@gmail.com";DAY.principal=DAY.dueno||(r.data.rol==="admin"&&r.data.principal===true);setTimeout(renovarAvisos,3000);return r.data}
/* Puntito de color según el nombre del color (rosado → punto rosado). Si no lo reconoce, no pone nada. */
const COLORES={rosado:"#f06292",rosa:"#f06292",blanco:"#ffffff",negro:"#1a1a1a",rojo:"#d32f2f",azul:"#1e66d0",celeste:"#5bc0eb",verde:"#2e9d57",amarillo:"#f6d332",naranja:"#f58a1f",anaranjado:"#f58a1f",morado:"#8e44ad",violeta:"#8e44ad",lila:"#b99be0",gris:"#9e9e9e",plateado:"#c0c0c0",plata:"#c0c0c0",dorado:"#d4a62a",oro:"#d4a62a",cafe:"#7b4a2a",marron:"#7b4a2a",beige:"#e8d8b8",crema:"#f3e9d2",turquesa:"#20b2aa",vino:"#7b1e3a",guinda:"#7b1e3a",fucsia:"#e0198b",coral:"#ff7f6a",mostaza:"#d9a21b",nude:"#e3bfa5",salmon:"#fa8f7d",durazno:"#ffb38a",menta:"#98e0c0",transparente:"repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/8px 8px",multicolor:"conic-gradient(red,orange,yellow,green,blue,violet,red)"};
function mezclar(h,c,p){const n=x=>parseInt(h.slice(x,x+2),16),m=(a,b)=>Math.round(a+(b-a)*p).toString(16).padStart(2,"0");return "#"+m(n(1),c)+m(n(3),c)+m(n(5),c)}
function colorHex(nombre){
 const w=String(nombre||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z]+/).filter(Boolean);
 let c=null;for(const x of w){const k=COLORES[x]||COLORES[x.replace(/(es|s|a|os|as)$/,"o")]||COLORES[x.replace(/s$/,"")];if(k){c=k;break}}
 if(!c)return "";
 if(c[0]==="#"){if(w.includes("claro"))c=mezclar(c,255,.45);else if(w.includes("oscuro"))c=mezclar(c,0,.4)}
 return c}
/* La foto grande de un producto vive junto a su miniatura (misma ruta, sin "_t") */
const grande=u=>/_t\.jpg(\?.*)?$/.test(u||"")?u.replace(/_t\.jpg/,".jpg"):u||"";
function colorDot(nombre){const c=colorHex(nombre);return c?`<i class="cdot" style="background:${c}"></i>`:""}
let h2cP=null;const cargarH2C=()=>window.html2canvas?Promise.resolve():(h2cP||(h2cP=new Promise((ok,ko)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";s.onload=ok;s.onerror=()=>{h2cP=null;ko(new Error("No se pudo cargar una librería. Revisa tu conexión."))};document.head.appendChild(s)})));
/* html2canvas no entiende colores modernos (color-mix / color()): se pasan a rgb en la copia antes de dibujar */
function fijarColores(doc){
 const c1=document.createElement("canvas");c1.width=c1.height=1;const cv=c1.getContext("2d",{willReadFrequently:true}),conv=v=>{try{cv.clearRect(0,0,1,1);cv.fillStyle="#000";cv.fillStyle=v;cv.fillRect(0,0,1,1);const d=cv.getImageData(0,0,1,1).data;return `rgba(${d[0]},${d[1]},${d[2]},${(d[3]/255).toFixed(3)})`}catch(e){return "rgba(0,0,0,1)"}};
 const w=doc.defaultView;
 doc.querySelectorAll("*").forEach(el=>{let cs;try{cs=w.getComputedStyle(el)}catch(e){return}
  for(let n=0;n<cs.length;n++){const k=cs[n],v=cs.getPropertyValue(k);
   if(v&&(v.indexOf("color(")>-1||v.indexOf("color-mix(")>-1)){const r=v.replace(/color-mix\((?:[^()]|\([^()]*\))*\)|color\([^)]*\)/g,m=>conv(m));el.style.setProperty(k,r,"important")}}})}
async function h2c(el,o){await cargarH2C();return html2canvas(el,Object.assign({logging:false,onclone:d=>{try{fijarColores(d)}catch(e){console.warn(e)}}},o))}
/* Lista desplegable con el diseño del sistema (reemplaza al menú gris del teléfono) */
function selectBonito(sel){
 if(!sel||sel.dataset.sb)return;sel.dataset.sb="1";
 const b=document.createElement("button");b.type="button";b.className="sb";b.id=sel.id?sel.id+"_sb":"";
 sel.classList.add("sb-orig");sel.setAttribute("tabindex","-1");sel.setAttribute("aria-hidden","true");sel.after(b);
 const lab=()=>{const o=sel.options[sel.selectedIndex];b.innerHTML=`<span>${esc(o?o.textContent:"")}</span><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`};
 const pd=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value");
 Object.defineProperty(sel,"value",{get(){return pd.get.call(sel)},set(v){pd.set.call(sel,v);lab()}});
 sel.addEventListener("change",lab);new MutationObserver(lab).observe(sel,{childList:true,subtree:true,characterData:true});
 const lbl=(sel.id&&document.querySelector(`label[for="${sel.id}"]`))||(sel.previousElementSibling&&sel.previousElementSibling.tagName==="LABEL"?sel.previousElementSibling:null)||(sel.parentElement&&sel.parentElement.children.length<=3&&sel.parentElement.firstElementChild&&sel.parentElement.firstElementChild.tagName==="LABEL"?sel.parentElement.firstElementChild:null);
 if(lbl&&sel.id)lbl.addEventListener("click",e=>{e.preventDefault();b.click()});
 const st=sel.style;if(st.width&&st.width!=="100%")b.style.width=st.width;if(st.flex)b.style.flex=st.flex;if(st.minWidth)b.style.minWidth=st.minWidth;if(st.marginTop)b.style.marginTop=st.marginTop;if(st.maxWidth)b.style.maxWidth=st.maxWidth;
 b.onclick=()=>{
  const O=[...sel.options],d=document.createElement("dialog");d.className="sbd";
  d.innerHTML=`<div class="sbh">${esc(lbl?lbl.textContent.replace(/\(opcional\)/i,"").trim():(sel.getAttribute("aria-label")||"Elegir"))}<button type="button" data-x aria-label="Cerrar">×</button></div>${O.length>9?'<input type="search" class="sbq" placeholder="Buscar…" autocomplete="off">':""}<div class="sbl">${O.map((o,i)=>`<button type="button" class="sbo${i===sel.selectedIndex?" on":""}" data-i="${i}"${o.disabled?" disabled":""}><span>${esc(o.textContent)}</span><i></i></button>`).join("")}</div>`;
  document.body.appendChild(d);const cerrar=()=>{try{d.close()}catch(e){}d.remove()};
  d.addEventListener("click",e=>{if(e.target===d||e.target.closest("[data-x]")){cerrar();return}
   const o=e.target.closest("[data-i]");if(o){sel.selectedIndex=+o.dataset.i;lab();sel.dispatchEvent(new Event("change",{bubbles:true}));cerrar()}});
  d.addEventListener("cancel",e=>{e.preventDefault();cerrar()});
  const q=d.querySelector(".sbq");if(q)q.addEventListener("input",()=>{const t=q.value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");d.querySelectorAll(".sbo").forEach(x=>{x.style.display=x.textContent.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").includes(t)?"":"none"})});
  d.showModal();const on=d.querySelector(".sbo.on");if(on)on.scrollIntoView({block:"center"})};
 lab()}
function listaBonita(inp){
 if(inp.dataset.lb||!inp.getAttribute("list"))return;const id=inp.getAttribute("list");if(!document.getElementById(id))return;inp.dataset.lb=id;inp.removeAttribute("list");inp.setAttribute("autocomplete","off");
 let p=null;const norm=t=>(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const cerrar=()=>{if(p){p.remove();p=null}};
 const abrir=()=>{const dl=document.getElementById(id);if(!dl){cerrar();return}
  const t=norm(inp.value),O=[...dl.options].filter(o=>o.value&&norm(o.value+" "+(o.label||o.textContent)).includes(t)&&norm(o.value)!==t).slice(0,40);
  if(!O.length){cerrar();return}
  if(!p){p=document.createElement("div");p.className="lbx";(inp.closest("dialog")||document.body).appendChild(p);
   p.addEventListener("mousedown",e=>e.preventDefault());
   p.addEventListener("click",e=>{const b=e.target.closest("[data-v]");if(b){inp.value=b.dataset.v;inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}));cerrar()}})}
  p.innerHTML=O.map(o=>{const l=o.label&&o.label!==o.value?o.label:(o.textContent&&o.textContent!==o.value?o.textContent:"");return `<button type="button" data-v="${esc(o.value)}">${esc(o.value)}${l?`<small>${esc(l)}</small>`:""}</button>`}).join("");
  const r=inp.getBoundingClientRect(),abajo=innerHeight-r.bottom,h=Math.min(240,Math.max(120,abajo-12));
  p.style.left=r.left+"px";p.style.width=r.width+"px";
  if(abajo<150&&r.top>abajo){p.style.top="";p.style.bottom=(innerHeight-r.top+4)+"px";p.style.maxHeight=Math.min(240,r.top-12)+"px"}else{p.style.bottom="";p.style.top=(r.bottom+4)+"px";p.style.maxHeight=h+"px"}};
 inp.addEventListener("focus",abrir);inp.addEventListener("input",abrir);inp.addEventListener("blur",()=>setTimeout(cerrar,120));
 inp.addEventListener("keydown",e=>{if(e.key==="Escape")cerrar()});addEventListener("scroll",cerrar,true)}
function autoSelects(r){(r||document).querySelectorAll("select:not([multiple]):not([data-sb]):not([data-nosb])").forEach(x=>{if(!(x.size>1)&&!x.closest(".sbd"))selectBonito(x)});(r||document).querySelectorAll("input[list]:not([data-lb])").forEach(listaBonita)}
const iniSB=()=>{autoSelects();new MutationObserver(m=>{if(m.some(r=>r.addedNodes.length))autoSelects()}).observe(document.body,{childList:true,subtree:true})};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",iniSB);else iniSB();
let _csv=null;
async function catsSinValor(f){if(_csv&&!f)return _csv;let n=[];try{const {data}=await db.from("config_negocio").select("cats_sin_valor").eq("id",1).maybeSingle();n=(data&&data.cats_sin_valor)||[]}catch(e){}_csv=new Set(n.map(x=>String(x).trim().toLowerCase()));return _csv}
{const s=document.createElement("script");s.src="js/busqueda.js?v=202611191610";s.defer=true;setTimeout(()=>document.head.appendChild(s),0);const s2=document.createElement("script");s2.src="js/avisos.js?v=202611191610";s2.defer=true;setTimeout(()=>document.head.appendChild(s2),0)}
/* Contactos del teléfono (solo Chrome en Android: Contact Picker API). La persona elige cuáles; el sistema no ve los demás.
   elegirContactos(varios) → [{nombre,telefono,telefonos,correo}] o null si se canceló / no hay soporte. */
const hayContactos=()=>!!(navigator.contacts&&typeof navigator.contacts.select==="function"&&"ContactsManager" in window);
const telSV=t=>{const d=String(t||"").trim();let n=d.replace(/\D/g,"");if(!n)return "";if(n.length===11&&n.startsWith("503"))n=n.slice(3);if(n.length===8)return n.slice(0,4)+"-"+n.slice(4);return (d.startsWith("+")?"+":"")+n};
async function elegirContactos(varios){if(!hayContactos())return null;let L;
 try{L=await navigator.contacts.select(["name","tel","email"],{multiple:!!varios})}catch(e){return null}
 if(!L||!L.length)return null;
 return L.map(c=>{const ts=[...new Set((c.tel||[]).map(telSV).filter(Boolean))].sort((a,b)=>(/^[67]\d{3}-\d{4}$/.test(b)?1:0)-(/^[67]\d{3}-\d{4}$/.test(a)?1:0));
  return {nombre:nom(String((c.name||[]).find(Boolean)||"")),telefono:ts[0]||"",telefonos:ts,correo:String((c.email||[]).find(Boolean)||"").trim().toLowerCase()}}).filter(c=>c.nombre||c.telefono)}
window.DAY={hayContactos,elegirContactos,telSV,catsSinValor,fotosAlm,refrescarBadges,selectBonito,h2c,grande,colorDot,colorHex,kiosco,db,esc,nom,$$,ymd,toast,toggleTheme,ICON,GRUPOS,svg,visibles,enlace,mountSide,logout,requireSession,sesionActual,abrirConfig,ask,say,input,salir,avatarHTML,aplicarPrefs,PREF,me:null,email:""};
if(PREF("dms_kiosco")==="1")kiosco(true,true);
})();
try{if("serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost"))addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}))}catch(e){}
