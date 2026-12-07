---
name: Testes de avisos transitórios
description: Evitar falsos negativos ao medir fechamento automático de avisos em diferentes viewports.
---

Testes de duração de avisos devem manter a janela em primeiro plano e o ponteiro
fora de toda a área de notificações; o canto superior esquerdo não é um ponto
neutro universal.

**Why:** Em telas estreitas, notificações podem ocupar o topo. A pausa por hover
ou perda de foco faz um aviso correto parecer permanente, especialmente depois
de abrir uma aba de revisão de PDF.

**How to apply:** Antes de medir o fechamento automático, retornar à aba da
aplicação e mover o ponteiro para uma região fora do viewport de notificações
na resolução testada. Verificar o aviso visual, não a cópia transitória de
anúncio de acessibilidade.
