// Offline: guarda os arquivos do jogo. Com internet busca sempre a versão nova (validando no servidor);
// sem internet usa a cópia guardada. Mude CACHE ao publicar mudanças.
const CACHE = "labirinto-v31";
const FILES = ["./", "index.html", "levels.js", "acordado.mp4", "game.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "sons/rolar-lento.wav", "sons/rolar-medio.wav", "sons/rolar-rapido.wav", "sons/batida-fraca.wav", "sons/batida-media.wav", "sons/batida-forte.wav", "sons/bater-madeira-madeira.wav", "sons/bater-madeira-papelao.wav", "sons/bater-madeira-pedra.wav", "sons/bater-madeira-sebe.wav", "sons/bater-metal-papelao.wav", "sons/bater-metal-pedra.wav", "sons/bater-metal-sebe.wav", "sons/bater-vidro-madeira.wav", "sons/bater-vidro-papelao.wav", "sons/bater-vidro-pedra.wav", "sons/bater-vidro-sebe.wav", "sons/rolar-madeira-cascalho.wav", "sons/rolar-madeira-madeira.wav", "sons/rolar-madeira-papelao.wav", "sons/rolar-madeira-pedra.wav", "sons/rolar-metal-cascalho.wav", "sons/rolar-metal-papelao.wav", "sons/rolar-metal-pedra.wav", "sons/rolar-vidro-cascalho.wav", "sons/rolar-vidro-madeira.wav", "sons/rolar-vidro-papelao.wav", "sons/rolar-vidro-pedra.wav",
  ...["bordo", "papelao", "jardim", "pedra"].flatMap((t) => [`temas/${t}/chao.jpg`, `temas/${t}/parede.jpg`]),
  ...["cromo", "grafite", "prata", "madeira", "cristal"].map((b) => `bolas/${b}.png`),
  "bolas/madeira-tex.jpg", "bolas/madeira-luz.png", "bolas/madeira-brilho.png", "bolas/prata-tex.jpg", "bolas/prata-liso.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await Promise.race([
        fetch(e.request, { cache: "no-cache" }),
        new Promise((_, no) => setTimeout(() => no(new Error("lento")), 4000)),
      ]);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch {
      return (await c.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
