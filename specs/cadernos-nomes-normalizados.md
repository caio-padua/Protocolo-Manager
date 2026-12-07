# Cadernos: comparação normalizada dos nomes

## Objetivo e requisitos
1. Comparar nomes no PostgreSQL e no mapa de resultados sem distinguir caixa ou acentos, inclusive Unicode decomposto.
2. Preservar os fallbacks de procedureType, categoryType e viaUso e a prioridade do tipo explícito.
3. Nomes realmente ausentes continuam sujeitos à revisão humana existente; não inventar via.
4. Não reativar a rota histórica `/ras-fap/entregar-protocolo` (HTTP 410), alterar autenticação, enviar documentos ou migrar dados.

## Impacto e falhas previstas
- Consulta somente leitura de quatro campos do catálogo global de substâncias; sem alteração de contrato ou de dados.
- Corrigir só o filtro SQL deixaria o mapa case-sensitive: normalizar ambas as etapas.
- Não depender da extensão unaccent: usar normalize NFD e remover marcas combinantes nativamente.
- Correspondência permanece por nome inteiro; `%` e `_` não são curingas.
- Homônimos com metadados diferentes já são ambíguos no modelo por nome; não ampliar para busca aproximada.

## Critérios de pronto e verificação
- Regressões de caixa, acentos nos dois sentidos, Unicode decomposto, ausência e nomes distintos.
- Consulta SQL real em PostgreSQL isolado com dados sintéticos, seguida de seleção CIMP/CINC/CFOR.
- Suíte existente do resolver e proteção da rota desativada preservadas.
- Sem mudança visual; capturas não representam essa correção interna.

## Evidências obtidas
- PostgreSQL 16 descartável, UTF-8, socket privado em `/tmp`, sem conexão ao banco da aplicação.
- `PAXTER_CADERNOS_TEST_SOCKET=<socket> pnpm --filter @workspace/api-server exec vitest run src/tests/cadernos-nomes.test.ts src/tests/cadernos-resolver-proceduretype.test.ts src/tests/ras-fap-email-isolation.test.ts --maxWorkers=1`: 65 testes passaram.
- Cobertos filtro SQL, chave de mapa, seleção de caderno, ausência de correspondência, dose distinta e rota histórica encerrada.
- `pnpm --filter @workspace/api-server run typecheck`: falha em `area-paciente-medicacoes.ts` por tipos incompatíveis de `orientacao`; nenhum diagnóstico nos arquivos alterados.
- Reinício do serviço de desenvolvimento: build concluído e servidor ouvindo em 8080. `/api/healthz` respondeu `{"status":"ok"}`.
- Logs de inicialização contêm avisos de configuração de desenvolvimento e de atualização de agendas; não representam execução da busca histórica.
- Nenhum teste de entrega externa ou homologação de tela foi realizado: a rota permanece desativada e esta alteração não possui interface visual.
