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

**Pintura do servidor usa o motor (26/12/2026):** executarPintura separa os dentes com compileScan (adaptador separador-motor-dresteves.ts, ids M<fdi>, FDI sempre provisório). O separador antigo (A<n>/B<n>) só roda como comparação e para os cortes manuais 11/21; pinturas antigas continuam lidas por ele. O mapa por triângulo fica gravado por pintura (dentes-motor.bin) e a rota de lente lê dele.
**Why:** ordem de consolidação do Lovable antes dos 5 STL + 5 GLB; nunca converter id antigo em FDI por contagem.
**How to apply:** alias "@/motor-dresteves" existe em tsconfig, vitest e build.mjs do api-server; mudou o motor, rode odonto-separador-motor.test.ts (confere as 5 assinaturas). Pendência real: no STL superior do cliente 1924 o dente 21 do motor tem centro X=11,17 e o corte manual 21 tem 3,77; só humano resolve.
