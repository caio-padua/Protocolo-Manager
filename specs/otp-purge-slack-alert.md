# Alerta de falha na limpeza de verificações de dispositivo

## Objetivo
Notificar o CEO quando a limpeza de códigos de uso único ou sessões verificadas falhar.

## Requisitos
1. Alterar a rotina vigente no api-worker, não o cron legado do api-server.
2. Preservar execução no boot, cron às 03:15 America/Sao_Paulo e critérios de expiração.
3. Tratar cada tabela independentemente e alertar via postSlackAlertChecked no canal PADAXOR_SLACK_CHANNEL_ID.
4. Incluir nome exato da tabela e mensagem do erro, com sanitização existente do worker e escape de marcação Slack.
5. Sucessos geram apenas debug; falhas do Slack ficam em error e não interrompem a outra limpeza.

## Impacto e linhas vermelhas
Produtor: boot/cron do worker completo. Consumidores: logger e Slack existente.
Sem alterações de banco, autenticação, critérios DELETE, API pública ou telas.
Perfil telegram-relay-dev continua sem executar limpezas.
O caminho remoto da capacidade integracao-externa no satélite retornou 404;
reutilizar o padrão local vigente de alerta de device_offer_limits.

## Falhas previstas e testes
| Falha | Consequência | Barreira e teste |
| --- | --- | --- |
| Uma ou ambas as purgas rejeitam | Acúmulo de registros | Captura por tabela; verificar conteúdo e quantidade de alertas |
| Importação da biblioteca falha | Nenhuma purga inicia | Identificar ambas as tabelas no alerta |
| Slack rejeita, fica sem canal ou lança | Alerta não entregue | Registrar erro sem rejeição não tratada; preservar outra limpeza |
| Erro contém marcação ou segredo | Menção indevida ou exposição | Sanitização existente e escape; testar |
| Limpeza bem-sucedida | Ruído operacional | Nenhum alerta e nenhum info; somente debug |

## Pronto
Testes isolados com banco e Slack simulados cobrem sucesso, falhas independentes,
falha dupla e indisponibilidade do alerta. Sem mensagens reais nem exclusões reais.
Não há interface visual modificada; captura de tela não verifica este job.
Revisão final pertence à validação de conclusão da tarefa.

## Evidências
- `pnpm --filter @workspace/api-server exec vitest run src/tests/worker-otp-purge-alert.test.ts src/tests/worker-purga-boot.test.ts src/tests/telegram-worker-profile.test.ts`: 21 testes aprovados.
- `pnpm --filter @workspace/api-worker run typecheck`: aprovado.
- `pnpm --filter @workspace/api-worker run build`: aprovado.
- Smoke do bundle ESM em processo filho com perfil inválido: recusou o perfil
  esperado antes de iniciar jobs, sem erro de carregamento CommonJS/ESM.
- `git diff --check`: aprovado.
- Workflows estavam parados; não iniciar processamento de mensagens reais para
  conferir uma alteração de alerta. Captura do endpoint de saúde indisponível
  sem servidor. Sem interface visual alterada.
- O primeiro teste de duas falhas revelou escape da simulação em uma importação
  dinâmica concorrente: o Slack recusou o destino fictício com channel_not_found.
  Adicionada barreira no conector e compartilhamento da promessa de importação;
  a suíte final passou sem acesso ao transporte real.
- Entrega real no Slack não homologada. Não foram executadas exclusões reais.
