const key='scary-v3'
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['./','engine.js','icon.png','manifest.webmanifest']))))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)
 e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))
})
