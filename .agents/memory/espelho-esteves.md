---
name: Espelho integral do repositório DRESTEVES
description: Onde está a cópia conferida da fonte da migração odontológica e como refazê-la
---
Cópia integral (arquivos + histórico) em generated-artifacts/espelho-DRESTEVES, fora do Git. Conferência: SHA-1 de cada arquivo contra a árvore da fonte; repositório pequeno (menos de 4 MB, um único ramo).
**Why:** o Dr. Caio exigiu trazer tudo, sem erro, conferido contra a fonte; a fonte continua recebendo commits no mesmo dia.
**How to apply:** antes de portar algo, rodar baixar.py e copiar.py da pasta para atualizar; comparar o commit gravado em arvore-fonte.json com o ramo main.

**Motor no projeto (26/12/2026):** a cópia em padcom/src/motor-dresteves JÁ é idêntica à fonte b396066 (os 5 arquivos de assinatura batem) e a tela do Estúdio Matrix já roda compileScan no navegador; nos STL reais dá 15 dentes (superior) e 16 (inferior), igual ao motor original. A divergência real é só na API: a pintura usa o separador próprio (lerArcadaReal, 8 e 11 grupos).
**Why:** comparei hash cru e concluí "cópia velha" por engano; o alias @/ vira @/motor-dresteves/ e muda o hash.
**How to apply:** para comparar assinatura, desfazer o prefixo do alias antes de git hash-object (sed 's#@/motor-dresteves/#@/#g'). Cópia de trabalho da fonte: generated-artifacts/lovable-transferencia (fora do Git).
