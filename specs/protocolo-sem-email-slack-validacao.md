# Validação do alerta de protocolo sem e-mail

## Objetivo
Confirmar que a rota de emissão envia ao canal configurado o aviso preventivo
com nome do cliente e número do protocolo, sem enviar e-mail ao cliente.

## Requisitos e impacto
1. Exercitar `POST /api/protocols/:id/emit-document` com cliente sintético,
   e-mail nulo e vazio; exigir HTTP 200 e auditoria com `emailSent=false`.
2. Conferir texto completo, canal, símbolo de aviso e uma única publicação.
3. Executar uma homologação explicitamente habilitada com o `slack-reporter`
   e conector reais; reler a mensagem no Slack e registrar sua referência.
4. A execução normal não pode publicar no Slack. A execução externa exige
   `PAXMED_SLACK_LIVE=1` e `PADAXOR_SLACK_CHANNEL_ID` já configurado.
5. Cobrir cliente com e-mail e canal ausente, sem falso alerta preventivo.

Somente testes e evidências; nenhuma alteração de rota, contrato, tela,
migração ou prontuário. Banco, identidade clínica, certificado, PDF, arquivo,
Drive, Gmail e assinaturas são simulados. A rota e o relator Slack são reais.
Isso valida a integração rota→relator→Slack, não a assinatura de PDF nem uma
emissão clínica completa contra PostgreSQL.

## Falhas previstas
| Falha | Consequência | Barreira de validação |
|---|---|---|
| Rota recusa antes do aviso | Teste não exerce o requisito | Exigir HTTP 200 e auditoria |
| Texto ou canal incorreto | CEO não identifica a pendência | Comparar mensagem completa e canal |
| Slack recusa silenciosamente | HTTP 200 não prova recebimento | Reler histórico, exigir texto exato e timestamp |
| Execução comum publica mensagens | Poluição do canal | Conector simulado por padrão; envio real opt-in |
| Dado clínico ou arquivo real sai | Exposição indevida | Fixtures sintéticas; demais serviços simulados |

## Pronto
Testes locais aprovados, mensagem real relida no canal configurado e evidência
registrada com limitações explícitas. Sem publicação do aplicativo.
