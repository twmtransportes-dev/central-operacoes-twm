/* ═══════════════════════════════════════════════════════════════════
   TWM DataLink — ALERTA DE SOCORRO (equipe)
   Usado na Manutenção (card especial de socorro dentro do Board, junto das
   O.S. abertas; em versão antiga da página, cards em #sos-box) e na tela inicial
   (faixa vermelha no topo). Consulta o script do Socorro, toca sirene,
   vibra e mostra notificação do telefone quando chega socorro novo.
   Se o script não estiver instalado ou falhar, não aparece nada e nada trava.
   ═══════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  var URL = (typeof TWM_SOCORRO_URL !== 'undefined' && TWM_SOCORRO_URL) || '';
  var LS_VISTOS = 'twm_sos_vistos';
  var lista = [], timer = null, ultimoToque = {}, audioCtx = null, ocupado = false;

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
  function user() { try { return JSON.parse(localStorage.getItem('twm_user_cache') || '{}') || {}; } catch (e) { return {}; } }
  function perm() { try { return JSON.parse(localStorage.getItem('twm_permissoes') || '{}') || {}; } catch (e) { return {}; } }
  function podeVer() { var p = perm(); return !!(p.admin_master || p.admin || p.socorro || p.manutencao); }
  function vistos() { try { return JSON.parse(localStorage.getItem(LS_VISTOS) || '{}') || {}; } catch (e) { return {}; } }
  function marcarVisto(id) { var v = vistos(); v[id] = Date.now(); try { localStorage.setItem(LS_VISTOS, JSON.stringify(v)); } catch (e) {} }
  function ms(t) { var m = String(t || '').match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):?(\d\d)?/); return m ? new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + (m[6] || '00') + '-03:00').getTime() : 0; }
  function ha(t) { var d = Math.round((Date.now() - ms(t)) / 60000); if (!ms(t)) return ''; if (d < 1) return 'agora'; if (d < 60) return 'há ' + d + ' min'; var h = Math.floor(d / 60); return 'há ' + h + ' h' + (d % 60 ? ' ' + (d % 60) + ' min' : ''); }
  function km(n) { return (Math.round((+n || 0) * 10) / 10).toString().replace('.', ','); }
  function tel(t) { return 'tel:' + String(t).replace(/[^\d+]/g, ''); }
  function mapa(la, lo) { return 'https://www.google.com/maps/search/?api=1&query=' + la + ',' + lo; }

  // ── servidor ──
  function api(acao, dados) {
    var u = user(), p = Object.assign({action: acao, email: u.email || '', token: u.sessionToken || ''}, dados || {});
    return fetch(URL, {method: 'POST', body: JSON.stringify(p), cache: 'no-store'}).then(function (r) { return r.json(); });
  }

  // ── sirene, vibração e notificação ──
  function destravarAudio() { try { if (!audioCtx) audioCtx = new (global.AudioContext || global.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {} }
  document.addEventListener('click', destravarAudio, {once: false, passive: true});
  document.addEventListener('touchstart', destravarAudio, {once: false, passive: true});
  function sirene() {
    try {
      destravarAudio(); if (!audioCtx) return;
      var t0 = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sawtooth'; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.05);
      for (var i = 0; i < 4; i++) { o.frequency.setValueAtTime(650, t0 + i * 0.9); o.frequency.linearRampToValueAtTime(1250, t0 + i * 0.9 + 0.45); o.frequency.linearRampToValueAtTime(650, t0 + i * 0.9 + 0.9); }
      g.gain.setValueAtTime(0.25, t0 + 3.5); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.7);
      o.start(t0); o.stop(t0 + 3.75);
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 800]); } catch (e) {}
  }
  function notificar(s) {
    var titulo = '🆘 SOCORRO — ' + [s.cavalo, s.carretas].filter(Boolean).join(' + ');
    var corpo = (s.motorista || '') + (s.endereco ? ' · ' + s.endereco : '') + (s.o_que_aconteceu ? '\n' + s.o_que_aconteceu : '');
    try {
      if (!('Notification' in global) || Notification.permission !== 'granted') return;
      var op = {body: corpo, tag: 'sos-' + s.id, renotify: true, requireInteraction: true, icon: 'icone-192.png', badge: 'icone-192.png', vibrate: [400, 150, 400], data: {url: 'manutencao.html#socorro'}};
      if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(titulo, op); }).catch(function () { new Notification(titulo, op); });
      else new Notification(titulo, op);
    } catch (e) {}
  }
  function pedirPermissao() {
    if (PN) { inscreverNativo(true); return; }
    try {
      if (!('Notification' in global)) return;
      if (Notification.permission === 'granted') { inscreverPush(true); return; }
      Notification.requestPermission().then(function (r) { if (r === 'granted') inscreverPush(true); desenhar(); pintarAtivar(); });
    } catch (e) {}
  }

  // ── Web Push: o aparelho recebe o aviso mesmo com o DataLink fechado ──
  var PUB = (typeof TWM_PUSH_PUBLICA !== 'undefined' && TWM_PUSH_PUBLICA) || '';
  function b64(u) { var p = '='.repeat((4 - u.length % 4) % 4), s = atob((u + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  // ── APK (Capacitor): aviso nativo do Android pelo Firebase (plugin PushNotifications do app 1.2+) ──
  function noApp() { try { return !!(global.Capacitor && global.Capacitor.isNativePlatform && global.Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function pushNativo() { try { var C = global.Capacitor; if (!noApp() || !C.Plugins) return null; if (C.isPluginAvailable && !C.isPluginAvailable('PushNotifications')) return null; return C.Plugins.PushNotifications || null; } catch (e) { return null; } }
  var PN = pushNativo(), pnPerm = 'prompt', pnOuvindo = false;
  function nativoPermissao() { if (!PN) return Promise.resolve('negado'); return PN.checkPermissions().then(function (p) { pnPerm = (p && p.receive) || 'prompt'; return pnPerm; }).catch(function () { return 'prompt'; }); }
  function inscreverNativo(pedir) {
    if (!PN || !URL || !podeVer()) return Promise.resolve(false);
    if (!pnOuvindo) {
      pnOuvindo = true;
      try {
        PN.addListener('registration', function (t) {
          var tok = t && t.value; if (!tok) return;
          var marca = 'twm_push_ok', ult = {}; try { ult = JSON.parse(localStorage.getItem(marca) || '{}'); } catch (e) {}
          if (ult.e === 'fcm:' + tok && ult.u === user().email && Date.now() - (ult.t || 0) < 86400000) { pintarAtivar(); return; }
          api('sos_push_inscrever', {inscricao: {endpoint: 'fcm:' + tok, keys: {p256dh: 'fcm', auth: 'fcm'}}, aparelho: 'APK ' + navigator.userAgent.slice(0, 120)}).then(function (j) {
            if (j && j.ok) { try { localStorage.setItem(marca, JSON.stringify({e: 'fcm:' + tok, u: user().email, t: Date.now()})); } catch (e) {} }
            pintarAtivar();
          }).catch(function () {});
        });
        // tocar na notificação abre a tela certa (ex.: socorro na Manutenção)
        PN.addListener('pushNotificationActionPerformed', function (a) {
          var u = a && a.notification && a.notification.data && a.notification.data.url;
          if (u) location.href = u;
        });
        // com o app aberto, o aviso chega aqui: toca a sirene e atualiza a lista
        PN.addListener('pushNotificationReceived', function () { sirene(); consultar._ult = 0; ocupado = false; consultar(); });
        PN.createChannel({id: 'socorro', name: 'Socorro (urgente)', description: 'Pedido de socorro de motorista', importance: 5, visibility: 1, vibration: true, lights: true, lightColor: '#DC2626'}).catch(function () {});
      } catch (e) {}
    }
    return nativoPermissao().then(function (st) {
      if (st === 'granted') return PN.register().then(function () { return true; });
      if (!pedir) return false;
      return PN.requestPermissions().then(function (p) { pnPerm = (p && p.receive) || 'denied'; pintarAtivar(); return pnPerm === 'granted' ? PN.register().then(function () { return true; }) : false; });
    }).catch(function () { return false; });
  }

  function pushSuportado() { return !!(PN || (PUB && 'serviceWorker' in navigator && 'PushManager' in global && 'Notification' in global)); }
  function inscreverPush(forcar) {
    if (PN) return inscreverNativo(false);
    if (!URL || !pushSuportado() || !podeVer() || Notification.permission !== 'granted') return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        return sub || reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64(PUB)});
      });
    }).then(function (sub) {
      if (!sub) return false;
      var js = sub.toJSON(), marca = 'twm_push_ok', ult = {};
      try { ult = JSON.parse(localStorage.getItem(marca) || '{}'); } catch (e) {}
      // reenvia a inscrição ao servidor 1x por dia (ou se mudou), para nunca ficar desatualizada
      if (!forcar && ult.e === js.endpoint && ult.u === user().email && Date.now() - (ult.t || 0) < 86400000) return true;
      return api('sos_push_inscrever', {inscricao: js, aparelho: navigator.userAgent.slice(0, 140)}).then(function (j) {
        if (j && j.ok) { try { localStorage.setItem(marca, JSON.stringify({e: js.endpoint, u: user().email, t: Date.now()})); } catch (e) {} pintarAtivar(); return true; }
        return false;
      });
    }).catch(function () { return false; });
  }
  // quadro "Avisos de socorro neste aparelho" (tela de notificações e Manutenção)
  function pintarAtivar() {
    var el = document.getElementById('push-ativar'); if (!el) return;
    if (!URL || !podeVer()) { el.innerHTML = ''; return; }
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent), instalado = (global.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    var h = '<div style="border:1.5px solid #DC2626;border-radius:12px;padding:10px 12px;margin:8px 0;font-size:13px;line-height:1.4"><b>🆘 Avisos de socorro neste aparelho</b><br>';
    if (PN) {
      var okN = false; try { var un = JSON.parse(localStorage.getItem('twm_push_ok') || '{}'); okN = un.u === user().email && /^fcm:/.test(un.e || ''); } catch (e) {}
      if (pnPerm === 'denied') h += 'As notificações do app estão <b>bloqueadas</b>. Libere em Configurações do celular → Apps → TWM DataLink → Notificações, e volte aqui.';
      else if (okN) h += '✅ Ativado neste app: você recebe o socorro mesmo com o app fechado. <a href="#" onclick="TWMSocorro.testarPush();return false">Mandar teste</a>';
      else h += 'Receba o socorro mesmo com o app fechado e a tela bloqueada.<br><button onclick="TWMSocorro.permitir()" style="margin-top:6px;border:none;border-radius:9px;background:#DC2626;color:#fff;font-weight:800;padding:8px 12px;font-family:inherit;cursor:pointer">🔔 Ativar avisos de socorro</button>';
      el.innerHTML = h + '</div>';
      if (pnPerm === 'prompt') nativoPermissao().then(function (st) { if (st !== 'prompt') pintarAtivar(); });
      return;
    }
    if (!pushSuportado()) {
      var apk = !!(global.Capacitor && global.Capacitor.isNativePlatform && global.Capacitor.isNativePlatform());
      var falta = [!PUB ? 'chave' : '', !('serviceWorker' in navigator) ? 'sw' : '', !('PushManager' in global) ? 'push' : '', !('Notification' in global) ? 'notif' : ''].filter(Boolean).join(',');
      if (ios && !instalado) h += 'No iPhone, primeiro adicione o DataLink à <b>Tela de Início</b> (Compartilhar → Adicionar à Tela de Início) e abra por lá.';
      else if (apk) h += 'Esta versão do <b>app (APK)</b> ainda não recebe o aviso com o app fechado. <b>Atualize o TWM DataLink para a versão 1.2</b> (ou mais nova) e ative aqui.';
      else h += 'Este navegador não recebe aviso com o app fechado. Abra o DataLink pelo <b>Chrome</b> e, se quiser, instale pelos 3 pontinhos → <b>Instalar app</b>.';
      h += '<br><span style="font-size:11px;opacity:.6">diagnóstico: ' + esc(falta || '?') + (apk ? ',apk' : '') + '</span>';
    }
    else if (Notification.permission === 'denied') h += 'As notificações estão <b>bloqueadas</b> para o DataLink. Libere em Configurações do telefone → Apps → Chrome (ou DataLink) → Notificações, e volte aqui.';
    else if (Notification.permission === 'granted') {
      var ok = false; try { ok = JSON.parse(localStorage.getItem('twm_push_ok') || '{}').u === user().email; } catch (e) {}
      h += ok ? '✅ Ativado: você recebe o socorro mesmo com o app fechado. <a href="#" onclick="TWMSocorro.testarPush();return false">Mandar teste</a>' : '<span style="opacity:.7">Ativando…</span>';
      if (!ok) inscreverPush(true);
    } else h += 'Receba o socorro mesmo com o app fechado e a tela bloqueada.<br><button onclick="TWMSocorro.permitir()" style="margin-top:6px;border:none;border-radius:9px;background:#DC2626;color:#fff;font-weight:800;padding:8px 12px;font-family:inherit;cursor:pointer">🔔 Ativar avisos de socorro</button>';
    el.innerHTML = h + '</div>';
  }

  // ── consulta ──
  function consultar() {
    if (!URL || !podeVer() || ocupado || document.hidden && Date.now() - (consultar._ult || 0) < 120000) return;
    var u = user(); if (!u.sessionToken) return;
    ocupado = true; consultar._ult = Date.now();
    api('sos_lista', {}).then(function (j) {
      ocupado = false;
      if (!j || !j.ok) return;
      lista = j.socorros || [];
      var v = vistos(), agora = Date.now();
      lista.forEach(function (s) {
        if (s.status === 'ENCERRADO') return;
        var novo = !v[s.id];
        // socorro sem ninguém assumir: lembra a cada 3 min
        var lembrar = s.status === 'ABERTO' && (!ultimoToque[s.id] || agora - ultimoToque[s.id] > 180000);
        if (novo || lembrar) { ultimoToque[s.id] = agora; sirene(); notificar(s); if (novo) marcarVisto(s.id); }
      });
      desenhar();
    }).catch(function () { ocupado = false; });
  }

  // ── desenho: cards completos (Manutenção) ou faixa (outras telas) ──
  function css() {
    if (document.getElementById('sos-css')) return;
    var st = document.createElement('style'); st.id = 'sos-css';
    st.textContent = '.sos-card{border:2px solid #DC2626;border-radius:14px;background:linear-gradient(180deg,rgba(220,38,38,.10),rgba(220,38,38,.03));padding:12px 14px;margin:10px 0;box-shadow:0 0 0 0 rgba(220,38,38,.5);animation:sosPulse 1.6s infinite;color:inherit}'
      + '.sos-card.at{animation:none;border-color:#F59E0B;background:linear-gradient(180deg,rgba(245,158,11,.10),rgba(245,158,11,.02))}'
      + '.sos-card.enc{animation:none;border:1px solid rgba(127,127,127,.35);background:transparent;opacity:.75}'
      + '@keyframes sosPulse{0%{box-shadow:0 0 0 0 rgba(220,38,38,.45)}70%{box-shadow:0 0 0 12px rgba(220,38,38,0)}100%{box-shadow:0 0 0 0 rgba(220,38,38,0)}}'
      + '.sos-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sos-top b{font-size:17px;font-weight:900}'
      + '.sos-tag{background:#DC2626;color:#fff;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:900;letter-spacing:.5px}'
      + '.sos-tag.at{background:#F59E0B}.sos-tag.enc{background:#6B7280}'
      + '.sos-l{font-size:13px;line-height:1.45;margin-top:6px}.sos-l .k{font-weight:800}'
      + '.sos-q{margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(127,127,127,.08);font-size:13px;line-height:1.4}.sos-q .k{display:block;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.4px;opacity:.7}'
      + '.sos-of{display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid rgba(127,127,127,.18);font-size:13px}.sos-of:first-child{border-top:none}.sos-of .n{flex:1;min-width:0}'
      + '.sos-bt{display:inline-flex;align-items:center;gap:4px;padding:8px 12px;border-radius:9px;border:none;font-weight:800;font-size:13px;cursor:pointer;text-decoration:none;color:#fff;background:#3D63B8;font-family:inherit}'
      + '.sos-bt.v{background:#10B981}.sos-bt.r{background:#DC2626}.sos-bt.a{background:#F59E0B}.sos-bt.s{background:transparent;border:1px solid rgba(127,127,127,.4);color:inherit}'
      + '.sos-acoes{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}'
      + '.card.sos-b{border:2px solid #DC2626!important;background:linear-gradient(180deg,rgba(220,38,38,.10),rgba(220,38,38,.03))!important;animation:sosPulse 1.6s infinite;overflow:hidden}'
      + '.card.sos-b.at{border-color:#F59E0B!important;background:linear-gradient(180deg,rgba(245,158,11,.10),rgba(245,158,11,.02))!important;animation:none}'
      + '.card.sos-b .sos-in{padding:11px 12px 12px}.card.sos-b .sos-top b{font-size:16px}.card.sos-b .sos-q{font-size:12.5px}.card.sos-b .sos-bt{padding:7px 10px;font-size:12.5px}'
      + '.sos-av{color:#B91C1C;font-weight:800}.sos-det summary{cursor:pointer;font-size:12px;font-weight:800;margin-top:8px;opacity:.85}'
      + '.sos-faixa{position:fixed;left:10px;right:10px;top:10px;z-index:99999;background:#B91C1C;color:#fff;border-radius:14px;padding:12px 14px;box-shadow:0 8px 30px rgba(0,0,0,.4);display:flex;align-items:center;gap:10px;animation:sosPulse 1.6s infinite;font-family:inherit}'
      + '.sos-faixa a{color:#fff;font-weight:900;text-decoration:none;background:rgba(255,255,255,.2);padding:8px 12px;border-radius:9px;white-space:nowrap}'
      + '.sos-faixa .t{flex:1;min-width:0;font-size:14px;line-height:1.3}.sos-faixa .x{background:none;border:none;color:#fff;font-size:20px;cursor:pointer;padding:0 4px}';
    document.head.appendChild(st);
  }
  function minDe(t) { var m = ms(t); return m ? Math.max(0, Math.round((Date.now() - m) / 60000)) : null; }
  function haMin(m) { if (m === null || m === undefined) return ''; if (m < 1) return 'agora'; if (m < 60) return 'há ' + m + ' min'; var h = Math.floor(m / 60); return 'há ' + h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); }
  function temNum(v) { return v !== '' && v !== null && v !== undefined && !isNaN(+v); }
  // local do caminhão: RASTREADOR (Sascar) primeiro; GPS do celular do motorista depois
  function locais(s) {
    var r = s.rastreador && temNum(s.rastreador.lat) && temNum(s.rastreador.lon) ? s.rastreador : null;
    var rMin = r ? minDe(r.em) : null, rAtual = r && rMin !== null && rMin <= 30;
    var cel = temNum(s.latitude) && temNum(s.longitude), cMin = cel ? minDe(s.gps_em || s.atualizado_em) : null;
    var melhor = rAtual ? {lat: r.lat, lon: r.lon} : (cel ? {lat: s.latitude, lon: s.longitude} : (r ? {lat: r.lat, lon: r.lon} : null));
    return {r: r, rMin: rMin, rAtual: rAtual, cel: cel, cMin: cMin, melhor: melhor};
  }
  function localHtml(s) {
    var L = locais(s), r = L.r, h = '', aberto = s.status !== 'ENCERRADO';
    var linhaR = r ? '<div class="sos-l"><span class="k">📡 Rastreador' + (r.placa ? ' (' + esc(r.placa) + ')' : '') + ':</span> ' + esc(r.endereco || 'posição recebida') + ' · '
      + (L.rAtual ? esc(haMin(L.rMin)) : '<b>última posição ' + esc(haMin(L.rMin)) + '</b>')
      + (temNum(r.vel) && +r.vel > 3 ? ' · <b style="color:#B91C1C">' + esc(r.vel) + ' km/h</b>' : ' · parado') + (r.ignicao ? ' · ignição ' + esc(String(r.ignicao).toLowerCase()) : '')
      + ' · <a href="' + mapa(r.lat, r.lon) + '" target="_blank" rel="noopener">mapa</a></div>' : '';
    var linhaC = L.cel ? '<div class="sos-l"><span class="k">📱 GPS do celular:</span> ' + esc(s.endereco || 'posição recebida') + ' · ' + esc(haMin(L.cMin))
      + ' · <a href="' + mapa(s.latitude, s.longitude) + '" target="_blank" rel="noopener">mapa</a></div>' : '';
    h += L.rAtual ? linhaR + linhaC : linhaC + linhaR;
    if (aberto && (!L.cel || L.cMin > 5)) h += '<div class="sos-l sos-av">⚠ GPS do celular ' + (L.cel ? 'sem atualizar ' + esc(haMin(L.cMin)) : 'desligado ou sem sinal') + (L.rAtual ? ' — usando o rastreador' : '') + '</div>';
    if (!r && !L.cel) h += '<div class="sos-l"><span class="k">📍 Local:</span> sem rastreador e sem GPS do celular</div>';
    var mov = L.rAtual ? (temNum(r.vel) && +r.vel > 3) : s.em_movimento === 'SIM';
    if (r || L.cel) h += '<div class="sos-l"><span class="k">Situação:</span> ' + (mov ? '<b style="color:#B91C1C">EM DESLOCAMENTO</b> — o conjunto ainda não parou' : 'parado') + '</div>';
    return h;
  }
  function conteudo(s, noBoard) {
    var tag = s.status === 'ENCERRADO' ? '<span class="sos-tag enc">ENCERRADO</span>' : (s.status === 'EM ATENDIMENTO' ? '<span class="sos-tag at">EM ATENDIMENTO · ' + esc(s.atendido_por || '') + '</span>' : '<span class="sos-tag">🆘 SOCORRO · URGENTE</span>');
    var L = locais(s);
    var h = '<div class="sos-top">' + tag + '<b>' + esc([s.cavalo, s.carretas].filter(Boolean).join(' + ') || 'Equipamento não informado') + '</b>'
      + (s.equipamento_afetado ? '<span style="font-size:12px;font-weight:700">· problema no ' + esc(String(s.equipamento_afetado).toLowerCase()) + '</span>' : '')
      + '<span style="margin-left:auto;font-size:12px;opacity:.75">' + esc(ha(s.aberto_em)) + '</span></div>';
    h += '<div class="sos-l"><span class="k">Motorista:</span> ' + esc(s.motorista) + (s.telefone ? ' · <a href="' + tel(s.telefone) + '">📞 ' + esc(s.telefone) + '</a>' : '') + '</div>';
    h += localHtml(s);
    [['O que está acontecendo', s.o_que_aconteceu], ['Onde está (cidade / rodovia / referência)', s.local_informado], ['Parou ou andando / dá para ir ao posto', s.parou_ou_andando], ['Avaliação visual', s.avaliacao_visual]].forEach(function (q, i) {
      if (i === 1 && !q[1] && s.status === 'ENCERRADO') return;
      h += '<div class="sos-q"><span class="k">' + q[0] + '</span>' + (q[1] ? esc(q[1]) : '<i style="opacity:.6">aguardando resposta do motorista…</i>') + '</div>';
    });
    (s.perguntas_extras || []).forEach(function (x) { h += '<div class="sos-q"><span class="k">' + esc(x.pergunta) + '</span>' + esc(x.resposta || '—') + '</div>'; });
    if (s.resumo_ia) h += '<div class="sos-q" style="background:rgba(61,99,184,.12)"><span class="k">Resumo</span>' + esc(s.resumo_ia) + '</div>';
    if (s.posto_proximo && s.posto_proximo.nome) h += '<div class="sos-l"><span class="k">⛽ Posto mais próximo' + (s.posto_proximo.na_direcao ? ' na direção do caminhão' : '') + ':</span> ' + esc(s.posto_proximo.nome) + ' · ' + km(s.posto_proximo.dist_km) + ' km' + (s.posto_proximo.telefone ? ' · <a href="' + tel(s.posto_proximo.telefone) + '">📞 ' + esc(s.posto_proximo.telefone) + '</a>' : '') + '</div>';
    var ofs = s.oficinas || [];
    if (ofs.length || L.melhor) {
      var oh = ofs.length ? ofs.map(function (o) { return '<div class="sos-of"><div class="n"><b>' + (o.socorro ? '🆘 ' : '') + esc(o.nome) + '</b> <span style="opacity:.7">· ' + (o.socorro ? '<b style="color:#DC2626;opacity:1">faz socorro</b> · ' : '') + (o.avaliacao ? '⭐ ' + esc(String(o.avaliacao).replace('.', ',')) + ' (' + esc(o.n_avaliacoes || 0) + ') · ' : '') + esc(o.tipo === 'Google' ? (o.diesel ? 'diesel / pesados' : 'oficina') : (o.tipo || '')) + ' · ' + km(o.dist_km) + ' km</span></div>' + (o.telefone ? '<a class="sos-bt v" href="' + tel(o.telefone) + '">📞 ' + esc(o.telefone) + '</a>' : '<a class="sos-bt s" href="' + mapa(o.lat, o.lon) + '" target="_blank" rel="noopener">mapa</a>') + '</div>'; }).join('') : '<div style="opacity:.7">Nenhuma oficina cadastrada no mapa aberto por perto.</div>';
      if (L.melhor) oh += '<div style="margin-top:6px"><a class="sos-bt" href="https://www.google.com/maps/search/oficina+diesel/@' + L.melhor.lat + ',' + L.melhor.lon + ',13z" target="_blank" rel="noopener">🗺 Mais oficinas diesel no Google Maps</a></div>';
      h += noBoard ? '<details class="sos-det"><summary>🔧 Oficinas diesel na região (' + ofs.length + ')</summary><div class="sos-q" style="margin-top:4px">' + oh + '</div></details>'
                   : '<div class="sos-q"><span class="k">🔧 Oficinas diesel na região</span>' + oh + '</div>';
    }
    if (s.status === 'ENCERRADO') h += '<div class="sos-l" style="opacity:.75">Encerrado por ' + esc(s.encerrado_por || '') + ' ' + esc(ha(s.encerrado_em)) + (s.obs ? ' · ' + esc(s.obs) : '') + '</div>';
    else h += '<div class="sos-acoes">' + (s.status === 'ABERTO' ? '<button class="sos-bt a" onclick="event.stopPropagation();TWMSocorro.status(\'' + esc(s.id) + '\',\'EM ATENDIMENTO\')">✋ Assumir o socorro</button>' : '')
      + '<button class="sos-bt r" onclick="event.stopPropagation();TWMSocorro.encerrar(\'' + esc(s.id) + '\')">✔ Encerrar</button>'
      + (s.telefone ? '<a class="sos-bt v" href="' + tel(s.telefone) + '">📞 Ligar para o motorista</a>' : '') + '</div>';
    return h;
  }
  function card(s) {
    var cls = s.status === 'ENCERRADO' ? ' enc' : (s.status === 'EM ATENDIMENTO' ? ' at' : '');
    return '<div class="sos-card' + cls + '" id="sos-' + esc(s.id) + '">' + conteudo(s, false) + '</div>';
  }
  // card especial de socorro no Board da Manutenção (junto das O.S. abertas)
  function cardBoard(s) {
    var cls = s.status === 'EM ATENDIMENTO' ? ' at' : '';
    var busca = [s.id, s.cavalo, s.carretas, s.motorista, 'socorro', s.o_que_aconteceu, s.local_informado, s.endereco, s.rastreador && s.rastreador.endereco].filter(Boolean).join(' ');
    return '<div class="card sos-b' + cls + '" id="sos-' + esc(s.id) + '" data-oids="" data-nivel="1" data-sos="' + esc(s.id) + '" data-busca="' + esc(busca) + '"><div class="sos-in">' + conteudo(s, true) + '</div></div>';
  }
  // seção do socorro dentro do card aberto (O.S. de socorro na Manutenção): o que ocupa espaço fica recolhido
  function secaoOS(id, snap) {
    css();
    var s = lista.find(function (x) { return x.id === id; }) || snap;
    if (!s) return '<div class="fc-section" id="fc-sos"><div class="fc-section-title">🆘 Socorro</div><div style="font-size:12px;opacity:.7">Dados do socorro indisponíveis neste aparelho.</div></div>';
    var tag = s.status === 'ENCERRADO' ? '<span class="sos-tag enc">ENCERRADO</span>' : (s.status === 'EM ATENDIMENTO' ? '<span class="sos-tag at">EM ATENDIMENTO · ' + esc(s.atendido_por || '') + '</span>' : '<span class="sos-tag">AGUARDANDO ATENDIMENTO</span>');
    var h = '<div class="fc-section" id="fc-sos"><div class="fc-section-title" style="color:#DC2626">🆘 Socorro do motorista ' + tag + '</div>';
    h += '<div class="sos-l"><span class="k">Motorista:</span> ' + esc(s.motorista || '') + (s.telefone ? ' · <a href="' + tel(s.telefone) + '">📞 ' + esc(s.telefone) + '</a>' : '') + ' · <span style="opacity:.7">' + esc(ha(s.aberto_em)) + '</span></div>';
    if (s.equipamento_afetado) h += '<div class="sos-l"><span class="k">Problema no:</span> ' + esc(String(s.equipamento_afetado).toLowerCase()) + '</div>';
    h += '<details class="sos-det"><summary>📍 Local do caminhão</summary>' + localHtml(s) + '</details>';
    var rel = [['O que está acontecendo', s.o_que_aconteceu], ['Onde está (cidade / rodovia / referência)', s.local_informado], ['Parou ou andando / dá para ir ao posto', s.parou_ou_andando], ['Avaliação visual', s.avaliacao_visual]];
    (s.perguntas_extras || []).forEach(function (x) { rel.push([x.pergunta, x.resposta]); });
    var nRel = rel.filter(function (q) { return q[1]; }).length;
    h += '<details class="sos-det"><summary>📝 Relatos do motorista (' + nRel + ')</summary>' + rel.map(function (q) { return '<div class="sos-q"><span class="k">' + esc(q[0]) + '</span>' + (q[1] ? esc(q[1]) : '<i style="opacity:.6">aguardando resposta do motorista…</i>') + '</div>'; }).join('')
      + (s.resumo_ia ? '<div class="sos-q" style="background:rgba(61,99,184,.12)"><span class="k">Resumo</span>' + esc(s.resumo_ia) + '</div>' : '') + '</details>';
    var ofs = s.oficinas || [], L = locais(s);
    if (ofs.length || L.melhor || (s.posto_proximo && s.posto_proximo.nome)) {
      h += '<details class="sos-det"><summary>🔧 Oficinas e posto na região (' + ofs.length + ')</summary>';
      if (s.posto_proximo && s.posto_proximo.nome) h += '<div class="sos-l"><span class="k">⛽ Posto mais próximo' + (s.posto_proximo.na_direcao ? ' na direção do caminhão' : '') + ':</span> ' + esc(s.posto_proximo.nome) + ' · ' + km(s.posto_proximo.dist_km) + ' km' + (s.posto_proximo.telefone ? ' · <a href="' + tel(s.posto_proximo.telefone) + '">📞 ' + esc(s.posto_proximo.telefone) + '</a>' : '') + '</div>';
      h += ofs.map(function (o) { return '<div class="sos-of"><div class="n"><b>' + (o.socorro ? '🆘 ' : '') + esc(o.nome) + '</b> <span style="opacity:.7">· ' + (o.socorro ? '<b style="color:#DC2626;opacity:1">faz socorro</b> · ' : '') + (o.avaliacao ? '⭐ ' + esc(String(o.avaliacao).replace('.', ',')) + ' (' + esc(o.n_avaliacoes || 0) + ') · ' : '') + esc(o.tipo === 'Google' ? (o.diesel ? 'diesel / pesados' : 'oficina') : (o.tipo || '')) + ' · ' + km(o.dist_km) + ' km</span></div>' + (o.telefone ? '<a class="sos-bt v" href="' + tel(o.telefone) + '">📞 ' + esc(o.telefone) + '</a>' : '<a class="sos-bt s" href="' + mapa(o.lat, o.lon) + '" target="_blank" rel="noopener">mapa</a>') + '</div>'; }).join('');
      if (L.melhor) h += '<div style="margin-top:6px"><a class="sos-bt" href="https://www.google.com/maps/search/oficina+diesel/@' + L.melhor.lat + ',' + L.melhor.lon + ',13z" target="_blank" rel="noopener">🗺 Mais oficinas diesel no Google Maps</a></div>';
      h += '</details>';
    }
    if (s.status === 'ENCERRADO') h += '<div class="sos-l" style="opacity:.75;margin-top:6px">Socorro encerrado por ' + esc(s.encerrado_por || '') + ' ' + esc(ha(s.encerrado_em)) + (s.obs ? ' · ' + esc(s.obs) : '') + '</div>';
    else h += '<div class="sos-acoes">' + (s.status === 'ABERTO' ? '<button class="sos-bt a" onclick="TWMSocorro.status(\'' + esc(s.id) + '\',\'EM ATENDIMENTO\')">✋ Assumir o socorro</button>' : '')
      + (s.telefone ? '<a class="sos-bt v" href="' + tel(s.telefone) + '">📞 Ligar para o motorista</a>' : '') + '</div>'
      + '<div style="font-size:11px;opacity:.7;margin-top:6px">Ao <b>concluir</b> o serviço desta O.S., o socorro é encerrado e o motorista para de enviar a localização.</div>';
    return h + '</div>';
  }
  // O.S. de socorro mudou na Manutenção: em andamento → "em atendimento"; concluída → encerra o socorro
  var FEITOS = 'twm_sos_os_feitos';
  function feitos() { try { return JSON.parse(localStorage.getItem(FEITOS) || '{}'); } catch (e) { return {}; } }
  function marcar(k) { var f = feitos(); f[k] = Date.now(); Object.keys(f).forEach(function (x) { if (Date.now() - f[x] > 7 * 86400000) delete f[x]; }); try { localStorage.setItem(FEITOS, JSON.stringify(f)); } catch (e) {} }
  function trocar(n) { if (n && n.id) { lista = lista.map(function (s) { return s.id === n.id ? n : s; }); desenhar(); } }
  function daOS(os) {
    var id = os.socorro_id || os.id, s = lista.find(function (x) { return x.id === id; }), f = feitos();
    if (s && s.status === 'ENCERRADO') return;
    if (os.status === 'concl') {
      if (f[id + ':enc']) return;
      var sol = (os.servicos || []).map(function (x) { return x.solucao; }).filter(Boolean).join(' / ');
      api('sos_status', {id: id, status: 'ENCERRADO', obs: ('Concluído na Manutenção' + (sol ? ': ' + sol : '')).slice(0, 900)}).then(function (j) { if (j && j.ok) { marcar(id + ':enc'); trocar(j.socorro); } }).catch(function () {});
    } else if (os.status === 'andando' || os.status === 'agpeca' || os.status === 'externa' || (os.servicos || []).some(function (x) { return x.mecanico; })) {
      if (f[id + ':at'] || (s && s.status !== 'ABERTO')) return;
      api('sos_status', {id: id, status: 'EM ATENDIMENTO'}).then(function (j) { if (j && j.ok) { marcar(id + ':at'); trocar(j.socorro); } }).catch(function () {});
    }
  }
  function abertosLista() { return lista.filter(function (s) { return s.status !== 'ENCERRADO'; }); }
  var fechouFaixa = {};
  function desenhar() {
    css();
    var abertos = lista.filter(function (s) { return s.status !== 'ENCERRADO'; });
    var box = document.getElementById('sos-box'), board = document.getElementById('board');
    // Manutenção nova: o card de socorro entra no Board (junto das O.S. abertas); aqui só os encerrados, recolhidos
    if (board && typeof global.TWMSocorroBoard === 'function') {
      var sinal = JSON.stringify(abertos) + '|' + Math.floor(Date.now() / 300000);
      if (sinal !== desenhar._sinal) { desenhar._sinal = sinal; try { global.TWMSocorroBoard(); } catch (e) {} }
      if (box) box.innerHTML = '';   // o socorro virou O.S. no Board (histórico fica nas O.S. concluídas)
      if (location.hash === '#socorro' && abertos.length && !desenhar._rolou) { setTimeout(function () { var c1 = document.querySelector('#board .card.sos-g'); if (c1) { desenhar._rolou = true; c1.scrollIntoView({behavior: 'smooth', block: 'center'}); } }, 300); }
      return;
    }
    if (box) {
      var enc = lista.filter(function (s) { return s.status === 'ENCERRADO'; });
      var h = '';
      if (abertos.length || enc.length) {
        h += abertos.map(card).join('');
        if (enc.length) h += '<details style="margin:6px 0 10px"><summary style="cursor:pointer;font-size:13px;opacity:.8">Socorros encerrados nas últimas 24 h (' + enc.length + ')</summary>' + enc.map(card).join('') + '</details>';
      }
      // a caixa de ativar avisos fica só no sino da tela inicial (não na Manutenção)
      box.innerHTML = h;
      if (location.hash === '#socorro' && abertos.length && !desenhar._rolou) { desenhar._rolou = true; box.scrollIntoView({behavior: 'smooth'}); }
      return;
    }
    // outras telas: faixa vermelha
    var f = document.getElementById('sos-faixa');
    var mostrar = abertos.filter(function (s) { return !fechouFaixa[s.id + s.status]; });
    if (!mostrar.length) { if (f) f.remove(); return; }
    if (!f) { f = document.createElement('div'); f.id = 'sos-faixa'; f.className = 'sos-faixa'; document.body.appendChild(f); }
    var s = mostrar[0];
    f.innerHTML = '<div style="font-size:26px">🆘</div><div class="t"><b>SOCORRO' + (mostrar.length > 1 ? ' (' + mostrar.length + ')' : '') + ' — ' + esc([s.cavalo, s.carretas].filter(Boolean).join(' + ')) + '</b><br>' + esc(s.motorista || '') + ' · ' + esc(s.status === 'ABERTO' ? 'ninguém assumiu ainda' : 'em atendimento') + ' · ' + esc(ha(s.aberto_em)) + '</div>'
      + '<a href="manutencao.html#socorro">Ver</a><button class="x" title="Fechar" onclick="TWMSocorro.fecharFaixa()">✕</button>';
  }

  global.TWMSocorro = {
    iniciar: function (intervaloMs) {
      var self = this;
      // aparelho com configuração velha guardada: busca a atual uma vez antes de desistir
      if (!URL && !self._releu) {
        self._releu = true;
        fetch('twm-config.js', {cache: 'no-store'}).then(function (r) { return r.text(); }).then(function (t) {
          var m = t.match(/TWM_SOCORRO_URL\s*=\s*'([^']+)'/), k = t.match(/TWM_PUSH_PUBLICA\s*=\s*'([^']+)'/);
          if (m) { URL = m[1]; global.TWM_SOCORRO_URL = m[1]; }
          if (k) { PUB = k[1]; global.TWM_PUSH_PUBLICA = k[1]; }
          if (URL) self.iniciar(intervaloMs);
        }).catch(function () {});
        return;
      }
      if (!URL || !podeVer()) return;
      consultar();
      setTimeout(function () { inscreverPush(false); pintarAtivar(); }, 1500);
      clearInterval(timer); timer = setInterval(consultar, intervaloMs || 30000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) consultar(); });
    },
    status: function (id, st, obs) {
      var d = {id: id, status: st}; if (obs !== undefined) d.obs = obs;
      return api('sos_status', d).then(function (j) { if (j && j.ok) { lista = lista.map(function (s) { return s.id === id ? j.socorro : s; }); desenhar(); } else alert((j && j.msg) || 'Não consegui atualizar.'); }).catch(function () { alert('Sem conexão. Tente de novo.'); });
    },
    encerrar: function (id) { var o = prompt('Encerrar o socorro. Como foi resolvido? (opcional)', ''); if (o === null) return; this.status(id, 'ENCERRADO', o); },
    permitir: pedirPermissao,
    pintarAtivar: pintarAtivar,
    testarPush: function () { api('sos_push_testar', {}).then(function (j) {
      if (!j || !j.ok) { alert('Não consegui mandar o teste: ' + ((j && j.msg) || 'erro')); return; }
      if (j.enviados) { alert('Teste enviado para ' + j.enviados + ' aparelho(s). Pode fechar o app e esperar.'); return; }
      if (j.aparelhos) { alert('Este aparelho está cadastrado, mas o envio falhou' + (j.motivo ? ': ' + String(j.motivo).slice(0, 160) : '.') + ' Avise o administrador.'); return; }
      alert('Nenhum aparelho inscrito ainda.');
    }).catch(function () { alert('Sem conexão.'); }); },
    fecharFaixa: function () { lista.forEach(function (s) { if (s.status !== 'ENCERRADO') fechouFaixa[s.id + s.status] = 1; }); desenhar(); },
    lista: function () { return lista; },
    // Board da Manutenção: cards de socorro abertos e as unidades (para o contador de equipamentos)
    cardsBoard: function () { css(); return abertosLista().map(cardBoard).join(''); },
    abertos: function () { return abertosLista(); },
    secaoOS: secaoOS,
    daOS: daOS
  };
})(window);
