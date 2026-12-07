---
name: Kit de insumos e preço de teste
description: kit por substância/procedimento, regra 300% e limites de dados (substâncias sem oferta, preços fictícios)
---
Kit por via (IM/SC/EV/implante) vem de lib kit-insumos; procedimento herda das substâncias e só "personalizar" cria cópia própria. Preço de teste = custo médio do produto x4 + insumos ao custo, calculado na leitura, nunca gravado.

**Why:** CEO decidiu 300% (x4 recomendado, aceito por "sim") e que insumo entra sem margem; preço vigente não pode mudar.
**How to apply:** substance_ofertas exige documento/página/linha de lista de fornecedor; NÃO inserir preço estimado ali. 31 substâncias (BLEND, pellets, NAD+ etc.) não têm variante nem oferta; estimativa precisa de tabela própria rotulada. Preços de insumos são fictícios de teste.
