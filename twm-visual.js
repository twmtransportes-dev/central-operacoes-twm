/* TWM DataLink — visual padrão (3 cores) + menu lateral no computador.
   Só muda a aparência: não chama servidor, não grava dados, não mexe na lógica dos módulos.
   Desligar (voltar ao visual antigo neste aparelho): localStorage.setItem('twm_visual','antigo') */
(function () {
  try { if (localStorage.getItem('twm_visual') === 'antigo') return; } catch (e) {}
  var html = document.documentElement;
  html.classList.add('twm-v');
  // ícones profissionais no lugar dos emojis (arquivo twm-icones.js, carregado junto, sem mexer nos módulos)
  try {
    if (!window.TWM_ICONES && !document.getElementById('twm-icones')) {
      if (document.readyState === 'loading') document.write('<script id="twm-icones" src="twm-icones.js"><\/script>');
      else { var sc = document.createElement('script'); sc.id = 'twm-icones'; sc.src = 'twm-icones.js'; document.head.appendChild(sc); }
    }
  } catch (e) {}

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

/* ── Cores fixas dos módulos → as 3 cores do DataLink ──────────────────
   Cada módulo tem cores escritas direto no CSS (roxo, verde, laranja, ciano…).
   Aqui elas são trocadas NA TELA, sem mexer no arquivo do módulo:
   tons quentes (vermelho, laranja, âmbar) → vermelho TWM; tons frios (azul, roxo, verde, ciano) → azul TWM;
   cinzas, preto e branco ficam como estão. A transparência original é mantida. */
(function () {
  try { if (localStorage.getItem('twm_visual') === 'antigo') return; } catch (e) {}
  var html = document.documentElement;
  var PROPS = /^(color|background|background-color|background-image|border|border-(top|right|bottom|left)(-color)?|border-color|box-shadow|outline|outline-color|fill|stroke|text-shadow|accent-color|caret-color|text-decoration-color|--.*)$/;
  var RE = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?)\s*)?\)/gi;
  var originais = [];   // [style, propriedade, valor original, prioridade]
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, h = 0, s = 0;
    if (d) {
      s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? ((b - r) / d + 2) : ((r - g) / d + 4); h *= 60;
    }
    return [h, s, l];
  }
  function trocar(txt, escuro, fundo) {
    return txt.replace(RE, function (m, hex, r, g, b, a) {
      var al = 1;
      if (hex) {
        if (hex.length <= 4) hex = hex.split('').map(function (c) { return c + c; }).join('');
        r = parseInt(hex.substr(0, 2), 16); g = parseInt(hex.substr(2, 2), 16); b = parseInt(hex.substr(4, 2), 16);
        if (hex.length === 8) al = parseInt(hex.substr(6, 2), 16) / 255;
      } else { r = +r; g = +g; b = +b; if (a !== undefined) al = /%$/.test(a) ? parseFloat(a) / 100 : +a; }
      var c = hsl(r, g, b);
      if (c[1] < .28 || c[2] < .22 || c[2] > .93) return m;              // cinza, preto, branco e fundos escuros (azul-marinho): ficam
      var quente = c[0] < 50 || c[0] >= 335;                              // vermelho, laranja, âmbar
      var claro = escuro && !fundo;   // no escuro, texto e borda usam o tom claro; fundos (barras, botões) ficam no tom forte para o texto branco ler bem
      var cor = quente ? (claro ? [226, 133, 133] : [210, 91, 91]) : (claro ? [123, 155, 224] : [61, 99, 184]);
      return 'rgba(' + cor[0] + ',' + cor[1] + ',' + cor[2] + ',' + (Math.round(al * 1000) / 1000) + ')';
    });
  }
  function regras(lista, fora) {
    for (var i = 0; i < lista.length; i++) {
      var r = lista[i];
      if (r.cssRules && !r.style) { regras(r.cssRules, fora); continue; }
      if (!r.style) continue;
      for (var j = 0; j < r.style.length; j++) {
        var p = r.style[j];
        if (!PROPS.test(p) || /^--twm-/.test(p)) continue;
        var v = r.style.getPropertyValue(p);
        if (!RE.test(v)) { RE.lastIndex = 0; continue; }
        RE.lastIndex = 0;
        fora.push([r.style, p, v, r.style.getPropertyPriority(p)]);
      }
    }
  }
  var vistas = [];
  function coletar() {
    var novos = [];
    for (var i = 0; i < document.styleSheets.length; i++) {
      var sh = document.styleSheets[i];
      if (vistas.indexOf(sh) >= 0) continue;
      var dono = sh.ownerNode;
      if (sh.href && (sh.href.indexOf(location.origin) !== 0 || /twm-visual\.css/.test(sh.href))) { vistas.push(sh); continue; }   // de fora ou o próprio visual: não mexe
      if (dono && dono.getAttribute && dono.getAttribute('data-twm-cor') === 'manter') { vistas.push(sh); continue; }
      try { regras(sh.cssRules, novos); vistas.push(sh); } catch (e) { vistas.push(sh); }
    }
    originais = originais.concat(novos);
    aplicar(novos);
  }
  function aplicar(lista) {
    var escuro = html.classList.contains('twm-escuro');
    lista.forEach(function (o) { try { o[0].setProperty(o[1], trocar(o[2], escuro, /^background/.test(o[1])), o[3]); } catch (e) {} });
  }
  // cores escritas direto nos elementos (style="..."), que os módulos criam ao montar listas e cartões
  var FORA = '#ia-box, #ia-fab, #twm-side, [data-twm-cor="manter"]';
  function inline() {
    var escuro = html.classList.contains('twm-escuro');
    var els = document.querySelectorAll('[style]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], atual = el.getAttribute('style') || '';
      if (el.__twmFeito === atual + (escuro ? '1' : '0')) continue;
      if (!RE.test(atual)) { RE.lastIndex = 0; el.__twmFeito = atual + (escuro ? '1' : '0'); continue; }
      RE.lastIndex = 0;
      if (el.closest && el.closest(FORA)) { el.__twmFeito = atual + (escuro ? '1' : '0'); continue; }
      var orig = el.__twmOrig && el.__twmFeitoBase === atual ? el.__twmOrig : null;
      if (!orig) { orig = {}; for (var j = 0; j < el.style.length; j++) { var p0 = el.style[j]; if (PROPS.test(p0)) orig[p0] = [el.style.getPropertyValue(p0), el.style.getPropertyPriority(p0)]; } el.__twmOrig = orig; }
      for (var p in orig) { try { el.style.setProperty(p, trocar(orig[p][0], escuro, /^background/.test(p)), orig[p][1]); } catch (e) {} }
      el.__twmFeitoBase = el.getAttribute('style') || '';
      el.__twmFeito = el.__twmFeitoBase + (escuro ? '1' : '0');
    }
  }
  function rodar() { try { coletar(); } catch (e) {} try { inline(); } catch (e) {} }
  rodar();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', rodar);
  window.addEventListener('load', function () { rodar(); setTimeout(rodar, 1500); });
  // estilos que o módulo cria depois (janelas, configurações): confere de vez em quando, sem pesar
  var agendado = null;
  try { new MutationObserver(function () { if (agendado) return; agendado = setTimeout(function () { agendado = null; rodar(); }, 250); })
    .observe(document.documentElement, {childList: true, subtree: true}); } catch (e) {}
  // trocou claro/escuro: refaz com o tom certo
  var eraEscuro = html.classList.contains('twm-escuro');
  try { new MutationObserver(function () { var e = html.classList.contains('twm-escuro'); if (e !== eraEscuro) { eraEscuro = e; aplicar(originais); try { inline(); } catch (x) {} } })
    .observe(html, {attributes: true, attributeFilter: ['class']}); } catch (e) {}
})();
