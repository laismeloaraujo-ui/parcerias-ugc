/* Service worker do Meu Universo UGC.
   - Com internet: sempre busca a versão mais nova dos arquivos do app (e guarda uma cópia).
   - Sem internet: abre o app com a última cópia guardada.
   - Nunca guarda as respostas do banco (Supabase): os dados ficam por conta do app. */
const VERSAO = 'universo-ugc-v14';
const APP = [
  './', 'index.html', 'manifest.json', 'icone.svg', 'icone-180.png', 'icone-192.png', 'icone-512.png',
  'css/estilo.css', 'js/config.js', 'js/calc.js', 'js/store.js', 'js/base.js',
  'js/telas/acoes.js', 'js/telas/inicio.js', 'js/telas/agenda.js', 'js/telas/tarefas.js', 'js/telas/producao.js', 'js/telas/financas.js', 'js/telas/marcas.js', 'js/telas/direitos.js', 'js/telas/biblioteca.js', 'js/telas/metas.js', 'js/telas/painel.js', 'js/telas/parcerias.js', 'js/telas/relatorios.js', 'js/telas/ajustes.js',
  'js/telas/formulario.js', 'js/telas/conta.js', 'js/app.js',
];
const EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('universo-ugc-') && k !== VERSAO).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Arquivos do app: primeiro a rede (sem o cache de 10 min do navegador), depois a cópia guardada.
async function redePrimeiro(req) {
  const cache = await caches.open(VERSAO);
  try {
    const resp = await fetch(req, { cache: 'no-cache' });
    if (resp.ok) cache.put(stripQuery(req), resp.clone());
    return resp;
  } catch (err) {
    const copia = await cache.match(stripQuery(req)) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
    if (copia) return copia;
    throw err;
  }
}
// Bibliotecas e fontes de fora: usa a cópia e atualiza por trás.
async function copiaPrimeiro(req) {
  const cache = await caches.open(VERSAO);
  const copia = await cache.match(req);
  const rede = fetch(req).then((resp) => { if (resp.ok || resp.type === 'opaque') cache.put(req, resp.clone()); return resp; }).catch(() => null);
  return copia || (await rede) || Response.error();
}
// "js/app.js?v=8" e "js/app.js" são o mesmo arquivo guardado.
function stripQuery(req) { const u = new URL(req.url); u.search = ''; return u.href; }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (u.pathname.includes('/dados/') || u.pathname.includes('/scripts/')) return; // arquivos de teste: nunca guardar
    e.respondWith(redePrimeiro(req));
  } else if (EXTERNOS.includes(u.hostname)) {
    e.respondWith(copiaPrimeiro(req));
  }
  // Supabase e qualquer outro endereço: passa direto, sem guardar.
});
