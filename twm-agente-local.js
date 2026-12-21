/* TWM DataLink — MINI AGENTE LOCAL (TWM IA sem licença)                       v1.0
   Responde perguntas sobre os dados do DataLink sem usar IA paga: entende a pergunta por
   palavras-chave e monta a resposta com os dados dos próprios módulos.

   LÊ (os mesmos caminhos que os módulos usam, com a sessão de quem está usando):
     • Manutenção ......... O.S. e serviços (script do Check List: getManutencoes)
     • Painel Executivo ... frota, disponibilidade, checklists, documentos, compras, carros de apoio
     • Preventivas ........ trocas de óleo / revisões (pv_dados)
     • Lavagem ............ Indicador de lavagem (listarLavagens)
   GRAVA uma coisa só, e só quando pedem: ABRIR O.S. na Manutenção (igual à tela "Nova O.S."),
     para quem tem permissão de Manutenção ou é master. A resposta traz o botão "Desfazer".
   Nunca lê a planilha de credenciais. Não precisa de chave de IA.

   Uso: TWMAgenteLocal.responder('como está a manutenção hoje?').then(function(r){ r.texto, r.html, r.fala, r.abrir, r.desfazer })
*/
(function (global) {
  'use strict';
  if (global.TWMAgenteLocal) return;

  var URL_CL = String(global.TWM_CHECKLIST_URL || 'https://script.google.com/macros/s/AKfycbwAGLjEDNVAJk9nGujpVd6hTl3QY9Ss9Wl0Sm14TqCHBhdAFEPglhcXSzoN7ktSQjoa/exec');
  var URL_PNL = String(global.TWM_PAINEL_URL || '');
  var URL_LAV = 'https://script.google.com/macros/s/AKfycbyFNu9uwXzH-lXroOuIwVKzHJVFwSraTnqUeNRkE8BGJhZLK7Z1aZbn83gI32e4kqCS7g/exec';
  var CORES = {az: '#3D63B8', vm: '#D25B5B', am: '#E0A340', vd: '#2E9E6B', cz: '#8A94A6'};

  // ─────────────────────────── utilidades ───────────────────────────
  function ler(k, p) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? p : v; } catch (e) { return p; } }
  function usuario() { return ler('twm_user_cache', {}) || {}; }
  function perms() { return ler('twm_permissoes', {}) || {}; }
  function sa(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function n(s) { return sa(s).toLowerCase(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function p2(x) { return ('0' + x).slice(-2); }
  function hojeBR() { var d = new Date(); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function hojeISO() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function uid() { return Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase(); }
  function plural(q, s, p) { return q + ' ' + (q === 1 ? s : (p || s + 's')); }
  function minus(s) { s = String(s || ''); return s.length <= 4 && s === s.toUpperCase() ? s : s.charAt(0).toLowerCase() + s.slice(1); }   // "IC" fica "IC"
  function listaTxt(a, max) { a = a.slice(0, max || 6); if (a.length < 2) return a.join(''); return a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]; }
  function cod() { return global.TWMCod || null; }
  function igualEq(a, b) { var C = cod(); return C ? C.igual(a, b) : String(a).toUpperCase() === String(b).toUpperCase(); }
  function real(c) { var C = cod(); return C ? C.real(c) : String(c).toUpperCase(); }
  // "vp 183" → "vp183" (fala separa letras e número)
  function juntarCodigos(t) { return String(t || '').replace(/\b(vpl|vp|va|rbl|rb|ra)\s*[-.]?\s*(\d{1,5})\b/gi, function (m, a, b) { return a.toUpperCase() + '-' + b; }); }
  function codigos(t) {
    var C = cod(); var l = C ? C.lista(juntarCodigos(t)) : [];
    return l.filter(function (c) { return /^(VPL|VP|VA|RBL|RB|RA)-\d+$/.test(c); });
  }
  function dataMs(o) {   // quando a O.S. foi aberta
    if (o.ts) return +o.ts;
    var m = String(o.data_aber || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : 0;
  }
  function diasDesde(ms) { return ms ? Math.floor((Date.now() - ms) / 86400000) : null; }
  function brParaMs(s) { var m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1]).getTime() : 0; }

  // ─────────────────────────── leitura dos dados (cache 3 min) ───────────────────────────
  var cache = {};
  function buscar(chave, fn) {
    var c = cache[chave];
    if (c && Date.now() - c.ts < 180000 && c.dados) return Promise.resolve(c.dados);
    if (c && c.prom) return c.prom;
    var prom = fn().then(function (d) { cache[chave] = {ts: Date.now(), dados: d}; return d; }, function () { cache[chave] = null; return null; });
    cache[chave] = {ts: 0, prom: prom};
    return prom;
  }
  function getJson(url) { return fetch(url).then(function (r) { return r.json(); }); }
  function comSessao(url, action, extra) {
    var u = usuario(), q = new URLSearchParams({action: action, email: u.email || '', token: u.sessionToken || '', _: Date.now()});
    Object.keys(extra || {}).forEach(function (k) { q.set(k, extra[k]); });
    return getJson(url + '?' + q.toString());
  }
  function normSt(st, sv) {
    var s = n(st).trim();
    if (!s) return 'aberta';
    if (/^pend/.test(s)) return sv ? 'pend' : 'pendente';
    if (/^concl|finaliz|fechad/.test(s)) return 'concl';
    if (/andament|andando/.test(s)) return 'andando';
    if (/ag.?peca|aguard/.test(s)) return 'agpeca';
    if (/extern/.test(s)) return 'externa';
    if (/cancel/.test(s)) return 'cancel';
    return 'aberta';
  }
  function carregarOS() {
    return buscar('os', function () {
      return getJson(URL_CL + '?action=getManutencoes&status=all&_=' + Date.now()).then(function (j) {
        if (!j || !j.ok) throw new Error('sem os');
        return (j.os || j.ordens || []).map(function (o) {
          o.status = normSt(o.status, false);
          (o.servicos || []).forEach(function (s) { s.status = normSt(s.status, true); });
          return o;
        });
      });
    });
  }
  function carregarPainel() { return URL_PNL.indexOf('script.google.com') < 0 ? Promise.resolve(null) : buscar('pnl', function () { return comSessao(URL_PNL, 'pnl_resumo').then(function (j) { if (!j || !j.ok) throw new Error('pnl'); return j; }); }); }
  function carregarPrev() { return buscar('pv', function () { return comSessao(URL_CL, 'pv_dados').then(function (j) { if (!j || !j.ok) throw new Error('pv'); return j; }); }); }
  function carregarLav() {
    return buscar('lav', function () {
      var d = new Date(Date.now() - 400 * 86400000);
      return getJson(URL_LAV + '?action=listarLavagens&desde=' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '&_=' + Date.now())
        .then(function (j) { if (!j || !j.ok || !Array.isArray(j.lista)) throw new Error('lav'); return j.lista.map(function (a) { return {tipo: a[0], frota: a[1], data: a[2], local: a[3], obs: a[4] || ''}; }); });
    });
  }

  // ─────────────────────────── visual das respostas ───────────────────────────
  function barras(titulo, itens, cor) {
    itens = (itens || []).filter(function (i) { return i.n > 0; });
    if (!itens.length) return '';
    var max = Math.max.apply(null, itens.map(function (i) { return i.n; }));
    return '<div class="ag-graf"><div class="ag-gt">' + esc(titulo) + '</div>' + itens.map(function (i) {
      return '<div class="ag-b"><span class="ag-bn">' + esc(i.nome) + '</span><span class="ag-bt"><i style="width:' + Math.max(4, Math.round(i.n * 100 / max)) + '%;background:' + (i.cor || cor || CORES.az) + '"></i></span><b>' + esc(i.v != null ? i.v : i.n) + '</b></div>';
    }).join('') + '</div>';
  }
  function cartoes(lista) {   // [{rot, val, cor}]
    return '<div class="ag-kpis">' + lista.map(function (k) { return '<div class="ag-k" style="border-top-color:' + (k.cor || CORES.az) + '"><b>' + esc(k.val) + '</b><small>' + esc(k.rot) + '</small></div>'; }).join('') + '</div>';
  }
  function itensLista(titulo, linhas, max) {
    if (!linhas.length) return '';
    max = max || 12;
    return '<div class="ag-lista"><div class="ag-gt">' + esc(titulo) + '</div>' + linhas.slice(0, max).map(function (l) {
      return '<div class="ag-li"><b>' + esc(l.t) + '</b>' + (l.s ? '<small>' + esc(l.s) + '</small>' : '') + '</div>';
    }).join('') + (linhas.length > max ? '<div class="ag-mais">… e mais ' + (linhas.length - max) + '</div>' : '') + '</div>';
  }

  // ─────────────────────────── manutenção: cálculos ───────────────────────────
  var NOME_ST = {aberta: 'aberta', andando: 'em andamento', agpeca: 'aguardando peça', externa: 'oficina externa', pend: 'pendente', concl: 'concluída'};
  function svUnid(d) { var m = String(d || '').match(/^\s*\[([^\]]+)\]/); return m ? m[1].trim() : ''; }
  function semUnid(d) { return String(d || '').replace(/^\s*\[[^\]]+\]\s*/, '').trim(); }
  function grupoDe(s) {
    var t = String(s.tipo || '').replace(/^\s*\[\d+\]\s*/, '').trim().toUpperCase();
    var d = n(s.descricao);
    if (t && t !== 'OUTROS SERVIÇOS' && t !== 'OUTROS SERVICOS') return t;
    if (/itens? critic|\bic\b/.test(d)) return 'ITENS CRÍTICOS';
    if (/lava|lubrific/.test(d)) return 'LAVAGEM / LUBRIFICAÇÃO';
    if (/pneu|sulco|calibr/.test(d)) return 'PNEUS';
    if (/freio|lona|tambor|pastilha/.test(d)) return 'FREIOS';
    if (/lampad|farol|lanterna|eletric|chicote|bateria/.test(d)) return 'ELÉTRICA';
    if (/oleo|motor|filtro/.test(d)) return 'MOTOR';
    if (/suspens|mola|amortec|bolsa/.test(d)) return 'SUSPENSÃO';
    return t || 'OUTROS';
  }
  function abertas(lista) { return lista.filter(function (o) { return o.status !== 'concl' && o.status !== 'cancel'; }); }
  function svAbertos(o) { return (o.servicos || []).filter(function (s) { return s.status !== 'concl' && s.status !== 'cancel'; }); }
  function unidadesOS(o) { var C = cod(); var l = C ? C.lista(o.frota) : [String(o.frota || '').toUpperCase()]; return l.length ? l : [String(o.frota || '').toUpperCase()]; }
  function unidadesSV(o, s) { var u = svUnid(s.descricao); return u ? [u] : unidadesOS(o); }
  function equipamentosEmManut(lista) {
    var m = {};
    abertas(lista).forEach(function (o) {
      svAbertos(o).forEach(function (s) {
        unidadesSV(o, s).forEach(function (u) {
          var k = cod() ? cod().chave(u) : u;
          if (!m[k]) m[k] = {nome: real(u), servicos: [], prev: '', dias: null, externa: false, agpeca: false};
          m[k].servicos.push(s);
          if (o.data_prev && (!m[k].prev || o.data_prev < m[k].prev)) m[k].prev = o.data_prev;
          var d = diasDesde(dataMs(o)); if (d !== null && (m[k].dias === null || d > m[k].dias)) m[k].dias = d;
          if (s.status === 'externa') m[k].externa = true;
          if (s.status === 'agpeca') m[k].agpeca = true;
        });
      });
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return (b.dias || 0) - (a.dias || 0); });
  }
  function prevTxt(iso) {
    if (!iso) return 'sem previsão';
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var d = new Date(iso + 'T00:00:00'), dif = Math.round((d - hoje) / 86400000);
    var br = p2(d.getDate()) + '/' + p2(d.getMonth() + 1);
    if (dif < 0) return 'previsão ' + br + ' (' + plural(-dif, 'dia') + ' de atraso)';
    if (dif === 0) return 'previsão para hoje';
    if (dif === 1) return 'previsão para amanhã';
    return 'previsão ' + br;
  }
  function atrasado(e) { return e.prev ? e.prev < hojeISO() : (e.dias !== null && e.dias >= 7); }

  // ─────────────────────────── respostas ───────────────────────────
  function rManutencao(q, foco) {
    return carregarOS().then(function (lista) {
      if (!lista) return semDados('da Manutenção');
      var eqs = equipamentosEmManut(lista), abs = abertas(lista);
      var nSv = 0, porSt = {}, porGr = {};
      abs.forEach(function (o) { svAbertos(o).forEach(function (s) { nSv++; porSt[s.status] = (porSt[s.status] || 0) + 1; var g = grupoDe(s); porGr[g] = (porGr[g] || 0) + 1; }); });
      var grs = Object.keys(porGr).map(function (g) { return {nome: g, n: porGr[g]}; }).sort(function (a, b) { return b.n - a.n; });
      var atras = eqs.filter(atrasado), hojePrev = eqs.filter(function (e) { return e.prev === hojeISO(); });
      var linhaEq = function (e) {
        var st = {}; e.servicos.forEach(function (s) { st[NOME_ST[s.status] || s.status] = 1; });
        return {t: e.nome + ' — ' + e.servicos.map(function (s) { return semUnid(s.descricao); }).slice(0, 4).join(', ') + (e.servicos.length > 4 ? '…' : ''),
                s: Object.keys(st).join(' · ') + ' · ' + prevTxt(e.prev) + (e.dias !== null ? (e.dias === 0 ? ' · aberta hoje' : ' · aberta há ' + plural(e.dias, 'dia')) : '')};
      };
      if (!eqs.length) return {texto: 'Não há nenhum equipamento em manutenção agora. Todas as O.S. estão concluídas.', fala: 'Não há nenhum equipamento em manutenção agora.', abrir: {href: 'manutencao.html', nome: 'Manutenção'}};

      if (foco === 'atrasadas') {
        var t1 = atras.length ? plural(atras.length, 'equipamento está atrasado', 'equipamentos estão atrasados') + ': ' + listaTxt(atras.map(function (e) { return e.nome; }), 8) + '.' : 'Nenhum equipamento está atrasado. Tudo dentro da previsão.';
        return {texto: t1, fala: t1, html: itensLista('Atrasados', atras.map(linhaEq)), abrir: {href: 'manutencao.html', nome: 'Manutenção'}};
      }
      if (foco === 'previsoes') {
        var comPrev = eqs.filter(function (e) { return e.prev; }).sort(function (a, b) { return a.prev < b.prev ? -1 : 1; });
        var semPrev = eqs.filter(function (e) { return !e.prev; });
        var t2 = (hojePrev.length ? plural(hojePrev.length, 'equipamento tem', 'equipamentos têm') + ' previsão de liberar hoje: ' + listaTxt(hojePrev.map(function (e) { return e.nome; })) + '. ' : 'Nenhum equipamento com previsão para hoje. ')
          + (comPrev.length ? plural(comPrev.length, 'equipamento tem', 'equipamentos têm') + ' data prevista. ' : '')
          + (semPrev.length ? plural(semPrev.length, 'está', 'estão') + ' sem previsão definida.' : '');
        return {texto: t2.trim(), fala: t2.trim(), html: itensLista('Previsões', comPrev.map(linhaEq).concat(semPrev.map(linhaEq))), abrir: {href: 'manutencao.html', nome: 'Manutenção'}};
      }
      if (foco === 'itens') {
        var t3 = 'Os itens que mais aparecem na manutenção agora são ' + listaTxt(grs.slice(0, 4).map(function (g) { return g.nome.toLowerCase() + ' (' + g.n + ')'; })) + '.';
        // últimos 30 dias (concluídos também)
        var lim = Date.now() - 30 * 86400000, g30 = {};
        lista.forEach(function (o) { if (dataMs(o) < lim) return; (o.servicos || []).forEach(function (s) { var g = grupoDe(s); g30[g] = (g30[g] || 0) + 1; }); });
        var gr30 = Object.keys(g30).map(function (g) { return {nome: g, n: g30[g]}; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8);
        return {texto: t3, fala: t3, html: barras('Em aberto agora, por item', grs.slice(0, 8)) + barras('Últimos 30 dias (abertos e concluídos)', gr30, CORES.cz)};
      }
      if (foco === 'externa' || foco === 'agpeca') {
        var l = eqs.filter(function (e) { return foco === 'externa' ? e.externa : e.agpeca; });
        var rot = foco === 'externa' ? 'em oficina externa' : 'aguardando peça';
        var t4 = l.length ? plural(l.length, 'equipamento', 'equipamentos') + ' ' + rot + ': ' + listaTxt(l.map(function (e) { return e.nome; }), 8) + '.' : 'Nenhum equipamento ' + rot + ' agora.';
        return {texto: t4, fala: t4, html: itensLista(rot.charAt(0).toUpperCase() + rot.slice(1), l.map(linhaEq))};
      }
      // visão geral
      var t = 'Hoje há ' + plural(eqs.length, 'equipamento', 'equipamentos') + ' em manutenção, com ' + plural(nSv, 'serviço aberto', 'serviços abertos') + '. '
        + (atras.length ? plural(atras.length, 'está atrasado', 'estão atrasados') + ': ' + listaTxt(atras.map(function (e) { return e.nome; }), 5) + '. ' : 'Nenhum atrasado. ')
        + (hojePrev.length ? plural(hojePrev.length, 'tem', 'têm') + ' previsão de liberar hoje. ' : '')
        + (grs.length ? 'O que mais aparece: ' + listaTxt(grs.slice(0, 3).map(function (g) { return g.nome.toLowerCase(); })) + '.' : '');
      var stItens = [['aberta', 'Abertos', CORES.az], ['andando', 'Em andamento', CORES.vd], ['agpeca', 'Aguardando peça', CORES.am], ['externa', 'Oficina externa', CORES.am], ['pend', 'Pendentes', CORES.vm]]
        .map(function (x) { return {nome: x[1], n: porSt[x[0]] || 0, cor: x[2]}; });
      return {texto: t.trim(), fala: t.trim(),
        html: cartoes([{rot: 'equipamentos', val: eqs.length}, {rot: 'serviços abertos', val: nSv}, {rot: 'atrasados', val: atras.length, cor: atras.length ? CORES.vm : CORES.vd}])
          + barras('Serviços por situação', stItens) + barras('Itens em manutenção', grs.slice(0, 6), CORES.cz)
          + itensLista('Equipamentos em manutenção', eqs.map(linhaEq), 10),
        abrir: {href: 'manutencao.html', nome: 'Manutenção'}};
    });
  }

  function rEquipamento(c, q) {
    var alvo = real(c);
    var temas = palavrasChave(q);
    return Promise.all([carregarOS(), carregarPrev().catch(function () { return null; }), carregarLav().catch(function () { return null; })]).then(function (r) {
      var lista = r[0] || [], pv = r[1], lav = r[2];
      var abertosEq = [], conclEq = [];
      lista.forEach(function (o) {
        (o.servicos || []).forEach(function (s) {
          if (!unidadesSV(o, s).some(function (u) { return igualEq(u, alvo); })) return;
          var item = {o: o, s: s};
          if (s.status === 'concl' || o.status === 'concl') conclEq.push(item); else if (s.status !== 'cancel') abertosEq.push(item);
        });
      });
      conclEq.sort(function (a, b) { return quandoConcl(b) - quandoConcl(a); });
      // pergunta sobre um serviço específico ("quando foi trocado o pneu do VP-183")
      if (temas.length) {
        var achados = conclEq.concat(abertosEq).filter(function (x) { var t = n(x.s.descricao + ' ' + x.s.tipo + ' ' + (x.s.solucao || '')); return temas.some(function (p) { return t.indexOf(p) >= 0; }); });
        if (achados.length) {
          var u = achados[0], quando = quandoConclTxt(u);
          var tt = u.s.status === 'concl' || u.o.status === 'concl'
            ? 'A última vez foi em ' + quando + ': ' + semUnid(u.s.descricao) + (u.s.mecanico ? ', feito por ' + u.s.mecanico : '') + (u.s.solucao ? '. Solução: ' + u.s.solucao : '') + '.'
            : 'Esse serviço está aberto agora no ' + alvo + ': ' + semUnid(u.s.descricao) + ' (' + (NOME_ST[u.s.status] || u.s.status) + ').';
          return {texto: tt, fala: tt, html: itensLista('Histórico no ' + alvo, achados.map(function (x) { return {t: semUnid(x.s.descricao), s: [(NOME_ST[x.s.status] || x.s.status), quandoConclTxt(x), x.s.mecanico, x.s.solucao].filter(Boolean).join(' · ')}; }))};
        }
      }
      var partes = [], html = '';
      if (abertosEq.length) {
        var prev = ''; abertosEq.forEach(function (x) { if (x.o.data_prev && (!prev || x.o.data_prev < prev)) prev = x.o.data_prev; });
        partes.push('O ' + alvo + ' está em manutenção com ' + plural(abertosEq.length, 'serviço aberto', 'serviços abertos') + ': ' + listaTxt(abertosEq.map(function (x) { return minus(semUnid(x.s.descricao)); }), 5) + '. ' + prevTxt(prev).replace(/^p/, 'P') + '.');
        html += itensLista('Em aberto', abertosEq.map(function (x) { return {t: semUnid(x.s.descricao), s: (NOME_ST[x.s.status] || x.s.status) + (x.s.mecanico ? ' · ' + x.s.mecanico : '') + ' · ' + x.o.id}; }));
      } else partes.push('O ' + alvo + ' não tem nenhuma manutenção aberta.');
      if (conclEq.length) {
        var u2 = conclEq[0];
        partes.push('A última manutenção concluída foi em ' + quandoConclTxt(u2) + ': ' + minus(semUnid(u2.s.descricao)) + '.');
        html += itensLista('Últimas concluídas', conclEq.slice(0, 6).map(function (x) { return {t: semUnid(x.s.descricao), s: [quandoConclTxt(x), x.s.mecanico, x.s.solucao].filter(Boolean).join(' · ')}; }), 6);
      }
      if (pv && pv.veiculos) {
        var v = pv.veiculos.filter(function (x) { return igualEq(x.frota, alvo); })[0];
        if (v) {
          var due = (v.itens || []).filter(function (i) { return i.alerta !== false && (i.status === 'vencido' || i.status === 'trocar'); });
          if (due.length) partes.push('Preventiva: ' + listaTxt(due.map(function (i) { return (CURTO[i.cod] || i.cod).toLowerCase() + (i.status === 'vencido' ? ' vencido' : ' para trocar'); })) + '.');
        }
      }
      if (lav) {
        var ult = lav.filter(function (l) { return igualEq(l.frota, alvo); }).sort(function (a, b) { return a.data < b.data ? 1 : -1; })[0];
        if (ult) { var dd = diasDesde(new Date(ult.data + 'T12:00:00').getTime()); partes.push('Última lavagem: ' + ult.data.split('-').reverse().join('/') + ' (há ' + plural(dd, 'dia') + ').'); }
      }
      var txt = partes.join(' ');
      return {texto: txt, fala: txt, html: html, abrir: {href: 'manutencao.html', nome: 'Manutenção'}};
    });
  }
  var CURTO = {OLEO_MOTOR: 'Óleo do motor', FILTROS: 'Filtros', RETARDER: 'Retarder', CAIXA: 'Caixa', DIFERENCIAL: 'Diferencial', RADIADOR: 'Radiador', PREVENTIVA: 'Revisão'};
  function quandoConcl(x) { return brParaMs(x.s.data_concl) || +x.s.ts_concl || +x.o.ts_concl || dataMs(x.o); }
  function quandoConclTxt(x) { var ms = quandoConcl(x); if (!ms) return ''; var d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); }
  var PARADAS = 'como esta estao esta qual quais quando quem foi foram teve tem tinha fez feito feita onde porque o a os as um uma de do da dos das no na nos nas em para pra pro por que e ou me mim meu minha agente ia twm hoje agora ultima ultimo vez dia dias mes semana sobre favor voce pode mostra mostre fala diga ver quero saber trocado trocada troca'.split(' ');
  function palavrasChave(q) {
    var t = n(juntarCodigos(q)).replace(/\b(vpl|vp|va|rbl|rb|ra)-\d+\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ');
    var raiz = {pneus: 'pneu', freios: 'freio', lampadas: 'lampad', lampada: 'lampad', eletrica: 'eletric', eletrico: 'eletric', lavagem: 'lava', lavar: 'lava', oleo: 'oleo', molas: 'mola', criticos: 'critic', critico: 'critic'};
    return t.split(/\s+/).filter(function (w) { return w.length >= 3 && PARADAS.indexOf(w) < 0 && !/^\d+$/.test(w); }).map(function (w) { return raiz[w] || w; });
  }

  function rMecanico(nome, q) {
    return carregarOS().then(function (lista) {
      if (!lista) return semDados('da Manutenção');
      var hoje = /\bhoje\b/.test(n(q)), lim = hoje ? new Date().setHours(0, 0, 0, 0) : Date.now() - 7 * 86400000;
      var feitos = [], abertosM = [];
      lista.forEach(function (o) { (o.servicos || []).forEach(function (s) {
        if (n(s.mecanico).indexOf(n(nome)) < 0) return;
        var x = {o: o, s: s};
        if (s.status === 'concl') { if (quandoConcl(x) >= lim) feitos.push(x); } else if (s.status !== 'cancel') abertosM.push(x);
      }); });
      var t = nome + (hoje ? ' concluiu hoje ' : ' concluiu nos últimos 7 dias ') + plural(feitos.length, 'serviço', 'serviços') + (abertosM.length ? ' e está com ' + plural(abertosM.length, 'serviço aberto', 'serviços abertos') : '') + '.';
      return {texto: t, fala: t, html: itensLista('Concluídos', feitos.map(function (x) { return {t: x.o.frota + ' — ' + semUnid(x.s.descricao), s: quandoConclTxt(x) + (x.s.solucao ? ' · ' + x.s.solucao : '')}; }))
        + itensLista('Com ele agora', abertosM.map(function (x) { return {t: x.o.frota + ' — ' + semUnid(x.s.descricao), s: NOME_ST[x.s.status] || x.s.status}; }))};
    });
  }

  function rConcluidas(q) {
    return carregarOS().then(function (lista) {
      if (!lista) return semDados('da Manutenção');
      var t0 = /\bsemana\b/.test(n(q)) ? Date.now() - 7 * 86400000 : (/\bmes\b/.test(n(q)) ? new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() : new Date().setHours(0, 0, 0, 0));
      var rot = /\bsemana\b/.test(n(q)) ? 'nos últimos 7 dias' : (/\bmes\b/.test(n(q)) ? 'neste mês' : 'hoje');
      var l = [];
      lista.forEach(function (o) { (o.servicos || []).forEach(function (s) { var x = {o: o, s: s}; if (s.status === 'concl' && quandoConcl(x) >= t0) l.push(x); }); });
      var por = {}; l.forEach(function (x) { var g = grupoDe(x.s); por[g] = (por[g] || 0) + 1; });
      var t = (l.length === 1 ? 'Foi 1 serviço concluído ' : (l.length ? 'Foram ' + l.length + ' serviços concluídos ' : 'Nenhum serviço concluído ')) + rot + '.';
      return {texto: t, fala: t, html: barras('Concluídos ' + rot + ', por item', Object.keys(por).map(function (g) { return {nome: g, n: por[g]}; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8), CORES.vd)
        + itensLista('Serviços', l.map(function (x) { return {t: x.o.frota + ' — ' + semUnid(x.s.descricao), s: [quandoConclTxt(x), x.s.mecanico].filter(Boolean).join(' · ')}; }))};
    });
  }

  function rPreventivas() {
    return carregarPrev().then(function (pv) {
      if (!pv) return semDados('das Preventivas (pode ser falta de permissão)');
      var vs = (pv.veiculos || []).filter(function (v) { return v.ativo !== false; });
      var lin = function (st) { return vs.filter(function (v) { return (v.itens || []).some(function (i) { return i.alerta !== false && i.status === st; }); }); };
      var ven = lin('vencido'), tro = lin('trocar'), pro = lin('proximo');
      var desc = function (v, sts) { return {t: v.frota, s: (v.itens || []).filter(function (i) { return i.alerta !== false && sts.indexOf(i.status) >= 0; }).map(function (i) { return (CURTO[i.cod] || i.cod) + (i.falta !== null && i.falta !== undefined ? (i.falta < 0 ? ' (passou ' + Math.abs(i.falta).toLocaleString('pt-BR') + ' km)' : ' (faltam ' + i.falta.toLocaleString('pt-BR') + ' km)') : ''); }).join(' · ')}; };
      var t = (ven.length ? plural(ven.length, 'veículo está', 'veículos estão') + ' com preventiva vencida: ' + listaTxt(ven.map(function (v) { return v.frota; }), 6) + '. ' : 'Nenhuma preventiva vencida. ')
        + (tro.length ? plural(tro.length, 'precisa', 'precisam') + ' trocar já. ' : '') + (pro.length ? plural(pro.length, 'está próximo', 'estão próximos') + '.' : '');
      return {texto: t.trim(), fala: t.trim(), html: cartoes([{rot: 'vencidos', val: ven.length, cor: CORES.vm}, {rot: 'trocar já', val: tro.length, cor: CORES.am}, {rot: 'próximos', val: pro.length}])
        + itensLista('Vencidos', ven.map(function (v) { return desc(v, ['vencido']); })) + itensLista('Trocar já', tro.map(function (v) { return desc(v, ['trocar']); })),
        abrir: {href: 'manutencao_preventivas.html', nome: 'Preventivas'}};
    });
  }

  function rLavagem(q) {
    return carregarLav().then(function (lav) {
      if (!lav) return semDados('da Lavagem');
      var hoje = hojeISO(), mesIni = hoje.slice(0, 8) + '01';
      var mes = lav.filter(function (l) { return l.data >= mesIni; });
      var ult = {}; lav.forEach(function (l) { var k = cod() ? cod().chave(l.frota) : l.frota; if (!ult[k] || l.data > ult[k].data) ult[k] = l; });
      var atras = Object.keys(ult).map(function (k) { var l = ult[k], d = diasDesde(new Date(l.data + 'T12:00:00').getTime()), lim = /^VPL/i.test(l.frota) ? 15 : 30; return {f: real(l.frota), d: d, lim: lim}; })
        .filter(function (x) { return x.d > x.lim && x.d < 400; }).sort(function (a, b) { return b.d - a.d; });
      var porDia = {}; mes.forEach(function (l) { var d = l.data.slice(8, 10) + '/' + l.data.slice(5, 7); porDia[d] = (porDia[d] || 0) + 1; });
      var t = 'Neste mês foram ' + plural(mes.length, 'lavagem', 'lavagens') + '. ' + (atras.length ? plural(atras.length, 'equipamento passou', 'equipamentos passaram') + ' do prazo de lavagem (30 dias, VPL 15): ' + listaTxt(atras.map(function (x) { return x.f; }), 6) + '.' : 'Nenhum equipamento passou do prazo de lavagem.');
      return {texto: t, fala: t, html: barras('Lavagens por dia neste mês', Object.keys(porDia).sort().map(function (d) { return {nome: d, n: porDia[d]}; }))
        + itensLista('Passaram do prazo', atras.map(function (x) { return {t: x.f, s: 'última lavagem há ' + plural(x.d, 'dia')}; })),
        abrir: {href: 'lavagem.html', nome: 'Lavagem'}};
    });
  }

  function rPainel(foco) {
    return carregarPainel().then(function (r) {
      if (!r) return semDados('do Painel Executivo (pode ser falta de permissão)');
      var f = r.frota || {}, ck = r.checklist || {}, os = r.os || {};
      if (foco === 'checklist') {
        var sem = (ck.sem_checklist || []);
        var t = 'Hoje foram ' + plural(ck.hoje || 0, 'checklist', 'checklists') + ', cobrindo ' + plural(ck.veiculos_hoje || 0, 'cavalo', 'cavalos') + '. ' + (ck.com_nao_hoje ? plural(ck.com_nao_hoje, 'teve', 'tiveram') + ' item reprovado. ' : '')
          + (ck.sem_total ? plural(ck.sem_total, 'cavalo está', 'cavalos estão') + ' sem checklist há ' + ((r.regras || {}).dias_sem_checklist || 2) + ' dias ou mais: ' + listaTxt(sem.map(function (s) { return s.frota; }), 6) + '.' : 'Nenhum cavalo atrasado no checklist.');
        return {texto: t, fala: t, html: itensLista('Sem checklist', sem.map(function (s) { return {t: s.frota, s: s.dias === null ? 'nunca fez' : 'há ' + plural(s.dias, 'dia') + (s.motorista ? ' · ' + s.motorista : '')}; })), abrir: {href: 'check_list_motoristas.html', nome: 'Check List'}};
      }
      if (foco === 'documentos') {
        var d = r.docs || {};
        if (!d.ok) return semDados('dos Documentos');
        var t2 = plural(d.vencidos || 0, 'documento vencido', 'documentos vencidos') + ' e ' + plural(d.vencendo || 0, 'vencendo', 'vencendo') + ' nos próximos 30 dias.';
        return {texto: t2, fala: t2, html: itensLista('Vencidos', (d.lista_vencidos || []).map(function (x) { return {t: x.nome, s: (x.vinculo ? x.vinculo + ' · ' : '') + 'venceu há ' + plural(-x.dias, 'dia')}; })) + itensLista('Vencendo', (d.lista_vencendo || []).map(function (x) { return {t: x.nome, s: (x.vinculo ? x.vinculo + ' · ' : '') + 'vence em ' + plural(x.dias, 'dia')}; })), abrir: {href: 'documentos.html', nome: 'Documentação'}};
      }
      if (foco === 'compras') {
        var c = r.compras || {};
        if (!c.ok) return semDados('das Compras');
        var t3 = 'Compras: ' + plural(c.pendentes || 0, 'solicitação aguardando', 'solicitações aguardando') + ', ' + plural(c.orcando || 0, 'em orçamento', 'em orçamento') + ' e ' + plural(c.aprovadas || 0, 'aprovada', 'aprovadas') + '.';
        return {texto: t3, fala: t3, abrir: {href: 'solicitacao_compras.html', nome: 'Compras'}};
      }
      if (foco === 'apoio') {
        var a = r.apoio || {};
        if (!a.ok) return semDados('dos Carros de apoio');
        var t4 = plural(a.ativos || 0, 'carro de apoio ativo', 'carros de apoio ativos') + '. ' + ((a.alertas || []).length ? plural(a.alertas.length, 'alerta', 'alertas') + ': ' + listaTxt(a.alertas.map(function (x) { return x.texto; }), 4) + '.' : 'Nenhum alerta.');
        return {texto: t4, fala: t4, abrir: {href: 'carros-apoio.html', nome: 'Carros de apoio'}};
      }
      // resumo geral da frota
      var al = r.alertas || [];
      var t5 = 'A frota tem ' + plural(f.cavalos || 0, 'cavalo', 'cavalos') + ' e ' + plural(f.carretas || 0, 'carreta', 'carretas') + '. '
        + (f.disponibilidade !== null && f.disponibilidade !== undefined ? 'Disponibilidade de ' + String(f.disponibilidade).replace('.', ',') + ' por cento, com ' + plural(f.cavalos_com_os || 0, 'cavalo', 'cavalos') + ' na oficina. ' : '')
        + (os.atrasadas ? plural(os.atrasadas, 'O.S. atrasada', 'O.S. atrasadas') + '. ' : '')
        + (al.length ? 'Pontos de atenção: ' + listaTxt(al.slice(0, 3).map(function (x) { return x.texto; })) + '.' : 'Nenhum ponto de atenção.');
      return {texto: t5, fala: t5,
        html: cartoes([{rot: 'disponibilidade', val: (f.disponibilidade !== null && f.disponibilidade !== undefined ? String(f.disponibilidade).replace('.', ',') + '%' : '—'), cor: CORES.vd}, {rot: 'cavalos na oficina', val: f.cavalos_com_os || 0, cor: CORES.am}, {rot: 'checklists hoje', val: ck.hoje || 0}])
          + itensLista('Pontos de atenção', al.map(function (x) { return {t: (x.icone || '') + ' ' + x.texto, s: x.detalhe || ''}; }), 8),
        abrir: {href: 'painel_executivo.html', nome: 'Painel Executivo'}};
    });
  }

  function semDados(de) { return {texto: 'Não consegui ler os dados ' + de + ' agora. Verifique a internet e tente de novo.', fala: 'Não consegui ler esses dados agora.', erro: true}; }

  // ─────────────────────────── MÉDIAS (km rodado, manutenção, tempo de reparo, lavagem, mecânico) ───────────────────────────
  // Tudo calculado aqui no aparelho com os dados que o DataLink já tem. Não grava nada.
  var ultimoEq = null;   // "esse carro", "dele"… = último equipamento citado na conversa
  function fmt(x, cd) { return (+x || 0).toLocaleString('pt-BR', {minimumFractionDigits: cd || 0, maximumFractionDigits: cd || 0}); }
  function fmtMedia(x) { return x >= 10 ? fmt(x) : fmt(x, 1); }
  function ddmm(ms) { var d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }
  function numKm(v) { var s = String(v == null ? '' : v).trim(); if (!s) return 0; s = s.split(',')[0].replace(/\D/g, ''); var x = +s; return x > 0 ? x : 0; }
  function dataQualquer(v) {
    if (!v) return 0;
    var s = String(v).trim(), m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/);
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[2] - 1, +m[1], +(m[4] || 12), +(m[5] || 0)).getTime(); }
    if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) { var z = Date.parse(s); return isNaN(z) ? 0 : z; }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0)).getTime();
    var t = Date.parse(s.replace(/\s*\(.*\)\s*$/, '')); return isNaN(t) ? 0 : t;
  }
  // período pedido na pergunta (sem período: km usa tudo que tiver; o resto, 30 dias)
  function periodo(t, padraoDias) {
    var hoje = new Date(), ini = null, fim = Date.now(), rot = '', m;
    if ((m = t.match(/ultim[oa]s?\s+(\d{1,3})\s+dias?/))) { ini = Date.now() - (+m[1]) * 86400000; rot = 'nos últimos ' + m[1] + ' dias'; }
    else if ((m = t.match(/ultim[oa]s?\s+(\d{1,2})\s+mes(es)?/))) { ini = Date.now() - (+m[1]) * 30 * 86400000; rot = 'nos últimos ' + m[1] + ' meses'; }
    else if (/mes passado|ultimo mes/.test(t)) { ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).getTime(); fim = new Date(hoje.getFullYear(), hoje.getMonth(), 1).getTime() - 1; rot = 'no mês passado'; }
    else if (/(est[ea]|ness[ea]|nest[ea]|n[oa]) mes|mes atual|mensal/.test(t)) { ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1).getTime(); rot = 'neste mês'; }
    else if (/semana/.test(t)) { ini = Date.now() - 7 * 86400000; rot = 'nos últimos 7 dias'; }
    else if (/(est[ea]|ness[ea]|n[oa]) ano|anual/.test(t)) { ini = new Date(hoje.getFullYear(), 0, 1).getTime(); rot = 'neste ano'; }
    else if (padraoDias) { ini = Date.now() - padraoDias * 86400000; rot = 'nos últimos ' + padraoDias + ' dias'; }
    return {ini: ini, fim: fim, rot: rot};
  }
  function diasPeriodo(p) { return Math.max(1, Math.round((Math.min(p.fim, Date.now()) - p.ini) / 86400000)); }

  // KM: histórico de checklists do equipamento (o servidor devolve os 50 mais recentes)
  function carregarChecksVeic(c) {
    var C = cod(), alvo = real(c), tent = [alvo, String(c).toUpperCase()];
    var mm = alvo.match(/^(VPL|VP|RBL|RB)-(\d+)$/);
    if (mm) tent.push(({VPL: 'VP', VP: 'VPL', RBL: 'RB', RB: 'RBL'})[mm[1]] + '-' + mm[2], mm[1] + mm[2]);
    tent = tent.filter(function (x, i) { return x && tent.indexOf(x) === i; });
    return buscar('ck_' + (C ? C.chave(alvo) : alvo), function () {
      var i = 0, junta = [];
      function prox() {
        if (i >= tent.length) return junta;
        var v = tent[i++];
        return getJson(URL_CL + '?action=historico_veiculo&veiculo=' + encodeURIComponent(v) + '&_=' + Date.now()).then(function (j) {
          if (j && j.ok && Array.isArray(j.registros)) junta = junta.concat(j.registros);
          return prox();
        }, function () { return prox(); });
      }
      return prox().then(function (l) { if (!l.length) return []; var vistos = {}; return l.filter(function (r) { var k = r.id || (r.data + r.km); if (vistos[k]) return false; vistos[k] = 1; return true; }); });
    });
  }
  // Leituras de KM que fazem sentido: a maior sequência que só sobe e com no máximo 2.500 km/dia
  // (descarta erro de digitação sem que uma leitura errada estrague o resto)
  function serieKm(regs) {
    var pts = [];
    (regs || []).forEach(function (r) { var t = dataQualquer(r.data_hora || r.data), km = numKm(r.km_atual || r.km); if (t && km >= 1000) pts.push({t: t, km: km, mot: r.motorista || ''}); });
    pts.sort(function (a, b) { return a.t - b.t || a.km - b.km; });
    var dia = {}; pts.forEach(function (p) { var k = new Date(p.t).toDateString(); if (!dia[k] || p.km > dia[k].km) dia[k] = p; });
    pts = pts.filter(function (p) { return dia[new Date(p.t).toDateString()] === p; });
    var n0 = pts.length, best = [], pai = [], melhor = -1;
    for (var i = 0; i < pts.length; i++) {
      best[i] = 1; pai[i] = -1;
      for (var j = 0; j < i; j++) {
        var d = Math.max(0.5, (pts[i].t - pts[j].t) / 86400000), dk = pts[i].km - pts[j].km;
        if (dk >= 0 && dk / d <= 2500 && best[j] + 1 > best[i]) { best[i] = best[j] + 1; pai[i] = j; }
      }
      if (melhor < 0 || best[i] >= best[melhor]) melhor = i;
    }
    var ok = []; for (var k = melhor; k >= 0; k = pai[k]) ok.unshift(pts[k]);
    return {pts: ok, descartados: n0 - ok.length, fora: pts.filter(function (p) { return ok.indexOf(p) < 0; })};
  }
  function rKm(c, t) {
    var alvo = real(c); ultimoEq = alvo;
    if (/^R[AB]/.test(alvo)) return Promise.resolve({texto: 'Carreta não tem KM próprio no checklist (o KM é do cavalo). Pergunte pelo cavalo que puxa a ' + alvo + '.', fala: 'Carreta não tem KM próprio no checklist. Pergunte pelo cavalo.'});
    var per = periodo(t, 0);
    return carregarChecksVeic(alvo).then(function (regs) {
      var s = serieKm(regs), pts = s.pts;
      if (per.ini) {
        var ant = pts.filter(function (p) { return p.t < per.ini; }).pop();          // última leitura antes do período = ponto de partida
        pts = pts.filter(function (p) { return p.t >= per.ini && p.t <= per.fim; });
        if (ant && pts.length && (per.ini - ant.t) < 4 * 86400000) pts.unshift(ant);
      }
      if (pts.length < 2) {
        var tt = regs.length ? 'O ' + alvo + ' não tem leituras de KM suficientes' + (per.rot ? ' ' + per.rot : '') + ' nos checklists para calcular a média.' : 'Não achei checklists do ' + alvo + ' para calcular a média de KM.';
        return {texto: tt, fala: tt};
      }
      var a = pts[0], b = pts[pts.length - 1], total = b.km - a.km, dias = Math.max(1, (b.t - a.t) / 86400000), media = total / dias;
      var inter = [];
      for (var i = 1; i < pts.length; i++) { var d = Math.max(1, Math.round((pts[i].t - pts[i - 1].t) / 86400000)); inter.push({nome: ddmm(pts[i].t), n: Math.round((pts[i].km - pts[i - 1].km) / d), d: d}); }
      var semana = media * 7, mes = media * 30;
      var nFora = s.fora.filter(function (p) { return p.t >= a.t && p.t <= b.t; }).length;
      var querTotal = /quantos?|rodou/.test(t) && !/medi[ao]/.test(t);
      var tx = (querTotal
          ? 'O ' + alvo + ' rodou ' + fmt(total) + ' km de ' + ddmm(a.t) + ' a ' + ddmm(b.t) + ' (' + plural(Math.round(dias), 'dia') + ') — média de ' + fmtMedia(media) + ' km por dia, pelo KM dos checklists.'
          : 'O ' + alvo + ' rodou em média ' + fmtMedia(media) + ' km por dia, de ' + ddmm(a.t) + ' a ' + ddmm(b.t) + ' (' + plural(Math.round(dias), 'dia') + ', ' + fmt(total) + ' km no total, pelo KM dos checklists).'
            + ' Isso dá uns ' + fmt(semana) + ' km por semana e ' + fmt(mes) + ' km por mês.')
        + (nFora ? ' Deixei de fora ' + plural(nFora, 'leitura de KM que não batia', 'leituras de KM que não batiam') + ' (provável erro de digitação).' : '');
      var fala = querTotal ? 'O ' + alvo + ' rodou ' + fmt(total) + ' quilômetros de ' + ddmm(a.t) + ' a ' + ddmm(b.t) + ', média de ' + fmtMedia(media) + ' por dia.'
        : 'O ' + alvo + ' rodou em média ' + fmtMedia(media) + ' quilômetros por dia, de ' + ddmm(a.t) + ' a ' + ddmm(b.t) + '.';
      return {texto: tx, fala: fala,
        html: cartoes([{rot: 'km por dia', val: fmtMedia(media)}, {rot: 'km por mês', val: fmt(mes), cor: CORES.vd}, {rot: 'km no período', val: fmt(total), cor: CORES.cz}])
          + barras('km por dia entre um checklist e outro', inter.slice(-12).map(function (x) { return {nome: x.nome + (x.d > 1 ? ' (' + x.d + 'd)' : ''), n: x.n}; }))
          + itensLista('Últimas leituras usadas', pts.slice(-5).reverse().map(function (p) { return {t: ddmm(p.t) + ' — ' + fmt(p.km) + ' km', s: p.mot}; }), 5)};
    }).catch(function () { return semDados('dos checklists'); });
  }
  // serviços de manutenção por dia (frota ou equipamento; pode filtrar por item: pneu, freio…)
  var ITENS_MEDIA = [[/pneu/, 'PNEUS'], [/freio|lona/, 'FREIOS'], [/eletric|lampad|farol|lanterna/, 'ELÉTRICA'], [/suspens|mola/, 'SUSPENSÃO'], [/lavag|lubrific/, 'LAVAGEM / LUBRIFICAÇÃO'], [/motor|oleo/, 'MOTOR'], [/itens? critic/, 'ITENS CRÍTICOS']];
  function itemDaPergunta(t) { for (var i = 0; i < ITENS_MEDIA.length; i++) if (ITENS_MEDIA[i][0].test(t)) return ITENS_MEDIA[i][1]; return ''; }
  function rMediaManut(t, c) {
    var per = periodo(t, 30), dias = diasPeriodo(per), item = itemDaPergunta(t), alvo = c ? real(c) : '';
    if (alvo) ultimoEq = alvo;
    return carregarOS().then(function (lista) {
      var svs = [], osIds = {}, porDia = {};
      (lista || []).forEach(function (o) {
        var ms = dataMs(o); if (!ms || ms < per.ini || ms > per.fim) return;
        (o.servicos || []).forEach(function (s) {
          if (s.status === 'cancel') return;
          if (alvo && !unidadesSV(o, s).some(function (u) { return igualEq(u, alvo); })) return;
          if (item && grupoDe(s) !== item) return;
          svs.push({o: o, s: s}); osIds[o.id] = 1; var k = ddmm(ms); porDia[k] = (porDia[k] || 0) + 1;
        });
      });
      var nOS = Object.keys(osIds).length, mDia = svs.length / dias;
      var sobre = (item ? 'serviços de ' + item.toLowerCase() : 'serviços de manutenção') + (alvo ? ' no ' + alvo : '');
      if (!svs.length) { var t0 = 'Não houve ' + sobre + ' ' + per.rot + '.'; return {texto: t0, fala: t0}; }
      var un = /por semana|semanal/.test(t) ? ['semana', 7] : (/por mes|mensal/.test(t) ? ['mês', 30] : ['dia', 1]);
      var outros = [['dia', 1], ['semana', 7], ['mês', 30]].filter(function (x) { return x[0] !== un[0]; });
      var tx = 'Média de ' + fmtMedia(mDia * un[1]) + ' ' + sobre + ' por ' + un[0] + ' ' + per.rot + ' (' + plural(svs.length, 'serviço') + ' em ' + plural(nOS, 'O.S.', 'O.S.') + ', ' + plural(dias, 'dia') + '). '
        + outros.map(function (x, i) { return (i ? 'por ' : 'Por ') + x[0] + ': ' + fmtMedia(mDia * x[1]); }).join('; ') + '.'
        + (alvo && svs.length > 1 ? ' O ' + alvo + ' entrou na manutenção, em média, a cada ' + fmtMedia(dias / Math.max(1, nOS)) + ' dias.' : '');
      var dk = Object.keys(porDia).sort(function (x, y) { var a = x.split('/'), b = y.split('/'); return (a[1] + a[0]) < (b[1] + b[0]) ? -1 : 1; });
      var porGr = {}; if (!item) svs.forEach(function (x) { var g = grupoDe(x.s); porGr[g] = (porGr[g] || 0) + 1; });
      return {texto: tx, fala: 'Média de ' + fmtMedia(mDia * un[1]) + ' ' + sobre + ' por ' + un[0] + ' ' + per.rot + '.',
        html: cartoes([{rot: 'por dia', val: fmtMedia(mDia)}, {rot: 'por semana', val: fmtMedia(mDia * 7), cor: CORES.vd}, {rot: 'total', val: String(svs.length), cor: CORES.cz}])
          + barras('Serviços abertos por dia', dk.slice(-14).map(function (k) { return {nome: k, n: porDia[k]}; }))
          + (item ? '' : barras('Por item (média por mês)', Object.keys(porGr).map(function (g) { return {nome: g, n: porGr[g] * 30 / dias, v: fmtMedia(porGr[g] * 30 / dias)}; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8)))};
    }).catch(function () { return semDados('da Manutenção'); });
  }
  // tempo médio entre abrir e concluir
  function rTempoManut(t, c) {
    var per = periodo(t, 90), item = itemDaPergunta(t), alvo = c ? real(c) : '';
    if (alvo) ultimoEq = alvo;
    return carregarOS().then(function (lista) {
      var l = [];
      (lista || []).forEach(function (o) {
        var ab = dataMs(o); if (!ab) return;
        (o.servicos || []).forEach(function (s) {
          if (s.status !== 'concl') return;
          var fe = quandoConcl({o: o, s: s}); if (!fe || fe < per.ini || fe > per.fim || fe < ab) return;
          if (alvo && !unidadesSV(o, s).some(function (u) { return igualEq(u, alvo); })) return;
          if (item && grupoDe(s) !== item) return;
          l.push({g: grupoDe(s), d: (fe - ab) / 86400000});
        });
      });
      if (!l.length) { var t0 = 'Não achei serviços concluídos' + (item ? ' de ' + item.toLowerCase() : '') + (alvo ? ' no ' + alvo : '') + ' ' + per.rot + ' para calcular o tempo médio.'; return {texto: t0, fala: t0}; }
      var med = l.reduce(function (a, x) { return a + x.d; }, 0) / l.length;
      var ord = l.map(function (x) { return x.d; }).sort(function (a, b) { return a - b; }), mediana = ord[Math.floor(ord.length / 2)];
      var noDia = l.filter(function (x) { return x.d < 1; }).length;
      var porGr = {}; l.forEach(function (x) { (porGr[x.g] = porGr[x.g] || []).push(x.d); });
      var grs = Object.keys(porGr).filter(function (g) { return porGr[g].length >= 2; }).map(function (g) { var a = porGr[g]; var md = a.reduce(function (s, x) { return s + x; }, 0) / a.length; return {nome: g, n: md, v: fmtMedia(md) + ' d'}; }).sort(function (a, b) { return b.n - a.n; });
      var tx = 'Tempo médio para concluir ' + (item ? 'serviços de ' + item.toLowerCase() : 'um serviço') + (alvo ? ' no ' + alvo : '') + ' ' + per.rot + ': ' + fmtMedia(med) + ' dias (' + plural(l.length, 'serviço concluído', 'serviços concluídos') + '). '
        + 'Metade fica pronta em até ' + fmtMedia(mediana) + ' dias e ' + Math.round(noDia * 100 / l.length) + '% no mesmo dia.';
      return {texto: tx, fala: 'Tempo médio para concluir: ' + fmtMedia(med) + ' dias.',
        html: cartoes([{rot: 'dias em média', val: fmtMedia(med)}, {rot: 'metade em até', val: fmtMedia(mediana) + ' d', cor: CORES.vd}, {rot: 'no mesmo dia', val: Math.round(noDia * 100 / l.length) + '%', cor: CORES.cz}])
          + (item ? '' : barras('Dias em média por item', grs.slice(0, 8), CORES.am))};
    }).catch(function () { return semDados('da Manutenção'); });
  }
  // lavagens: por dia na frota, ou intervalo médio de um equipamento
  function rMediaLav(t, c) {
    var alvo = c ? real(c) : '';
    if (alvo) ultimoEq = alvo;
    return carregarLav().then(function (lav) {
      if (alvo) {
        var l = lav.filter(function (x) { return igualEq(x.frota, alvo); }).map(function (x) { return new Date(x.data + 'T12:00:00').getTime(); }).filter(Boolean).sort(function (a, b) { return a - b; });
        if (l.length < 2) { var t1 = l.length ? 'O ' + alvo + ' tem só uma lavagem no último ano (' + ddmm(l[0]) + '), não dá para tirar média.' : 'Não achei lavagens do ' + alvo + ' no último ano.'; return {texto: t1, fala: t1}; }
        var gaps = []; for (var i = 1; i < l.length; i++) gaps.push((l[i] - l[i - 1]) / 86400000);
        var med = gaps.reduce(function (a, x) { return a + x; }, 0) / gaps.length;
        var tx = 'O ' + alvo + ' é lavado, em média, a cada ' + fmtMedia(med) + ' dias (' + plural(l.length, 'lavagem', 'lavagens') + ' no último ano; a última em ' + ddmm(l[l.length - 1]) + ', há ' + plural(diasDesde(l[l.length - 1]), 'dia') + ').';
        return {texto: tx, fala: 'O ' + alvo + ' é lavado em média a cada ' + fmtMedia(med) + ' dias.', html: cartoes([{rot: 'dias entre lavagens', val: fmtMedia(med)}, {rot: 'lavagens no ano', val: String(l.length), cor: CORES.cz}])};
      }
      var per = periodo(t, 30), dias = diasPeriodo(per);
      var sel = lav.filter(function (x) { var ms = new Date(x.data + 'T12:00:00').getTime(); return ms >= per.ini && ms <= per.fim; });
      var porDia = {}; sel.forEach(function (x) { var k = x.data.slice(8, 10) + '/' + x.data.slice(5, 7); porDia[k] = (porDia[k] || 0) + 1; });
      var m = sel.length / dias;
      var tx2 = 'Média de ' + fmtMedia(m) + ' lavagens por dia ' + per.rot + ' (' + plural(sel.length, 'lavagem', 'lavagens') + ' em ' + plural(dias, 'dia') + '). Por mês: ' + fmtMedia(m * 30) + '.';
      return {texto: tx2, fala: 'Média de ' + fmtMedia(m) + ' lavagens por dia ' + per.rot + '.',
        html: cartoes([{rot: 'por dia', val: fmtMedia(m)}, {rot: 'por mês', val: fmtMedia(m * 30), cor: CORES.vd}]) + barras('Lavagens por dia', Object.keys(porDia).sort(function (x, y) { var a = x.split('/'), b = y.split('/'); return (a[1] + a[0]) < (b[1] + b[0]) ? -1 : 1; }).slice(-14).map(function (k) { return {nome: k, n: porDia[k]}; }))};
    }).catch(function () { return semDados('da Lavagem'); });
  }
  // serviços concluídos por dia, por mecânico
  function rMediaMec(t, nome) {
    var per = periodo(t, 30), dias = diasPeriodo(per);
    return carregarOS().then(function (lista) {
      var por = {}, diasTrab = {};
      (lista || []).forEach(function (o) { (o.servicos || []).forEach(function (s) {
        if (s.status !== 'concl') return; var fe = quandoConcl({o: o, s: s}); if (!fe || fe < per.ini || fe > per.fim) return;
        String(s.mecanico || '').split(/\s*[,/]\s*/).forEach(function (m) { m = m.trim(); if (m.length < 3) return; if (nome && n(m) !== n(nome)) return;
          por[m] = (por[m] || 0) + 1; (diasTrab[m] = diasTrab[m] || {})[new Date(fe).toDateString()] = 1; });
      }); });
      var l = Object.keys(por).map(function (m) { var dt = Object.keys(diasTrab[m]).length; return {nome: m, total: por[m], dt: dt, n: por[m] / Math.max(1, dt), v: fmtMedia(por[m] / Math.max(1, dt))}; }).sort(function (a, b) { return b.n - a.n; });
      if (!l.length) { var t0 = 'Não achei serviços concluídos ' + (nome ? 'pelo ' + nome + ' ' : 'com mecânico ') + per.rot + '.'; return {texto: t0, fala: t0}; }
      if (nome) { var x = l[0], tx = 'O ' + x.nome + ' concluiu em média ' + fmtMedia(x.n) + ' serviços por dia trabalhado ' + per.rot + ' (' + plural(x.total, 'serviço') + ' em ' + plural(x.dt, 'dia') + ' com serviço lançado).'; return {texto: tx, fala: tx}; }
      var tx2 = 'Média de serviços concluídos por dia trabalhado ' + per.rot + ': ' + listaTxt(l.slice(0, 5).map(function (x) { return x.nome + ' ' + fmtMedia(x.n); })) + '.';
      return {texto: tx2, fala: tx2, html: barras('Serviços por dia trabalhado', l.slice(0, 10).map(function (x) { return {nome: x.nome, n: x.n, v: x.v}; }), CORES.vd)};
    }).catch(function () { return semDados('da Manutenção'); });
  }
  var MEDIAS_TXT = 'km rodado por dia de um equipamento ("média de km do VP-184 no mês"), serviços de manutenção por dia ("média de manutenções por dia", "média de serviços de pneu por semana"), tempo médio de manutenção ("tempo médio para concluir freio"), lavagens ("média de lavagens por dia", "de quanto em quanto tempo o VP-184 é lavado") e serviços por mecânico ("média do Pastor")';
  function rMedia(q, t, cods) {
    var c = cods[0] || '';
    if (/diesel|combust|consumo|km ?\/ ?l|abastec|litro/.test(t)) {
      var t1 = 'Ainda não consigo calcular consumo de diesel: o módulo Abastecimento só grava, não tem leitura do histórico para o assistente. Hoje calculo médias de ' + MEDIAS_TXT + '.';
      return Promise.resolve({texto: t1, fala: 'Ainda não consigo calcular consumo de diesel, porque o histórico do abastecimento não está disponível para mim.'});
    }
    if (/\bkm\b|quilometr|rodad|rodou|rodagem|rodando|\broda\b/.test(t)) {
      if (!c) { pendente = {tipo: 'media', q: q}; return Promise.resolve({texto: 'De qual equipamento? Ex.: "VP-184".', fala: 'De qual equipamento?'}); }
      return rKm(c, t);
    }
    if (/lavag|lavad|lavar|lava\b/.test(t)) return rMediaLav(t, c);
    if (/tempo|demora|quantos dias (fica|leva|demora)|parad|para (concluir|liberar|resolver)|reparo/.test(t)) return rTempoManut(t, c);
    if (/mecanic/.test(t)) return rMediaMec(t, '');
    if (/manutenc|servic|\bo\.?s\b|ordens?|pedidos?|defeito|conserto|oficina|pneu|freio|eletric|suspens|lampad|farol|lanterna|mola|itens? critic/.test(t) || c) return rMediaManut(t, c);
    return carregarOS().then(function (lista) {
      var nomes = {}; (lista || []).forEach(function (o) { (o.servicos || []).forEach(function (s) { String(s.mecanico || '').split(/\s*[,/]\s*/).forEach(function (m) { m = m.trim(); if (m.length >= 3) nomes[n(m)] = m; }); }); });
      var achou = Object.keys(nomes).filter(function (k) { return new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '') + '\\b').test(t); })[0];
      if (achou) return rMediaMec(t, nomes[achou]);
      var t2 = 'Não sei de qual dado você quer a média. Consigo calcular: ' + MEDIAS_TXT + '.';
      return {texto: t2, fala: 'Não sei de qual dado você quer a média. Veja na tela o que eu consigo calcular.'};
    });
  }

  var MODULOS = [
    [/check ?list|checklist/, 'check_list_motoristas.html', 'Check List'], [/\blvt\b/, 'checklist_lvt.html', 'LVT'], [/seguranca mensal/, 'checklist_seguranca_mensal.html', 'Seg. mensal'],
    [/preventiva|troca de oleo/, 'manutencao_preventivas.html', 'Preventivas'], [/manutenc|oficina/, 'manutencao.html', 'Manutenção'], [/pneu/, 'pneus.html', 'Pneus'], [/estoque/, 'estoque.html', 'Estoque'],
    [/carros? de apoio|apoio/, 'carros-apoio.html', 'Carros de apoio'], [/lavagem/, 'lavagem.html', 'Lavagem'], [/abastec/, 'abastecimento.html', 'Abastecimento'], [/jornada/, 'jornada.html', 'Jornada'],
    [/document/, 'documentos.html', 'Documentação'], [/mapa/, 'mapa.html', 'Mapa'], [/mural/, 'mural.html', 'Mural'], [/compra/, 'solicitacao_compras.html', 'Compras'], [/relatorio/, 'relatorios.html', 'Relatórios'],
    [/painel/, 'painel_executivo.html', 'Painel Executivo'], [/status|logistic/, 'status_logistico.html', 'Status logístico'], [/gestao de frota|cadastro/, 'gestao_frota.html', 'Gestão de Frota'], [/central|inicio/, 'index.html', 'Central']
  ];

  // ─────────────────────────── ABRIR O.S. ───────────────────────────
  var GRUPOS = [
    [/freio|lona|tambor|pastilha|cuica/, '[41] FREIOS'], [/pneu|sulco|calibr/, '[35] PNEUS'], [/eletric|lampad|farol|lanterna|chicote|bateria|alternador/, '[34] ELÉTRICA'],
    [/oleo do motor|motor|filtro|radiador|arrefec/, '[31] MOTOR'], [/caixa|cambio|embreag/, '[32] CAIXA'], [/diferencial/, '[33] DIFERENCIAL'], [/roda|cubo|rolamento/, '[36] RODAS'],
    [/suspens|mola|amortec|bolsa de ar/, '[39] SUSPENSAO'], [/cabine|banco|vidro|retrovisor|porta/, '[30] CABINE'], [/chassi/, '[37] CHASSI'], [/eixo/, '[38] EIXOS'],
    [/implemento|tanque|valvula/, '[40] IMPLEMENTO'], [/pneumatic|vazamento de ar|compressor/, '[42] SISTEMA PNEUMÁTICO'], [/arla/, '[43] SISTEMA DE ARLA']
  ];
  function grupoServico(desc) {
    var d = n(desc);
    if (/itens? critic/.test(d) || /lava|lubrific|vistoria geral/.test(d)) return '[44] OUTROS SERVIÇOS';
    for (var i = 0; i < GRUPOS.length; i++) if (GRUPOS[i][0].test(d)) return GRUPOS[i][1].replace('SUSPENSAO', 'SUSPENSÃO');
    return '[44] OUTROS SERVIÇOS';
  }
  var INICIO_SV = /^(regul|vistori|verific|troc|substitu|revis|conserta|consert|arrum|ajust|calibr|lav|lubrific|itens|item|limp|reaperto|reapert|aperta|apert|instal|soldar|solda|pintar|pint|alinh|balanc|engrax|completar|complet|checar|inspec|avaliar|testar|teste)/;
  function separarServicos(txt) {
    var t = String(txt || '').replace(/\s+/g, ' ').trim();
    // frases que ficam juntas
    t = t.replace(/lav(ar|agem) e lubrifica(r|cao|ção)/gi, 'Lavagem e lubrificação');
    var partes = [];
    t.split(/\s*[,;]\s*|\s*\.\s+/).forEach(function (seg) {
      // divide em " e " só quando a parte seguinte começa um serviço novo
      var pedacos = seg.split(/\s+e\s+/i), atual = '';
      pedacos.forEach(function (p, i) {
        if (i === 0) { atual = p; return; }
        if (INICIO_SV.test(n(p)) && !/^lubrifica/.test(n(p))) { partes.push(atual); atual = p; } else atual += ' e ' + p;
      });
      if (atual) partes.push(atual);
    });
    return partes.map(function (s) {
      s = s.replace(/^(com|de|da|do|para|pra|fazer|faz)\s+/i, '').replace(/\s+(por favor|pfv|pf)$/i, '').trim();
      if (/^itens? critic/i.test(n(s))) s = 'Itens críticos';
      return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }).filter(function (s) { return s.length >= 3; });
  }
  function frotaPadrao(cods) {
    var partes = [], atual = null;
    cods.forEach(function (c) {
      var m = c.match(/^([A-Z]+)-(\d+)$/); if (!m) { partes.push(c); atual = null; return; }
      if (atual && atual.pre === m[1]) atual.nums.push(m[2]); else { atual = {pre: m[1], nums: [m[2]]}; partes.push(atual); }
    });
    return partes.map(function (p) { return typeof p === 'string' ? p : p.pre + '-' + p.nums.join('/'); }).join(' ');
  }
  function podeAbrirOS() { var p = perms(); return !!(p.admin_master || p.manutencao || p.MANUTENCAO || p['MANUTENÇÃO']); }
  function noCadastro(c) {
    try { var g = JSON.parse(localStorage.getItem('twm_cad_frota_v1') || 'null'); var it = g && g.d && g.d.itens; if (!it || !it.length) return null;
      return it.some(function (x) { return igualEq(x.frota, c); }); } catch (e) { return null; }
  }
  var pendente = null;   // conversa em andamento (falta equipamento / serviços / confirmação)

  function entenderAbrirOS(q) {
    var t = juntarCodigos(q);
    var cods = codigos(t);
    // serviços: o que vem depois de "com" / "para" / ":" (ou depois do código)
    var m = t.match(/\b(?:com|para fazer|pra fazer|fazer|servi[cç]os?:?|:)\s+(.+)$/i);
    var resto = m ? m[1] : '';
    if (!resto && cods.length) { var idx = t.toUpperCase().lastIndexOf(cods[cods.length - 1].split('-')[1]); resto = idx >= 0 ? t.slice(idx).replace(/^\d+(\/\d+)*\s*/, '') : ''; }
    resto = resto.replace(/\b(vpl|vp|va|rbl|rb|ra)-\d+(\/\d+)*\b/gi, ' ').trim();
    var urgente = /\burgente|urg[eê]ncia|prioridade alta\b/i.test(q);
    return {cods: cods, servicos: separarServicos(resto.replace(/\burgente\b/ig, '')), urgente: urgente};
  }

  function abrirOS(pedido) {
    var cods = pedido.cods.map(real);
    var frota = frotaPadrao(cods);
    var itens = [];
    pedido.servicos.forEach(function (sv) {
      var unid = svUnid(sv);
      if (unid || cods.length === 1) { itens.push({desc: cods.length === 1 && !unid ? sv : sv, tipo: grupoServico(sv)}); return; }
      cods.forEach(function (c) { itens.push({desc: '[' + c + '] ' + sv, tipo: grupoServico(sv)}); });   // conjunto: um serviço por equipamento
    });
    var agora = Date.now(), u = usuario();
    var os = {
      id: 'OS-' + uid(), frota: frota, prioridade: pedido.urgente ? 'urgente' : 'normal', status: 'aberta', origem: 'manual', motorista: '',
      data_aber: hojeBR(), ts: agora, data_prev: '',
      servicos: itens.map(function (i) { return {id: 'SV-' + uid(), tipo: i.tipo, descricao: i.desc, mecanico: '', tempo: '', status: 'aberta', solucao: '', prioridade: pedido.urgente ? 'urgente' : 'normal', ts: agora}; }),
      historico: [{txt: 'OS criada com ' + itens.length + ' manutenção(ões) pelo assistente TWM IA' + (u.nome ? ' (' + u.nome + ')' : ''), ts: agora}],
      comentarios: []
    };
    var q = new URLSearchParams({action: 'salvarManutencao', id_os: os.id, frota: os.frota, prioridade: os.prioridade, status: 'aberta', origem: 'manual',
      fornecedor: '', motorista: '', data_aber: os.data_aber, servicos: JSON.stringify(os.servicos)});
    return fetch(URL_CL + '?' + q.toString()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.ok === false) throw new Error((j && j.msg) || 'erro');
      // aparece na hora na Manutenção deste aparelho
      try { var l = JSON.parse(localStorage.getItem('twm_manutencao_os') || '[]'); os._ts_sync = agora; l.unshift(os); localStorage.setItem('twm_manutencao_os', JSON.stringify(l)); } catch (e) {}
      try { localStorage.setItem('twm_manut_mudou', String(Date.now())); } catch (e) {}
      cache.os = null;
      var lav = registrarLavagem(os);
      var txt = '✅ Manutenção aberta. O.S. ' + os.id + ' no ' + frota + (pedido.urgente ? ' (urgente)' : '') + ' com ' + plural(os.servicos.length, 'serviço', 'serviços') + ': ' + listaTxt(pedido.servicos.map(minus), 8) + '.' + (lav ? ' A lavagem também entrou no módulo Lavagem.' : '');
      return {texto: txt, fala: 'Manutenção aberta no ' + frota + ', com ' + plural(os.servicos.length, 'serviço', 'serviços') + '.',
        html: itensLista('Serviços abertos', os.servicos.map(function (s) { return {t: s.descricao, s: s.tipo}; }), 20),
        abrir: {href: 'manutencao.html', nome: 'Manutenção'}, desfazer: os.id};
    }).catch(function () {
      return {texto: 'Não consegui abrir a O.S. agora (sem resposta do servidor). Nada foi gravado. Tente de novo ou abra pela tela da Manutenção.', fala: 'Não consegui abrir a O.S. agora.', erro: true};
    });
  }
  // lavagem registrada por O.S. aberta aqui (para o Desfazer apagar junto)
  var lavDaOSRegistrada = {};
  function apagarLavagemDaOS(id) {
    var ir = function () { try { if (global.TWMLavSync) global.TWMLavSync.apagarOS(id, null); } catch (e) {} };
    if (global.TWMLavSync) return ir();
    var sc = document.createElement('script'); sc.src = 'twm-lavagem-sync.js'; sc.onload = ir; (document.head || document.documentElement).appendChild(sc);
  }
  function registrarLavagem(os) {
    var regs = [], vistos = {};
    os.servicos.forEach(function (s) {
      if (!/lavag|\blavar\b/i.test(s.descricao)) return;
      var un = svUnid(s.descricao), cods = un ? [un] : unidadesOS(os);
      cods.forEach(function (c) { if (vistos[c]) return; vistos[c] = 1; regs.push({tipo: /^R[AB]/.test(c) ? 'CARRETA' : 'CAVALO', frota: c, data: hojeISO(), mes: +hojeISO().slice(5, 7), local: 'INTERNO', lavajato: 'LAVAGEM E MANUTENÇÃO · ' + os.id}); });
      s.lav_reg = hojeISO();
    });
    if (!regs.length) return 0;
    lavDaOSRegistrada[os.id] = 1;
    // mesma fila que a Manutenção usa (sobe sozinha quando o script da Lavagem novo estiver no ar)
    try { var f = JSON.parse(localStorage.getItem('twm_lav_fila_manut') || '[]'); regs.forEach(function (r) { f.push(r); }); localStorage.setItem('twm_lav_fila_manut', JSON.stringify(f)); } catch (e) {}
    fetch(URL_LAV + '?action=ping&_=' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !(j.lavagem >= 2)) return;
      regs.forEach(function (r) {
        var q = new URLSearchParams({action: 'registrarLavagem', tipo: r.tipo, frota: r.frota, data: r.data, mes: String(r.mes), local: r.local, lavajato: r.lavajato});
        fetch(URL_LAV + '?' + q.toString()).then(function (x) { return x.json(); }).then(function (k) {
          if (!k || !k.ok) return;
          try { var g = JSON.parse(localStorage.getItem('twm_lav_fila_manut') || '[]').filter(function (x) { return !(x.frota === r.frota && x.data === r.data && x.lavajato === r.lavajato); }); localStorage.setItem('twm_lav_fila_manut', JSON.stringify(g)); } catch (e) {}
        }).catch(function () {});
      });
    }).catch(function () {});
    return regs.length;
  }
  function desfazerOS(id) {
    return fetch(URL_CL + '?' + new URLSearchParams({action: 'apagarManutencao', id_os: id}).toString()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.ok === false) throw new Error('x');
      try { var l = JSON.parse(localStorage.getItem('twm_manutencao_os') || '[]').filter(function (o) { return o.id !== id; }); localStorage.setItem('twm_manutencao_os', JSON.stringify(l)); } catch (e) {}
      cache.os = null;
      var lavTambem = !!lavDaOSRegistrada[id];
      apagarLavagemDaOS(id);   // sempre: se a O.S. tinha lavagem, ela sai do Indicador (se não tinha, não apaga nada)
      return {texto: '↩️ Desfeito: a O.S. ' + id + ' foi apagada da Manutenção' + (lavTambem ? ' e a lavagem saiu do módulo Lavagem.' : '.'), fala: 'Pronto, desfeito.'};
    }).catch(function () { return {texto: 'Não consegui desfazer agora. Apague a O.S. ' + id + ' pela tela da Manutenção.', erro: true}; });
  }

  function fluxoAbrirOS(q, continuacao) {
    if (!podeAbrirOS()) return Promise.resolve({texto: 'Para abrir O.S. pelo assistente é preciso ter acesso ao módulo Manutenção.', fala: 'Você não tem acesso para abrir O.S.', erro: true});
    var p = continuacao || entenderAbrirOS(q);
    if (!p.cods.length) { pendente = {tipo: 'os', p: p, falta: 'equip'}; return Promise.resolve({texto: 'Em qual equipamento? (ex.: VP-183, ou VP-183 RB-175/176 para o conjunto)', fala: 'Em qual equipamento?'}); }
    if (!p.servicos.length) { pendente = {tipo: 'os', p: p, falta: 'servicos'}; return Promise.resolve({texto: 'Quais serviços abro no ' + frotaPadrao(p.cods.map(real)) + '? Pode falar tudo de uma vez, separando por vírgula ou "e".', fala: 'Quais serviços?'}); }
    var fora = p.cods.filter(function (c) { return noCadastro(c) === false; });
    if (fora.length && !p.confirmado) {
      pendente = {tipo: 'os', p: p, falta: 'confirmar'};
      return Promise.resolve({texto: 'Não achei ' + listaTxt(fora) + ' no cadastro da frota. Abro a O.S. mesmo assim? Responda "sim" ou "não".', fala: 'Não achei esse equipamento no cadastro. Abro mesmo assim?'});
    }
    pendente = null;
    return abrirOS(p);
  }

  // ─────────────────────────── entender a pergunta ───────────────────────────
  function responder(pergunta) {
    var q = String(pergunta || '').trim(), t = n(q);
    try {
      // continuação de uma conversa (falta equipamento / serviços / confirmação)
      if (pendente && pendente.tipo === 'os') {
        if (/^(cancela|cancelar|esquece|deixa|nao|não)\b/.test(t) && pendente.falta !== 'servicos') { pendente = null; return Promise.resolve({texto: 'Ok, não abri nada.', fala: 'Ok, não abri nada.'}); }
        var pp = pendente.p;
        if (pendente.falta === 'equip') { var cc = codigos(q); if (cc.length) { pp.cods = cc; var s2 = entenderAbrirOS(q).servicos; if (!pp.servicos.length && s2.length) pp.servicos = s2; return fluxoAbrirOS(q, pp); } }
        else if (pendente.falta === 'servicos') { if (/^(cancela|cancelar|esquece|deixa)\b/.test(t)) { pendente = null; return Promise.resolve({texto: 'Ok, não abri nada.'}); } pp.servicos = separarServicos(q); return fluxoAbrirOS(q, pp); }
        else if (pendente.falta === 'confirmar') { if (/^(sim|pode|isso|abre|confirmo|ok)\b/.test(t)) { pp.confirmado = true; return fluxoAbrirOS(q, pp); } pendente = null; return Promise.resolve({texto: 'Ok, não abri nada.', fala: 'Ok, não abri nada.'}); }
        pendente = null;
      }
      if (pendente && pendente.tipo === 'media') {
        var pm = pendente; pendente = null;
        var cm = codigos(q); if (cm.length) return rMedia(pm.q, n(pm.q), cm);
      }
      if (/^desfaz/.test(t) && ultimoAberto) { var id = ultimoAberto; ultimoAberto = null; return desfazerOS(id); }

      // ABRIR O.S.
      var VERBO = '\\b(abr[aei]r?|abre|cri[ae]r?|lanc[ae]r?|registr[ae]r?|ger[ae]r?)\\b';
      var querOS = new RegExp(VERBO + '.{0,30}\\b(o\\.?\\s?s\\b|ordem de servico)').test(t)                         // "abra uma OS…"
        || new RegExp(VERBO + '.{0,12}\\b(uma|nova)\\s+(manutencao|o\\.?s)\\b').test(t)                              // "abra uma manutenção…"
        || (new RegExp(VERBO).test(t) && codigos(q).length > 0 && /\b(com|servic|fazer)\b/.test(t))                  // "abre no VP-183 com…"
        || /^(nova )?o\.?s\.? (no|na|para|pro)\b/.test(t);
      if (querOS) {
        return fluxoAbrirOS(q).then(function (r) { if (r.desfazer) ultimoAberto = r.desfazer; return r; });
      }
      // ABRIR MÓDULO
      if (/\b(abr[aei]r?|abre|ir para|vai para|entra[r]? n[oa]|mostra[r]? o modulo)\b/.test(t)) {
        for (var i = 0; i < MODULOS.length; i++) if (MODULOS[i][0].test(t)) return Promise.resolve({texto: 'Abrindo ' + MODULOS[i][2] + '…', fala: 'Abrindo ' + MODULOS[i][2] + '.', abrir: {href: MODULOS[i][1], nome: MODULOS[i][2]}, irJa: true});
      }
      if (/^(oi|ola|bom dia|boa tarde|boa noite|e ai)\b/.test(t) && t.length < 25) return Promise.resolve({texto: 'Olá! Pergunte, por exemplo: "como está a manutenção hoje?", "o que está atrasado?", "como está o VP-183?" ou peça "abra uma O.S. no VP-183 com regulagem de freios".', fala: 'Olá! Em que posso ajudar?'});
      if (/\b(ajuda|o que voce (sabe|faz)|o que posso perguntar|comandos)\b/.test(t)) return Promise.resolve(ajuda());

      // "esse carro", "dele"… = último equipamento citado na conversa
      var cods = codigos(q);
      if (!cods.length && ultimoEq && /\b(ess[ea]|est[ea]|dess[ea]|dest[ea]|ness[ea]|nest[ea]|mesm[oa]) (carro|caminhao|cavalo|veiculo|equipamento|carreta|vp|truck)\b|\b(dele|dela|nele|nela)\b|\b(o|a) mesm[oa]\b/.test(t)) cods = [ultimoEq];
      // MÉDIAS (antes da ficha do equipamento: "média de km do VP-184")
      if (/\bmedi[ao]s?\b|em media|\bpor (dia|semana|mes)\b|quantos? (km|quilometros)|\brodou\b|\brodad[ao]s?\b|de quanto em quanto|a cada quantos dias|com que frequencia/.test(t)) return rMedia(q, t, cods);
      if (cods.length) { ultimoEq = real(cods[0]); return rEquipamento(cods[0], q); }

      if (/atrasad|vencid.{0,10}(os|manutenc)|passou do prazo/.test(t) && !/preventiva|lavag|document/.test(t)) return rManutencao(q, 'atrasadas');
      if (/previs|quando (fica|vai ficar|libera|sai)|libera(r|cao)|pronto/.test(t)) return rManutencao(q, 'previsoes');
      if (/(maiores|principais|mais comuns|mais aparece|ranking|top|quais) .{0,20}(itens|problemas|defeitos|servicos)|itens (que mais|mais)/.test(t)) return rManutencao(q, 'itens');
      if (/oficina externa|externa|terceiriz/.test(t)) return rManutencao(q, 'externa');
      if (/aguardando peca|ag\.? peca|falta de peca|esperando peca/.test(t)) return rManutencao(q, 'agpeca');
      if (/conclu|finaliz|fechad|terminad|feit[oa]s? (hoje|na semana|no mes)/.test(t) && !/preventiva/.test(t)) return rConcluidas(q);
      if (/preventiva|troca de oleo|oleo|revisao|garantia|filtro/.test(t)) return rPreventivas();
      if (/lavag|lavad|lavar/.test(t)) return rLavagem(q);
      if (/check ?list|checklist/.test(t)) return rPainel('checklist');
      if (/document|crlv|antt|vencendo/.test(t)) return rPainel('documentos');
      if (/compra|pedido de compra|orcament/.test(t)) return rPainel('compras');
      if (/carros? de apoio|apoio/.test(t)) return rPainel('apoio');
      if (/disponib|frota|resumo geral|como (esta|anda) (a )?(empresa|operacao)|alertas|atencao/.test(t)) return rPainel('frota');

      // mecânico citado pelo nome
      return carregarOS().then(function (lista) {
        var nomes = {}; (lista || []).forEach(function (o) { (o.servicos || []).forEach(function (s) { String(s.mecanico || '').split(/\s*[,/]\s*/).forEach(function (m) { m = m.trim(); if (m.length >= 3) nomes[n(m)] = m; }); }); });
        var achou = Object.keys(nomes).filter(function (k) { return new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '') + '\\b').test(t); })[0];
        if (achou) return rMecanico(nomes[achou], q);
        if (/manutenc|oficina|\bos\b|o\.s|ordens?|servicos?|caminh|equipament|como (esta|estao)|hoje/.test(t)) return rManutencao(q, 'geral');
        // busca livre nos serviços
        var pals = palavrasChave(q);
        if (pals.length && lista) {
          var hits = [];
          lista.forEach(function (o) { (o.servicos || []).forEach(function (s) { var tx = n(s.descricao + ' ' + s.tipo + ' ' + (s.solucao || '')); if (pals.every(function (p) { return tx.indexOf(p) >= 0; })) hits.push({o: o, s: s}); }); });
          if (hits.length) {
            hits.sort(function (a, b) { return quandoConcl(b) - quandoConcl(a); });
            return {texto: 'Encontrei ' + plural(hits.length, 'serviço', 'serviços') + ' com "' + pals.join(' ') + '". O mais recente: ' + hits[0].o.frota + ' — ' + semUnid(hits[0].s.descricao) + ' (' + (NOME_ST[hits[0].s.status] || hits[0].s.status) + ', ' + quandoConclTxt(hits[0]) + ').',
              html: itensLista('Serviços encontrados', hits.map(function (x) { return {t: x.o.frota + ' — ' + semUnid(x.s.descricao), s: [(NOME_ST[x.s.status] || x.s.status), quandoConclTxt(x), x.s.mecanico, x.s.solucao].filter(Boolean).join(' · ')}; }))};
          }
        }
        return ajuda('Não entendi bem essa pergunta.');
      });
    } catch (e) {
      return Promise.resolve({texto: 'Tive um problema para entender. Tente perguntar de outro jeito.', erro: true});
    }
  }
  var ultimoAberto = null;
  function ajuda(prefixo) {
    var t = (prefixo ? prefixo + ' ' : '') + 'Eu respondo com os dados do DataLink. Exemplos: "como está a manutenção hoje?", "o que está atrasado?", "previsões de liberação", "quais os itens que mais aparecem?", "como está o VP-183?", "quando foi trocado o pneu do VP-183?", "o que o Pastor fez hoje?", "serviços concluídos na semana", "preventivas vencidas", "lavagens do mês", "quem não fez checklist?", "documentos vencendo", "como está a frota?". Calculo médias: "média de km por dia do VP-183", "tempo médio de manutenção", "média de lavagens por dia". E também abro O.S.: "abra uma O.S. no VP-183 com regulagem de freios e vistoria de pneus".';
    return {texto: t, fala: prefixo ? prefixo + ' Veja na tela alguns exemplos do que posso responder.' : 'Veja na tela alguns exemplos do que posso responder.'};
  }

  global.TWMAgenteLocal = {responder: responder, desfazer: desfazerOS, _separarServicos: separarServicos, _entenderAbrirOS: entenderAbrirOS, _serieKm: serieKm, _dataQualquer: dataQualquer, versao: 2};
})(window);
