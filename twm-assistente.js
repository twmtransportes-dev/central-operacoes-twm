/* TWM DataLink — ASSISTENTE IA (tela)   v1.1
   Botão flutuante TWM IA com conversa por texto e por voz. Aparece só para o
   administrador master e para quem tem acesso liberado no módulo Assistente IA
   (o servidor confere de novo a cada pergunta).
   A URL do servidor vem do twm-config.js (carregado antes deste arquivo).
   Não grava nada: só pergunta ao script do Painel Executivo e, se pedirem,
   abre um módulo. */
(function () {
  var IA_URL = String(window.TWM_PAINEL_URL || '');

  if (window.self !== window.top) return;
  function ler(k, padrao) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? padrao : v; } catch (e) { return padrao; } }
  if (IA_URL.indexOf('script.google.com') < 0) return;
  function usuario() { return ler('twm_user_cache', {}) || {}; }
  var perm = ler('twm_permissoes', {}) || {};

  var CHAVE_CONVERSA = 'twm_ia_conversa';
  var conversa = []; try { conversa = JSON.parse(sessionStorage.getItem(CHAVE_CONVERSA) || '[]') || []; } catch (e) { conversa = []; }
  var falar = ler('twm_ia_falar', true), ocupado = false, rec = null, ouvindo = false, porVoz = false;
  var Reconhecer = window.SpeechRecognition || window.webkitSpeechRecognition;
  // No app instalado (APK) a voz do navegador não funciona: usa a voz nativa do Android (plugins do APK).
  function noApp() { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function nativo(nome) {
    try {
      var C = window.Capacitor; if (!noApp() || !C.Plugins) return null;
      if (C.isPluginAvailable && !C.isPluginAvailable(nome)) return null;
      return C.Plugins[nome] || null;
    } catch (e) { return null; }
  }
  var temMic = !!(Reconhecer || noApp());

  // Logo TWM IA: caminhão-tanque com selo "IA" (desenho próprio, nas cores do DataLink)
  function logoIA(px, fundo) {
    return '<svg class="ia-logo" width="' + px + '" height="' + px + '" viewBox="0 0 56 56" aria-hidden="true">'
      + (fundo ? '<defs><linearGradient id="iaG' + px + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5A80D2"/><stop offset="1" stop-color="#2C4C96"/></linearGradient></defs>'
        + '<circle cx="28" cy="28" r="28" fill="url(#iaG' + px + ')"/><circle cx="28" cy="28" r="26.5" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1"/>' : '')
      + '<rect x="6" y="20" width="28" height="12.5" rx="6.25" fill="#fff"/>'
      + '<text x="20" y="29.2" text-anchor="middle" font-family="Barlow,-apple-system,Segoe UI,Roboto,Arial,sans-serif" font-size="7.2" font-weight="800" fill="#3D63B8">TWM</text>'
      + '<rect x="6" y="32" width="40" height="3" rx="1" fill="#fff"/>'
      + '<path d="M35 34V22.5a1.5 1.5 0 0 1 1.5-1.5H41l5 6.5V34z" fill="#fff"/><path d="M37.5 23.2h3.2l3.4 4.4h-6.6z" fill="#3D63B8"/>'
      + '<circle cx="12" cy="37" r="3.4" fill="#fff" stroke="#3D63B8" stroke-width="1.6"/><circle cx="19" cy="37" r="3.4" fill="#fff" stroke="#3D63B8" stroke-width="1.6"/><circle cx="41" cy="37" r="3.4" fill="#fff" stroke="#3D63B8" stroke-width="1.6"/>'
      + '<rect x="36" y="9" width="15" height="9" rx="4.5" fill="#D25B5B"/>'
      + '<text x="43.5" y="15.9" text-anchor="middle" font-family="Barlow,-apple-system,Segoe UI,Roboto,Arial,sans-serif" font-size="6.8" font-weight="800" fill="#fff">IA</text>'
      + '</svg>';
  }

  var css = ''
    + '#ia-fab{position:fixed;right:18px;bottom:calc(var(--tabbar-h,0px) + 18px + env(safe-area-inset-bottom,0px));z-index:9500;width:56px;height:56px;border-radius:50%;border:none;'
    + 'background:transparent;padding:0;color:#fff;box-shadow:0 6px 18px rgba(30,50,100,.38);cursor:pointer;display:flex;align-items:center;justify-content:center}#ia-fab .ia-logo{display:block}'
    + '#ia-fab:active{transform:scale(.95)}'
    + '#ia-box{position:fixed;right:18px;bottom:calc(var(--tabbar-h,0px) + 86px + env(safe-area-inset-bottom,0px));z-index:9501;width:min(420px,calc(100vw - 24px));height:min(620px,calc(100vh - 140px));'
    + 'background:#fff;color:#283445;border-radius:18px;box-shadow:0 18px 50px rgba(20,30,60,.28);display:none;flex-direction:column;overflow:hidden;font-family:-apple-system,"Segoe UI",Roboto,"Barlow",sans-serif}'
    + '#ia-box.on{display:flex}'
    + '@media(max-width:560px){#ia-box{right:10px;left:10px;width:auto;top:calc(env(safe-area-inset-top,0px) + 10px);bottom:calc(var(--tabbar-h,0px) + 84px + env(safe-area-inset-bottom,0px));height:auto}}'
    + '.ia-esc #ia-box{background:#1C2331;color:#DDE3EC}'
    + '#ia-hd{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid rgba(127,140,160,.18)}'
    + '#ia-hd b{font-size:15px;flex:1}#ia-hd small{display:block;font-size:11px;font-weight:500;opacity:.6}'
    + '#ia-hd button{background:none;border:none;font-size:18px;cursor:pointer;color:inherit;opacity:.75;padding:4px}'
    + '#ia-msgs{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:8px}'
    + '.ia-m{max-width:86%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}'
    + '.ia-m.u{align-self:flex-end;background:#3D63B8;color:#fff;border-bottom-right-radius:4px}'
    + '.ia-m.a{align-self:flex-start;background:#F1F4F9;border-bottom-left-radius:4px}.ia-esc .ia-m.a{background:#26304A}'
    + '.ia-m.e{align-self:flex-start;background:rgba(210,91,91,.1);color:#B43F3F}'
    + '.ia-m .ia-abrir{display:inline-block;margin-top:6px;background:#3D63B8;color:#fff;border:none;border-radius:8px;padding:6px 10px;font-weight:700;font-size:13px;cursor:pointer}'
    + '.ia-sug{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 8px}'
    + '.ia-sug button{border:1px solid rgba(61,99,184,.35);background:rgba(61,99,184,.06);color:#3D63B8;border-radius:16px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer}'
    + '.ia-esc .ia-sug button{color:#9DB4EA}'
    + '#ia-pe{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(127,140,160,.18);align-items:flex-end}'
    + '#ia-txt{flex:1;resize:none;border:1.5px solid rgba(127,140,160,.35);border-radius:12px;padding:9px 11px;font-size:14px;font-family:inherit;max-height:110px;background:transparent;color:inherit;outline:none}'
    + '#ia-pe button{width:42px;height:42px;border-radius:50%;border:none;cursor:pointer;font-size:18px;flex-shrink:0}'
    + '#ia-mic{background:#EEF2F9;color:#3D63B8}#ia-mic.on{background:#D25B5B;color:#fff;animation:iaPulse 1.2s infinite}'
    + '#ia-env{background:#3D63B8;color:#fff}#ia-env:disabled{opacity:.5}'
    + '@keyframes iaPulse{50%{box-shadow:0 0 0 8px rgba(210,91,91,.2)}}'
    + '.ia-pens{align-self:flex-start;font-size:13px;opacity:.6;padding:4px 2px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function montar() {
    var fab = document.createElement('button'); fab.id = 'ia-fab'; fab.title = 'TWM IA'; fab.innerHTML = logoIA(56, true);
    var box = document.createElement('div'); box.id = 'ia-box';
    box.innerHTML = '<div id="ia-hd"><span style="display:flex;flex:none">' + logoIA(36, true) + '</span><b>TWM IA<small>Pergunte sobre frota, OS, pendências, checklists…</small></b>'
      + '<button id="ia-som" title="Ler as respostas em voz alta"></button><button id="ia-limpar" title="Nova conversa">🗑</button><button id="ia-fechar" title="Fechar">✕</button></div>'
      + '<div id="ia-msgs"></div><div class="ia-sug" id="ia-sug"></div>'
      + '<div id="ia-pe"><textarea id="ia-txt" rows="1" placeholder="Escreva ou fale…"></textarea>'
      + (temMic ? '<button id="ia-mic" title="Falar">🎙️</button>' : '') + '<button id="ia-env" title="Enviar">➤</button></div>';
    document.body.appendChild(box); document.body.appendChild(fab);
    fab.onclick = function () { box.classList.toggle('on'); if (box.classList.contains('on')) { tema(); desenhar(); setTimeout(function () { var t = document.getElementById('ia-txt'); if (t && !('ontouchstart' in window)) t.focus(); }, 50); } };
    document.getElementById('ia-fechar').onclick = function () { box.classList.remove('on'); pararFala(); };
    document.getElementById('ia-limpar').onclick = function () { conversa = []; salvar(); pararFala(); desenhar(); };
    document.getElementById('ia-som').onclick = function () { falar = !falar; try { localStorage.setItem('twm_ia_falar', JSON.stringify(falar)); } catch (e) {} if (!falar) pararFala(); botaoSom(); };
    document.getElementById('ia-env').onclick = function () { porVoz = false; enviar(); };
    var txt = document.getElementById('ia-txt');
    txt.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); porVoz = false; enviar(); } });
    txt.addEventListener('input', function () { txt.style.height = 'auto'; txt.style.height = Math.min(txt.scrollHeight, 110) + 'px'; });
    if (temMic) document.getElementById('ia-mic').onclick = alternarMic;
    botaoSom();
  }
  function tema() {
    var t = 'auto'; try { t = localStorage.getItem('twm_tema') || 'auto'; } catch (e) {}
    var h = new Date().getHours(), esc = t === 'escuro' || (t === 'auto' && (h < 6 || h >= 18));
    document.documentElement.classList.toggle('ia-esc', esc);
  }
  function botaoSom() { var b = document.getElementById('ia-som'); if (b) b.textContent = falar ? '🔊' : '🔇'; }
  function salvar() { try { sessionStorage.setItem(CHAVE_CONVERSA, JSON.stringify(conversa.slice(-30))); } catch (e) {} }
  function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  var SUGESTOES = ['Como está a frota hoje?', 'Quais OS estão atrasadas?', 'Tem pendência no VP-183?', 'Quem não fez checklist?', 'Documentos vencendo', 'Abrir a Manutenção'];
  function desenhar() {
    var m = document.getElementById('ia-msgs'); if (!m) return;
    var u = usuario(), h = '';
    if (!conversa.length) h += '<div class="ia-m a">Olá' + (u.nome ? ', ' + esc(String(u.nome).split(' ')[0]) : '') + '! Pode perguntar sobre a frota, as OS, pendências, checklists, documentos, carros de apoio e compras. Também abro módulos: é só pedir.</div>';
    conversa.forEach(function (c, i) {
      h += '<div class="ia-m ' + (c.role === 'user' ? 'u' : (c.erro ? 'e' : 'a')) + '">' + esc(c.texto)
        + (c.abrir ? '<br><button class="ia-abrir" data-href="' + esc(c.abrir) + '">Abrir ' + esc(c.abrir_nome || 'módulo') + ' ›</button>' : '') + '</div>';
    });
    if (ocupado) h += '<div class="ia-pens">⏳ Consultando os dados…</div>';
    m.innerHTML = h; m.scrollTop = m.scrollHeight;
    Array.prototype.forEach.call(m.querySelectorAll('.ia-abrir'), function (b) { b.onclick = function () { ir(b.getAttribute('data-href')); }; });
    var s = document.getElementById('ia-sug');
    s.innerHTML = conversa.length ? '' : SUGESTOES.map(function (x) { return '<button>' + esc(x) + '</button>'; }).join('');
    Array.prototype.forEach.call(s.querySelectorAll('button'), function (b) { b.onclick = function () { document.getElementById('ia-txt').value = b.textContent; porVoz = false; enviar(); }; });
    var env = document.getElementById('ia-env'); if (env) env.disabled = ocupado;
  }
  function ir(href) {
    var u = usuario(); if (u && u.email) { try { localStorage.setItem('twm_session', JSON.stringify({motorista: u})); } catch (e) {} }
    location.href = href;
  }

  async function enviar() {
    var t = document.getElementById('ia-txt'), q = t.value.trim();
    if (!q || ocupado) return;
    t.value = ''; t.style.height = 'auto';
    var hist = conversa.filter(function (c) { return !c.erro; }).slice(-12).map(function (c) { return {role: c.role, texto: c.texto}; });
    conversa.push({role: 'user', texto: q}); ocupado = true; salvar(); desenhar(); pararFala();
    var u = usuario(), r;
    try {
      var res = await fetch(IA_URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify({action: 'ia_perguntar', email: u.email || '', token: u.sessionToken || '', pergunta: q, historico: JSON.stringify(hist)})});
      r = await res.json();
    } catch (e) { r = {ok: false, msg: 'Sem conexão com o servidor. Verifique a internet e tente de novo.'}; }
    ocupado = false;
    if (!r || !r.ok) {
      conversa.push({role: 'assistant', texto: (r && r.msg) || 'Não consegui responder agora.', erro: true});
    } else {
      var ab = (r.acoes || []).filter(function (a) { return a.abrir; })[0];
      conversa.push({role: 'assistant', texto: r.resposta, abrir: ab ? ab.abrir : '', abrir_nome: ab ? ab.nome : ''});
      if (falar && porVoz) ler_em_voz(r.resposta, ab ? function () { ir(ab.abrir); } : null);   // perguntou falando: responde falando
      else if (ab) setTimeout(function () { ir(ab.abrir); }, 1200);
    }
    salvar(); desenhar();
  }

  // ── voz ──
  function diagApp() {   // o que o app instalado oferece (ajuda a saber se é o APK antigo ou o novo)
    try {
      var C = window.Capacitor || {}, h = C.PluginHeaders || [];
      var nomes = h.length ? h.map(function (x) { return x.name; }) : Object.keys(C.Plugins || {});
      return 'recursos do app: ' + (nomes.join(', ') || 'nenhum');
    } catch (e) { return 'sem informação'; }
  }
  function avisoVoz(t) { conversa.push({role: 'assistant', texto: t, erro: true}); desenhar(); }
  function alternarMic() {
    if (noApp()) { var SR = nativo('SpeechRecognition'); if (SR) return micNativo(SR); return avisoVoz('Nesta versão do app o microfone do assistente ainda não funciona. Use o microfone do teclado do celular, ou instale a versão nova do app TWM DataLink. (Diagnóstico: ' + diagApp() + ')'); }
    if (ouvindo) { try { rec.stop(); } catch (e) {} return; }
    pararFala();
    rec = new Reconhecer(); rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = false;
    var mic = document.getElementById('ia-mic'), txt = document.getElementById('ia-txt'), final = '';
    rec.onstart = function () { ouvindo = true; mic.classList.add('on'); txt.placeholder = 'Ouvindo… fale a sua pergunta'; };
    rec.onresult = function (ev) {
      var parcial = ''; final = '';
      for (var i = 0; i < ev.results.length; i++) { if (ev.results[i].isFinal) final += ev.results[i][0].transcript; else parcial += ev.results[i][0].transcript; }
      txt.value = (final || parcial).trim();
    };
    rec.onerror = function (ev) {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') conversa.push({role: 'assistant', texto: 'O microfone está bloqueado neste aparelho. Libere o microfone nas permissões do navegador, ou use o microfone do teclado.', erro: true});
      desenhar();
    };
    rec.onend = function () {
      ouvindo = false; mic.classList.remove('on'); txt.placeholder = 'Escreva ou fale…';
      if (txt.value.trim()) { porVoz = true; enviar(); }
    };
    try { rec.start(); } catch (e) { ouvindo = false; }
  }
  function micNativo(SR) {
    var mic = document.getElementById('ia-mic'), txt = document.getElementById('ia-txt');
    if (ouvindo) { try { SR.stop(); } catch (e) {} return; }
    pararFala();
    var fim = function () { ouvindo = false; mic.classList.remove('on'); txt.placeholder = 'Escreva ou fale…'; };
    Promise.resolve().then(function () { return SR.checkPermissions(); })
      .then(function (p) { return (p && p.speechRecognition === 'granted') ? p : SR.requestPermissions(); })
      .then(function (p) {
        if (!p || p.speechRecognition !== 'granted') { avisoVoz('O microfone não foi liberado. Para liberar: Configurações do celular → Apps → TWM DataLink → Permissões → Microfone → Permitir.'); return null; }
        return SR.available().then(function (a) {
          if (a && a.available === false) { avisoVoz('O reconhecimento de voz do Google não está disponível neste celular. Use o microfone do teclado.'); return null; }
          ouvindo = true; mic.classList.add('on'); txt.placeholder = 'Ouvindo… fale a sua pergunta';
          return SR.start({language: 'pt-BR', maxResults: 1, partialResults: false, popup: false});
        });
      })
      .then(function (r) {
        fim();
        var t = (r && r.matches && r.matches[0]) ? String(r.matches[0]).trim() : '';
        if (t) { txt.value = t; porVoz = true; enviar(); }
      })
      .catch(function () { fim(); });   // não ouviu nada ou parou: só volta ao normal
  }
  function limparParaFala(t) { return String(t || '').replace(/[•*#_`>]/g, ' ').replace(/\bVPL?-?(\d+)/g, 'V P $1').replace(/\bRBL?-?(\d+)/g, 'R B $1').replace(/\bOS\b/g, 'O S').replace(/\s+/g, ' ').trim(); }
  function ler_em_voz(texto, depois) {
    var TTS = nativo('TextToSpeech');
    if (TTS) {
      TTS.speak({text: limparParaFala(texto), lang: 'pt-BR', rate: 1.0}).then(function () { if (depois) setTimeout(depois, 300); }, function () { if (depois) setTimeout(depois, 300); });
      return;
    }
    if (!('speechSynthesis' in window)) { if (depois) setTimeout(depois, 1200); return; }
    try {
      var f = new SpeechSynthesisUtterance(limparParaFala(texto)); f.lang = 'pt-BR'; f.rate = 1.05;
      var vozes = speechSynthesis.getVoices().filter(function (v) { return /pt(-|_)BR/i.test(v.lang); }); if (vozes.length) f.voice = vozes[0];
      if (depois) f.onend = function () { setTimeout(depois, 300); };
      speechSynthesis.cancel(); speechSynthesis.speak(f);
    } catch (e) { if (depois) setTimeout(depois, 1200); }
  }
  function pararFala() {
    try { var TTS = nativo('TextToSpeech'); if (TTS) TTS.stop(); } catch (e) {}
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
  }

  // Quem pode ver o botão: master/permissão já gravada no login; senão, pergunta ao servidor
  // (o acesso liberado no módulo Assistente IA vale sem precisar sair e entrar). Resposta guardada:
  // liberado por 12 h, sem acesso por 6 h.
  function iniciar() {
    if (perm.admin_master || perm.assistente_ia || perm.ASSISTENTE_IA) return montar();
    var u = usuario(); if (!u.email || !u.sessionToken) return;
    var c = ler('twm_ia_acesso', null);
    if (c && c.email === u.email && Date.now() - c.ts < (c.ok ? 12 : 6) * 3600000) { if (c.ok) montar(); return; }
    fetch(IA_URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'},
      body: JSON.stringify({action: 'ia_status', email: u.email, token: u.sessionToken})})
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var ok = !!(j && j.ok);
        if (j && !j.ok && j.codigo !== 'SEM_PERMISSAO') return;          // sessão/erro: tenta de novo depois
        try { localStorage.setItem('twm_ia_acesso', JSON.stringify({email: u.email, ok: ok, ts: Date.now()})); } catch (e) {}
        if (ok) montar();
      }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
