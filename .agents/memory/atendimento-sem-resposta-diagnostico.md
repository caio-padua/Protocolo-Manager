---
name: Cliente sem resposta no Telegram/WhatsApp — diagnóstico
description: causas reais de "mandei mensagem e ninguém respondeu" e scripts de teste de ponta a ponta
---
Causas já vistas: (1) cliente em modo humano em telegram_atendimento (pedido de equipe por texto de divulgação reencaminhado) = silêncio, ficha com motivo controle:modo_humano; (2) WhatsApp com número repetido em vários cadastros (fixtures) = "identidade ambígua", por desenho; vínculo confirmado NÃO desempata; (3) primeiro envio ao Telegram logo após reinício pode falhar por rede/tempo e não é reenviado.
**Why:** o Dr. Caio testa com a própria conta e achou que o sistema estava morto.
**How to apply:** conferir atendimento_ficha (motivo) e telegram_atendimento antes de mexer em código. Scripts em artifacts/api-server/src/scripts: simular-entrada-telegram.ts, simular-entrada-whatsapp.ts, diagnostico-evolution.ts (usam segredos do cofre; respostas saem de verdade para o contato).
