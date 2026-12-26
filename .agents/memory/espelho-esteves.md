---
name: Espelho integral do repositório DRESTEVES
description: Onde está a cópia conferida da fonte da migração odontológica e como refazê-la
---
Cópia integral (arquivos + histórico) em generated-artifacts/espelho-DRESTEVES, fora do Git. Conferência: SHA-1 de cada arquivo contra a árvore da fonte; repositório pequeno (menos de 4 MB, um único ramo).
**Why:** o Dr. Caio exigiu trazer tudo, sem erro, conferido contra a fonte; a fonte continua recebendo commits no mesmo dia.
**How to apply:** antes de portar algo, rodar baixar.py e copiar.py da pasta para atualizar; comparar o commit gravado em arvore-fonte.json com o ramo main.

**Importação do motor (26/12/2026):** o motor do DRESTEVES (compileScan) roda inteiro no Node/Bun sem tela; no STL real do Dr. Caio separa 15 dentes (superior) e 16 (inferior) com somas fechando, contra 8 e 11 grupos do separador próprio. A cópia em padcom/src/motor-dresteves é de revisão antiga (3 dos 5 arquivos de assinatura divergem) e a API não chama compileScan. Documento de referência: docs/TRANSFERENCIA-MOTOR.md na fonte; cópia de trabalho em generated-artifacts/lovable-transferencia (fora do Git).
**Why:** o Dr. Caio apontou falha grave: reescrevi um separador em vez de rodar o motor existente.
**How to apply:** antes de qualquer separação de arcada, atualizar o motor a partir da fonte e rodar compileScan; só depois comparar com o separador próprio.
