// Day2day: only handle top-level navigation; never cache sessions, activities or API responses.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#143b35"><title>Day2day · Sin conexión</title><style>body{margin:0;min-height:100vh;background:#f1f7f4;color:#143b35;font:1.1rem system-ui;display:grid;place-items:center}main{padding:2rem;max-width:25rem}a{display:inline-block;background:#146654;color:white;padding:.8rem 1rem;border-radius:.5rem;text-decoration:none}</style><main><h1>Day2day.</h1><h2>Sin conexión</h2><p>Conéctate a internet para acceder a tu planificador. No se han modificado tus actividades.</p><a href="./">Reintentar</a></main></html>',
    {status:200, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
