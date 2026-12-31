/* ============================================================
   TWM DataLink · VENCIMENTOS DE DOCUMENTOS E CERTIFICADOS
   ------------------------------------------------------------
   Lê a lista do módulo Documentação (aba DOCUMENTOS, só leitura) e monta,
   para cada equipamento (cavalo ou carreta), os vencimentos:
   CIV, CIPP, Cronotacógrafo, Licença IBAMA, CRLV e outros com validade.

   A data vem do campo Validade do documento; se estiver vazio, vem do
   nome do arquivo (ex.: "CIV RMO-0H36 02-02-2027.pdf"). O CRLV vale pelo
   ano do exercício ("CRLV 2026"). De cada tipo fica o documento mais novo.

   Documento novo anexado aparece sozinho: a lista é relida a cada 10 min
   (e na hora, quando o envio é feito pelo próprio módulo Documentação).

   Uso: TWMVenc.carregar().then(function(d){ TWMVenc.doEquip('VP-183') ... })
   ============================================================ */
(function (g) {
  'use strict';
  // 1º o endereço atual do módulo; se ele não responder JSON, as implantações anteriores (mesma planilha)
  var URLS = [
    'https://script.google.com/macros/s/AKfycbyqBGwcTGQaByUtEotWgkv_oiLGOAG7G0noYw8ajPYleKz-q2F3AfpHSPs_kcj-feGPzA/exec',
    'https://script.google.com/macros/s/AKfycbxjkcMq_vb7LVDEswagv8XPlpujjNg_AzwKeDn_Qcq0jpXZlInQ3Lto3Bk3k8SLI_hSlg/exec',
    'https://script.google.com/macros/s/AKfycbyY_Yl4IHyvUwtaXPoMWG4mkwkGW8nD36_XLNeeR1O9ncq6UXZDIo841WIGNpKwkoI-AA/exec'
  ];
  var CACHE_KEY = 'twm_venc_v1', VALIDADE_MS = 10 * 60000;
  var CATS = [
    {id: 'CIV',   nome: 'CIV',            tipo: 'CIV',  re: /\bCIV\b/},
    {id: 'CIPP',  nome: 'CIPP',           tipo: 'CIPP', re: /\bCIPP\b/},
    {id: 'CRONO', nome: 'Cronotacógrafo', re: /CRONO|TACOGRAF|\bCVT\b|CERTIFICADO[ _-]*PRELIMINAR|\bCONO\b/},
    {id: 'IBAMA', nome: 'Licença IBAMA',  re: /IBAMA/},
    {id: 'CRLV',  nome: 'CRLV',           tipo: 'CRLV', re: /CRLV|CRVL/}
  ];
  var memo = null, pedido = null;

  function semAcento(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
  function chaveFrota(c) {
    var k = semAcento(c).replace(/[^A-Z0-9]/g, ''), m = k.match(/^(VP|RB)L?(\d+)$/);
    if (m) return m[1] + (+m[2]);
    m = k.match(/^(VA|RA)(\d+)$/); return m ? m[1] + (+m[2]) : '';
  }
  function chavePlaca(p) { var k = semAcento(p).replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(k) ? k : ''; }
  function isoHoje() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function diasAte(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return null;
    var h = new Date(); h.setHours(0, 0, 0, 0);
    return Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - h) / 86400000);
  }
  // data no nome: 02-02-2027 · 30-12-26 · 05.10.2027 · 5/10/27
  function dataDoNome(nome) {
    var s = String(nome || ''), re = /(?:^|[^\d])(\d{1,2})[-./_](\d{1,2})[-./_](\d{4}|\d{2})(?!\d)/g, m, ult = '';
    while ((m = re.exec(s))) {
      var d = +m[1], mes = +m[2], a = m[3].length === 2 ? 2000 + (+m[3]) : +m[3];
      if (d >= 1 && d <= 31 && mes >= 1 && mes <= 12 && a >= 2015 && a <= 2045) ult = a + '-' + String(mes).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
    return ult;
  }
  function anoDoNome(nome) { var m = String(nome || '').match(/(?:^|[^\d])(20[2-4]\d)(?!\d)/); return m ? +m[1] : 0; }
  function equipDe(valor) {
    var t = semAcento(valor).split(/[\s|/]+/).filter(Boolean), fr = '', pl = '';
    t.forEach(function (x) { if (!fr && /^(VP|VPL|VA|RB|RBL|RA)-?\d+$/.test(x)) fr = x.replace(/^([A-Z]+)(\d)/, '$1-$2'); if (!pl && chavePlaca(x)) pl = x; });
    if (!fr && !pl) { var k = chavePlaca(String(valor).replace(/\s+/g, '')); if (k) pl = k; }
    return {frota: fr, placa: pl, chave: fr ? 'F:' + chaveFrota(fr) : (pl ? 'P:' + chavePlaca(pl) : ''), rotulo: String(valor || '').trim()};
  }
  function categoria(d) {
    var tipo = semAcento(d.tipo), nome = semAcento(d.nomeArquivo || d.nome || '');
    for (var i = 0; i < CATS.length; i++) {
      var c = CATS[i];
      if ((c.tipo && tipo === c.tipo && (c.id !== 'CRLV' || !/CRONO|CIV|CIPP/.test(nome))) || c.re.test(nome)) return c;
    }
    return null;
  }
  function statusDe(dias) { return dias == null ? 'sem' : dias < 0 ? 'vencido' : dias <= 30 ? 'vence' : dias <= 60 ? 'atencao' : 'ok'; }

  function montar(docs) {
    var porChave = {}, anoAtual = new Date().getFullYear();
    (docs || []).forEach(function (d) {
      if (semAcento(d.vinculoTipo || 'FROTA') !== 'FROTA') return;
      var eq = equipDe(d.vinculoValor || d.vinculo); if (!eq.chave) return;
      var cat = categoria(d), nomeArq = String(d.nomeArquivo || d.nome || '');
      var validade = /^\d{4}-\d{2}-\d{2}$/.test(String(d.validade || '')) ? d.validade : dataDoNome(nomeArq);
      var item = {cat: '', nome: '', validade: validade, dias: null, status: 'sem', arquivo: nomeArq, url: d.url || '', exercicio: 0, enviado: String(d.dataUpload || '')};
      if (cat && cat.id === 'CRLV' && !validade) {
        var ano = anoDoNome(nomeArq); if (!ano) return;
        item.exercicio = ano;
        item.status = ano >= anoAtual ? 'ok' : (ano === anoAtual - 1 ? 'atencao' : 'vencido');
        item.texto = 'Exercício ' + ano + (ano < anoAtual ? ' · licenciar ' + anoAtual : '');
      } else {
        if (!validade) return;                                   // sem data nenhuma: não entra no quadro de vencimentos
        item.dias = diasAte(validade); item.status = statusDe(item.dias);
      }
      if (cat) { item.cat = cat.id; item.nome = cat.nome; }
      else {
        var base = nomeArq.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\d{1,2}[-./_]\d{1,2}[-./_]\d{2,4}/g, ' ').replace(/[A-Z]{3}-?\d[A-Z0-9]\d{2}/gi, ' ').replace(/\b(VP|VPL|VA|RB|RBL|RA)-?\d+\b/gi, ' ').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (semAcento(d.tipo) === 'NOTA_CARGA' || /^NF\b|NOTA FISCAL/i.test(base)) base = 'Nota fiscal';
        item.cat = 'OUTRO:' + semAcento(base).split(' ').slice(0, 2).join(' ');
        item.nome = base || 'Outro documento';
      }
      var e = porChave[eq.chave] || (porChave[eq.chave] = {frota: eq.frota, placa: eq.placa, chave: eq.chave, rotulo: eq.rotulo, itens: {}});
      if (!e.frota && eq.frota) e.frota = eq.frota; if (!e.placa && eq.placa) e.placa = eq.placa;
      var atual = e.itens[item.cat];
      var maisNovo = !atual || (item.validade && (!atual.validade || item.validade > atual.validade)) || (!item.validade && item.exercicio > (atual.exercicio || 0));
      if (maisNovo) e.itens[item.cat] = item;
    });
    var ordem = {vencido: 0, vence: 1, atencao: 2, ok: 3, sem: 4}, lista = [];
    Object.keys(porChave).forEach(function (k) {
      var e = porChave[k];
      e.lista = Object.keys(e.itens).map(function (c) { return e.itens[c]; }).sort(function (a, b) {
        return (ordem[a.status] - ordem[b.status]) || ((a.dias == null ? 99999 : a.dias) - (b.dias == null ? 99999 : b.dias));
      });
      e.pior = e.lista.length ? e.lista[0].status : 'sem';
      e.vencidos = e.lista.filter(function (i) { return i.status === 'vencido'; }).length;
      e.vencendo = e.lista.filter(function (i) { return i.status === 'vence'; }).length;
      lista.push(e);
      if (e.frota && e.placa) porChave['P:' + chavePlaca(e.placa)] = e;   // acha pela placa também
    });
    return {porChave: porChave, lista: lista, atualizado: Date.now()};
  }

  function buscarUrl(i) {
    if (i >= URLS.length) return Promise.reject(new Error('Documentação não respondeu'));
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null, to = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 25000);
    return fetch(URLS[i] + '?action=getDocumentos&_=' + Date.now(), ctl ? {cache: 'no-store', signal: ctl.signal} : {cache: 'no-store'})
      .then(function (r) { return r.text(); })
      .then(function (t) { clearTimeout(to); var j = JSON.parse(t); if (!j || !j.ok || !Array.isArray(j.documentos)) throw new Error('resposta'); return j.documentos; })
      .catch(function () { clearTimeout(to); return buscarUrl(i + 1); });
  }
  function lerCache() { try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return c && Array.isArray(c.docs) ? c : null; } catch (e) { return null; } }
  function gravarCache(docs) { try { localStorage.setItem(CACHE_KEY, JSON.stringify({t: Date.now(), docs: docs})); } catch (e) {} }

  // devolve logo o que tem guardado (se tiver) e relê em segundo plano quando passou de 10 min
  function carregar(forcar) {
    if (!memo) { var c = lerCache(); if (c) { memo = montar(c.docs); memo.t = c.t; } }
    var velho = !memo || forcar || (Date.now() - (memo.t || 0) > VALIDADE_MS);
    if (velho && !pedido) {
      pedido = buscarUrl(0).then(function (docs) { gravarCache(docs); memo = montar(docs); memo.t = Date.now(); pedido = null; return memo; })
        .catch(function (e) { pedido = null; if (memo) return memo; throw e; });
    }
    if (memo && !forcar) return Promise.resolve(memo);
    return pedido || Promise.resolve(memo);
  }
  function doEquip(codigo) {
    if (!memo) return null;
    var f = chaveFrota(codigo), p = chavePlaca(codigo);
    return (f && memo.porChave['F:' + f]) || (p && memo.porChave['P:' + p]) || null;
  }
  function limpar() { memo = null; try { localStorage.removeItem(CACHE_KEY); } catch (e) {} }
  function dataBr(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function textoItem(i) {
    if (i.exercicio && !i.validade) return i.texto;
    if (i.dias == null) return dataBr(i.validade);
    return dataBr(i.validade) + ' · ' + (i.dias < 0 ? 'vencido há ' + (-i.dias) + (i.dias === -1 ? ' dia' : ' dias') : i.dias === 0 ? 'vence hoje' : 'vence em ' + i.dias + (i.dias === 1 ? ' dia' : ' dias'));
  }

  // ── Visualizador flutuante do documento (mesma visualização do módulo Documentação: prévia do Drive) ──
  // Uso: TWMVenc.verDoc(url, 'CIV · VP-458'). Botão voltar do celular fecha; "Abrir fora" abre no Drive.
  var viewer = null, viewerHist = false;
  function driveId(url) {
    var m = String(url || '').match(/\/d\/([-\w]{25,})/) || String(url || '').match(/[?&]id=([-\w]{25,})/) || String(url || '').match(/([-\w]{25,})/);
    return m ? m[1] : '';
  }
  function montarViewer() {
    if (viewer) return viewer;
    var st = document.createElement('style');
    st.setAttribute('data-twm-cor', 'manter');
    st.textContent =
      '.twmdoc-fundo{position:fixed;inset:0;z-index:99990;background:rgba(15,23,42,.62);display:none;align-items:center;justify-content:center;padding:calc(env(safe-area-inset-top,0px) + 14px) 10px calc(env(safe-area-inset-bottom,0px) + 14px)}' +
      '.twmdoc-fundo.on{display:flex;animation:twmdocIn .18s ease-out}' +
      '@keyframes twmdocIn{from{opacity:0}to{opacity:1}}' +
      '.twmdoc-card{width:100%;max-width:900px;height:100%;background:#fff;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.45)}' +
      '.twmdoc-bar{display:flex;align-items:center;gap:8px;padding:10px 10px 10px 14px;background:#fff;border-bottom:1px solid #E5E9F0;flex-shrink:0}' +
      '.twmdoc-tit{flex:1;min-width:0;font:700 15px/1.2 Inter,-apple-system,Segoe UI,sans-serif;color:#14201B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.twmdoc-ext{font:600 12px Inter,-apple-system,Segoe UI,sans-serif;color:#2B4C8C;text-decoration:none;border:1px solid #D8DEE7;border-radius:9px;padding:7px 10px;white-space:nowrap}' +
      '.twmdoc-x{width:36px;height:36px;border-radius:10px;border:1px solid #D8DEE7;background:#F6F7FA;color:#14201B;font-size:18px;line-height:1;cursor:pointer;flex-shrink:0}' +
      '.twmdoc-corpo{flex:1;position:relative;background:#525659}' +
      '.twmdoc-corpo iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#525659}' +
      '.twmdoc-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#E5E7EB;font:14px Inter,-apple-system,sans-serif;pointer-events:none}';
    document.head.appendChild(st);
    viewer = document.createElement('div');
    viewer.className = 'twmdoc-fundo';
    viewer.setAttribute('data-twm-cor', 'manter');
    viewer.innerHTML = '<div class="twmdoc-card" role="dialog" aria-modal="true">' +
      '<div class="twmdoc-bar"><div class="twmdoc-tit"></div><a class="twmdoc-ext" target="_blank" rel="noopener">Abrir fora ↗</a>' +
      '<button class="twmdoc-x" type="button" aria-label="Fechar">✕</button></div>' +
      '<div class="twmdoc-corpo"><div class="twmdoc-load">⏳ Carregando documento…</div><iframe title="Documento" allow="autoplay"></iframe></div></div>';
    document.body.appendChild(viewer);
    viewer.querySelector('.twmdoc-x').onclick = fecharDoc;
    viewer.addEventListener('click', function (ev) { if (ev.target === viewer) fecharDoc(); });
    window.addEventListener('popstate', function () { if (viewer && viewer.classList.contains('on')) { viewerHist = false; fecharUI(); } });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && viewer && viewer.classList.contains('on')) fecharDoc(); });
    return viewer;
  }
  function fecharUI() {
    if (!viewer) return;
    viewer.classList.remove('on');
    var f = viewer.querySelector('iframe'); if (f) f.src = 'about:blank';
  }
  function fecharDoc() {
    if (viewerHist) { viewerHist = false; try { history.back(); return; } catch (e) {} }
    fecharUI();
  }
  function verDoc(url, titulo) {
    url = String(url || '').trim();
    if (!url) return false;
    var id = driveId(url);
    if (!id || !/drive\.google|docs\.google|googleusercontent/.test(url) && !/^[-\w]{25,}$/.test(url)) { try { window.open(url, '_blank'); } catch (e) {} return true; }
    var v = montarViewer();
    v.querySelector('.twmdoc-tit').textContent = titulo || 'Documento';
    v.querySelector('.twmdoc-ext').href = 'https://drive.google.com/file/d/' + id + '/view';
    var load = v.querySelector('.twmdoc-load'), fr = v.querySelector('iframe');
    load.style.display = 'flex';
    fr.onload = function () { load.style.display = 'none'; };
    fr.src = 'https://drive.google.com/file/d/' + id + '/preview';
    v.classList.add('on');
    if (!viewerHist) { try { history.pushState({twmDoc: 1}, ''); viewerHist = true; } catch (e) {} }
    return true;
  }

  g.TWMVenc = {carregar: carregar, doEquip: doEquip, limpar: limpar, textoItem: textoItem, dataBr: dataBr, verDoc: verDoc, fecharDoc: fecharDoc,
               _montar: montar, _dataDoNome: dataDoNome, _equipDe: equipDe, chaveFrota: chaveFrota, chavePlaca: chavePlaca};
})(window);
