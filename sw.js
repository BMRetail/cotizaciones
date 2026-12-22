// Cotizaciones a Compras · copia de la app en el dispositivo para poder abrirla sin conexión (v3.1, 22/12/2026)
// Lo genera app\_generar_app.py. Solo guarda la página y el SDK de Firebase: ningún dato de solicitudes, clientes ni precios.
// Orden: primero la red (siempre la última versión publicada); la copia, solo si no hay conexión o tarda más de ESPERA.
const CACHE = 'cotizaciones-app-sdk10.12.0', PREFIJO = 'cotizaciones-app-', ESPERA = 5000;
const APP = self.registration.scope, CDN = 'https://cdn.jsdelivr.net';
// Todo lo que la app pide a jsDelivr es el SDK de Firebase y lo que este carga (también tslib e idb), con versión fija
const esSDK = u => u.startsWith(CDN + '/npm/') && u.endsWith('/+esm');
const esApp = u => { const x = new URL(u); return [APP, APP + 'index.html'].includes(x.origin + x.pathname); };

// Cada módulo del SDK carga otros: se siguen para guardar el conjunto completo
async function guardarSDK(c, u, vistos){
  if(vistos.has(u)) return; vistos.add(u); if(!esSDK(u)) throw new Error('módulo no previsto: ' + u);
  let r = await c.match(u, {ignoreVary: true});
  if(!r){ const n = await fetch(u); if(!n.ok) throw new Error('SDK ' + n.status); await c.put(u, n); r = await c.match(u, {ignoreVary: true}); }
  const t = await r.text();
  await Promise.all([...t.matchAll(/(?:from|import)\s*["'](\/npm\/[^"']+)["']/g)].map(m => guardarSDK(c, CDN + m[1], vistos)));
}
// La página se guarda la última, cuando ya están todos los módulos que pide: la copia siempre queda completa
async function guardarPagina(c, r){
  const t = await r.clone().text(), vistos = new Set();
  await Promise.all([...t.matchAll(/from '(https:\/\/cdn\.jsdelivr\.net\/npm\/[^']+)'/g)].map(m => guardarSDK(c, m[1], vistos)));
  if(!vistos.size) throw new Error('la página no es la app');
  await c.put(APP, r);
}
// O se guarda todo o no se instala: el navegador lo vuelve a intentar en la siguiente visita
self.addEventListener('install', e => e.waitUntil((async () => {
  const r = await fetch(new Request(APP, {cache: 'no-cache'})); if(!r.ok) throw new Error('página ' + r.status);
  await guardarPagina(await caches.open(CACHE), r);
  await self.skipWaiting();
})()));
// Solo se borran copias antiguas de esta app: el Rutero y Pedidos comparten dominio
self.addEventListener('activate', e => e.waitUntil((async () => {
  for(const k of await caches.keys()) if(k.startsWith(PREFIJO) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function pagina(e){
  const c = await caches.open(CACHE), copia = await c.match(APP);
  const red = fetch(e.request).then(async r => {
    if(!r.ok || r.type !== 'basic') return r;
    const b = await r.arrayBuffer();   // entera antes de darla por buena: si se corta a medias, falla y se usa la copia
    const entera = () => new Response(b, {headers: {'Content-Type': r.headers.get('Content-Type') || 'text/html; charset=utf-8'}});
    e.waitUntil(guardarPagina(c, entera()).catch(() => {}));
    return entera();
  });
  e.waitUntil(red.catch(() => {}));
  if(!copia) return red;
  let t; const r = await Promise.race([red.catch(() => null), new Promise(ok => { t = setTimeout(() => ok(null), ESPERA); })]); clearTimeout(t);
  return r && r.status < 500 ? r : copia;
}
async function modulo(e){
  const c = await caches.open(CACHE), g = await c.match(e.request.url, {ignoreVary: true}); if(g) return g;
  const r = await fetch(e.request); if(r.ok && r.type === 'cors') e.waitUntil(c.put(e.request.url, r.clone()).catch(() => {})); return r;
}
// Lo demás (Firestore, inicio de sesión) no pasa por aquí
self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  if(e.request.mode === 'navigate'){ if(esApp(e.request.url)) e.respondWith(pagina(e)); }
  else if(esSDK(e.request.url)) e.respondWith(modulo(e));
});
