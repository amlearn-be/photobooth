// Garde une copie des fichiers du site, pour que la borne démarre sans internet.
// Le réseau passe d'abord (mises à jour immédiates), la copie sert s'il ne répond pas.
// Changer ce numéro à chaque mise en ligne.
const CACHE = 'photobooth-4';
const FICHIERS = [
  './', 'index.html', 'admin.html', 'diaporama.html', 'photo.html', 'essai_camera.html', 'manifest.webmanifest',
  'css/commun.css', 'css/borne.css', 'css/admin.css',
  'css/themes/amlearn.css', 'css/themes/apja.css', 'css/themes/fete.css',
  'js/config.js', 'js/reglages.js', 'js/langues.js', 'js/logo.js', 'js/modele.js', 'js/api.js', 'js/commun.js', 'js/camera.js', 'js/montage.js',
  'js/file_attente.js', 'js/envoi.js', 'js/zip.js', 'js/borne.js',
  'js/admin.js', 'js/diaporama.js', 'js/photo.js',
  'lib/qrcode.js',
  'img/logo_amlearn.svg', 'img/logo_amlearn_blanc.svg', 'img/logo_apja.png', 'img/logo_fete.svg', 'img/icones.svg',
  'img/icone_192.png', 'img/icone_512.png',
];
// Images de la démonstration : utiles, mais leur absence n'empêche pas le mode hors ligne.
const FACULTATIFS = ['img/demo/demo_1.jpg', 'img/demo/demo_2.jpg', 'img/demo/demo_3.jpg', 'img/demo/demo_4.jpg'];
const frais = (f) => new Request(f, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FICHIERS.map(frais));
    await Promise.all(FACULTATIFS.map((f) => cache.add(frais(f)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((noms) => Promise.all(noms.filter((n) => n.startsWith('photobooth-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Les photos et les appels à Supabase ne sont jamais gardés ici.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  url.search = '';
  url.hash = '';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const copie = await cache.match(url.href);
    try {
      const reponse = await fetch(e.request, { cache: 'no-cache', signal: copie ? AbortSignal.timeout(3000) : undefined });
      if (reponse.ok) await cache.put(url.href, reponse.clone());
      else if (copie && reponse.status >= 500) return copie;
      return reponse;
    } catch (erreur) {
      if (copie) return copie;
      throw erreur;
    }
  })());
});
