---
name: Espelho integral do repositório DRESTEVES
description: Onde está a cópia conferida da fonte da migração odontológica e como refazê-la
---
Cópia integral (arquivos + histórico) em generated-artifacts/espelho-DRESTEVES, fora do Git. Conferência: SHA-1 de cada arquivo contra a árvore da fonte; repositório pequeno (menos de 4 MB, um único ramo).
**Why:** o Dr. Caio exigiu trazer tudo, sem erro, conferido contra a fonte; a fonte continua recebendo commits no mesmo dia.
**How to apply:** antes de portar algo, rodar baixar.py e copiar.py da pasta para atualizar; comparar o commit gravado em arvore-fonte.json com o ramo main.
