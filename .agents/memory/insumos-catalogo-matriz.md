---
name: Catálogo de insumos e matriz
description: insumos (não substâncias) têm tabelas próprias, painel em Substâncias e interruptor na Matriz; marca ≠ fornecedor
---
Insumos usam insumos/insumo_marcas/insumo_ofertas (esquema criado em lib/insumos.ts), nunca substance_ofertas.
**Why:** Dr. Caio exige marca (fabricante) separada de fornecedor (distribuidor); a decisão de 08/12/2026 substituiu a regra anterior de rotular as referências deste catálogo como fictícias.
**How to apply:** manter ofertas em campos próprios e classificações explícitas; seguir a especificação atual em specs/catalogo-insumos-matriz.md; não declarar cotações confirmadas sem confirmação.

## Preços na fase de laboratório — orientação atual do titular
Na fase de laboratório, usar os preços de referência fornecidos pelo titular como base e gravar ofertas editáveis em pelo menos dois fornecedores por item; distribuir valores acima e abaixo da referência, alternando qual fornecedor é mais caro. Não exibir rótulos de “fictício” ou “teste” nas telas de operação do laboratório. Não afirmar que uma cotação foi confirmada pelo fornecedor quando ela não foi.
**Why:** em 08/12/2026, o titular esclareceu que precisa ver o sistema funcionando com preços distribuídos antes da revisão para entrada em operação.
**How to apply:** valores ficam persistidos nos campos de oferta existentes, nunca embutidos no componente visual; usar fornecedor e marca nos campos próprios; preservar a procedência sem converter uma simulação de laboratório em confirmação comercial.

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
