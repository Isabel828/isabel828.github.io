// Guarda o app no aparelho para abrir sem internet.
const VERSAO = "vxc-v34";
const ARQUIVOS = [
  "./", "index.html", "estilo.css", "app.js", "motor.js", "ia.js", "textos.js", "ats.js", "confianca.js", "pdf.js", "extras.js", "candidatura.js", "base.js", "perfil.js", "simulado.js", "diagnostico.js", "assistente.js", "boasvindas.js", "docx.js", "guiado.js", "revisao.js", "propostas.js", "perfilteste.js", "lerlink.js", "privacidade.html",
  "fontes/Lato-Regular.ttf", "fontes/Lato-Bold.ttf", "fontes/Lato-Italic.ttf", "fontes/CrimsonText-Regular.ttf", "fontes/CrimsonText-Bold.ttf",
  "modelos/executivo.png", "modelos/lateral-clara.png", "modelos/elegante.png", "modelos/moderno.png", "modelos/minimalista.png", "modelos/destaque.png", "modelos/ats.png", "catalogo.json", "manifest.webmanifest",
  "icone-192.png", "icone-512.png", "apple-touch-icon.png",
  "exemplos/vaga_analista_dados.txt", "exemplos/curriculo_exemplo.txt",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Arquivos do app: usa a rede quando há, e a cópia guardada quando não há.
// Leitor de PDF (cdnjs): guardado na primeira vez que é usado.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.hostname === "cdnjs.cloudflare.com") {
    e.respondWith(caches.match(e.request).then((salvo) => salvo || fetch(e.request).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
      return r;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
