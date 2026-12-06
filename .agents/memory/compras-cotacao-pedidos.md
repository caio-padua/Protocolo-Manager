---
name: Compras, cotação e pedido de compra
description: Decisões do módulo de compras (reposição, cotação, pedido com aprovação) e lacunas
---
- Reposição usa o estoque livre (físico menos reservado) contra o mínimo que JÁ existe em stock_items; não criar mínimo novo.
- Tipo do fornecedor (manipulação x injetável) é escolha humana em tabela própria; sem escolha = "sem classificação", nunca inferido.
- Pedido nasce rascunho; aprovar exige confirmação; exportar só gera texto. O sistema NÃO envia nada ao fornecedor.
**Why:** ordem do Dr. Caio de só anunciar no site o que existe e nada externo sem aprovação humana.
**How to apply:** envio automático, pagamento e API de fornecedor ficam fora até nova ordem. Pedido exportado continua comprometendo o item até ser recebido ou cancelado com motivo. Migração em produção só com ordem escrita.
