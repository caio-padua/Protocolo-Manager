---
name: Odonto — gravação e vitrine de painéis
description: Decisões da gravação de exames (ZIP/STL) e da vitrine de 1, 2 ou 3 telas do Odontograma 3D.
---
Reserva no banco antes de gravar o objeto (índice único empresa+cliente+sha+nome); falha ao gravar apaga a reserva. ZIP é validado no servidor pela estrutura (diretório central, limites, caminhos seguros).
**Why:** auditoria independente provou ZIP inválido aceito e duplicidade em envios simultâneos.
**How to apply:** nova rota de gravação reutiliza registrarExame; nunca checar duplicidade só por consulta prévia.
Vitrine: Painel 1/2/3 substituem Minha Arcada/Dente/Implantes; cada tela escolhe o conteúdo; o que não foi portado (atlas, recriada, implante, lente, dente isolado) fica INDISPONÍVEL, nunca arcada genérica. Pedido do Dr. Caio: vitrine para apresentar ao cliente.
