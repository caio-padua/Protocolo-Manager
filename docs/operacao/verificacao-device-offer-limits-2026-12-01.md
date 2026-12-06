# Verificação da limpeza de limites de dispositivos

Data da consulta: 01/12/2026 (UTC).

## Resultado

**Verificação de produção bloqueada, não concluída.** Não foi encontrado um
deployment do worker nos dois projetos Railway identificados para o Manager.
Nenhum serviço foi reiniciado, implantado ou reconfigurado e nenhuma limpeza
foi disparada durante esta investigação.

## Código atual

- `artifacts/api-server/src/lib/cron.ts` mantém o agendador antigo, mas não
  registra a limpeza de `device_offer_limits`.
- `artifacts/api-server/src/index.ts` documenta a retirada de `startCronJobs()`
  da API para evitar duplicação entre réplicas. A API chama
  `purgeOldDeviceOfferLimits()` após começar a escutar, como limpeza no boot,
  com logs de sucesso e erro.
- `artifacts/api-worker/src/index.ts` chama `startWorkerJobs()` após tentar
  hidratar o cofre e carregar o agendador exclusivo.
- `artifacts/api-worker/src/worker.ts` registra a limpeza no perfil completo
  por `iniciarJobLimpezaDeviceOfferLimits()`, com expressão `0 3 * * *` e
  timezone `America/Sao_Paulo`. O perfil restrito `telegram-relay-dev` não
  deve executar essa limpeza.
- O resumo de inicialização do worker inclui
  `device-offer-limits-cleanup-3h`. A frase antiga
  `Cron de limpeza de device_offer_limits agendado para 03:00 BRT` não existe
  no código atual.
- A importação de `concierge-device-throttle.js` no worker acontece dentro do
  callback diário. Mesmo um resumo de boot bem-sucedido, isoladamente, não
  comprovaria que essa importação funciona no pacote publicado.

## Evidência operacional

A investigação operacional foi realizada em modo somente leitura por um agente
especializado, consultando serviços, deployments e logs runtime do Railway.

| Projeto | Serviço | Situação consultada |
| --- | --- | --- |
| `accomplished-reverence` | `@workspace/api-worker` | `staged-create`; nenhum deployment |
| `perceptive-creation` | `@workspace/api-worker` | `staged-create`; nenhum deployment |
| `accomplished-reverence` | `@workspace/api-server` | Offline; deployment consultado falhou |

Deployment da API consultado:
`66260446-52b4-4b13-8074-3d2614886901`, criado em
`2026-11-28T15:49:24.098Z`, atualizado em `2026-11-28T15:56:37.800Z`,
estado `FAILED`.

Trechos pertinentes dos logs desse deployment, em UTC:

- `2026-11-28T15:51:51.905595276Z`: `agentes: erro no boot`.
- `2026-11-28T15:51:51.909696692Z`:
  `Falha crítica ao garantir identidades Google — abortando boot`.
- `2026-11-28T15:52:13.728014138Z`:
  `cause: Error: getaddrinfo ENOTFOUND postgres.railway.internal`.

As consultas aos logs dos dois workers retornaram zero linhas e suas listas de
deployments estavam vazias. No recorte da API não foram encontrados os marcadores
`device_offer_limits`, `device-throttle` ou `Worker iniciado`, nem erro de
importação do módulo de limpeza. Ausência de logs não comprova sucesso.

## Verificação local

Comando executado sem conexão real ao banco nem envios externos (dependências
isoladas pelos testes existentes):

```sh
pnpm --filter @workspace/api-server exec vitest run \
  src/tests/concierge-device-throttle.test.ts \
  src/tests/device-offer-cleanup-slack.test.ts \
  src/tests/worker-purga-boot.test.ts \
  --maxWorkers=1
```

Resultado: **3 arquivos passaram; 54 testes passaram**.

Esses testes exercitam o módulo de limites com banco simulado, o registro do
horário/fuso do job, o callback de limpeza e o boot da função do worker com
efeitos externos isolados. Não substituem o boot real do entry point nem a
resolução de imports no pacote publicado.

## Critérios de aceite

- Log de agendamento após reinício no Railway: **não confirmado**; não há
  deployment de worker disponível nos projetos consultados.
- Invocação no entry point equivalente: **confirmada no código local** por
  `startWorkerJobs()`, substituto do agendador antigo.
- Ausência de erro de importação em produção: **não confirmada**; módulo
  importou nos testes locais, mas não houve execução do worker publicado.

Para finalizar, é necessário identificar um worker já implantado em outro
projeto/ambiente ou disponibilizar seus logs de boot e evidência de carregamento
do módulo. Se os projetos consultados forem os destinos corretos, a entrada do
worker em operação exige uma decisão separada do responsável pela produção.
Esta verificação não autoriza publicação nem execução de jobs reais.
