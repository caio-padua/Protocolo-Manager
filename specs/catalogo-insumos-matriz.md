# Catálogo de insumos e cotação na matriz

## Objetivo
Cadastrar materiais que não são substâncias (agulhas, seringas, assepsia, EPIs, descarte etc.),
com categoria e subcategoria, marcas e fornecedores em campos distintos, e cotá-los na mesma
matriz de fornecedores, por um interruptor "Substâncias | Insumos".

## Regras
1. Sem tela nova: o cadastro é um painel horizontal (Minimizar/Maximizar) na tela de Substâncias; a cotação é um interruptor na tela da Matriz de fornecedores.
2. Marca (fabricante do produto) e fornecedor (quem vende) são conceitos distintos. Marcas ficam em `insumo_marcas` (até 4 por insumo); fornecedores são os de `fornecedores_cadastrados`.
3. Insumos têm tabelas próprias (`insumos`, `insumo_marcas`, `insumo_ofertas`); nunca usam ofertas de substância nem alteram preço de venda, estoque ou lote.
4. Uma oferta por (insumo, fornecedor), em centavos inteiros, com marca ofertada, embalagem, fonte e data.
5. Ambiente de teste: os 54 itens enviados pelo Dr. Caio entram como fixture sintética (`sintetico=true`). Preços são fictícios, rotulados "DADO DE TESTE"; associações marca-fornecedor não são verificadas.
6. Semente idempotente e recusada em produção; nunca sobrescreve edição humana (ON CONFLICT DO NOTHING por nome).
7. Fornecedores criados pela semente têm `fonte` iniciando em "INSUMOS-TESTE" e ficam fora da matriz de substâncias enquanto não tiverem oferta de substância.
8. Acesso: somente proprietário da plataforma, clínica vinda da sessão.

## Riscos e provas
| Risco | Proteção | Prova |
| --- | --- | --- |
| Preço fictício lido como real | Marca "DADO DE TESTE" na tela e coluna `sintetico` | Captura de tela |
| Semente duplica | Chave única por nome | Rodar duas vezes e contar |
| Colunas vazias na matriz de substâncias | Filtro por fonte INSUMOS-TESTE sem oferta | Contagem de colunas antes/depois |
