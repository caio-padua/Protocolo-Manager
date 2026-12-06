---
name: Isolamento de testes com importação dinâmica
description: Simulação de mensagens externas exige barreira também no transporte.
---
Testes de notificações devem impedir o acesso ao transporte real mesmo quando
simulam o módulo de alto nível.

**Why:** durante testes de duas falhas simultâneas, importações dinâmicas
concorrentes do mesmo módulo conseguiram contornar uma simulação do Vitest;
o segundo alerta chegou ao conector real e foi recusado pelo destino sintético.
Uma simulação apenas do remetente não é uma garantia de isolamento.

**How to apply:** além de simular o remetente, bloquear o conector ou transporte
de saída. Compartilhar a promessa de carregamento dentro da execução evita
importações concorrentes do mesmo remetente; não cachear credenciais.
