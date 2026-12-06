---
name: Reposição — mínimo/máximo por substância
description: Onde ficam mínimo e máximo de estoque, regra de compra, frete e transferência entre rascunhos.
---
Mínimo (padrão 20) e máximo (padrão 60) vivem na SUBSTÂNCIA (colunas fora do schema Drizzle, SQL cru), nunca em stock_items; não criar linhas de estoque.
Compra nasce quando Estoque Real (livre = físico − comprometido) < mínimo; quantidade = máximo − Real; menor preço; um rascunho por fornecedor; frete digitado por pessoa.
Transferência só em rascunho; simulação = execução com rollback; total geral = itens + fretes; pedido esvaziado é cancelado com motivo.
**Why:** o Dr. Caio pediu três estoques com nomes de tela (Comprometido/Real/Vendável) e ganho/prejuízo honesto.
**How to apply:** nomes internos dinamico/estatico/fisico não mudam; migrações 20261206-* só no DEV, produção só com ordem escrita; no e2e use a URL do domínio de desenvolvimento (localhost cai em CORS no PUT).
