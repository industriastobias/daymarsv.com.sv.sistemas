/* DAYMAR-SHOP · service worker mínimo: solo permite instalar la app. No guarda nada en caché, así siempre ves la versión más nueva. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(k=>Promise.all(k.filter(x=>(x.startsWith("dms-estaticos-")&&x!==CACHE)||(x.startsWith("dms-paginas-")&&x!==PAG)).map(x=>caches.delete(x))))])));
/* Caché solo de archivos con versión (?v=…) y librerías fijas: la URL cambia cuando el archivo cambia, así que nunca se ve código viejo. Las páginas y los datos siempre van a la red. */
const CACHE="dms-estaticos-1",PAG="dms-paginas-1";
const SINRED=`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#6B2D3E"><title>Sin conexión · DAYMARSV</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#F5F2F3;color:#2a1a20;text-align:center;padding:24px;box-sizing:border-box}@media(prefers-color-scheme:dark){body{background:#0A1033;color:#eef}}h1{font-size:20px;margin:12px 0 6px}p{margin:0 0 18px;opacity:.75}button{border:0;border-radius:12px;background:#6B2D3E;color:#fff;font-size:16px;font-weight:700;padding:13px 26px}</style></head><body><div><div style="font-size:42px">📶</div><h1>Sin conexión</h1><p>Revisa tu internet. Volvemos a intentar solos…</p><button onclick="location.reload()">Reintentar</button></div><script>addEventListener("online",()=>location.reload());setInterval(()=>{fetch(location.href,{cache:"no-store"}).then(r=>{if(r.ok)location.reload()}).catch(()=>{})},5000)</script></body></html>`;
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;let u;try{u=new URL(r.url)}catch(x){return}
 const fijo=/(^|\.)(cdn\.jsdelivr\.net|fonts\.gstatic\.com|fonts\.googleapis\.com)$/.test(u.hostname),ver=u.origin===self.location.origin&&u.searchParams.has("v")&&/\.(js|css|png|webmanifest|onnx)$/.test(u.pathname);
 /* Páginas (HTML): siempre preguntar al servidor si cambiaron (GitHub las deja 10 min en el teléfono y se veía la versión vieja; pedido del dueño 29 dic 2026) */
 /* Si la red falla un momento (pantalla «No se puede acceder a este sitio · ERR_FAILED», 31 dic 2026): reintenta, luego la última copia buscada de esa página y si no hay, un aviso que reintenta solo */
 if(r.mode==="navigate"&&u.origin===self.location.origin){const k=u.origin+u.pathname;e.respondWith((async()=>{const red=async()=>{const n=await fetch(u.origin+u.pathname+u.search,{cache:"no-cache",credentials:"same-origin"});if(n&&n.redirected)return Response.redirect(n.url,302);if(n&&n.ok){const c=n.clone();caches.open(PAG).then(x=>x.put(k,c)).catch(()=>{})}return n};
  try{return await red()}catch(x){}await new Promise(z=>setTimeout(z,1200));try{return await red()}catch(x){}
  try{const h=await (await caches.open(PAG)).match(k);if(h)return h}catch(x){}
  return new Response(SINRED,{status:503,headers:{"Content-Type":"text/html; charset=utf-8"}})})());return}
 if(!fijo&&!ver)return;
 e.respondWith(caches.open(CACHE).then(c=>c.match(r).then(h=>h||fetch(r).then(n=>{if(n&&(n.ok||n.type==="opaque"))c.put(r,n.clone()).catch(()=>{});return n}))))});

/* Avisos de pedidos en línea (Web Push) */
self.addEventListener("push",e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){}
 e.waitUntil(self.registration.showNotification(d.titulo||"DAYMARSV",{body:d.cuerpo||"",icon:"favicon-192.png",badge:"badge-96.png",tag:"pedido-linea",renotify:true,data:{url:d.url||"pedidos.html"}}))});
/* Si Chrome cambia o borra la suscripción, se crea otra con la misma clave; la app la guarda en la base al abrirse (renovarAvisos) */
self.addEventListener("pushsubscriptionchange",e=>{const o=e.oldSubscription&&e.oldSubscription.options;
 e.waitUntil(self.registration.pushManager.getSubscription().then(s=>s||(o&&o.applicationServerKey?self.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:o.applicationServerKey}):null)).catch(()=>{}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const u=new URL((e.notification.data&&e.notification.data.url)||"pedidos.html",self.registration.scope).href;
 e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(L=>{for(const c of L){if(c.url.startsWith(self.registration.scope)&&"focus" in c){c.navigate(u).catch(()=>{});return c.focus()}}return self.clients.openWindow(u)}))});
