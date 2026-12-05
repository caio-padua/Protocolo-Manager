---
name: Homologação real da Central — aprovação por supervisor
description: Como o OK do supervisor aprova rodadas reais (Dayana WhatsApp, Carlúcia Telegram) e libera a próxima pergunta por canal
---
- "OK" por mensagem só aprova com presença do supervisor declarada por CEO autenticado (expira), remetente = participante do canal, resposta já ENTREGUE e uma única pendência (senão "OK R<id>" ou painel). Frase com texto extra não é aprovação.
- Próxima pergunta é por canal e só após aprovação ou liberação explícita; nunca por tempo.
- Reprovação exige observação, abre card Kaizen, não altera texto clínico.
**Why:** ordem do titular: sem OK arbitrário, sem avanço por timeout, aceite do provedor ≠ entrega.
**How to apply:** webhooks Evolution e Telegram chamam tratarOkSupervisor ANTES do motor; colunas novas nascem em garantirSupervisor (painel, rodada e webhook devem chamá-lo).
