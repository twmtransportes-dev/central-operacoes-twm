/* TWM DataLink — "estou online" + BLOQUEIO NA HORA.
   Manda um sinal ao Script login a cada ~1 min, só com o app aberto na tela e com internet.
   • Se o servidor responder BLOQUEADO ou SESSAO_INVALIDA (bloqueado, derrubado, senha trocada,
     e-mail mudado no módulo Segurança), o app sai da conta NA HORA, em qualquer tela.
   • Se vierem permissões novas (mudadas no módulo Segurança), o app guarda; se alguma foi retirada,
     volta para a tela inicial (sem atropelar formulário sendo preenchido).
   • Erro de internet ou do servidor NUNCA tira ninguém do app: só sai com resposta clara do servidor.
   Funciona com o script antigo (lá o bloqueio chega em até 30 min) e com o novo (até ~1 min).
   Carregado pelo twm-visual.js. */
(function () {
  try {
    if (window.TWM_ONLINE) return;
    window.TWM_ONLINE = true;
    var URL = 'https://script.google.com/macros/s/AKfycbwAskGgXeNOKDB5sdt8VWdbpwPY6rYU1XVzPNzKgDvw9OF9XW92FJ_-wZMaYh5d6LzE/exec';
    var INTERVALO = 60 * 1000, MIN_ENTRE = 30 * 1000;
    var pagina = (location.pathname.split('/').pop() || 'index.html').slice(0, 40);
    var ehInicio = /^(index\.html)?$/.test(pagina);
    function usuario() { try { return JSON.parse(localStorage.getItem('twm_user_cache') || 'null') || {}; } catch (e) { return {}; } }
    function ultimo() { try { return JSON.parse(localStorage.getItem('twm_online_ultimo') || '{}') || {}; } catch (e) { return {}; } }

    // ── sair da conta (bloqueado / sessão encerrada) ──
    var saindo = false;
    function sairDaConta(msg) {
      if (saindo) return; saindo = true;
      try {
        ['twm_user_cache', 'twm_permissoes', 'twm_session', 'twm_menu', 'twm_menu2', 'twm_online_ultimo'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
        localStorage.setItem('twm_logout_msg', msg || 'Sua sessão foi encerrada. Entre de novo.');
      } catch (e) {}
      try {
        var cx = document.createElement('div');
        cx.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(10,10,15,.92);color:#fff;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font:600 17px/1.45 system-ui,sans-serif';
        cx.textContent = '🔒 ' + (msg || 'Sua sessão foi encerrada.');
        document.body.appendChild(cx);
      } catch (e) {}
      setTimeout(function () { try { location.replace('index.html'); } catch (e) { location.href = 'index.html'; } }, 1800);
    }

    // ── permissões novas (mesmos apelidos que a tela de login usa) ──
    function ajustar(perm) {
      perm = perm || {};
      if (perm['CHECK_FROTA'] || perm['check_frota'] || perm['CHECK FROTA']) perm['checklist_frota'] = true;
      if (perm['CHECK LIST FROTA'] || perm['check_list_frota']) perm['checklist_frota'] = true;
      if (perm['SOLICITAÇÃO DE COMPRA'] || perm['SOLICITACAO DE COMPRA'] || perm['COMPRAS']) perm['solicitacao_compra'] = true;
      if (perm['COMPRAS MASTER'] || perm['COMPRAS_MASTER']) perm['compras_master'] = true;
      return perm;
    }
    var esperandoVoltar = false;
    function novasPermissoes(srv) {
      try {
        if (!srv || typeof srv !== 'object' || !Object.keys(srv).length) return;
        var nova = ajustar(JSON.parse(JSON.stringify(srv)));
        var atual = {}; try { atual = JSON.parse(localStorage.getItem('twm_permissoes') || '{}') || {}; } catch (e) {}
        var mudou = false, tirou = false;
        Object.keys(nova).forEach(function (k) { var a = !!atual[k], b = !!nova[k]; if (a !== b) { mudou = true; if (a && !b) tirou = true; } });
        if (!mudou) return;
        var junta = {}; Object.keys(atual).forEach(function (k) { junta[k] = atual[k]; }); Object.keys(nova).forEach(function (k) { junta[k] = nova[k]; });
        localStorage.setItem('twm_permissoes', JSON.stringify(junta));
        var u = usuario(); if (u && u.email) { u.permissoes = junta; localStorage.setItem('twm_user_cache', JSON.stringify(u)); localStorage.setItem('twm_session', JSON.stringify({motorista: u})); }
        try { if (window.twmMenuAtualizar) window.twmMenuAtualizar(); } catch (e) {}
        if (ehInicio) { try { if (typeof window.renderMods === 'function') window.renderMods(); } catch (e) {} return; }
        if (tirou) { esperandoVoltar = true; voltarAoInicio(); }
      } catch (e) {}
    }
    function sujo() {
      try {
        var a = document.activeElement;
        if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'button' && a.type !== 'submit') return true;
        var cs = document.querySelectorAll('input,textarea');
        for (var i = 0; i < cs.length; i++) {
          var e = cs[i]; if (!e.offsetParent || e.type === 'hidden' || e.type === 'button' || e.type === 'search' || e.readOnly) continue;
          if (e.id && /busca|search|srch|filtro/i.test(e.id)) continue;
          if ((e.type === 'checkbox' || e.type === 'radio') ? e.checked !== e.defaultChecked : (e.value !== e.defaultValue && String(e.value).trim() !== '')) return true;
        }
      } catch (x) {}
      return false;
    }
    function voltarAoInicio() {
      if (!esperandoVoltar) return;
      if (sujo()) { setTimeout(voltarAoInicio, 30000); return; }   // não perde o que a pessoa está digitando
      try { localStorage.setItem('twm_logout_msg', 'Suas permissões foram alteradas pelo administrador.'); } catch (e) {}
      location.replace('index.html');
    }

    function ping(forcar) {
      try {
        if (document.hidden || !navigator.onLine || saindo) return;
        var u = usuario(); if (!u.email || !u.sessionToken) return;
        var agora = Date.now(), ul = ultimo();
        if (!forcar && ul.t && ((ul.p === pagina && agora - ul.t < INTERVALO - 5000) || agora - ul.t < MIN_ENTRE)) return;
        try { localStorage.setItem('twm_online_ultimo', JSON.stringify({t: agora, p: pagina})); } catch (e) {}
        fetch(URL + '?action=ping&email=' + encodeURIComponent(u.email) + '&token=' + encodeURIComponent(u.sessionToken) +
              '&pagina=' + encodeURIComponent(pagina) + '&_=' + agora, {cache: 'no-store'})
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j || typeof j !== 'object') return;
            var agoraU = usuario();
            if (agoraU.sessionToken !== u.sessionToken) return;          // entrou de novo enquanto esperava: ignora
            if (j.ok === false && j.codigo === 'BLOQUEADO') return sairDaConta(j.msg || 'Seu acesso foi bloqueado pelo administrador.');
            if (j.ok === false && j.codigo === 'SESSAO_INVALIDA') return sairDaConta(j.msg || 'Sua sessão foi encerrada. Entre de novo.');
            if (j.ok && j.permissoes) novasPermissoes(j.permissoes);
          })
          .catch(function () {});
      } catch (e) {}
    }
    setTimeout(function () { ping(false); }, 4000);           // depois que a tela carregou
    setInterval(function () { ping(false); }, INTERVALO);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ping(false); });
    window.addEventListener('online', function () { ping(true); });
  } catch (e) {}
})();
