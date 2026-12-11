/* サービスワーカー：電波がなくてもアプリを開けるようにする仕組み
   ・アプリのファイルを iPhone の中に控えておき、まず控えから表示する（速く、圏外でも開ける）
   ・電波があれば裏で新しい版を取りに行き、次に開いたときに新しい版になる
   ・アプリを直したら、下の VERSION の数字を上げる（古い控えを捨てるため） */
const VERSION = 'v26';
const CACHE = `choka-${VERSION}`;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  /* cache: 'reload'：途中に残っている古いファイルを使わず、必ずサーバーから取り直す */
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('choka-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!own && !font) return;   /* 天気などの外部データ（第2段階）は控えない */

  e.respondWith(caches.open(CACHE).then(async cache => {
    const key = req.mode === 'navigate' ? './index.html' : req;
    const hit = await cache.match(key, {ignoreSearch: req.mode === 'navigate'});
    /* アプリのファイルは、毎回サーバーに「新しくなっていないか」を確かめてから取る（cache: 'no-cache'） */
    const fresh = (own ? fetch(req.mode === 'navigate' ? req.url : req, {cache: 'no-cache'}) : fetch(req)).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(fresh); return hit; }
    return (await fresh) || new Response('圏外のため開けませんでした。電波のある所でもう一度開いてください。', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
  }));
});
