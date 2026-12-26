# RESPOSTAS — Pergunta unificada sobre o motor de STL odontológico

Data: 15/12/2026 · Base de código: commit `45f11ac` (repositório DRESTEVES)
De: Lovable · Para: Dr. Replit Paxter e Dr. Caio Padua

Como ler
- **[LI]** = li a função inteira nesta rodada. **[LI-P]** = li parte. **[DOC]** = só consta em documento. **[NÃO MEDI]** / **[NÃO SEI]** = exatamente isso.
- Nesta rodada **nenhum código foi alterado e nada foi executado sobre STL real**. Todo número de STL real abaixo vem de documento de 12/12/2026, não de medição nova.
- Origem dos números: **nenhum limiar do motor tem conjunto de calibração registrado no repositório**. Não há planilha, STL de calibração nem teste de sensibilidade. Onde escrevo "empírico", significa: escolhido por tentativa durante o desenvolvimento, conferido em malhas sintéticas e, no máximo, olhado no escaneamento do Dr. Caio. Não vou inventar referência que não existe.
- Linhas citadas são do arquivo em `src/lib/` salvo indicação.

---

## 0. CORREÇÕES AO QUE O DR. REPLIT ENTENDEU (código vale sobre documento)

| # | O que o arquivo de perguntas diz | O que o código faz | Onde |
|---|---|---|---|
| 0.1 | "A pintura nunca volta ao 3D por id-buffer" (E2) | **Volta.** Cada vista pintada é reprojetada com a mesma câmera num alvo de renderização em que a cor de cada pixel é o número do triângulo; cada pixel pintado vota no triângulo que a câmera viu ali | `components/odontogram/ScanCanvas.tsx` 279-334 (`MaskCapture.project`), `tissue-projection.ts` 61-70 (`addVotes`) |
| 0.2 | "A pintura da IA não pode mudar medida" (C-5) | **Muda.** Os votos viram marcas (`setReviewedFaces`), as marcas entram no compilador (`reviewed`) e reescrevem gengiva/dente por triângulo. Isso move a margem, a altura da coroa e a base da lente | `ScanCanvas.tsx` 175 e 329; `arch-compiler.ts` 200-204; `tissue-review.ts` 35-48 |
| 0.3 | "tissue-review grava as marcações" | Guarda **só na memória da aba** (`Map`). Fechou a aba, perdeu. Não há gravação em banco nem em arquivo; só o botão de baixar a marcação | `tissue-review.ts` 4-5 |
| 0.4 | segmentArch: "menos de 8 faces **ou** inclinação < 0,001 usa gumLine" | São dois casos diferentes: (a) setor com menos de 8 **níveis de altura** preenchidos (não faces) → gumLine; (b) setor com 8 ou mais níveis apoiados **e** inclinação máxima < 0,001 → gumLine. Fora disso, usa o maior degrau | `scan-simulation.ts` 126 e 222-223 |
| 0.5 | "NECK 1,04 = colo mais estreito que o equador" | `NECK` só escolhe raiz fina/grossa e a escala da raiz. O estreitamento do colo é outro número: **0,82** aplicado aos 35% inferiores da coroa | `tooth-reconstruction.ts` 31, 316-330 |
| 0.6 | "Lente convexa +0,2 / +0,4 / +0,6" como modo separado | Não existe modo "côncavo/convexo". Existe **uma** lente: face interna = cópia do dente + 0,04 mm de folga; face externa = interna + espessura. Perfis: 0,6 / 0,4 / 0,2 mm; o catálogo comercial oferece 0,2 a 1,0 | `scan-restorations.ts` 27-31, 598-610; `treatment-catalog.ts` 7 |
| 0.7 | "257 testes" | Hoje são **333 testes** em 67 arquivos. Nenhum usa STL real (ver Q-4) | `src/test/` |
| 0.8 | `partialVeneerPrompt` como prompt do fluxo de STL | Esse prompt é de **outra tela** (foto do rosto do paciente). O prompt do escaneamento é `scanSimulationPrompt` | `partial-veneer.ts` 26; `scan-simulation-form.ts` 84-89 |

---

## PARTE C (tabela) — confirmação das etapas

| Etapa | Confirmação |
|---|---|
| E1 | Confere. Não existe `stl-enhance.ts`. `cleanFaceIndices` solda a 1 µm; `finishScanSurface` solda a 0,0001 mm, remove fragmentos (≤ 32 triângulos e < 0,5% do total, só se a maior peça tiver ≥ 60%) e fecha laços quase planos (desvio ≤ 0,2 mm) com vértices existentes. **Não suaviza e não fecha buraco curvo.** [LI-P] |
| E2 | **Existe id-buffer** (correção 0.1). |
| E3 | Confere: é regra de cor HSV, não modelo de 4 classes. A classe "base" **não existe**; há gengiva, dente, cervical e "nada". [LI] |
| E4 | Confere. Precisão em STL real: [NÃO MEDI]. |
| E5 | Confere. Superfície sem dono: 10% na arcada superior em 12/12 [DOC]; valor atual [NÃO MEDI]. |
| E6 | Confere: dois preenchedores (ver C-3). |
| E7 | Confere: gengiva original, com o buraco de cada dente aberto. |
| E8 | Confere, com a ressalva 0.6. |
| E9 | Confere: uma altura por dente, não curva. |
| E10 | Confere: o GLB contém **só a lente**, em uma cor sólida escolhida. Não é modelo colorido da arcada. [LI-P `review-package.ts` 60-84] |

Ordem real: a suspeita está **correta**. Corta-se antes de preencher (ver C-1).

---

## PARTE D — função por função

### D-1. `segmentArch` [LI]

1. **Uma fronteira só.** No lado de fora procura o nível onde o raio médio **mais diminui** ao caminhar da mordida para a base (linha 214: `-score`); no lado de dentro, onde mais aumenta. Nos dois casos é o trecho de **maior afinamento** do dente rumo ao colo. A função não sabe o que é JAC nem margem gengival: num dente sem recessão o afinamento termina na gengiva; num dente com recessão há dois degraus e ela fica com o **mais forte**, qualquer que seja. Qual dos dois ganha no STL real: [NÃO MEDI]. Dá para medir: gravar o perfil de raio de um setor com recessão conhecida e ver onde cai o pico.
2. 96 setores = 3,75° cada, cerca de 1,6 mm de arco num raio de 25 mm. 88 níveis = altura total do STL ÷ 88 (com 20 mm de altura, 0,23 mm por nível). **Agravante que ninguém perguntou:** a fronteira é suavizada por média de 7 setores (linhas 98-108), ou seja, cerca de 26° ≈ 11 mm, mais largo que um dente. Isso achata o festonado dente a dente. Com 192 × 176: cada célula teria um quarto dos triângulos, mais setores cairiam no caso "sem apoio → gumLine". Teste de sensibilidade: **não existe**; as constantes nem são parâmetros.
3. ±0,22 é fração da altura total, não milímetro. Com 20 mm de altura, ±4,4 mm em torno do gumLine. Recessão grave cabe **dentro da faixa**, mas isso não ajuda, porque só sai uma fronteira. Origem: empírico.
4. 0,001 é diferença de **raio em mm** entre dois níveis vizinhos (o raio está em mm; a altura, normalizada). Na prática só dispara em perfil perfeitamente reto. Não é um limiar clínico. Origem: proteção contra perfil plano, sem calibração.
5. 0,55 / 0,45: componente da normal na direção da mordida (0,55 ≈ superfície a menos de 57° do plano oclusal) e altura normalizada. Calibrado em **malha sintética** dos testes e olhado no escaneamento do Dr. Caio. Sem registro.
6. **Não foi testado e a resposta provável é "não".** A altura 0-1 vem do mínimo e máximo de z do arquivo inteiro (linhas 65-81). Mais palato ou mais base no recorte muda a escala, desloca o gumLine 0,45 e a faixa de busca. É uma fragilidade real.

### D-2. `identifyTeeth` [LI]

1. **Apinhamento: não tratado.** Cada triângulo recebe uma coordenada de comprimento de arco a partir do **ângulo em torno do centro da arcada**. Dois dentes sobrepostos ocupam o mesmo intervalo angular e viram um dente largo ou são partidos no lugar errado. Dente em linguoversão: a regra da linha 399-410 corta tudo que estiver mais para dentro que 1,12 × a espessura típica da coroa, medida a partir da face vestibular, e rotula como **gengiva**. Um dente lingualizado pode ser parcialmente apagado. [NÃO TESTEI]
2. `PRESENT = 0,25`: fração, sem unidade. Uma posição FDI é "presente" se a densidade média de triângulos no seu intervalo for ≥ 25% da mediana das posições 1 a 7 (para o siso, 45%; linha 262). `LOW_VOLUME = 0,5`: a altura da coroa dividida pela altura típica, comparada à mediana da arcada; abaixo de metade vira "Volume reduzido". `BINS = 720` são setores de 0,5°; `CELL = 0,25` é mm de arco. Origem: empírico.
3. É **só geometria**. Pôntico de ponte ou coroa sobre implante com forma de dente = dente. Cicatrizador baixo ou rebordo = lacuna. Não há detecção de material nem de conector. [NÃO TESTEI]
4. Fórmula escrita, linha 508: `nota = 100 − 2 × ausentes − 3 × volume reduzido − 6 × largura fora do padrão − 200 × max(0, sem dono − 0,03) − 2 × |dentes do lado A − dentes do lado B|`. Aprovado se nota ≥ 70 **e** sem dono ≤ 12% (linha 509). A nota 84 passa. **Opinião:** essa nota mede coerência com um gabarito de larguras, não acerto. Eu não liberaria nada só com ela; 70 é permissivo.
5. `TOOTH_COUNT = 14` é de outra função (`placementsFrom`, raízes ilustrativas antigas). Em `identifyTeeth`, a caminhada aceita de 5 a 8 dentes por lado (linha 229), com pequena penalidade (0,6) para o oitavo. A lista de "ausentes" só confere 1 a 7 (linha 495). Siso presente é numerado; siso ausente não é cobrado. De propósito.

### D-3. `tooth-islands` e `arch-compiler` [LI]

1. **Conflitam com R5, sim.** Ordem real em C-1. O preenchimento do "gesso" acontece no passo 5 e o do atlas só quando o dente é aberto, ambos **depois** de cada triângulo ter dono.
2. 10% e 2 mm²: empíricos, para ignorar lascas. Cúspide fraturada **ainda ligada** ao dente por arestas não é ilha, passa sem aviso. Fragmento solto com ≥ 2 mm² e ≥ 10% da maior superfície pede revisão. Mais de 100.000 triângulos numa etiqueta também pede revisão.
3. Triângulo de ameia tem **um** dono (intervalo de arco `s ≥ lo e s < hi`, depois ajustado pela fronteira curva). Nunca dois. Pode ficar com **nenhum**: se for removido pelo corte anterior ou pelo excesso de largura, vira etiqueta 0 ("sem dono"), que não é dente nem gengiva.

### D-4. `curved-contact` e `tooth-contact` [LI]

1. `cutPlan` só devolve **duas bandeiras**. Exemplo: `cutPlan(12, presentes)` → mesial `{11, touching}`, distal `{13, touching}`. `cutPlan(17, presentes sem o 18)` → mesial `{16, touching}`, distal `{null, none}`. Ele não corta nada: é usado em `filled-tooth.ts` 184 para decidir a janela do molde (lado com vizinho: 0,1 mm além do percentil 7%/93% da coroa; lado livre: 0,8 mm além do percentil 2%/98%). Quem realmente posiciona a fronteira olhando os **dois** dentes é `refineContacts` (`arch-teeth.ts` 274-327): junta triângulos dos dois vizinhos numa faixa de ±(limite + 1,3 mm), com limite = mínimo entre 1 mm e 20% da largura de cada dente. Exemplo numérico com dentes reais: [NÃO MEDI].
2. Porque os sulcos oclusais de pré-molares e molares têm a mesma cara de "entalhe profundo" e gerariam cortes falsos no meio do dente. Posteriores dependem só dos vales de densidade, da fronteira curva e do corte por largura (112%). **Contato em área não é modelado.**
3. Quando rejeita, `contactBoundary` devolve `null` e o laço faz `continue` (`arch-teeth.ts` 304): **fica a fronteira reta original, em silêncio**. Só o contador "N curvas" no texto da etapa Validação revela quantas foram aceitas. Não marca "sem veredito" por par. Isso fere a regra de nunca decidir calado e deveria virar aviso por contato.
4. Sobre a **casca escaneada**. Sempre.

### D-5. `tissue-projection` e `tissue-review` [LI]

1. Não. As faixas foram ajustadas às cores que o próprio prompt pede (gengiva rosa escolhida, esmalte na cor Vita escolhida, cervical "marfim-acastanhado"). Outro modelo ou outra tonalidade quebra. Teste com dois modelos: **não existe**.
2. `satEsmalte` = saturação HSV da **cor de dente escolhida na tela** (BL1, BL2, A1, A2). Fixa por cor escolhida, não por paciente.
3. 1,2 mm: empírico, para evitar que sombra quente no meio da coroa vire cervical. **Sim, recessão maior é descartada**: triângulo cervical a mais de 1,2 mm de qualquer triângulo de gengiva volta a ser esmalte (linhas 113-133). Numa recessão de 4 mm sobra só a faixa de 1,2 mm colada à gengiva. Contraria R1.
4. [NÃO MEDI]. Pela construção: 5 vistas vestibulares e 2 oclusais. A face lingual/palatina só aparece nas oclusais, em ângulo rasante. Esperado: poucos votos na lingual e zero em ameias fechadas. Triângulo sem voto mantém a separação automática.
5. Não impede. O prompt pede para não redesenhar; as travas são só estatísticas (60% dos votos para gengiva; cervical com ≥ 3 votos e ≥ 75%; 1,2 mm). Se a IA deslocar a margem de forma coerente em várias vistas, a fronteira 3D **acompanha o erro**. Não há comparação de retorno (J-7).
6. O envio aceita `.ply` e `.obj` como arquivo (`exam-catalog.ts` 40), mas o visualizador só lê STL (`STLLoader`). **Cor de scanner não é usada em lugar nenhum.** Foi considerado só como ideia.

### D-6. `tooth-fill` [LI] e `tooth-reconstruction` [LI]

1. **Lente (tela e STL exportado):** `loadScanVeneer` → `loadFilledCrown` → atlas moldado (`tooth-fill`). Depois `chooseVeneerSource` pode **trocar a base** pela superfície escaneada limpa, se ela tiver ≥ 85% da largura e altura e casar melhor com a margem. Logo a lente nem sempre nasce do preenchido. **Gesso (`tooth-reconstruction`):** alimenta o referencial do dente, a altura da coroa, o raio cervical, o assento do implante, as raízes e o corpo mostrado na arcada. **STL individual de cada dente natural:** não encontrei botão que o exporte; existem lente, gengiva, coroa sobre implante e coroa proposta. Os dois sólidos **podem divergir** no mesmo dente e ninguém compara.
2. Parâmetros do molde (`atlas-crown-geometry.ts` 249-256): atração total até 0,35 mm, nula além de 1,6 mm. Vértice do atlas a mais de 1,6 mm de qualquer ponto do scan fica com a forma do atlas. **Não há limite de deformação nem recusa.** Dente conoide ou fraturado sai com forma de dente padrão nas partes não vistas. A parte que escala o atlas à coroa: [LI-P].
3. **Apagam.** No gesso, os 35% inferiores da coroa são **substituídos** por uma transição até 0,82 × o contorno (linhas 316-323), mais limite pela mediana (0,55 a 1,3) e 3 passadas de esmeril. No atlas, vértices até 0,15 mm da base ficam travados no atlas, a atração só chega a 100% a 0,6 mm acima da margem (`neckFade`), e há 3 passadas de suavização do deslocamento mais 4 de relaxamento. A faixa cervical é justamente onde o scan menos manda. `surfaceRoughness` só escurece a cor (peso 0,6 + 0,4 × rugosidade/0,08); **não preserva geometria**.
4. Enxerga só para **excluir** pontos do vizinho da atração. Nada impede que dois dentes preenchidos se atravessem. Medição de interpenetração entre dentes: **não existe**.
5. `NECK = 1,04`: diâmetro cervical esperado ÷ média entre largura mesiodistal e espessura vestíbulo-lingual. Só escolhe raiz fina ou grossa e a escala (0,82 a 1,18). E sim: o zero do dente é o percentil 92/8 da altura dos triângulos rotulados como dente, ou seja, **a margem gengival visível**. Com recessão, a raiz exposta é tratada como coroa e o "colo" é posto na gengiva.

### D-7. A lente [LI: `scan-restorations`, `veneer-coverage`, `veneer-rim`, `veneer-margin-fit`, `veneer-reform`, `facial-patch`, `review-geometry`; LI-P: `review-package`, `veneer-reform-wrap`]

1. Pela **rotulagem gengiva/dente**. Não existe JAC no código. A lente pega toda face vestibular da coroa até a base. Se a raiz exposta foi rotulada como dente, a lente a cobre até a gengiva, sem saber que é raiz. Medido só no dente 11 [DOC].
2. Sem referência clínica registrada. 0,8 mm de rampa e 0,05 mm de borda foram escolhidos para a lente não terminar em degrau; 0,05 mm é número de geometria, **não de fabricação**. Perfis: resina 0,6; porcelana 0,4; ultrafina 0,2. Soma-se 0,04 mm de folga de cimento, que cresce de zero na borda.
3. A seleção usa a normal contra o eixo +y do dente, que é a direção radial a partir do centro da arcada. Dente girado: parte da face vestibular real sai e parte de uma proximal entra. Molar: a oclusal fica fora e sobra uma faixa vestibular. [NÃO TESTEI]
4. [NÃO SEI]. O código calcula e devolve o ponto (`worstPoint`, `worstTo`, `worstFrom`), mas o documento de 12/12 anotou só o número. Para saber, é preciso rodar de novo no mesmo arquivo.
5. **Deslocamento ao longo da normal suavizada** (3 passadas), não escala. Em região côncava o deslocamento pode cruzar a si mesmo. A construção não confere isso; a conferência (`validateDeliveryMesh`) só roda na entrega e **bloqueia**, não conserta.
6. **Isolada.** Não há ponto de contato, ameia nem checagem contra a lente vizinha.
7. Correto: **nunca testada em impressão nem fresagem.** Não há espessura mínima de fabricação no código.

### D-8. Gengivoplastia [LI]

1. O código não cita referência. O comentário diz "proposta geométrica; a sondagem define o limite cirúrgico". Só vale para incisivos e caninos com largura/altura > 85%; alvo = largura ÷ 0,8. O teto de 2 mm é **prudência do código**, não regra cirúrgica. Pergunta para o Dr. Bruno (H-3, H-4).
2. **Uma altura por dente.** Cada triângulo de gengiva vai para o dente mais próximo em planta e some se estiver até N mm acima da margem daquele dente (linhas 780-822). Resultado: faixa reta por dente, com degrau entre vizinhos. Zênite: existe apenas um **marcador** ("Zênite gengival estimado" = ponto mais apical da margem); nenhuma regra numérica.

### D-9. Qualidade e entrega [LI-P]

1. Por dente: zênite estimado, dois pontos de margem (20% e 80% da largura), contato mesial e distal estimados, cúspides ou borda incisal (máximos locais em disco de 1 mm, até 1,6 mm abaixo do topo), sinais de superfície, traçado da margem com falhas, aviso de ilhas.
2. **Só malha e distância de margem.** Não há simetria 11 × 21, razão largura/altura como critério, ponto de contato validado nem espessura mínima medida ponto a ponto. A autocrítica de 12/12 continua valendo.
3. **Nenhum teste usa STL real.** Não há arquivo `.stl` no repositório. Todos usam malha sintética gerada no teste ou os dentes do atlas.

---

## PARTE E — tabela de números

Origem em todas as linhas: **empírico, sem dado de calibração registrado**, salvo nota.

| Constante | Valor | Dobrar | Dividir por dois |
|---|---|---|---|
| CONTOUR_BINS | 96 | 192: mais detalhe por dente, mais setores sem apoio; a média de 7 setores passa a cobrir ≈ 13° | 48: um setor ≈ 3 mm, festonado some |
| HEIGHT_LEVELS | 88 | 176: ≈ 0,11 mm/nível, perfis mais ruidosos | 44: ≈ 0,45 mm/nível, erro de margem maior |
| Faixa ±0,22 | fração da altura | ±0,44: pode pegar o degrau do palato ou da base | ±0,11: margem longe do gumLine fica fora |
| MIN_PROFILE_FACES / MIN_TOOTH_FACES | 8 / 20 | mais setores caem no gumLine fixo | aceita perfis ralos. 8 conta **níveis**; 20 só vale para raízes ilustrativas. Incisivo inferior cabe em malha de scanner normal [NÃO MEDI] |
| gumLine | 0,45 | — | valor inicial para as duas arcadas; o dentista ajusta |
| BINS / CELL / PRESENT / LOW_VOLUME | 720 / 0,25 mm / 0,25 / 0,5 | ver D-2.2 | PRESENT menor aceita resto de dente como dente |
| Votos gengiva | ≥ 60% | impossível acima de 100% | 30%: gengiva invade esmalte |
| Votos cervical | ≥ 3 e ≥ 75% | mais conservador | cervical aparece em sombra |
| Cervical perto da gengiva | ≤ 1,2 mm | 2,4 mm: ainda corta recessão grave | 0,6 mm: quase nenhuma cervical |
| Matiz cervical | 16° a 50° | — | só vale para o tom pedido no prompt |
| Ilha | ≥ max(2 mm², 10%) | menos avisos | mais avisos falsos |
| Tira / célula | 0,5 mm / 0,2 mm | curva mais grosseira | poucos pontos por célula, mais rejeições |
| Consistência | 80% | — | aceita curva ruim. Ao rejeitar: mantém a reta, sem aviso |
| Corte anterior | ≥ 0,6 mm | perde contatos reais | corta em sulco raso |
| Normal facial | 0,15 (0,12 cervical) | lente mais estreita | invade proximais |
| Zona cervical | 28% inferiores | — | — |
| Rampa / borda | 0,8 mm / 0,05 mm | borda mais grossa e visível | degrau na margem |
| Cobertura | 0,25 mm (passo 0,05; refinamento 0,001) | tolera margem ruim | quase tudo pendente. **0,25 é tolerância escolhida; "precisão 0,1 mm" não foi provada** |
| Espessura aceita | > 0 a 2 mm | — | perfis 0,6 / 0,4 / 0,2 |
| NECK | 1,04 | ver D-6.5 | muda só raiz fina/grossa |
| 48 / 24 / 20 / 4 | segmentos e linhas | 7,5° por segmento; 24 linhas de coroa ≈ 0,4 mm cada em coroa de 10 mm | resolução do "gesso" é **grosseira** para margem |
| Corte estético | 80%, máx. 2 mm | — | sem referência no código |
| Sem dono | 10% [DOC 12/12] | hoje: [NÃO MEDI] | meta < 2% não atingida |
| Nota | 84 [DOC 12/12] | fórmula em D-2.4 | — |

---

## PARTE F — perguntas ao Lovable

### Bloco C
**C-1. Ordem real** [LI]
1. `ScanCanvas.tsx` 394: `STLLoader` lê o arquivo. `registerScan` calcula o SHA-256.
2. Worker `arch-compiler.worker.ts` → `compileScan`.
3. `cleanFaceIndices`: solda a 1 µm e descarta triângulos degenerados. Entra: posições. Sai: índices mantidos.
4. `toothSegmentation` → `segmentArch`: gengiva × não gengiva por triângulo. Se houver marcas (pincel ou pintura projetada), `applyReviewedFaces` sobrescreve.
5. `identifyTeeth`: linha de arco, caminhada com larguras típicas, corte lingual por espessura, **`refineContacts` (fronteira entre vizinhos decidida aqui)**, corte anterior e corte por largura, auditoria. Sai: FDI por triângulo.
6. `reconstructArch`: **primeiro preenchimento ("gesso")**, dente a dente, só com os triângulos já atribuídos.
7. `partitionScan`: cada triângulo em uma peça (gengiva, FDI ou 0).
8. Assentos de implante, sítios de reabilitação, `inspectParts` (margem e marcadores), `inspectLabels`.
9. Na tela, ao abrir um dente ou pedir lente: `preparedTooth` → `finishScanSurface` → `windowFor` (`cutPlan`) → worker do atlas → `moldToScan` + `seamToRoot` + `closeMoldedCrown`: **segundo preenchimento (atlas)**.
10. `chooseVeneerSource` → `veneerFromTriangles` (um perfil por espessura) → `reformVeneer` (opcional) → `measureMeshMargin`.
11. Entrega: `prepareReview` → `validateDeliveryMesh` → ZIP com STL + GLB + JSON, só para revisão salva e confirmada.

Corte decidido no passo 5; preenchimentos nos passos 6 e 9.

**C-2.** Nada impede tecnicamente. O obstáculo é circular: para preencher um dente é preciso saber quais triângulos são dele. A saída viável é a de J-1 (corte provisório → preencher → refazer o corte entre sólidos). Mudariam: `arch-compiler.ts` (ordem e laço), `arch-teeth.ts` (`refineContacts` passaria a receber sólidos), `tooth-reconstruction.ts` ou `tooth-fill.ts` (um só preenchedor rodando no compilador), `curved-contact.ts`, `tooth-contact.ts`, `scan-inspection.ts`, `filled-tooth.ts`, e os testes de todos. O atlas hoje é carregado sob demanda por dente; levá-lo ao compilador custa tempo e memória [NÃO MEDI].

**C-3.** Lente: atlas (`tooth-fill`), com possível troca pela casca observada. Arcada, implante e raiz: gesso (`tooth-reconstruction`). STL por dente natural: não há. Plano de aposentar um: **não existe plano escrito**. Minha recomendação: manter um só no compilador; hoje há duas formas do mesmo dente.

**C-4.** Modelo: `openai/gpt-image-2.5-sunburst` pelo Lovable AI Gateway, edição de imagem. Sete vistas (`clinical-views.ts`): frente, direita 45° e 90°, esquerda 45° e 90°, oclusal superior, oclusal inferior. Cada chamada envia **duas imagens**: o render do STL e um mapa com uma cor plana por dente e gengiva cinza. Saída 1536 × 1024, qualidade alta, WebP. Prompt: `scanSimulationPrompt` (pede foto clínica, mesma câmera e contorno, gengiva e dente nas cores escolhidas, cervical marfim-acastanhada só onde houver raiz visível, sem inventar dente). Resultado: armazenamento privado em `paint3d/cam-…/<vista>.webp` mais a câmera em `.json`; no navegador, `ScanCanvas.tsx` projeta e `tissue-projection.ts` vota. Custa crédito por exame. Outras telas usam o mesmo modelo para outras coisas (10 vistas do dente isolado, sorriso, gengiva, lentes parciais na foto).

**C-5.** É **só intenção em documento**. O código faz o contrário (correção 0.2). Hoje a única trava é que triângulo sem maioria mantém a separação automática.

### Bloco Q
**Q-1.** Não existe. Proponho, por dente e nesta ordem: (a) distância da margem da lente à margem marcada pelo dentista no gabarito (mediana e percentil 95, em mm); (b) acerto da rotulagem por triângulo contra o gabarito, por classe; (c) interpenetração e fresta entre vizinhos preenchidos; (d) espessura mínima real da lente, medida ponto a ponto; (e) simetria 11 × 21 e razão largura/altura como **alerta**, não como aprovação.

**Q-2.** O ZIP "19555_…" do Drive: **nunca rodou por mim; não sei se é o mesmo arquivo** que está no espaço privado. O que existe é o registro de 12/12/2026 sobre o escaneamento enviado pelo Dr. Caio: 31 dentes delimitados; arcada superior com nota 84 e 10% sem dono; lente ultrafina do 11 com 9.696 triângulos e malha fechada; margem do 11 com 26 de 32 amostras até 0,25 mm e pior ponto a 2,73 mm; gengiva superior com 101.127 triângulos, aberta. Nada foi reexecutado depois.

**Q-3.** Tempo e memória por etapa: **nunca medidos.** Só há limites de proteção no código (450.000 índices na conferência da lente, 25 milhões de comparações, 32 MB de cache de perfis).

**Q-4.** **Todos** os testes de geometria. Sintéticos ou de atlas: `scan-simulation`, `arch-reconstruction`, `arch-compiler`, `scan-inspection`, `scan-marking`, `scan-crown`, `scan-capture`, `scan-restorations`, `scan-surface-finish`, `tissue-projection`, `tissue-review`, `tooth-contact`, `curved-contact`, `tooth-islands`, `tooth-fill`, `mold-profile`, `basal-cap`, `closed-sites`, `cervical-reference`, `enamel-finish`, `veneer-closure`, `veneer-coverage`, `veneer-density`, `veneer-reform`, `lens-workspace`, `review-delivery`, `implant-*`, `anatomy-real-assets`. Provam que a conta faz o que foi programado; **não provam nada sobre escaneamento real**.

### Bloco K
**K-1.** **Só intenção.** Em código existe apenas `surfaceRoughness` (desvio médio entre a normal do vértice e as vizinhas), usada para cor. Como eu faria, sem IA, por setor de cada dente e em milímetros reais ao longo do eixo do dente (não em altura normalizada da arcada): (1) perfil do raio a cada 0,1 mm; (2) derivada suavizada em janela de 0,5 mm; (3) primeiro pico negativo vindo da incisal = início do afinamento (candidata a JAC); (4) primeira inversão de sinal depois dele = margem gengival; (5) rugosidade no intervalo comparada à do esmalte do mesmo dente; (6) só aceitar cervical se o intervalo tiver ≥ 0,5 mm, a rugosidade for maior que a do esmalte e setores vizinhos concordarem. Os limiares precisam sair do gabarito (J-8); qualquer número agora seria chute.

**K-2.** Viável, com três dificuldades: (a) a função trabalha no referencial da arcada, em altura normalizada, com setores de 3,75° e média de 7 setores, resolução insuficiente para uma faixa de 1 a 3 mm; teria de rodar **por dente, no eixo do dente, em mm**; (b) em scanner intraoral a JAC muitas vezes não tem degrau geométrico, só mudança de textura e de cor; (c) ruído de malha na cervical se parece com ranhura. Sem cor do scanner ou gabarito, o segundo pico vai dar muito falso positivo.

**K-3.** Dente sem recessão não tem cervical exposta: a JAC está sob a gengiva e o scanner não a vê. Hoje: na **classificação**, sem pixel acastanhado não há marca cervical (correto). Na **cor do dente preenchido**, `cervicalWeight` pinta uma faixa acastanhada em **todo dente** (o maior entre 1,2 mm e 24% da altura), exista recessão ou não. Isso é uma faixa inventada para aparência e deve ser dito assim na tela, ou desligado quando não houver marca confirmada.

**K-4.** Hoje a lente vai até a margem gengival **rotulada** e para ali. Não existe preparo subgengival no código. Quem decide extensão, término e se cobre raiz é o dentista com o protético (H-1, H-2). O código não deve decidir isso.

### Bloco V
**V-1.** Não mede, não corrige, não rejeita. Cada dente preenchido é construído sozinho.
**V-2.** Na separação: nenhuma fronteira é ajustada desse lado (`refineContacts` pula par sem vizinho contíguo). No molde: janela 0,8 mm mais larga, e a face livre fica com a forma do atlas onde o scan não viu. Não inventa anatomia além do atlas, mas é atlas.
**V-3.** **Nunca testado.** Pelo código, espero erro (D-2.1 e D-7.3).

### Bloco P
**P-1. Não está pronto para uso clínico amanhã:**
1. Separação automática: 10% sem dono, sem medida de acerto, falha esperada em apinhamento.
2. Cervical: sem detecção geométrica; a de cor corta em 1,2 mm; faixa acastanhada decorativa em todo dente.
3. Margem da lente: pior ponto a 2,73 mm no único dente medido.
4. Lente isolada, sem contato com vizinhos, sem espessura mínima de fabricação, nunca impressa nem fresada.
5. Dois preenchedores divergentes; a região cervical vem do atlas, não do paciente.
6. Gengivoplastia em faixa reta por dente.
7. A pintura por IA altera a separação sem conferência de retorno.
8. Marcações do dentista não ficam salvas.
9. Nenhum teste com escaneamento real; nenhuma medida de tempo.
10. Sem validação clínica, sem registro de dispositivo, sem rastreabilidade de versão por caso além do pacote local.

**P-2.** Confirmo: ponte existe **só como etiqueta** (`odontogram.ts` 93 e `ScanStructures.tsx` 29). Faltam também: conectores e pônticos, biblioteca de dentes, articulador virtual e oclusão dinâmica, checagem de contato oclusal com o antagonista, eixo de inserção e retenções, espessura mínima por material, estratégia de fresagem e suportes de impressão, término de preparo, registro de mordida, importação de cor, formatos de laboratório além de STL e GLB.

**P-3.** **Não há decisão registrada** no repositório nem na memória do projeto: nenhuma menção a INPI, marca d'água de código ou regra de backend para isso. Ressalva importante para qualquer registro: a anatomia de referência vem de BodyParts3D (CC BY-SA 2.1 JP) e Z-Anatomy (CC BY-SA 4.0), que exigem crédito e mesma licença nas obras derivadas dos modelos.

---

## PARTE G e PARTE H
A Parte G é para o ChatGPT e o Gemini; a Parte H, para o Dr. Bruno e o protético. Não respondo por eles. O que o código diz sobre H-3 e H-4 está em D-8.

## PARTE I — o que não foi lido
Nesta rodada eu **também não reli** `docs/gemini-stl-cervical/07`, `08`, `10`, `12` nem `docs/paxmind/ETAPA-1-INTERFACE`, `IMPLANTE-EIXO-VISTAS-INTEGRACAO`, `RECORTE-FOTOS-GIRO-VALIDACAO`, `RECUPERACAO-COROA-LENTES-INTEGRACAO` e os `PAXMIND-*-CODIGO-COMPLETO`. São documentos e cópias de código de datas anteriores; onde divergirem, vale o código atual descrito aqui. Dos arquivos de código que o Dr. Replit leu só pelo cabeçalho, li inteiros: `veneer-coverage`, `veneer-reform`, `veneer-rim`, `veneer-margin-fit`, `facial-patch`, `review-geometry`, `scan-restorations`, `tooth-fill`. Li em parte: `scan-inspection`, `scan-surface-finish`, `review-package`, `veneer-reform-wrap`, `enamel-finish`, `implant-placement`. **Não li nesta rodada:** `basal-cap` (só cabeçalhos), `review-delivery`, `scan-crown`, `implant-fit`. O que muda as respostas de cima: as correções 0.1, 0.2 e 0.6.

---

## PARTE J — crítica das hipóteses

| # | Funciona? | O que quebra |
|---|---|---|
| J-1 | Sim, é o caminho certo para R5 | Pode não convergir em apinhamento real (sobreposição verdadeira não chega a 0,05 mm). Precisa de teto de voltas e de saída "sem veredito". O atlas preenche a proximal com forma padrão, então a interseção será entre **duas suposições**; só confie onde ao menos um lado foi visto pelo scanner |
| J-2 | Sim, e é barato | Regras que se contradizem; precisa de ordem de prioridade e de gravidade. Cuidado para a regra não virar o novo lugar dos números sem origem |
| J-3 | Em parte | Ver K-2: fazer por dente e em mm, não em `segmentArch`. Sem degrau geométrico na JAC, o segundo pico é ruído. Mínimo de 0,5 mm é razoável como partida |
| J-4 | **Fazer primeiro.** É a pergunta de maior retorno | Hoje o visualizador não lê PLY/OBJ; cor varia com scanner, luz e saliva; precisa calibrar pelo esmalte do próprio paciente, não por valor absoluto |
| J-5 | Sim; já existe em parte (`anatomical-proposal`: próprio → espelho → FDI) | Assimetria real do paciente; se o contralateral estiver mal separado, o erro é copiado |
| J-6 | Sim, concordo totalmente | Definir a confiança: número de votos, concordância entre vistas e distância ao ponto visto. Vai hachurar muita lingual no começo |
| J-7 | Sim | Só detecta divergência entre pintura e 3D, não erro comum aos dois. Custa uma renderização por vista |
| J-8 | **Indispensável. Sem isso, nada acima é verificável** | Um STL só gera ajuste excessivo àquele caso. Meta mínima: 3 a 5, incluindo um com recessão e um apinhado. Marcar à mão no pincel atual é lento; a memória do projeto registra que o Dr. Caio **rejeitou o pincel manual como solução** para o usuário final, então o gabarito seria tarefa interna, não fluxo do produto |
| J-9 | Sim | Exige **salvar** as marcações (hoje ficam só na aba) e guardar o STL de teste em local privado, fora do repositório |
| J-10 | Sim | Simetria e proporção são alerta, não aprovação: paciente real é assimétrico |

Ordem que eu seguiria: J-8 → J-4 → J-9 → J-10 → J-6 → J-1 → J-3 → J-2 → J-7 → J-5.

---

## O QUE NÃO FUNCIONA HOJE, SEM SUAVIZAR

1. O código corta antes de preencher. R5 não é obedecida.
2. Não existe detecção de cervical por geometria. Existe uma fronteira por setor, que não distingue JAC de margem gengival.
3. A cervical por cor é descartada além de 1,2 mm da gengiva. Recessão grave some.
4. Todo dente preenchido ganha uma faixa acastanhada decorativa, com ou sem recessão.
5. A região cervical dos dois preenchedores vem de regra ou de atlas, não do paciente; a ranhura real é suavizada.
6. Dois preenchedores produzem duas formas do mesmo dente e ninguém compara.
7. Não há medida de interpenetração nem de fresta entre dentes vizinhos.
8. Fronteira curva rejeitada vira reta em silêncio.
9. Apinhamento, giro e linguoversão não são tratados e nunca foram testados.
10. A lente é calculada isolada, sem vizinho, sem espessura mínima de fabricação, e nunca foi fabricada.
11. Único dado de margem em escaneamento real: pior ponto a 2,73 mm no dente 11.
12. Gengivoplastia é uma faixa reta por dente; zênite é só um marcador.
13. A pintura por IA altera a separação 3D, contra o que o relatório técnico afirma, e sem conferência de retorno.
14. Cor de scanner (PLY/OBJ) não é lida.
15. Marcações do dentista não são salvas.
16. Nenhum dos 333 testes usa escaneamento real. Tempo e memória nunca foram medidos.
17. Nenhum limiar tem origem documentada.
18. Não há métrica de forma clínica. A nota da auditoria mede coerência com larguras típicas, não acerto.

Resumo em uma linha: o motor fecha malhas e desenha uma lente plausível, mas ainda **não mede se o resultado está clinicamente certo**; antes de programar qualquer melhoria é preciso o gabarito (J-8) e a resposta sobre a cor do scanner (J-4).
