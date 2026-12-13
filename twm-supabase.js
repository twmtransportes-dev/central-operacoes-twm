/* TWM DataLink — envio paralelo para o Supabase (teste de fogo)
 * - NÃO substitui o Apps Script: grava uma cópia em paralelo.
 * - Desligado por padrão (ATIVO=false). Ligado só depois de criar as tabelas.
 * - Nunca bloqueia nem quebra a tela: qualquer erro é engolido e o item vai para uma fila local
 *   (twm_sb_fila) que é reenviada sozinha. Fila limitada (não cresce sem fim).
 * - Chave publishable: pública por desenho. A proteção é o RLS "somente inserir" no banco.
 */
(function(){
  var CFG = {
    ATIVO: true,
    URL:   'https://mgjenxvlgvjxwsxzkcon.supabase.co',
    KEY:   'sb_publishable_vXJHPkWKiLSSe7531UfFHw_wH0IbkqA',
    FILA_MAX: 300,
    TIMEOUT_MS: 15000
  };
  var FILA_KEY = 'twm_sb_fila';
  var enviando = false;

  function lerFila(){ try { return JSON.parse(localStorage.getItem(FILA_KEY)||'[]'); } catch(e){ return []; } }
  function gravarFila(f){
    try { localStorage.setItem(FILA_KEY, JSON.stringify(f)); }
    catch(e){ try { localStorage.setItem(FILA_KEY, JSON.stringify(f.slice(-50))); } catch(e2){} }
  }

  function postar(item){
    var ctrl = (typeof AbortController!=='undefined') ? new AbortController() : null;
    var t = ctrl ? setTimeout(function(){ ctrl.abort(); }, CFG.TIMEOUT_MS) : null;
    return fetch(CFG.URL + '/rest/v1/' + item.t, {
      method: 'POST',
      headers: {
        'apikey': CFG.KEY,
        'Authorization': 'Bearer ' + CFG.KEY,
        'Content-Type': 'application/json',
        // Só "inserir". (O "ignorar duplicado" fazia o banco exigir permissão de LEITURA, que o app não tem
        // de propósito, e o checklist era recusado. Duplicado agora volta 409, tratado como já gravado.)
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(item.d),
      signal: ctrl ? ctrl.signal : undefined,
      keepalive: true
    }).then(function(r){
      if (t) clearTimeout(t);
      // sucesso, ou duplicado (409) = já estava lá; 4xx de dado inválido não adianta repetir
      if (r.ok || r.status===409) return 'ok';
      if (r.status>=400 && r.status<500 && r.status!==408 && r.status!==429) {
        // guarda o motivo (últimos 20) para diagnóstico: localStorage twm_sb_erros
        try { r.text().then(function(tx){ try {
          var e = JSON.parse(localStorage.getItem('twm_sb_erros')||'[]');
          e.push({ em: new Date().toISOString(), tabela: item.t, status: r.status, msg: String(tx||'').slice(0,300) });
          localStorage.setItem('twm_sb_erros', JSON.stringify(e.slice(-20)));
        } catch(x){} }); } catch(x){}
        return 'descartar';
      }
      return 'tentar';
    }).catch(function(){ if (t) clearTimeout(t); return 'tentar'; });
  }

  function esvaziar(){
    if (!CFG.ATIVO || enviando || !navigator.onLine) return;
    var fila = lerFila();
    if (!fila.length) return;
    enviando = true;
    var restantes = [];
    var i = 0;
    (function prox(){
      if (i >= fila.length){ gravarFila(restantes); enviando = false; return; }
      var it = fila[i++];
      postar(it).then(function(res){
        if (res==='tentar') restantes.push(it);
        prox();
      });
    })();
  }

  function enfileirar(tabela, dados){
    try {
      if (!CFG.ATIVO) return;
      var f = lerFila();
      f.push({ t: tabela, d: dados, ts: Date.now() });
      if (f.length > CFG.FILA_MAX) f = f.slice(-CFG.FILA_MAX);
      gravarFila(f);
      setTimeout(esvaziar, 0);
    } catch(e){}
  }

  function txt(v){ return (v==null) ? '' : String(v); }

  window.TWMSB = {
    cfg: CFG,
    // checklist: obj = { id, veiculo, placa, motorista, km_atual, data_hora, ...resto }
    checklist: function(obj){
      try {
        if (!obj || !obj.id) return;
        enfileirar('checklists', {
          id: txt(obj.id).slice(0,80), veiculo: txt(obj.veiculo), placa: txt(obj.placa),
          motorista: txt(obj.motorista), km_atual: txt(obj.km_atual), data_hora: txt(obj.data_hora),
          payload: obj
        });
      } catch(e){}
    },
    os: function(tipo, os){
      try {
        if (!os) return;
        var id = txt(os.id || os.id_os);
        if (!id) return;
        enfileirar('manutencao_eventos', {
          os_id: id.slice(0,80), tipo: tipo, frota: txt(os.frota), status: txt(os.status), payload: os
        });
      } catch(e){}
    },
    pendencia: function(tipo, p){
      try {
        if (!p) return;
        var id = txt(p.id);
        if (!id) return;
        enfileirar('pendencia_eventos', { pend_id: id.slice(0,80), tipo: tipo, payload: p });
      } catch(e){}
    },
    // usado pela página de teste: devolve 'ok' / 'descartar' / 'tentar'
    testar: function(){
      return postar({ t:'manutencao_eventos', d:{ os_id:'TESTE', tipo:'teste', frota:'TESTE', status:'teste', payload:{ origem:'teste-supabase.html', em:new Date().toISOString() } } });
    },
    esvaziar: esvaziar
  };

  window.addEventListener('online', esvaziar);
  setTimeout(esvaziar, 4000);
})();
