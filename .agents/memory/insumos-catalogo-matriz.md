---
name: Catálogo de insumos e matriz
description: insumos (não substâncias) têm tabelas próprias, painel em Substâncias e interruptor na Matriz; marca ≠ fornecedor
---
Insumos usam insumos/insumo_marcas/insumo_ofertas (esquema criado em lib/insumos.ts), nunca substance_ofertas.
**Why:** Dr. Caio exige marca (fabricante) separada de fornecedor (distribuidor); dados de teste fictícios devem ser visíveis e rotulados.
**How to apply:** fornecedores semeados têm fonte "INSUMOS-TESTE" e ficam fora da matriz de substâncias sem oferta de substância; semente idempotente recusada em produção; spec em specs/catalogo-insumos-matriz.md.

## Edição visível e separação dos catálogos
O titular determinou que o cadastro se chame “Substâncias, Insumos e Fornecedores” e que as três partes tenham painéis horizontais independentes, minimizáveis.

**Why:** a tabela larga deixava a ação de editar fora da área visível e o titular interpretava os insumos como estáticos; as substâncias soltas abaixo dos outros painéis também contrariavam a organização desejada.

**How to apply:** manter a ação principal de edição visível sem rolagem horizontal e levar a pessoa ao formulário aberto; preservar o estado de busca e rascunho ao recolher painéis. Não resolver o problema criando outro módulo.
