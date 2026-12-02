---
name: Código de acesso do cliente (recuperar senha) multicanal
description: Decisões do código numérico de recuperação de senha e da entrega por WhatsApp, Telegram e e-mail.
---
Código de 6 dígitos (constante CODIGO_DIGITOS), 10 min, 5 tentativas, 3 pedidos/hora por cliente; resposta SEMPRE igual (anti-enumeração); CPF repetido ou sem canal = ignorado.
Entrega em todos os canais que o cliente tem; falha de um não barra os outros; resultado por canal gravado em cliente_codigos_acesso. Mensagem leva o nome da clínica do cliente (multiclínica).
WhatsApp = Evolution API da clínica do cliente (enviarTextoEvolution com empresa_id do cliente); código mascarado no histórico após o envio. Meta/Twilio fica para depois, por decisão do Dr. Caio (02/12/2026).
**Why:** errei ao propor modelo aprovado da Meta; o canal oficial hoje é a Evolution (memória evolution-whatsapp-qr) e a homologação só envia a contatos autorizados.
**How to apply:** antes de propor/usar canal de mensagem, ler o índice de memória; não sugerir modelo Meta/Twilio. Cadastro de desconhecido pelo site NÃO cria cliente: cai em Interessados.
