---
name: Classificação da empresa — fonte única
description: empresa_segmentos é a única fonte; area_atuacao é legado derivado; atendimento deriva dela
---
Fonte única = categoria múltipla + especialidades (empresa_segmentos). `area_atuacao` não é lida nem gravada; a API devolve `areaAtuacao` só derivada.
**Why:** CEO mandou acabar a duplicidade; sem dupla gravação, sem inventar classificação.
**How to apply:** habilitação do atendimento = habilitacaoAtendimentoDe (sem categoria = só ações gerais, nunca "medicina" por padrão). Remoção da coluna só com ordem do CEO. Detalhe: docs/CLASSIFICACAO-EMPRESA-FONTE-UNICA.md.
