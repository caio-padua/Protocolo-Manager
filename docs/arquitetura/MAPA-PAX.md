# Mapa PAX (PAX Organograma) — fonte canônica

- Fonte: `artifacts/api-server/src/lib/pax-mapa/fonte.ts` (versão 1.0.0). Exportada para `docs/arquitetura/pax-mapa.v1.json` por `node scripts/pm-med-02-exportar-mapa.mjs` (use `--verificar` para conferir).
- Tela: menu esquerdo > "Mapa PAX (PAX Organograma)" (`/pax-organograma`), só para o titular da plataforma. A API `GET /api/ceo/pax-mapa` devolve 403 aos demais.
- Mudou o desenho: suba a versão e anote em `historico`. Legenda: existente / em teste / planejado.
- Só documenta. Nenhum dinheiro, cobrança ou integração é ativado por este mapa.
- Contratos de interoperabilidade: `artifacts/api-server/src/lib/pax-member/interop.ts` (care.v1, finance.v1, invest.v1). Finance e Invest bloqueados por padrão.
