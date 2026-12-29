/* TWM DataLink — configuração compartilhada.
   COLE AQUI a URL da implantação do script "TWM Painel Executivo" (termina em /exec).
   Ela é usada pelo Painel Executivo, pelo módulo Assistente IA e pelo botão do assistente. */
var TWM_PAINEL_URL = 'https://script.google.com/macros/s/AKfycbwDD9IzGouMXNOdEXTTe_vpoe78ufuWjfyer_VvZQistCdxxJ451d7sjZSwpGprjbcnNg/exec';

/* URL da implantação do script "Monitor Supabase" (termina em /exec). Vazia = monitor ainda não ligado
   (o módulo mostra o passo a passo e a tela inicial não procura alertas). */
var TWM_SUPABASE_MONITOR_URL = 'https://script.google.com/macros/s/AKfycbwKY_LNggFvSq84HyHxaC7KxIhve7UucExnjslQNxPrzA_9Ho4HHk4PIvyePvIYz7CC6g/exec';

/* URL da implantação do script "Integração Sascar" (termina em /exec). Vazia = integração ainda não ligada
   (o módulo Rastreamento mostra o passo a passo). Usuário e senha da Sascar NUNCA ficam aqui: só no servidor. */
var TWM_SASCAR_URL = 'https://script.google.com/macros/s/AKfycbxDoXS4NmT-6iC3bUCeaiY1-c7JpgDvLds50oCkXxZidpcA5BXnCCD_PdWQ2hlBBRcX/exec';

/* URL da implantação do script "Rotas e Pontos" (termina em /exec). Vazia = módulo ainda não ligado
   (a tela do módulo mostra o aviso e o Status Logístico segue como antes). */
var TWM_ROTAS_URL = 'https://script.google.com/macros/s/AKfycbwjo7_Wn70DsGWpu62zs3aPF594psLSgtuIG-432g7OT8ZYZgMahBbEcWKwvGHnqqtW/exec';

/* URL da implantação do script "Socorro" (termina em /exec). Vazia = módulo Emergência e Socorro ainda não ligado
   (o motorista vê o aviso para ligar para a TWM; a Manutenção e a tela inicial não procuram socorros). */
var TWM_SOCORRO_URL = 'https://script.google.com/macros/s/AKfycbw17YRrsjff80DKoFa4LVeMsSRK1DGlFEPkq-Dq8l-MuMoFoOP8EVQSxAw-T96VbpO_/exec';

/* Chave PÚBLICA do Web Push (aviso no celular com o app fechado). É pública por natureza;
   a chave privada fica só nos Secrets da função twm-push no Supabase. */
var TWM_PUSH_PUBLICA = 'BGuAQ9FjwTlgDPPYJcA9L2B3Mn6sco_Xgge2XrOkfjwzJaKcPLZTjOy319DjEINHKpZskWvjB2P_oz75Hk31R6k';
