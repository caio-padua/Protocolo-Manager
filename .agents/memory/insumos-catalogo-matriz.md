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

## Paridade visual obrigatória entre os cadastros
O titular determinou em 06/12/2026: substâncias e insumos devem ter o mesmo design e layout, não apenas serem parecidos.

**Why:** o cadastro de substâncias acumulou seções com acabamentos diferentes, enquanto os insumos tinham outra linguagem de lista e edição; o titular rejeitou essa divergência.

**How to apply:** qualquer reforma futura desses cadastros deve preservar a paridade de estrutura visual e controles, mantendo somente as diferenças de conteúdo exigidas pelo domínio clínico ou comercial. A ordem é reformar os cadastros existentes, sem criar outro módulo. Consultar os padrões vigentes antes de modificar; comparar renderização e coerência dos dados com as referências, não aceitar apenas classes compartilhadas como prova de conformidade.

O titular rejeitou a primeira tentativa de padronização mesmo após testes locais aprovados.
**Why:** a aparência continuava divergente e o resumo preenchido escondia a diferença entre dose clínica e campos físicos separados, sem explicar sua origem.
**How to apply:** testes sintéticos e igualdade de estilos não constituem aceite visual ou homologação com dados reais; exibir a origem e não completar lacunas clínicas por suposição.
