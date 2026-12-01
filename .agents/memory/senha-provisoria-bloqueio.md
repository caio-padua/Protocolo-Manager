---
name: Senha provisória e bloqueio de login
description: Regras de senha provisória (profissional/cliente), troca obrigatória, bloqueio por tentativas e armadilhas
---
Profissional = último sobrenome sem acento (1ª maiúscula) + "1234@"; cliente = 6 primeiros dígitos do CPF (11 dígitos). Troca obrigatória no primeiro acesso; 5 erros bloqueiam 15 min. Fonte: lib/password-policy.

**Why:** decisão do Dr. Caio (01/12/2026); aplicar em massa só a quem nunca definiu senha, e só com "pode aplicar".
**How to apply:** rota pública nova precisa entrar na lista do basicAuth (teste revelou); após mexer em lib/db rodar typecheck:libs; teste de escrita só em banco descartável. Produção: colunas novas vêm pela Publicação; senhas em massa na produção ainda NÃO aplicadas.
