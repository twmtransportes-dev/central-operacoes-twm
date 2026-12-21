/* TWM DataLink — PRIORIDADE DA MANUTENÇÃO                                       v1.0
   Uma regra só, usada na Manutenção (card, ordem do quadro, folha diária) e no Status Logístico.

   ITEM DE SEGURANÇA = bloqueia carregamento/descarga na vistoria e põe em risco motorista, carga e equipamento:
     freio · quinta roda · pneu · iluminação (farol, lanternas laterais e traseiras, setas, luz de freio)
     (as VISTORIAS mensais — "itens críticos do mês", "vistoria de pneus" — não contam: são inspeção, não defeito)

   SITUAÇÃO DO CAMINHÃO = programação da logística (planilha publicada) + GPS do celular:
     carregado · programado para carregar · em viagem · descarregando · voltando · na base

   NÍVEIS
     1 🔴 URGENTE   segurança + carregado ou programado        → resolver primeiro e colocar previsão de término
     2 🟠 ALTA      segurança + na base / voltando / em viagem
     3 🟡 ATENÇÃO   sem item de segurança, mas carregado/programado (logística precisa saber) ou na base (aproveitar)
     4 —            o resto (não mostra selo)
   Só lê dados; nada aqui grava. */
(function (global) {
  'use strict';
  if (global.TWMPrio) return;

  var CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx62CxMqSchj3wdG83U48YiyM8eH9vIj8Jv7Gg1QVWm0Ow7abDlyYWtAEecM4iCPWTvH8e5Y84jJdf/pub?gid=644783428&single=true&output=csv';
  var CL_URL = String(global.TWM_CHECKLIST_URL || 'https://script.google.com/macros/s/AKfycbwAGLjEDNVAJk9nGujpVd6hTl3QY9Ss9Wl0Sm14TqCHBhdAFEPglhcXSzoN7ktSQjoa/exec');

  function n(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function chave(c) {   // VP-313 = VPL-313 (só o tipo V/R + número)
    var s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), m = s.match(/^([A-Z]+)0*(\d+)$/);
    if (!m) return s; var p = m[1].charAt(0); return (p === 'R' ? 'R' : p === 'V' ? 'V' : p) + m[2];
  }

  // ── item de segurança ──
  // A lista vem da Configuração (script do Check List, regra "seguranca_itens", editável na Manutenção ⚙).
  // Formato: uma linha por item — "Nome: palavra, palavra". Sem servidor/script antigo: vale a lista padrão abaixo.
  var PADRAO = 'Iluminação: farol, lanterna, luz de freio, luz de ré, luz de placa, luz lateral, luz traseira, delimitadora, lâmpada, seta, pisca, iluminação, vigia\n'
    + 'Freio: freio, lona, tambor, pastilha, cuíca, servo freio, catraca\n'
    + 'Quinta roda: quinta roda, 5ª roda, pino rei, engate\n'
    + 'Pneu: pneu, estepe, careca';
  var REGRAS = [], TEXTO = '';
  function esc(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function definir(texto) {
    var regras = [];
    String(texto || '').replace(/\r/g, '').split('\n').forEach(function (l) {
      var i = l.indexOf(':'); if (i <= 0) return;
      var nome = l.slice(0, i).trim(), pal = l.slice(i + 1).split(',').map(function (w) { return n(w).replace(/\s+/g, ' ').trim(); }).filter(function (w) { return w.length >= 2; });
      if (!nome || !pal.length) return;
      // a palavra precisa começar no início de uma palavra do texto ("seta" não pega "assetado")
      regras.push([nome, new RegExp('(^|[^a-z0-9])(' + pal.map(function (w) { return esc(w).replace(/ /g, '\\s+'); }).join('|') + ')')]);
    });
    if (!regras.length) return false;
    REGRAS = regras; TEXTO = String(texto); return true;
  }
  definir(PADRAO);
  try { var _c = JSON.parse(localStorage.getItem('twm_seg_itens') || 'null'); if (_c && _c.texto) definir(_c.texto); } catch (e) {}
  var lendoLista = null, listaTs = 0;
  function carregarLista() {
    if (Date.now() - listaTs < 600000) return Promise.resolve(TEXTO);
    if (lendoLista) return lendoLista;
    lendoLista = fetch(CL_URL + '?action=cfgchk_publico&_=' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      lendoLista = null; listaTs = Date.now();
      if (j && j.ok && j.seguranca && definir(j.seguranca)) { try { localStorage.setItem('twm_seg_itens', JSON.stringify({ts: Date.now(), texto: j.seguranca})); } catch (e) {} }
      return TEXTO;
    }).catch(function () { lendoLista = null; return TEXTO; });
    return lendoLista;
  }
  var NAO_E_DEFEITO = /itens? critic|\bic\b|vistoria|calibrag|rodizio/;
  function seguranca(desc, tipo) {
    var d = n(String(desc || '').replace(/^\s*\[[^\]]+\]\s*/, ''));
    if (!d || NAO_E_DEFEITO.test(d)) return '';
    for (var i = 0; i < REGRAS.length; i++) if (REGRAS[i][1].test(d)) return REGRAS[i][0];
    var t = n(tipo);
    if (/freio/.test(t)) return 'Freio';
    return '';
  }

  // ── programação da logística (mesma leitura do Status Logístico) ──
  function parseCsv(txt) {
    var rows = [], lines = String(txt || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n'), headers = [];
    for (var li = 0; li < lines.length; li++) {
      var line = lines[li]; if (!line.trim()) continue;
      var cols = [], cur = '', inQ = false;
      for (var i = 0; i < line.length; i++) { var c = line[i]; if (c === '"') inQ = !inQ; else if (c === ',' && !inQ) { cols.push(cur.trim()); cur = ''; } else cur += c; }
      cols.push(cur.trim());
      if (li === 0) { headers = cols; continue; }
      if (!cols[7] && !cols[11]) continue;
      var o = {}; headers.forEach(function (h, k) { o[h] = cols[k] || ''; }); rows.push(o);
    }
    return rows;
  }
  function dataHora(s) {
    var t = String(s || '').trim(); if (!t) return 0;
    var m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[\s,]+(\d{1,2}):(\d{2}))?/);
    if (m) return new Date(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
    var d = Date.parse(t); return isNaN(d) ? 0 : d;
  }
  function situacaoDoStatus(raw) {
    var s = n(raw).toUpperCase();
    if (/CARREGADO/.test(s)) return 'carregado';
    if (/PROGRAMADO/.test(s)) return 'programado';
    if (/DESCARREG|DESCARGA/.test(s)) return 'descarregando';
    if (/VOLTANDO|RETORN/.test(s)) return 'voltando';
    if (/A CAMINHO|VIAGEM/.test(s)) return 'viagem';
    if (/GARAGEM|DISPONIVEL/.test(s) || !s) return 'base';
    return 'base';
  }
  function listaCarretas(txt) {
    var pre = ''; return String(txt || '').split(/[\/,;+]/).map(function (s) { return s.trim(); }).filter(Boolean).map(function (s) {
      var m = s.match(/^([A-Za-z]{1,4})\s*-?\s*\d/); if (m) { pre = m[1].toUpperCase(); return s; }
      return (/^\d+$/.test(s) && pre) ? pre + '-' + s : s;
    });
  }

  var prog = null, progTs = 0, carregando = null;
  function ler(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function carregar() {
    if (prog && Date.now() - progTs < 120000) return Promise.resolve(prog);
    if (carregando) return carregando;
    var pCsv = fetch(CSV_URL + '&_=' + Date.now()).then(function (r) { if (!r.ok) throw new Error('csv'); return r.text(); });
    var pFrota = fetch(CL_URL + '?action=getFrotasChecklist&modulo=STATUSLOGISTICO&_=' + Date.now()).then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok && Array.isArray(j.frotas)) { try { localStorage.setItem('twm_mapa_placas', JSON.stringify(j.frotas)); } catch (e) {} return j.frotas; } throw new Error('frota'); })
      .catch(function () { var c = ler('twm_mapa_placas'); return Array.isArray(c) ? c : []; });
    var pLista = carregarLista().catch(function () { return null; });
    carregando = Promise.all([pCsv, pFrota, pLista]).then(function (r) {
      var linhas = parseCsv(r[0]), frotas = r[1] || [];
      var placaVP = {}, vpCar = {};
      frotas.forEach(function (f) { if (!f || !f.vp) return; if (f.placa) placaVP[String(f.placa).toUpperCase().replace(/[^A-Z0-9]/g, '')] = String(f.vp).trim(); vpCar[chave(f.vp)] = listaCarretas(f.carreta); });
      var m = {};
      linhas.forEach(function (row) {
        var placa = String(row['CAVALO/BI-TRI'] || row['CAVALO'] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        var vp = placaVP[placa] || placa; if (!vp) return;
        var st = situacaoDoStatus(row['STATUS']), carreg = dataHora(row['CARREGAMENTO'] || row['AGENDAMENTO']);
        if (st === 'base' && carreg && carreg > Date.now() - 6 * 3600000) st = 'programado';   // na garagem com carregamento marcado
        var info = {situacao: st, carreg: carreg, status: String(row['STATUS'] || ''), cavalo: vp,
          motorista: String(row['MOTORISTA'] || '').trim(), rota: String(row['ROTA'] || '').trim(), cliente: String(row['CLIENTE RECEBEDOR'] || '').trim(),
          carretas: [].concat(listaCarretas(row['CARRETA 1']), listaCarretas(row['CARRETA 2']))};
        var alvos = [vp].concat(vpCar[chave(vp)] || [], listaCarretas(row['CARRETA 1']), listaCarretas(row['CARRETA 2']));
        alvos.forEach(function (a) { var k = chave(a); if (k && !m[k]) m[k] = info; });
      });
      prog = m; progTs = Date.now(); carregando = null;
      try { localStorage.setItem('twm_prog_cache', JSON.stringify({ts: progTs, m: m})); } catch (e) {}
      return m;
    }).catch(function () {
      carregando = null;
      var c = ler('twm_prog_cache');   // sem rede: última programação lida (até 12 h)
      if (c && c.m && typeof c.m === 'object' && Date.now() - (+c.ts || 0) < 12 * 3600000) { prog = c.m; progTs = Date.now() - 60000; return prog; }
      prog = prog || {}; return prog;
    });
    return carregando;
  }

  function fmtCarreg(t) { if (!t) return ''; var d = new Date(t), z = function (x) { return (x < 10 ? '0' : '') + x; }, h = new Date(); h.setHours(0, 0, 0, 0);
    var dia = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - h) / 86400000);
    return (dia === 0 ? 'hoje' : dia === 1 ? 'amanhã' : z(d.getDate()) + '/' + z(d.getMonth() + 1)) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  var NOME_SIT = {carregado: 'carregado', programado: 'programado', viagem: 'em viagem', descarregando: 'descarregando', voltando: 'voltando', base: 'na base'};

  // situação de um conjunto ("VP-183 RB-175/176") — programação + GPS (gpsPorFrota da tela, se houver)
  function situacao(codigos, gps) {
    var mp = prog || {}, melhor = null, ordem = {carregado: 0, programado: 1, viagem: 2, descarregando: 3, voltando: 4, base: 5};
    (codigos || []).forEach(function (c) { var i = mp[chave(c)]; if (i && (!melhor || ordem[i.situacao] < ordem[melhor.situacao])) melhor = i; });
    var r = melhor ? {situacao: melhor.situacao, carreg: melhor.carreg} : {situacao: '', carreg: 0};
    // GPS do celular: na base de verdade / voltando (quando a programação não diz nada mais forte)
    if (gps && (!r.situacao || r.situacao === 'base' || r.situacao === 'viagem')) {
      for (var i = 0; i < (codigos || []).length; i++) {
        var g = gps(codigos[i]); if (!g || (g.minutos_atras != null && g.minutos_atras > 30)) continue;
        if (g.sentido === 'base') { r.situacao = r.situacao === 'viagem' ? r.situacao : 'base'; r.gpsBase = true; break; }
        if (g.sentido === 'voltando' && r.situacao !== 'carregado') { r.situacao = 'voltando'; r.eta = g.eta_garagem; break; }
      }
    }
    return r;
  }

  // servicos = [{descricao, tipo}] em aberto; codigos = equipamentos do card
  function avaliar(codigos, servicos, gps) {
    var itens = [];
    (servicos || []).forEach(function (s) { var x = seguranca(s.descricao, s.tipo); if (x && itens.indexOf(x) < 0) itens.push(x); });
    var sit = situacao(codigos, gps), s = sit.situacao, seg = itens.length > 0;
    var nivel = 4;
    if (seg && (s === 'carregado' || s === 'programado')) nivel = 1;
    else if (seg) nivel = 2;
    else if (s === 'carregado' || s === 'programado' || s === 'base' || s === 'voltando') nivel = 3;
    var onde = s ? (NOME_SIT[s] || s) + (s === 'programado' || s === 'carregado' ? (sit.carreg ? ' ' + fmtCarreg(sit.carreg) : '') : '') + (s === 'voltando' && sit.eta != null ? ' (chega em ' + sit.eta + ' min)' : '') : '';
    var rot = nivel === 1 ? '🔴 URGENTE' : nivel === 2 ? '🟠 Segurança' : nivel === 3 ? '🟡 ' + (s === 'base' ? 'Na base' : s === 'voltando' ? 'Voltando' : 'Programado') : '';
    return {nivel: nivel, rotulo: rot, itens: itens, situacao: s, onde: onde, carreg: sit.carreg,
      bloqueia: seg,                                    // bloqueia carregamento (para a logística)
      texto: !rot ? '' : nivel === 3 ? '🟡 ' + (onde ? onde.charAt(0).toUpperCase() + onde.slice(1) : 'Atenção')
                      : rot + (itens.length ? ' · ' + itens.join(', ') : '') + (onde ? ' · ' + onde : '')};
  }

  // ── equipamento "igual" para sugestão de troca (usa o Cadastro Único: OPERACAO e MARCA_MODELO) ──
  // Mesma família de operação (bitrem / trucado / LS / bitruck / vanderléia), mesmos eixos e, para carreta, mesmo produto (claro × escuro).
  // Reserva ("RESERVAS - 7 e 9 EIXOS PRODUTO CLARO") serve para qualquer família com o mesmo produto e eixos.
  function classe(it) {
    it = it || {};
    var op = n(it.operacao).toUpperCase(), mm = n(it.marca_modelo).toUpperCase(), carreta = /CARRETA/.test(n(it.tipo).toUpperCase());
    var fam = [];
    if (/BI ?-? ?TRUCK/.test(op)) fam.push('BITRUCK');
    else if (/BITRE[MN]|BI-TRE[MN]/.test(op)) fam.push('BITREM');
    if (/TRUCAD/.test(op)) fam.push('TRUCADO');
    if (/(^|[^A-Z])LS([^A-Z]|$)/.test(op)) fam.push('LS');
    if (/VANDE?R?L?EIA|VANDELEIA/.test(op)) fam.push('VANDERLEIA');
    var eixos = [], me = op.match(/((?:\d+\s*(?:\/|E|,)?\s*)+)EIXO/);
    if (me) (me[1].match(/\d+/g) || []).forEach(function (x) { eixos.push(+x); });
    var mt = mm.match(/(^|[^\d])(\d)X(\d)(?!\d)/), tr = mt ? mt[2] + 'X' + mt[3] : '';
    var modelo = (mm.indexOf('/') >= 0 ? mm.split('/').slice(1).join('/') : mm).replace(/\s+/g, ' ').trim();
    return {carreta: carreta, reserva: /RESERVA/.test(op), produto: /ESCURO/.test(op) ? 'ESCURO' : (/CLARO/.test(op) ? 'CLARO' : ''),
      fam: fam, eixos: eixos, tracao: tr, modelo: modelo, temOp: !!(fam.length || eixos.length)};
  }
  function cruza(a, b) { if (!a.length || !b.length) return true; for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true; return false; }
  // a = equipamento com defeito, b = candidato. Sem informação suficiente = não sugere (melhor não sugerir do que sugerir errado).
  function compativel(a, b) {
    var A = classe(a), B = classe(b);
    if (A.carreta !== B.carreta) return false;
    if (A.temOp && B.temOp) {
      if (A.carreta && A.produto && B.produto && A.produto !== B.produto) return false;
      if (!A.eixos.length || !B.eixos.length || !cruza(A.eixos, B.eixos)) return false;
      if (!A.reserva && !B.reserva && !cruza(A.fam, B.fam)) return false;
      if (!A.carreta && A.tracao && B.tracao && A.tracao !== B.tracao) return false;
      return true;
    }
    if (A.carreta) return !!(A.modelo && A.modelo === B.modelo);
    return !!(A.modelo && A.modelo === B.modelo && A.tracao === B.tracao);
  }

  global.TWMPrio = {seguranca: seguranca, carregar: carregar, situacao: situacao, avaliar: avaliar, chave: chave,
    lista: function () { return TEXTO; },
    // um item por cavalo da programação (para o assistente: quantos em viagem, carregados, programados…)
    programacao: function () { var vistos = {}, out = []; Object.keys(prog || {}).forEach(function (k) { var i = prog[k]; if (i && i.cavalo && !vistos[i.cavalo]) { vistos[i.cavalo] = 1; out.push(i); } }); return out; }, padrao: PADRAO, definir: definir, carregarLista: carregarLista,
    nomes: function () { return REGRAS.map(function (r) { return r[0]; }); }, classe: classe, compativel: compativel, versao: 2};
})(window);
