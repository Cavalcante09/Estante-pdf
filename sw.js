const NOME_DO_CACHE = 'estante-pdf-v1';

// Ficheiros que queremos guardar no telemóvel para funcionar offline
const ficheirosParaGuardar = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

// Instala o Service Worker e guarda os ficheiros
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(NOME_DO_CACHE)
      .then((cache) => {
        return cache.addAll(ficheirosParaGuardar);
      })
  );
});

// Interceta os pedidos à internet e responde com os ficheiros guardados se estiver offline
self.addEventListener('fetch', (evento) => {
  evento.respondWith(
    caches.match(evento.request)
      .then((resposta) => {
        // Se encontrou no cache, devolve. Se não, vai à internet.
        return resposta || fetch(evento.request);
      })
  );
});