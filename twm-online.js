/* TWM DataLink — "estou online" (para o módulo Segurança mostrar quem está usando o app agora).
   Manda um sinal ao Script login a cada ~3 min, só com o app aberto na tela e com internet.
   Nunca trava nada: qualquer erro é ignorado. Sem o arquivo Online no Script login, o servidor
   só responde "ativo" e nada muda. Carregado pelo twm-visual.js. */
(function () {
  try {
    if (window.TWM_ONLINE) return;
    window.TWM_ONLINE = true;
    var URL = 'https://script.google.com/macros/s/AKfycbwAskGgXeNOKDB5sdt8VWdbpwPY6rYU1XVzPNzKgDvw9OF9XW92FJ_-wZMaYh5d6LzE/exec';
    var INTERVALO = 3 * 60 * 1000, MIN_ENTRE = 60 * 1000;
    var pagina = (location.pathname.split('/').pop() || 'index.html').slice(0, 40);
    function usuario() { try { return JSON.parse(localStorage.getItem('twm_user_cache') || 'null') || {}; } catch (e) { return {}; } }
    function ultimo() { try { return JSON.parse(localStorage.getItem('twm_online_ultimo') || '{}') || {}; } catch (e) { return {}; } }
    function ping(forcar) {
      try {
        if (document.hidden || !navigator.onLine) return;
        var u = usuario(); if (!u.email || !u.sessionToken) return;
        var agora = Date.now(), ul = ultimo();
        // não repete à toa: mesma tela há menos de 3 min, ou qualquer tela há menos de 1 min
        if (!forcar && ul.t && ((ul.p === pagina && agora - ul.t < INTERVALO - 5000) || agora - ul.t < MIN_ENTRE)) return;
        try { localStorage.setItem('twm_online_ultimo', JSON.stringify({t: agora, p: pagina})); } catch (e) {}
        fetch(URL + '?action=ping&email=' + encodeURIComponent(u.email) + '&token=' + encodeURIComponent(u.sessionToken) +
              '&pagina=' + encodeURIComponent(pagina) + '&_=' + agora, {cache: 'no-store'}).catch(function () {});
      } catch (e) {}
    }
    setTimeout(function () { ping(false); }, 4000);           // depois que a tela carregou
    setInterval(function () { ping(false); }, INTERVALO);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ping(false); });
  } catch (e) {}
})();
