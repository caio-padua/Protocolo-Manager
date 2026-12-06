---
name: Catálogo de insumos e matriz
description: insumos (não substâncias) têm tabelas próprias, painel em Substâncias e interruptor na Matriz; marca ≠ fornecedor
---
Insumos usam insumos/insumo_marcas/insumo_ofertas (esquema criado em lib/insumos.ts), nunca substance_ofertas.
**Why:** Dr. Caio exige marca (fabricante) separada de fornecedor (distribuidor); dados de teste fictícios devem ser visíveis e rotulados.
**How to apply:** fornecedores semeados têm fonte "INSUMOS-TESTE" e ficam fora da matriz de substâncias sem oferta de substância; semente idempotente recusada em produção; spec em specs/catalogo-insumos-matriz.md.
