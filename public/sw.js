// YOU ARE HERE 서비스 워커.
// GitHub Pages의 캐시(10분) 때문에 새 판이 늦게 보이지 않게:
//   HTML  → 매번 먼저 네트워크로 받는다(새 배포가 곧바로 보인다). 네트워크가 막히면 저장해 둔 것.
//   자원  → 저장소 우선. 묶음 파일 이름에 지문이 붙어 내용이 바뀌면 이름도 바뀌니 새로 내려받는다.
const CACHED = 'you-are-here-v1'

self.addEventListener('install', () => { self.skipWaiting() })

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k !== CACHED).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return

  if (req.mode === 'navigate') {
    // HTML: 네트워크가 먼저. 받은 것을 저장해 두고, 막히면 그걸로 이어 본다.
    e.respondWith((async () => {
      try {
        const r = await fetch(req)
        const c = await caches.open(CACHED)
        c.put(req, r.clone())
        return r
      } catch {
        const hit = await caches.match(req)
        if (hit) return hit
        throw new Error('offline')
      }
    })())
    return
  }

  // 자원: 저장소에 있으면 그걸 쓰고, 없으면 내려받아 둔다.
  e.respondWith((async () => {
    const hit = await caches.match(req)
    if (hit) return hit
    const r = await fetch(req)
    if (r.ok) {
      const c = await caches.open(CACHED)
      c.put(req, r.clone())
    }
    return r
  })())
})
