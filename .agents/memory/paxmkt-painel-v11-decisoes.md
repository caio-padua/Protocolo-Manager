---
name: PAXMKT painel v1.1 decisões
description: Como as telas do PAXMED leem o contrato v1.1 e o que fica de fora
---
Telas do PAXMED usam /api/paxmkt/painel/* (colaborador + licença do produto + módulo v1 em estado "ativo"); mesma lib do contrato Lovable.
**Why:** uma lógica só para Lovable e PAXMED; fonte ausente = null/vazio, nunca zero.
**How to apply:** nova seção PAXMKT entra em paineis.tsx + rota painel; Credits deve reutilizar paxcare_credits_* (categoria nova), não criar livro paralelo. Dr. Caio suspendeu a fila e as perguntas para esta construção (ordem expressa).
