/* TWM DataLink — CÓDIGOS DE EQUIPAMENTO À PROVA DE ERRO                     v1.0
   Carregado em todas as telas pelo twm-visual.js (mesmo com o visual antigo).

   Regra do DataLink: o mesmo equipamento escrito de jeitos diferentes é o MESMO equipamento.
     VP-462 = VPL-462 = vp462 = "VP 462" = VPL462      RB-98 = RBL-98 = rb98
     VA, RA e outros: só ignora hífen, espaço, maiúscula e zero à esquerda (VA-9183 = va9183)
   Dentro do DataLink pode ficar gravado como foi digitado.
   ⚠ Na abertura de O.S. no Globus (API) usar SEMPRE TWMCod.real(): o nome real do cadastro
     (VPL é VPL, VP é VP, RB/RBL/VA/RA como estão na planilha de equipamentos).

   Uso:
     TWMCod.chave('VPL-462')            → 'VP462'   (para comparar / usar como chave)
     TWMCod.igual('VP-462','vpl462')    → true
     TWMCod.formatar('vp462')           → 'VP-462'
     TWMCod.real('VP-462')              → 'VPL-462' se o cadastro tiver VPL-462 (senão 'VP-462')
     TWMCod.realTexto('VP462 RB1115')   → 'VPL-462 RB-1115'
     TWMCod.lista('VP183 RB175/176')    → ['VP-183','RB-175','RB-176']
     TWMCod.casa('VPL-462 ...', 'vp 462 freio') → true   (busca: cada palavra tem de aparecer)
   Nada aqui grava dados nem chama servidor. Se o cadastro não estiver no aparelho, real() só formata. */
(function (global) {
  'use strict';
  if (global.TWMCod) return;

  function semAcento(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  // código de equipamento? (letras + número)
  var RX_COD = /^([A-Za-z]{1,4})[\s-]*0*(\d{1,6})$/;

  function chave(c) {
    var k = semAcento(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
    var m = k.match(/^([A-Z]+?)L?0*(\d+)$/);
    if (m && (m[1] === 'VP' || m[1] === 'RB')) return m[1] + m[2];
    m = k.match(/^([A-Z]+)0*(\d+)$/);
    return m ? m[1] + m[2] : k;
  }
  function igual(a, b) { var x = chave(a); return !!x && x === chave(b); }
  function ehCodigo(c) { return RX_COD.test(String(c == null ? '' : c).trim()); }
  function formatar(c) {
    var s = String(c == null ? '' : c).trim(), m = s.match(RX_COD);
    return m ? m[1].toUpperCase() + '-' + m[2] : s.toUpperCase();
  }

  // ── cadastro guardado no aparelho (TWMFrota, ou a cópia do cadastro único, ou a frota da Lavagem) ──
  var mapa = null, mapaTs = 0;
  function montarMapa() {
    if (mapa && Date.now() - mapaTs < 60000) return mapa;
    var m = {};
    function por(cod) { cod = String(cod || '').trim().toUpperCase(); if (cod && ehCodigo(cod)) { var k = chave(cod); if (!m[k]) m[k] = formatar(cod); } }
    try { var d = global.TWMFrota && global.TWMFrota.dados && global.TWMFrota.dados(); if (d && d.itens) d.itens.forEach(function (it) { por(it.frota); }); } catch (e) {}
    try { var g = JSON.parse(localStorage.getItem('twm_cad_frota_v1') || 'null'); if (g && g.d && g.d.itens) g.d.itens.forEach(function (it) { por(it.frota); }); } catch (e) {}
    try { JSON.parse(localStorage.getItem('twm_lav_frotas') || '[]').forEach(function (f) { por(f && f.frota); }); } catch (e) {}
    mapa = m; mapaTs = Date.now();
    return m;
  }
  // nome real do cadastro (o que o Globus usa); se não achar, o código formatado
  function real(c) {
    if (!ehCodigo(c)) return String(c == null ? '' : c).trim();
    var m = montarMapa(), r = m[chave(c)];
    return r || formatar(c);
  }

  // "VP183 RB175/176" → ['VP-183','RB-175','RB-176'] (número solto herda as letras do anterior)
  function lista(txt) {
    var out = [], vistos = {}, pre = '';
    semAcento(txt).toUpperCase().split(/[\s,;\/+]+/).forEach(function (x) {
      x = x.replace(/[^A-Z0-9-]/g, ''); if (!x) return;
      var m = x.match(/^([A-Z]{1,4})-?0*(\d+)$/);
      if (m) { pre = m[1]; x = m[1] + '-' + m[2]; }
      else if (/^\d+$/.test(x) && pre) { x = pre + '-' + (+x); }
      else return;
      var k = chave(x); if (!vistos[k]) { vistos[k] = 1; out.push(x); }
    });
    return out;
  }
  // texto com um ou vários códigos → mesmo texto com os nomes reais ("VP462 RB1115" → "VPL-462 RB-1115")
  function realTexto(txt) {
    var cods = lista(txt);
    if (!cods.length) return String(txt == null ? '' : txt).trim();
    var partes = [], atual = null;
    cods.map(real).forEach(function (c) {
      var m = c.match(/^([A-Z]+)-(\d+)$/);
      if (!m) { partes.push(c); atual = null; return; }
      if (atual && atual.pre === m[1]) atual.nums.push(m[2]);
      else { atual = { pre: m[1], nums: [m[2]] }; partes.push(atual); }
    });
    return partes.map(function (p) { return typeof p === 'string' ? p : p.pre + '-' + p.nums.join('/'); }).join(' ');
  }

  // ── BUSCA: "vp462", "VPL 462", "462" acham "VPL-462"; várias palavras = todas têm de aparecer ──
  function textoBusca(t) {
    var base = semAcento(t).toLowerCase();
    var extra = lista(t).map(function (c) { return chave(c).toLowerCase(); }).join(' ');
    return base + ' ' + base.replace(/[\s-]+/g, '') + ' ' + extra;
  }
  function casa(texto, q) {
    var qs = String(q == null ? '' : q).trim(); if (!qs) return true;
    var h = textoBusca(texto);
    // junta "vp 462" → "vp462" para o código não ficar partido
    var toks = semAcento(qs).toLowerCase().replace(/\b([a-z]{1,4})[\s-]+(\d+)\b/g, '$1$2').split(/\s+/).filter(Boolean);
    return toks.every(function (t) {
      if (h.indexOf(t) >= 0) return true;
      return ehCodigo(t) && h.indexOf(chave(t).toLowerCase()) >= 0;
    });
  }

  global.TWMCod = { chave: chave, igual: igual, ehCodigo: ehCodigo, formatar: formatar, real: real,
    realTexto: realTexto, lista: lista, casa: casa, textoBusca: textoBusca, versao: 1 };
})(window);
