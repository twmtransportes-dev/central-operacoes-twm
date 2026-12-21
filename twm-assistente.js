/* TWM DataLink — ASSISTENTE IA (tela)   v2.0
   Botão flutuante TWM IA com conversa por texto e por voz. Aparece só para o
   administrador master e para quem tem acesso liberado no módulo Assistente IA.
   DOIS AGENTES (troca no botão do topo da conversa; a escolha fica no aparelho):
     ⚡ Local  — mini agente do próprio DataLink (twm-agente-local.js): grátis, sem chave,
                responde com os dados dos módulos, mostra gráficos e ABRE O.S. quando pedem.
     ✨ Claude — IA da Anthropic pelo script do Painel Executivo (precisa da chave/licença).
   Voz: escolhe a voz mais natural do aparelho (ex.: "Francisca Online (Natural)" no Edge,
   "Google português do Brasil" no Chrome) e fala frase por frase. Ajustes no ⚙ da conversa. */
(function () {
  var IA_URL = String(window.TWM_PAINEL_URL || '');

  if (window.self !== window.top) return;
  function ler(k, padrao) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? padrao : v; } catch (e) { return padrao; } }
  if (IA_URL.indexOf('script.google.com') < 0) return;
  function usuario() { return ler('twm_user_cache', {}) || {}; }
  var perm = ler('twm_permissoes', {}) || {};

  // mini agente local (arquivo próprio)
  var agenteProm = null;
  function carregarAgente() {
    if (window.TWMAgenteLocal) return Promise.resolve(window.TWMAgenteLocal);
    if (agenteProm) return agenteProm;
    agenteProm = new Promise(function (ok) {
      var sc = document.createElement('script'); sc.src = 'twm-agente-local.js';
      sc.onload = function () { ok(window.TWMAgenteLocal || null); }; sc.onerror = function () { agenteProm = null; ok(null); };
      (document.head || document.documentElement).appendChild(sc);
    });
    return agenteProm;
  }
  var modo = ler('twm_ia_modo', 'local');            // 'local' | 'claude'
  var claudeOk = null;                               // null = ainda não sei se a chave está configurada
  var falarSempre = ler('twm_ia_falar_sempre', false), vozNome = ler('twm_ia_voz', ''), vozVel = ler('twm_ia_vel', 1);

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
    + '.ia-pens{align-self:flex-start;font-size:13px;opacity:.6;padding:4px 2px}'
    + '#ia-modo{font-size:11px!important;font-weight:800;border:1.5px solid rgba(61,99,184,.45)!important;border-radius:14px;padding:4px 9px!important;opacity:1!important;color:#3D63B8!important;white-space:nowrap}'
    + '.ia-esc #ia-modo{color:#9DB4EA!important}#ia-modo.cl{border-color:rgba(210,91,91,.5)!important;color:#C24E4E!important}'
    + '.ia-m.a.larga{max-width:96%;width:96%}'
    + '.ia-m .ag-graf,.ia-m .ag-lista{margin-top:8px;white-space:normal}.ia-m .ag-gt{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.4px;opacity:.65;margin-bottom:4px}'
    + '.ia-m .ag-b{display:flex;align-items:center;gap:6px;font-size:12px;margin:3px 0}.ia-m .ag-bn{width:42%;flex-shrink:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.ia-m .ag-bt{flex:1;height:10px;background:rgba(127,140,160,.18);border-radius:5px;overflow:hidden}.ia-m .ag-bt i{display:block;height:100%;border-radius:5px}.ia-m .ag-b b{width:26px;text-align:right}'
    + '.ia-m .ag-kpis{display:flex;gap:6px;margin-top:8px;white-space:normal}.ia-m .ag-k{flex:1;background:rgba(127,140,160,.1);border-top:3px solid #3D63B8;border-radius:8px;padding:6px 7px;text-align:center}'
    + '.ia-m .ag-k b{display:block;font-size:19px;line-height:1.1}.ia-m .ag-k small{display:block;font-size:10px;opacity:.7}'
    + '.ia-m .ag-li{padding:5px 0;border-bottom:1px solid rgba(127,140,160,.15);font-size:12.5px;line-height:1.35}.ia-m .ag-li b{display:block;font-weight:700}.ia-m .ag-li small{display:block;opacity:.7;font-size:11.5px}'
    + '.ia-m .ag-mais{font-size:11.5px;opacity:.6;padding-top:4px}'
    + '.ia-m .ia-desf{display:inline-block;margin:6px 0 0 6px;background:transparent;color:#C24E4E;border:1.5px solid rgba(210,91,91,.5);border-radius:8px;padding:5px 10px;font-weight:700;font-size:13px;cursor:pointer}'
    + '#ia-cfg{display:none;padding:10px 14px;border-bottom:1px solid rgba(127,140,160,.18);font-size:13px}#ia-cfg.on{display:block}'
    + '#ia-cfg label{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}#ia-cfg select{flex:1;max-width:66%;padding:6px;border-radius:8px;border:1px solid rgba(127,140,160,.4);background:transparent;color:inherit;font-size:12.5px}'
    + '#ia-cfg input[type=range]{flex:1;max-width:66%}#ia-cfg button{border:1px solid rgba(61,99,184,.4);background:rgba(61,99,184,.08);color:#3D63B8;border-radius:8px;padding:6px 10px;font-weight:700;cursor:pointer}'
    + '#ia-cfg small{display:block;opacity:.65;font-size:11.5px;line-height:1.35;margin-top:4px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function montar() {
    var fab = document.createElement('button'); fab.id = 'ia-fab'; fab.title = 'TWM IA'; fab.innerHTML = logoIA(56, true);
    var box = document.createElement('div'); box.id = 'ia-box';
    box.innerHTML = '<div id="ia-hd"><span style="display:flex;flex:none">' + logoIA(36, true) + '</span><b>TWM IA<small id="ia-sub">Pergunte sobre frota, OS, pendências, checklists…</small></b>'
      + '<button id="ia-modo" title="Trocar o agente: Local (grátis) ou Claude (licença)"></button>'
      + '<button id="ia-som" title="Voz"></button><button id="ia-aj" title="Ajustes da voz">⚙</button><button id="ia-limpar" title="Nova conversa">🗑</button><button id="ia-fechar" title="Fechar">✕</button></div>'
      + '<div id="ia-cfg"></div>'
      + '<div id="ia-msgs"></div><div class="ia-sug" id="ia-sug"></div>'
      + '<div id="ia-pe"><textarea id="ia-txt" rows="1" placeholder="Escreva ou fale…"></textarea>'
      + (temMic ? '<button id="ia-mic" title="Falar">🎙️</button>' : '') + '<button id="ia-env" title="Enviar">➤</button></div>';
    document.body.appendChild(box); document.body.appendChild(fab);
    fab.onclick = function () { box.classList.toggle('on'); if (box.classList.contains('on')) { modo = ler('twm_ia_modo', modo); botaoModo(); tema(); desenhar(); setTimeout(function () { var t = document.getElementById('ia-txt'); if (t && !('ontouchstart' in window)) t.focus(); }, 50); } };
    document.getElementById('ia-fechar').onclick = function () { box.classList.remove('on'); pararFala(); };
    document.getElementById('ia-limpar').onclick = function () { conversa = []; salvar(); pararFala(); desenhar(); };
    document.getElementById('ia-som').onclick = function () { falar = !falar; try { localStorage.setItem('twm_ia_falar', JSON.stringify(falar)); } catch (e) {} if (!falar) pararFala(); botaoSom(); };
    document.getElementById('ia-modo').onclick = trocarModo;
    document.getElementById('ia-aj').onclick = function () { var c = document.getElementById('ia-cfg'); c.classList.toggle('on'); if (c.classList.contains('on')) desenharAjustes(); };
    document.getElementById('ia-env').onclick = function () { porVoz = false; enviar(); };
    var txt = document.getElementById('ia-txt');
    txt.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); porVoz = false; enviar(); } });
    txt.addEventListener('input', function () { txt.style.height = 'auto'; txt.style.height = Math.min(txt.scrollHeight, 110) + 'px'; });
    if (temMic) document.getElementById('ia-mic').onclick = alternarMic;
    botaoSom(); botaoModo();
    carregarAgente();
  }
  function botaoModo() {
    var b = document.getElementById('ia-modo'); if (!b) return;
    b.textContent = modo === 'claude' ? '✨ Claude' : '⚡ Local'; b.className = modo === 'claude' ? 'cl' : '';
    var sub = document.getElementById('ia-sub');
    if (sub) sub.textContent = modo === 'claude' ? 'Agente Claude (IA com licença)' : 'Mini agente do DataLink · também abre O.S.';
  }
  function statusClaude() {
    if (claudeOk !== null) return Promise.resolve(claudeOk);
    var u = usuario();
    return fetch(IA_URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({action: 'ia_status', email: u.email || '', token: u.sessionToken || ''})})
      .then(function (r) { return r.json(); }).then(function (j) { claudeOk = !!(j && j.ok && j.configurado && j.ativo); return claudeOk; })
      .catch(function () { return false; });
  }
  function trocarModo() {
    if (modo === 'claude') { modo = 'local'; guardarModo(); return; }
    statusClaude().then(function (ok) {
      if (!ok) { conversa.push({role: 'assistant', texto: 'O agente Claude ainda não está ativado (falta colocar a chave da licença no módulo Assistente IA). Continuo com o mini agente local, que responde com os dados do DataLink.', erro: true}); salvar(); desenhar(); return; }
      modo = 'claude'; guardarModo();
    });
  }
  function guardarModo() { try { localStorage.setItem('twm_ia_modo', JSON.stringify(modo)); } catch (e) {} botaoModo(); desenhar(); }
  function tema() {
    var t = 'auto'; try { t = localStorage.getItem('twm_tema') || 'auto'; } catch (e) {}
    var h = new Date().getHours(), esc = t === 'escuro' || (t === 'auto' && (h < 6 || h >= 18));
    document.documentElement.classList.toggle('ia-esc', esc);
  }
  function botaoSom() { var b = document.getElementById('ia-som'); if (b) b.textContent = falar ? '🔊' : '🔇'; }
  function salvar() { try { sessionStorage.setItem(CHAVE_CONVERSA, JSON.stringify(conversa.slice(-30))); } catch (e) {} }
  function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  var SUGESTOES = ['Como está a frota hoje?', 'Quais OS estão atrasadas?', 'Tem pendência no VP-183?', 'Quem não fez checklist?', 'Documentos vencendo', 'Abrir a Manutenção'];
  var SUGESTOES_LOCAL = ['Resumo do dia', 'Tem caminhão programado com problema de segurança?', 'O consumo de diesel melhorou?', 'Qual caminhão dá mais manutenção?', 'O que está atrasado?', 'Sugestões de perguntas'];
  function desenhar() {
    var m = document.getElementById('ia-msgs'); if (!m) return;
    var u = usuario(), h = '';
    if (!conversa.length) h += '<div class="ia-m a">Olá' + (u.nome ? ', ' + esc(String(u.nome).split(' ')[0]) : '') + '! '
      + (modo === 'claude' ? 'Pode perguntar sobre a frota, as OS, pendências, checklists, documentos, carros de apoio e compras. Também abro módulos: é só pedir.'
        : 'Sou o mini agente do DataLink. Peça o resumo do dia, pergunte sobre operação, segurança, diesel, manutenção, compras, pneus, lavagem e documentos, ou faça contas ("consumo médio por motorista", "quanto gastamos no mês"). Também abro O.S.: "abra uma O.S. no VP-183 com regulagem de freios".') + '</div>';
    conversa.forEach(function (c, i) {
      h += '<div class="ia-m ' + (c.role === 'user' ? 'u' : (c.erro ? 'e' : 'a')) + (c.html ? ' larga' : '') + '">' + esc(c.texto)
        + (c.html || '')
        + (c.abrir ? '<br><button class="ia-abrir" data-href="' + esc(c.abrir) + '">Abrir ' + esc(c.abrir_nome || 'módulo') + ' ›</button>' : '')
        + (c.desfazer && !c.desfeito ? '<button class="ia-desf" data-i="' + i + '">↩ Desfazer</button>' : '') + '</div>';
    });
    if (ocupado) h += '<div class="ia-pens">⏳ Consultando os dados…</div>';
    m.innerHTML = h; m.scrollTop = m.scrollHeight;
    Array.prototype.forEach.call(m.querySelectorAll('.ia-abrir'), function (b) { b.onclick = function () { ir(b.getAttribute('data-href')); }; });
    Array.prototype.forEach.call(m.querySelectorAll('.ia-desf'), function (b) { b.onclick = function () { desfazer(+b.getAttribute('data-i')); }; });
    var s = document.getElementById('ia-sug');
    s.innerHTML = conversa.length ? '' : (modo === 'claude' ? SUGESTOES : SUGESTOES_LOCAL).map(function (x) { return '<button>' + esc(x) + '</button>'; }).join('');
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
    if (modo !== 'claude') return enviarLocal(q);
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
      if (falar && (porVoz || falarSempre)) ler_em_voz(r.resposta, ab ? function () { ir(ab.abrir); } : null);   // perguntou falando: responde falando
      else if (ab) setTimeout(function () { ir(ab.abrir); }, 1200);
    }
    salvar(); desenhar();
  }

  // ── mini agente local ──
  function enviarLocal(q) {
    carregarAgente().then(function (A) {
      if (!A) return {texto: 'Não consegui carregar o mini agente. Verifique a internet e tente de novo.', erro: true};
      return A.responder(q);
    }).then(function (r) {
      ocupado = false;
      r = r || {texto: 'Não consegui responder agora.', erro: true};
      conversa.push({role: 'assistant', texto: r.texto, html: r.html || '', erro: !!r.erro,
        abrir: r.abrir && !r.irJa ? r.abrir.href : '', abrir_nome: r.abrir ? r.abrir.nome : '', desfazer: r.desfazer || ''});
      salvar(); desenhar();
      var depois = r.irJa && r.abrir ? function () { ir(r.abrir.href); } : null;
      if (falar && (porVoz || falarSempre)) ler_em_voz(r.fala || r.texto, depois);
      else if (depois) setTimeout(depois, 900);
    }, function () {
      ocupado = false; conversa.push({role: 'assistant', texto: 'Tive um problema para responder. Tente de novo.', erro: true}); salvar(); desenhar();
    });
  }
  function desfazer(i) {
    var c = conversa[i]; if (!c || !c.desfazer || c.desfeito) return;
    if (!confirm('Desfazer? A O.S. ' + c.desfazer + ' será apagada da Manutenção.')) return;
    c.desfeito = true; ocupado = true; salvar(); desenhar();
    carregarAgente().then(function (A) { return A ? A.desfazer(c.desfazer) : {texto: 'Não consegui desfazer agora.', erro: true}; }).then(function (r) {
      ocupado = false; conversa.push({role: 'assistant', texto: r.texto, erro: !!r.erro}); if (r.erro) c.desfeito = false; salvar(); desenhar();
    });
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
  function limparParaFala(t) { return String(t || '').replace(/[\u2600-\u27BF\uFE0F]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, ' ').replace(/\bO\.S\.?/g, 'O S').replace(/\bOS-[A-Z0-9]+/g, '').replace(/[•*#_`>]/g, ' ').replace(/\bVPL?-?(\d+)/g, 'V P $1').replace(/\bRBL?-?(\d+)/g, 'R B $1').replace(/\bOS\b/g, 'O S').replace(/\s+/g, ' ').trim(); }
  function ler_em_voz(texto, depois) {
    var TTS = nativo('TextToSpeech');
    if (TTS) {
      TTS.speak({text: limparParaFala(texto), lang: 'pt-BR', rate: +vozVel || 1.0}).then(function () { if (depois) setTimeout(depois, 300); }, function () { if (depois) setTimeout(depois, 300); });
      return;
    }
    if (!('speechSynthesis' in window)) { if (depois) setTimeout(depois, 1200); return; }
    try {
      speechSynthesis.cancel();
      var voz = melhorVoz();
      // frase por frase: soa mais natural e não corta no meio (o Chrome para falas longas)
      var frases = limparParaFala(texto).match(/[^.!?;:]+[.!?;:]*/g) || [limparParaFala(texto)];
      frases = frases.map(function (x) { return x.trim(); }).filter(Boolean);
      frases.forEach(function (fr, i) {
        var f = new SpeechSynthesisUtterance(fr); f.lang = 'pt-BR'; f.rate = +vozVel || 1; f.pitch = 1;
        if (voz) f.voice = voz;
        if (i === frases.length - 1 && depois) f.onend = function () { setTimeout(depois, 300); };
        speechSynthesis.speak(f);
      });
    } catch (e) { if (depois) setTimeout(depois, 1200); }
  }
  // Vozes do aparelho em português, da mais natural para a mais robótica
  function pontoVoz(v) {
    var nm = String(v.name || ''), p = 0;
    if (/natural|neural/i.test(nm)) p += 100;
    if (/online/i.test(nm)) p += 40;
    if (/premium|aprimorad|enhanced|melhorad/i.test(nm)) p += 60;
    if (/google/i.test(nm)) p += 35;
    if (/francisca|thalita|antonio|luciana|felipe|camila|vit[oó]ria|helo[ií]sa|brenda|leila|valerio|donato/i.test(nm)) p += 15;
    if (/pt(-|_)BR/i.test(v.lang)) p += 20; else if (/^pt/i.test(v.lang)) p += 5;
    if (/microsoft (maria|daniel)\b/i.test(nm) && !/online/i.test(nm)) p -= 30;   // vozes antigas do Windows
    return p;
  }
  function vozesPt() {
    try { return speechSynthesis.getVoices().filter(function (v) { return /^pt/i.test(v.lang); }).sort(function (a, b) { return pontoVoz(b) - pontoVoz(a); }); } catch (e) { return []; }
  }
  function melhorVoz() {
    var l = vozesPt(); if (!l.length) return null;
    if (vozNome) { var e = l.filter(function (v) { return v.name === vozNome; })[0]; if (e) return e; }
    return l[0];
  }
  try { if ('speechSynthesis' in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = function () { var c = document.getElementById('ia-cfg'); if (c && c.classList.contains('on')) desenharAjustes(); }; } } catch (e) {}
  function desenharAjustes() {
    var c = document.getElementById('ia-cfg'); if (!c) return;
    var l = vozesPt(), atual = melhorVoz();
    var nativoTTS = !!nativo('TextToSpeech');
    c.innerHTML = (nativoTTS ? '<small>No app instalado a voz é a do Android (Google). Para mudar a voz: Configurações do celular → Acessibilidade → Saída de texto para fala.</small>'
      : '<label>Voz <select id="ia-voz">' + (l.length ? l.map(function (v) { return '<option value="' + esc(v.name) + '"' + (atual && v.name === atual.name ? ' selected' : '') + '>' + esc(v.name) + (pontoVoz(v) >= 100 ? ' ★' : '') + '</option>'; }).join('') : '<option>(nenhuma voz em português neste aparelho)</option>') + '</select></label>')
      + '<label>Velocidade <input type="range" id="ia-vel" min="0.8" max="1.3" step="0.05" value="' + (+vozVel || 1) + '"></label>'
      + '<label>Falar todas as respostas <input type="checkbox" id="ia-fsem"' + (falarSempre ? ' checked' : '') + '></label>'
      + '<button id="ia-testar">▶ Testar voz</button>'
      + '<small>★ = voz natural. A mais natural no computador é a "Francisca Online (Natural)" do navegador Microsoft Edge; no Chrome, a "Google português do Brasil". Sem ★, a voz é a do sistema e pode soar mais robótica.</small>';
    var sv = document.getElementById('ia-voz'); if (sv) sv.onchange = function () { vozNome = sv.value; try { localStorage.setItem('twm_ia_voz', JSON.stringify(vozNome)); } catch (e) {} };
    document.getElementById('ia-vel').onchange = function () { vozVel = +this.value; try { localStorage.setItem('twm_ia_vel', JSON.stringify(vozVel)); } catch (e) {} };
    document.getElementById('ia-fsem').onchange = function () { falarSempre = this.checked; try { localStorage.setItem('twm_ia_falar_sempre', JSON.stringify(falarSempre)); } catch (e) {} if (falarSempre && !falar) { falar = true; try { localStorage.setItem('twm_ia_falar', 'true'); } catch (e) {} botaoSom(); } };
    document.getElementById('ia-testar').onclick = function () { ler_em_voz('Olá! Hoje há seis equipamentos em manutenção. Dois estão atrasados, e um tem previsão de liberar hoje.'); };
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
