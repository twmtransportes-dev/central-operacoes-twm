/* TWM DataLink — CADASTRO ÚNICO DA FROTA (lado do app)            v1.0
   Todos os módulos perguntam aqui quais equipamentos devem aparecer.
   A lista vem do script "Check list frota" (action=cadastroFrota), que lê a
   planilha "TWM Cadastro de Frota" e as regras STATUS × módulo.

   Regras de segurança (nunca travar o módulo):
   • Se o cadastro não responder, o módulo usa a fonte antiga dele.
   • Equipamento que não está no cadastro NÃO é escondido.
   • A cópia guardada no aparelho só acelera; se estiver estragada, é ignorada.
   • Enquanto o cadastro não for ligado no script (cad_ativar), nada é filtrado.

   Uso:
     TWMFrota.pronto().then(function(d){ ... })           // dados (ou null)
     TWMFrota.filtrar(lista, 'LAVAGEM', function(x){ return x.frota; })
     TWMFrota.lista('ABASTECIMENTO', {tipos:['CAVALO','CAMINHÃO']})  // depois de pronto()
*/
(function (global) {
  'use strict';
  var URL_CAD = 'https://script.google.com/macros/s/AKfycbwAGLjEDNVAJk9nGujpVd6hTl3QY9Ss9Wl0Sm14TqCHBhdAFEPglhcXSzoN7ktSQjoa/exec';
  var CHAVE_LS = 'twm_cad_frota_v1';
  var dados = null, promessa = null, porChave = null;

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  // VP-185 ≡ VPL-185 ≡ vp185 ; RB-98 ≡ RBL-98
  function chave(c) {
    var k = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var m = k.match(/^([A-Z]+?)L?(\d+)$/);
    if (m && (m[1] === 'VP' || m[1] === 'RB')) return m[1] + (+m[2]);
    m = k.match(/^([A-Z]+)(\d+)$/);
    return m ? m[1] + (+m[2]) : k;
  }
  function chavePlaca(p) { return String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  function valido(d) { return d && d.ok && Array.isArray(d.itens); }
  function usar(d) {
    dados = d; porChave = {};
    d.itens.forEach(function (it) {
      porChave[chave(it.frota)] = it;
      if (it.placa) porChave['P:' + chavePlaca(it.placa)] = it;
    });
    return d;
  }
  function lerGuardado() {
    try {
      var g = JSON.parse(localStorage.getItem(CHAVE_LS) || 'null');
      if (g && valido(g.d)) return g.d;
    } catch (e) {}
    return null;
  }
  function guardar(d) { try { localStorage.setItem(CHAVE_LS, JSON.stringify({ts: Date.now(), d: d})); } catch (e) {} }

  function buscar() {
    return new Promise(function (ok) {
      var x;
      try { x = new XMLHttpRequest(); } catch (e) { ok(null); return; }
      x.timeout = 12000;
      x.open('GET', URL_CAD + '?action=cadastroFrota&_=' + Date.now(), true);
      x.onload = function () {
        var d = null;
        try { d = JSON.parse(x.responseText); } catch (e) {}
        if (valido(d)) { guardar(d); usar(d); ok(d); } else ok(null);
      };
      x.onerror = x.ontimeout = function () { ok(null); };
      try { x.send(); } catch (e) { ok(null); }
    });
  }

  // Carrega (uma vez por página). Responde com o cadastro novo, ou com o guardado
  // se o servidor demorar mais que 'espera' ms (padrão 3 s), ou null.
  function pronto(espera) {
    if (dados) return Promise.resolve(dados);
    var guardado = lerGuardado();
    if (!promessa) promessa = buscar();
    return new Promise(function (ok) {
      var feito = false;
      var fim = function (d) { if (feito) return; feito = true; if (!d && guardado) d = usar(guardado); ok(d || null); };
      promessa.then(fim);
      setTimeout(function () { fim(null); }, espera || 3000);
    });
  }

  function ativo() { return !!(dados && dados.ativo); }
  function item(codigo) { return porChave ? (porChave[chave(codigo)] || null) : null; }
  function itemPorPlaca(placa) { return porChave ? (porChave['P:' + chavePlaca(placa)] || null) : null; }

  // visível no módulo? (sem cadastro, cadastro desligado ou equipamento desconhecido = visível)
  function visivel(codigo, modulo) {
    if (!ativo()) return true;
    var it = item(codigo);
    if (!it || !Array.isArray(it.visivel_em)) return true;
    var m = norm(modulo);
    var conhecido = (dados.modulos || []).some(function (x) { return x.chave === m; });
    return !conhecido || it.visivel_em.indexOf(m) >= 0;
  }
  function filtrar(lista, modulo, pegaCodigo) {
    if (!Array.isArray(lista) || !ativo()) return lista;
    pegaCodigo = pegaCodigo || function (x) { return x && (x.frota || x.f || x.vp || x); };
    return lista.filter(function (x) { try { return visivel(pegaCodigo(x), modulo); } catch (e) { return true; } });
  }
  // Lista pronta do cadastro para um módulo. opc.tipos: ['CAVALO','CAMINHÃO','CARRETA'] · opc.propriedades: ['PRÓPRIO','LOCADO','AGREGADO']
  function lista(modulo, opc) {
    if (!ativo()) return null;
    opc = opc || {};
    var tipos = opc.tipos ? opc.tipos.map(norm) : null;
    var props = opc.propriedades ? opc.propriedades.map(norm) : null;
    return dados.itens.filter(function (it) {
      if (tipos && tipos.indexOf(norm(it.tipo)) < 0) return false;
      if (props && props.indexOf(norm(it.propriedade)) < 0) return false;
      return visivel(it.frota, modulo);
    });
  }

  global.TWMFrota = {
    pronto: pronto, ativo: ativo, item: item, itemPorPlaca: itemPorPlaca, visivel: visivel,
    filtrar: filtrar, lista: lista, chave: chave,
    dados: function () { return dados; }
  };
})(window);
