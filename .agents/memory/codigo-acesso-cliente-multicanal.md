---
name: Código de acesso do cliente (recuperar senha) multicanal
description: Decisões do código numérico de recuperação de senha e da entrega por WhatsApp, Telegram e e-mail.
---
Código de 6 dígitos (constante CODIGO_DIGITOS), 10 min, 5 tentativas, 3 pedidos/hora por cliente; resposta SEMPRE igual (anti-enumeração); CPF repetido ou sem canal = ignorado.
Entrega em todos os canais que o cliente tem; falha de um não barra os outros; resultado por canal gravado em cliente_codigos_acesso. Mensagem leva o nome da clínica do cliente (multiclínica).
WhatsApp: dentro da janela de 24 h vai texto livre; fora, só modelo aprovado do cofre (twilio.templateCodigoAcesso, variável "1"=código).
**Why:** em 02/12/2026 a conta Twilio só tinha 5 modelos de exemplo, todos sem aprovação da Meta; sem modelo aprovado e fora da janela o WhatsApp falha e Telegram/e-mail cobrem.
**How to apply:** ao aprovarem um modelo de autenticação, colar o HX no cofre (tela Comunicação Digital, campo do Twilio). Cadastro de desconhecido pelo site NÃO cria cliente: cai em Interessados (isolamento por clínica).
