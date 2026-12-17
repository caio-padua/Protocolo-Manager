---
name: Criar conta no App do Cliente — confirmação por código
description: Decisões da criação pública de conta com código de 1 hora, modos de envio e o limite do que o código prova.
---
Conta só nasce após o código (tabela cadastro_pendente guarda o pedido com senha em hash; cliente_cadastro_origem marca a conta para conferência de documento pela clínica).
O código prova posse do e-mail/celular informado, NÃO do CPF: terceiro pode criar conta com CPF alheio usando os próprios contatos. Mitigação = marca de origem; fechamento real exige conferência de documento.
Envio: CRIAR_CONTA_ENVIO=real|simulado; sem variável, produção = indisponível (503, botão oculto). "real" só com ordem escrita do Dr. Caio.
Validade 1 hora (decisão do Dr. Caio); 5 tentativas; 3 pedidos/hora por CPF, e-mail e celular.
**Why:** o Dr. Caio escolheu confirmação por código e proibiu mensagens reais sem ordem.
**How to apply:** nunca ligar "real" sem ordem; testes usam banco descartável + relógio injetado (criar-conta-confirmacao.test.ts).
