/* TWM DataLink — ícones 3D no lugar dos emojis.
   Desenhos: Fluent Emoji 3D, da Microsoft (licença MIT, uso livre: https://github.com/microsoft/fluentui-emoji).
   As imagens ficam na pasta icones3d e só são baixadas quando aparecem na tela. */
window.TWM_ICONES={"✅":"2705.png","⚠":"26a0.png","⏳":"23f3.png","❌":"274c.png","📋":"1f4cb.png","🔧":"1f527.png","📄":"1f4c4.png","🔍":"1f50d.png","🔎":"1f50e.png","📵":"1f4f5.png","🚛":"1f69b.png","🚚":"1f69a.png","👤":"1f464.png","📊":"1f4ca.png","⚙":"2699.png","💾":"1f4be.png","🚗":"1f697.png","🔄":"1f504.png","🖨":"1f5a8.png","📍":"1f4cd.png","🛒":"1f6d2.png","⏸":"23f8.png","📥":"1f4e5.png","👁":"1f441.png","🔴":"1f534.png","💬":"1f4ac.png","🗑":"1f5d1.png","➕":"2795.png","📷":"1f4f7.png","⛽":"26fd.png","🏭":"1f3ed.png","🗓":"1f5d3.png","💡":"1f4a1.png","🔒":"1f512.png","📅":"1f4c5.png","🕐":"1f550.png","🕓":"1f553.png","🕘":"1f558.png","☁":"2601.png","✏":"270f.png","🟢":"1f7e2.png","🔵":"1f535.png","📤":"1f4e4.png","📦":"1f4e6.png","⏱":"23f1.png","🗺":"1f5fa.png","🔐":"1f510.png","🦺":"1f9ba.png","🧾":"1f9fe.png","ℹ":"2139.png","🚫":"1f6ab.png","🏠":"1f3e0.png","♻":"267b.png","🏁":"1f3c1.png","🚨":"1f6a8.png","👥":"1f465.png","🧰":"1f9f0.png","📝":"1f4dd.png","📧":"1f4e7.png","🗄":"1f5c4.png","💧":"1f4a7.png","🔩":"1f529.png","🏷":"1f3f7.png","💰":"1f4b0.png","🛢":"1f6e2.png","🖼":"1f5bc.png","⚪":"26aa.png","📈":"1f4c8.png","☀":"2600.png","🌙":"1f319.png","🚪":"1f6aa.png","🏢":"1f3e2.png","🗂":"1f5c2.png","📂":"1f4c2.png","📁":"1f4c1.png","📎":"1f4ce.png","⛔":"26d4.png","🚿":"1f6bf.png","🛡":"1f6e1.png","⚡":"26a1.png","👇":"1f447.png","🔑":"1f511.png","📱":"1f4f1.png","👷":"1f477.png","🎯":"1f3af.png","🧭":"1f9ed.png","🔁":"1f501.png","🧩":"1f9e9.png","🚦":"1f6a6.png","🔘":"1f518.png","🏆":"1f3c6.png","🔔":"1f514.png","❗":"2757.png","🪑":"1fa91.png","✍":"270d.png","🧹":"1f9f9.png","🔥":"1f525.png","📡":"1f4e1.png","🎉":"1f389.png","📌":"1f4cc.png","🪪":"1faaa.png","📏":"1f4cf.png","🔢":"1f522.png","✈":"2708.png","↩":"21a9.png","🔗":"1f517.png","🎙":"1f399.png","🔊":"1f50a.png","🔇":"1f507.png","📆":"1f4c6.png","🧪":"1f9ea.png","🛠":"1f6e0.png","🔋":"1f50b.png","🛞":"1f6de.png","⭐":"2b50.png","🏗":"1f3d7.png","🚧":"1f6a7.png","⛟":"tanque.png"};   /* ⛟ = caminhão-tanque (desenho próprio, Gestão de Frota) */

/* Troca os emojis da tela pelos ícones 3D, só na aparência:
   o emoji continua no texto (escondido), então nada que o módulo lê ou grava muda.
   Desligar neste aparelho: localStorage.setItem('twm_icones','emoji') */
(function () {
  try { if (localStorage.getItem('twm_visual') === 'antigo' || localStorage.getItem('twm_icones') === 'emoji') return; } catch (e) {}
  var I = window.TWM_ICONES || {};
  var chaves = Object.keys(I).sort(function (a, b) { return b.length - a.length; });
  var RE = new RegExp('(' + chaves.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')\\uFE0F?', 'g');
  var PULA = {SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, OPTION: 1, SELECT: 1, TITLE: 1, NOSCRIPT: 1, CODE: 1, PRE: 1};
  var css = document.createElement('style');
  css.setAttribute('data-twm-cor', 'manter');
  css.textContent = '.twm-ic{position:relative;display:inline-flex;align-items:center;justify-content:center;width:1.22em;height:1.22em;vertical-align:-.26em;line-height:1;flex:none}'
    + '.twm-ic img{width:100%;height:100%;display:block;object-fit:contain;-webkit-user-drag:none}'
    + 'html.twm-v .ios-app-icon{background:transparent!important}.ios-app-icon .twm-ic{width:1.6em;height:1.6em;filter:drop-shadow(0 3px 5px rgba(0,0,0,.18))}'
    + '.twm-ic-t{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important;margin:-1px!important;padding:0!important;border:0!important}'
    + '#twm-side .twm-item span .twm-ic{width:18px;height:18px}#twm-side .twm-item span{filter:none!important}';
  (document.head || document.documentElement).appendChild(css);
  function icone(em) {
    var k = em.replace(/\uFE0F/g, ''), arq = I[k] || I[em];
    var s = document.createElement('span');
    s.className = 'twm-ic';
    s.setAttribute('role', 'img'); s.setAttribute('aria-label', em);
    var im = document.createElement('img'); im.src = 'icones3d/' + arq; im.alt = ''; im.decoding = 'async'; im.draggable = false;
    im.onerror = function () { try { s.parentNode.replaceChild(document.createTextNode(em), s); } catch (e) {} };   // sem a imagem: volta o emoji
    s.appendChild(im);
    var t = document.createElement('span'); t.className = 'twm-ic-t'; t.textContent = em; s.appendChild(t);
    return s;
  }
  function pular(n) {
    for (var p = n.parentNode; p && p !== document.body; p = p.parentNode) {
      if (p.nodeType !== 1) continue;
      if (PULA[p.nodeName] || p.isContentEditable || (p.classList && (p.classList.contains('twm-ic') || p.classList.contains('twm-ic-t'))) || (p.getAttribute && p.getAttribute('data-twm-icone') === 'manter') || p.namespaceURI === 'http://www.w3.org/2000/svg') return true;
    }
    return false;
  }
  function trocarNo(no) {
    var txt = no.data; RE.lastIndex = 0;
    if (!RE.test(txt)) return; RE.lastIndex = 0;
    var frag = document.createDocumentFragment(), ult = 0, m;
    while ((m = RE.exec(txt))) {
      if (m.index > ult) frag.appendChild(document.createTextNode(txt.slice(ult, m.index)));
      frag.appendChild(icone(m[0])); ult = m.index + m[0].length;
    }
    if (ult < txt.length) frag.appendChild(document.createTextNode(txt.slice(ult)));
    no.parentNode.replaceChild(frag, no);
  }
  function varrer(raiz) {
    if (!raiz || !document.body) return;
    var w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null), lista = [], n;
    while ((n = w.nextNode())) { RE.lastIndex = 0; if (RE.test(n.data) && !pular(n)) lista.push(n); }
    lista.forEach(function (x) { try { if (x.parentNode) trocarNo(x); } catch (e) {} });
  }
  var pend = null;
  function agenda() { if (pend) return; pend = (window.requestAnimationFrame || setTimeout)(function () { pend = null; try { varrer(document.body); } catch (e) {} }); }
  function iniciar() {
    varrer(document.body);
    try { new MutationObserver(agenda).observe(document.body, {childList: true, subtree: true, characterData: true}); } catch (e) {}
  }
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();
