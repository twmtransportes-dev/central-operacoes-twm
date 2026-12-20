/* TWM DataLink — LAVAGEM LIGADA À MANUTENÇÃO (apagar junto)                    v1.0
   Quando uma O.S. (ou o serviço de lavagem dela) é apagada na Manutenção ou desfeita no TWM IA,
   a lavagem NÃO aconteceu: o registro "LAVAGEM E MANUTENÇÃO · <O.S.>" sai do Indicador de lavagem.

   TWMLavSync.apagarOS('OS-XXXX')               → apaga todas as lavagens dessa O.S.
   TWMLavSync.apagarOS('OS-XXXX', ['RB-175'])   → só as desses equipamentos
   TWMLavSync.descarregar()                     → manda o que ficou na fila (sem internet / script antigo)

   Funciona com o script ANTIGO da Lavagem: o pedido fica guardado na fila do aparelho e é enviado
   sozinho quando o script novo (ping com lavagem >= 3) estiver implantado. Nunca apaga lavagem
   registrada à mão no módulo Lavagem (o script só apaga linhas que vieram da Manutenção). */
(function (global) {
  'use strict';
  if (global.TWMLavSync) return;
  var URL_LAV = 'https://script.google.com/macros/s/AKfycbyFNu9uwXzH-lXroOuIwVKzHJVFwSraTnqUeNRkE8BGJhZLK7Z1aZbn83gI32e4kqCS7g/exec';
  var FILA = 'twm_lav_apagar_fila', FILA_REG = 'twm_lav_fila_manut', LOCAL = 'twm_lav_reg';

  function ler(k) { try { return JSON.parse(localStorage.getItem(k) || '[]') || []; } catch (e) { return []; } }
  function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function chave(f) { var C = global.TWMCod; return C ? C.chave(f) : String(f || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(VP|RB)L/, '$1'); }
  function daOS(r, os, frotas) {
    var lj = String(r && r.lavajato || '').toUpperCase();
    if (lj.indexOf('LAVAGEM E MANUTEN') !== 0) return false;
    var m = lj.match(/OS-[A-Z0-9]+/); if (!m || m[0] !== os) return false;
    if (!frotas || !frotas.length) return true;
    var k = chave(r.frota);
    return frotas.some(function (f) { return chave(f) === k; });
  }

  function apagarOS(osId, frotas) {
    var os = String(osId || '').trim().toUpperCase(); if (!/^OS-[A-Z0-9]{4,}$/.test(os)) return 0;
    frotas = (frotas || []).filter(Boolean);
    // 1) se a lavagem ainda nem tinha subido, só sai da fila de envio
    var fr = ler(FILA_REG), n0 = fr.length; fr = fr.filter(function (r) { return !daOS(r, os, frotas); }); gravar(FILA_REG, fr);
    // 2) some na hora do módulo Lavagem deste aparelho
    var lr = ler(LOCAL), n1 = lr.length; lr = lr.filter(function (r) { return !daOS(r, os, frotas); }); gravar(LOCAL, lr);
    // 3) apaga do Indicador (pode já ter subido)
    var f = ler(FILA); f.push({os: os, frotas: frotas.join(','), ts: Date.now()}); gravar(FILA, f);
    descarregar();
    return (n0 - fr.length) + (n1 - lr.length);
  }

  var enviando = false;
  function descarregar() {
    var f = ler(FILA); if (!f.length || enviando || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    enviando = true;
    fetch(URL_LAV + '?action=ping&_=' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !(j.lavagem >= 3)) { enviando = false; return; }   // script antigo: fica guardado até a implantação
      var item = f[0];
      return fetch(URL_LAV + '?' + new URLSearchParams({action: 'apagarLavagemOS', os: item.os, frotas: item.frotas || ''}).toString())
        .then(function (r) { return r.json(); }).then(function (k) {
          enviando = false;
          if (!k || !k.ok || typeof k.apagadas !== 'number') return;
          gravar(FILA, ler(FILA).filter(function (x) { return !(x.os === item.os && (x.frotas || '') === (item.frotas || '') && x.ts === item.ts); }));
          if (ler(FILA).length) setTimeout(descarregar, 400);
        });
    }).catch(function () { enviando = false; });
  }

  // lavagem desta O.S. ainda esperando para subir? (o módulo Lavagem não deve apagar o que está a caminho)
  function pendenteDeEnvio(r) {
    return ler(FILA_REG).some(function (x) { return chave(x.frota) === chave(r.frota) && x.data === r.data && String(x.lavajato || '') === String(r.lavajato || ''); });
  }

  global.TWMLavSync = {apagarOS: apagarOS, descarregar: descarregar, pendenteDeEnvio: pendenteDeEnvio, daOS: daOS, versao: 1};
  try { global.addEventListener('online', descarregar); } catch (e) {}
  setTimeout(descarregar, 3000);
})(window);
