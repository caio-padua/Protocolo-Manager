# PAXMKT — Etapa 1 (base) — 09/12/2026

Objetivo: preparar o PAXMKT como módulo comercial separado, bloqueado por padrão, reaproveitando o motor do PaxMed.

Requisitos: (1) sem login = 401; (2) com login e sem licença = 403, inclusive para o dono da plataforma; (3) licença só concedida/revogada pelo dono, revogação vale na hora e preserva dados; (4) perfil PF/PJ + categoria + corporate por empresa; (5) acessos corporate e cliente só para pessoas da própria empresa, revogáveis; (6) quatro submódulos PAXTRAFFIC, PAXLEAD, PAXCRM, PAXBRAND como nomes, estado "em_construcao"; (7) nenhuma cobrança, métrica, integração ou cliente simulados; (8) migração só aditiva; (9) falha ao ler licença = 503.

Linhas vermelhas: não tocar tabelas existentes, `moduleGuard` legado, preços, produção.

PRONTO: teste em banco descartável com acesso cruzado, revogação, perfis e licença (`artifacts/api-server/src/tests/paxmkt-isolamento.test.ts`).

Decisões, riscos, custos e caminho para o Lovable: `docs/paxmkt/ETAPA-1.md`.
