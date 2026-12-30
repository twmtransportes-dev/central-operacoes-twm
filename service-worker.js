// ══════════════════════════════════════════════════════════════════
// TWM DataLink — Service Worker (versão consolidada)
// HTML: Network-First com cache:no-store (SEMPRE versão nova do servidor)
// Assets: Stale-While-Revalidate (rápido + atualiza em background)
// Dados (Apps Script/Sheets): sempre rede, nunca cache
// ══════════════════════════════════════════════════════════════════

// ⚠️ IMPORTANTE: mude este número a cada deploy para forçar atualização
const VERSION = 'v20261219-203';
const CACHE_HTML   = 'twm-html-'   + VERSION;
const CACHE_ASSETS = 'twm-assets-' + VERSION;

// ── INSTALL ──────────────────────────────────────────────────────
self.addEventListener('install', function(event) {
  self.skipWaiting(); // ativa a nova versão imediatamente
});

// ── ACTIVATE: apaga TODOS os caches antigos ──────────────────────
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k){ return k !== CACHE_HTML && k !== CACHE_ASSETS; })
            .map(function(k){ return caches.delete(k); })
      );
    }).then(function(){ return self.clients.claim(); })
  );
});

// ── FETCH ────────────────────────────────────────────────────────
self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Ignora requests que não sejam http/https (ex: chrome-extension://, moz-extension://)
  // O Cache API não aceita gravar esses esquemas — deixa o navegador tratar direto.
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isLocal = url.origin === location.origin;

  // 1. DADOS DINÂMICOS (Apps Script, Google Sheets, ImgBB) → SEMPRE rede
  //    NÃO passa pelo Service Worker: deixa o navegador tratar direto.
  //    Isso evita problemas com o redirect que o Apps Script sempre faz
  //    (o SW no meio quebrava a resposta e o mapa recebia vazio).
  if (url.hostname.includes('script.google.com') ||
      url.hostname.includes('googleusercontent.com') ||
      url.hostname.includes('docs.google.com') ||
      url.hostname.includes('sheets.google.com') ||
      url.hostname.includes('imgbb.com')) {
    return;   // sem event.respondWith → o navegador faz a requisição normal
  }

  // 2. RECURSOS EXTERNOS (Google Fonts, CDN) → Cache-First
  if (!isLocal) {
    event.respondWith(
      caches.match(event.request).then(function(cached) {
        return cached || fetch(event.request).then(function(resp) {
          if (resp.ok) {
            const clone = resp.clone();
            caches.open(CACHE_ASSETS).then(function(c){ c.put(event.request, clone); });
          }
          return resp;
        });
      })
    );
    return;
  }

  // 2b. CONFIGURAÇÃO e ALERTA DE SOCORRO → Network-First (nunca usar versão velha guardada no aparelho;
  //     sem internet, usa a guardada). Evita, por exemplo, abrir o app com o link do script antigo.
  if (/\/(twm-config|twm-socorro)\.js$/.test(url.pathname)) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(function(resp) {
          if (resp.ok) { const clone = resp.clone(); caches.open(CACHE_ASSETS).then(function(c){ c.put(event.request, clone); }); }
          return resp;
        })
        .catch(function() { return caches.match(event.request); })
    );
    return;
  }

  // 3. HTML LOCAL → Network-First com no-store (SEMPRE versão nova)
  if (url.pathname.endsWith('.html') || url.pathname === '/' || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(function(resp) {
          const clone = resp.clone();
          caches.open(CACHE_HTML).then(function(c){ c.put(event.request, clone); });
          return resp;
        })
        .catch(function() {
          // Offline → usa cache como fallback
          return caches.match(event.request).then(function(cached) {
            return cached || caches.match('./index.html').then(function(idx) {
              return idx || new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;padding:24px;text-align:center"><h2>Sem internet</h2><p>Esta tela ainda não foi aberta neste aparelho com internet. Conecte e tente de novo.</p><button onclick="location.reload()" style="padding:10px 18px;font-size:16px">Tentar de novo</button></body>', {headers: {'Content-Type': 'text/html; charset=utf-8'}});
            });
          });
        })
    );
    return;
  }

  // 4. ASSETS LOCAIS (js, css, imagens) → Stale-While-Revalidate
  event.respondWith(
    caches.open(CACHE_ASSETS).then(function(cache) {
      return cache.match(event.request).then(function(cached) {
        const networkFetch = fetch(event.request, { cache: 'no-store' })
          .then(function(resp) {
            if (resp.ok) cache.put(event.request, resp.clone());
            return resp;
          })
          .catch(function(){ return cached; });
        return cached || networkFetch;
      });
    })
  );
});

// ── MENSAGEM: força ativação ─────────────────────────────────────
self.addEventListener('message', function(event) {
  if (event.data === 'SKIP_WAITING' || event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});

// ── NOTIFICAÇÃO: tocar abre a tela certa (ex.: socorro na Manutenção) ──
self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var alvo = (event.notification.data && event.notification.data.url) || 'index.html';
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(function(lista) {
    for (var i = 0; i < lista.length; i++) {
      var c = lista[i];
      if ('focus' in c) { try { c.navigate(new URL(alvo, self.registration.scope).href); } catch (e) {} return c.focus(); }
    }
    if (self.clients.openWindow) return self.clients.openWindow(alvo);
  }));
});

// ── WEB PUSH: aviso que chega com o DataLink fechado (ex.: socorro) ──
self.addEventListener('push', function(event) {
  var d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = {corpo: event.data ? event.data.text() : ''}; }
  var titulo = d.titulo || 'TWM DataLink';
  event.waitUntil(self.registration.showNotification(titulo, {
    body: d.corpo || '', tag: d.tag || 'twm', renotify: true, requireInteraction: /SOCORRO/i.test(titulo),
    icon: 'icone-192.png', badge: 'icone-192.png', vibrate: [400, 150, 400, 150, 800],
    data: {url: d.url || 'index.html'}
  }));
});
