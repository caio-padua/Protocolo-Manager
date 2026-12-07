# Alerta da limpeza de PDFs nutricionais

## Objetivo e escopo
Notificar o CEO no canal Slack configurado quando a limpeza existente remover PDFs.
Mudança aditiva na rotina de armazenamento; sem telas, rotas, tabelas ou migrações.
Preservar retenção de 180 dias, histórico, agendamento no boot e ciclo de 24 horas.

## Requisitos e critérios de aceite
1. Após uma limpeza com resultado positivo, enviar contagem, IDs dos planos limpos
   e data/hora de Brasília ao canal `PADAXOR_SLACK_CHANNEL_ID`.
2. Contar apenas remoções com exclusão de storage e atualização do registro concluídas,
   mantendo a semântica existente para arquivos já ausentes.
3. Não enviar alerta quando nada for removido.
4. Falhas de rede, rejeição Slack ou canal ausente não rejeitam a limpeza nem alteram
   sua contagem. Registrar falha secundária sem dados sensíveis.
5. Não enviar nomes, e-mails ou documentos clínicos ao Slack.

## Falhas previstas e testes
- Falha individual no storage: manter referência e excluir o ID da notificação.
- Falha de Slack: retornar contagem normalmente e permitir próximo ciclo.
- Canal ausente/vazio: registrar falha, sem destino alternativo.
- Virada de dia UTC: mensagem usa data BRT.
- Sem candidatos ou sem remoções bem-sucedidas: não notificar.

## Verificação
Testes unitários isolam banco, storage e Slack; nenhum PDF real é apagado e nenhuma
mensagem real é enviada nos testes. Não há alteração visual para homologar.

## Evidências da execução
| Nível | Esperado | Obtido | Resultado |
| --- | --- | --- | --- |
| Unitário | Contagem, IDs, BRT, silêncio sem remoção e falhas secundárias isoladas | 8 testes aprovados, com mocks de banco/storage/Slack | Passou |
| Build | API compilada e reiniciada | Build concluído e servidor ouvindo na porta configurada | Passou |
| Smoke | Saúde da API pelo proxy e diretamente | `/api/healthz`: HTTP 200, `{"status":"ok"}` | Passou |
| Log | Inicialização sem erro relacionado à alteração | Servidor inicializado; avisos de configuração e agenda fora do escopo | Passou |
| Tipos | Nenhum diagnóstico nos arquivos alterados | Nenhum; checagem global falhou em `area-paciente-medicacoes.ts` | Limitação externa |
| Visual | Sem mudanças de tela | Capturada apenas resposta de saúde da API; layouts desktop/mobile não se aplicam | Não se aplica |
| Slack real | Não enviar mensagem externa de teste | Provedor simulado nos testes; entrega real não homologada | Não executado |
