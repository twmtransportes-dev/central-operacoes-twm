/* TWM DataLink — visual padrão (3 cores) + menu lateral no computador.
   Só muda a aparência: não chama servidor, não grava dados, não mexe na lógica dos módulos.
   Desligar (voltar ao visual antigo neste aparelho): localStorage.setItem('twm_visual','antigo') */
(function () {
  try { if (localStorage.getItem('twm_visual') === 'antigo') return; } catch (e) {}
  var html = document.documentElement;
  html.classList.add('twm-v');

  // tema: mesma escolha que já existe na Central (auto / claro / escuro)
  function tema() {
    var t = 'auto'; try { t = localStorage.getItem('twm_tema') || 'auto'; } catch (e) {}
    var h = new Date().getHours();
    var escuro = t === 'escuro' || (t === 'auto' && (h < 6 || h >= 18));
    html.classList.toggle('twm-escuro', escuro);
  }
  tema();
  window.addEventListener('storage', function (e) { if (e.key === 'twm_tema') tema(); });
  // computador: marca já na abertura (antes do primeiro desenho), para os quadros não piscarem ao trocar de layout
  try { html.classList.toggle('twm-desk', window.innerWidth >= 1100); } catch (e) {}

  if (window.self !== window.top) return;   // dentro de prévia/iframe: só as cores

  var PADRAO = [
    ['Check List', 'check_list_motoristas.html', '📋'], ['Manutenção', 'manutencao.html', '🔧'], ['Painel Executivo', 'painel_executivo.html', '📈'],
    ['Apoio', 'carros-apoio.html', '🚗'], ['Documentação', 'documentos.html', '📁'], ['Relatórios', 'relatorios.html', '📊']
  ];
  function menu() {
    try { var m = JSON.parse(localStorage.getItem('twm_menu') || 'null'); if (Array.isArray(m) && m.length) return m; } catch (e) {}
    return PADRAO;
  }
  function usuario() { try { return JSON.parse(localStorage.getItem('twm_user_cache') || 'null') || {}; } catch (e) { return {}; } }
  function ir(href) {
    var u = usuario();
    if (u && u.email) { try { localStorage.setItem('twm_session', JSON.stringify({motorista: u})); } catch (e) {} }
    location.href = href;
  }
  function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function montar() {
    if (document.getElementById('twm-side')) return;
    var atual = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    var u = usuario();
    var side = document.createElement('aside');
    side.id = 'twm-side';
    var h = '<div class="twm-marca" data-href="index.html"><span class="twm-logo">TWM</span><span><b>DataLink</b><small>Central de Operações</small></span></div>'
      + '<nav class="twm-nav"><a class="twm-item' + (atual === 'index.html' ? ' on' : '') + '" data-href="index.html"><span>🏠</span>Central</a>';
    menu().forEach(function (m) {
      var on = String(m[1]).toLowerCase() === atual;
      h += '<a class="twm-item' + (on ? ' on' : '') + '" data-href="' + esc(m[1]) + '"><span>' + esc(m[2]) + '</span>' + esc(m[0]) + '</a>';
    });
    h += '</nav><div class="twm-acoes" id="twm-acoes"></div>'
      + '<div class="twm-usuario">' + (u.nome ? '<b>' + esc(u.nome) + '</b>' : '') + (u.email ? '<small>' + esc(u.email) + '</small>' : '') + '</div>';
    side.innerHTML = h;
    document.body.appendChild(side);
    side.addEventListener('click', function (e) {
      var a = e.target.closest('[data-href]'); if (!a) return;
      e.preventDefault(); ir(a.getAttribute('data-href'));
    });
    // "Neste módulo": as abas do próprio módulo vão para a lateral (os mesmos botões, sem cópia)
    var abas = document.querySelector('.tabs-bar') || document.querySelector('body > .tabs');
    if (abas && abas.querySelector('button')) {
      var box = document.getElementById('twm-acoes');
      box.innerHTML = '<div class="twm-tit">Neste módulo</div>';
      lugar = document.createComment('twm-abas'); abas.parentNode.insertBefore(lugar, abas);
      box.appendChild(abas); abasMovidas = abas;
      abas.classList.add('twm-abas');
    }
  }
  var lugar = null, abasMovidas = null;
  function ajustar() {
    var desk = window.innerWidth >= 1100;
    html.classList.toggle('twm-desk', desk);
    if (desk && document.body) {
      montar();
      if (abasMovidas && lugar && abasMovidas.parentNode !== document.getElementById('twm-acoes')) document.getElementById('twm-acoes').appendChild(abasMovidas);
    } else if (abasMovidas && lugar && lugar.parentNode) {
      lugar.parentNode.insertBefore(abasMovidas, lugar.nextSibling);   // celular: abas voltam para o lugar de sempre
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ajustar); else ajustar();
  window.addEventListener('resize', ajustar);
})();
