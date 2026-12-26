# Análise do dossiê do Dr. Replit e arquitetura da Tela de Design do dente

Data: 25/12/2026 · Autor: Lovable (DRESTEVES) · Para: Dr. Caio, Dr. Replit e auditores
Entrada lida: `PAXODONTO-apresentacao-aos-agentes-2026-12-25_2.zip` (15 arquivos, 114 KB), inteiro.
Nada foi programado, executado nem publicado. Nenhum dado de paciente foi aberto.

Legenda: **FATO** = conferi hoje no arquivo ou no código · **OPINIÃO** = raciocínio meu, sem execução · **NÃO VERIFICADO** = não li hoje.

---

## 0. Conclusão em 6 linhas

1. O Replit recuperou a **coloração** (pintura) com cuidado e honestidade: recibo, hash, trava de custo, nada apagado. Isso se aproveita inteiro.
2. Mas a coloração dele só decide **o tecido** e só vale para **dois dentes (11 e 21) de um paciente**; quem diz "isto é o dente 11" ainda é uma faixa escrita à mão.
3. O número "85 a 87% de concordância" esconde o que importa: os dois métodos discordam em **cerca de 1.000 triângulos por dente, na borda da gengiva** — justamente onde a lente termina.
4. **Tela de design do dente: não existe no pacote.** Nenhuma menção a escolha de formato, abaulado, cobertura da cervical, permissão para o protético ou tela espelhada.
5. O que você pediu (encaixado na gengiva, cervical coberta, abauladinho, liso para a língua) **cabe na arquitetura** e está desenhado abaixo, com uma regra que protege o encaixe: **o design mora só do lado de fora da lente**.
6. Dez lentes na frente e os dentes do fundo: dá para manter o mesmo padrão, copiando o "DNA" das lentes que você já tem. Dente que **não existe mais** não recebe lente; recebe coroa, e a coroa herda o mesmo desenho.

---

## 1. O que o Replit fez — ponto a ponto

### 1.1 O que está bom e deve ser mantido

| # | Acerto | Onde | Tipo |
|---|---|---|---|
| A1 | Cada afirmação marcada como VISTO / PROVADO / HIPÓTESE / NÃO VERIFICADO | arquivo 00 | FATO |
| A2 | Nada é enviado à IA sem reserva de custo; resposta perdida vira `incerta` e não é reenviada sozinha | arquivo 04, `pintarVista` | FATO |
| A3 | Hash (SHA-256) do STL, de cada foto, mapa, imagem pintada e do arquivo de tecido | arquivo 04, `executarPintura` | FATO |
| A4 | Triângulo sem voto **não entra por palpite**: cai na regra antiga e é contado à parte | arquivo 04, `separarDentesPintados` | FATO |
| A5 | Saída em PNG (sem perda). É melhor que o nosso WebP para classificar cor | arquivo 04 × nosso `scan-simulation.functions.ts:27` | FATO + OPINIÃO |
| A6 | Só a clínica dona inicia; `aprovacaoClinica: false` sempre; empresa derivada no servidor | arquivo 04, rotas | FATO (pelo texto dele) |
| A7 | Achou sozinho o triângulo solto que "esticava" o dente 11 em 3,38 mm | arquivo 05 | FATO |
| A8 | Declara que nada foi validado clinicamente e que só há **um** caso real | arquivo 09 | FATO |

### 1.2 O que precisa melhorar (o que eu mandaria para ele)

| # | Achado | Evidência | Gravidade | Sugestão |
|---|---|---|---|---|
| R1 | **A coloração não separa um dente do outro.** O dente vem de faixas fixas em x (`MARCACAO_1924`), escritas para um paciente. | arquivo 04, `separarDentesPintados`: `x >= mk.esq && x < mk.meio ? 11 : ...` | alta | Sem isso não existe "10 lentes + dentes do fundo". Prioridade antes de qualquer tela: separar todos os dentes (o M13 dele), nomeando pela ordem ao longo da arcada. |
| R2 | **A largura é idêntica nos dois métodos** (8,81/8,81 e 8,54/8,54). Não é concordância: os dois usam o mesmo corte em x. | arquivo 05, tabela 2 | alta | Não apresentar largura como resultado da coloração. Ela ainda não mede o espaço entre dentes. |
| R3 | **O Jaccard de 0,85–0,87 esconde a diferença que importa.** No dente 11 a coloração tirou 975 triângulos do corte manual; no 21, 1.187. Quase tudo isso está na borda. | arquivo 05: "só manual 975 / 1.187" | alta | Trocar a régua: medir a **distância em milímetros entre as duas linhas de margem**, ponto a ponto ao longo da borda (mediana, pior ponto e onde fica). Jaccard de área premia o miolo do dente, onde ninguém discorda. |
| R4 | **15% do próprio dente ainda vem da regra antiga**: 1.142 de 7.542 no 11 e 1.128 de 7.255 no 21 ficaram sem voto. O "9,9% sem voto" é da arcada inteira e parece melhor do que é. | arquivo 05 (conta: 1.142 ÷ 7.542 = 15,1%; 1.128 ÷ 7.255 = 15,5%) | alta | Mostrar o "sem voto" **por dente e por região** (borda, entre dentes, face). Escolher as vistas extras pelo que falta ver, não por lista fixa. |
| R5 | **Não confere se a IA devolveu a imagem no lugar.** Ele mesmo declara (M2). Se a imagem voltar 6 pixels deslocada, a borda inteira vota errado. | arquivo 08, M2 | alta | Ver 1.3 abaixo: conferência barata, sem IA. |
| R6 | **Triângulo solto: o percentil esconde o defeito na tabela, mas o espinho continua na lente.** | arquivo 05, seção 3 | média | Tirar a ilha da **malha**, não só do número: manter a maior região ligada por arestas. O módulo `tooth-islands.ts` (`suspectIslands`) já está entre os 50 arquivos que ele copiou. |
| R7 | **A cervical é contada, mas não usada.** 8.777 triângulos de cervical exposta e nenhum uso clínico. | arquivo 05, tabela 1 | média | Ela é o alvo da Tela de Design: "cobrir a cervical" passa a ser medido contra esses triângulos (seção 4.5). |
| R8 | **"A lateralidade não é determinável pelo STL."** Discordo. | arquivo 04, `VISTAS_PINTURA` | média | OPINIÃO: um escaneamento não vem espelhado. Sabendo que é a arcada superior, onde é a frente (lábio) e onde é a face de mastigação, direita e esquerda do paciente ficam definidas pela geometria. Só é ambíguo se não se souber qual arcada é. Derrubaria esta afirmação: um STL real que, conferido por dentista, apareça invertido. |
| R9 | **Só arcada superior e 4 vistas.** Não há vista da arcada inferior. | arquivo 02, tabela 6 | média | Nosso conjunto tem 7 vistas, incluindo a oclusal inferior (`clinical-views.ts`). |
| R10 | **Custo estimado com a tabela de outro modelo.** | arquivo 04: "tabela do `gpt-image-1`" | baixa | Ele já declara (M11). Manter o aviso até conferir. |
| R11 | **A lente em si não mudou.** Face da frente escolhida por corte seco de direção, face interna sem folga e sem eixo de entrada. | minha auditoria do ramo `3104451` de hoje à tarde | alta | NÃO VERIFICADO de novo neste pacote, que não trata disso. Vale o que está em `AUDITORIA-MANAGER-PROVA-DE-ENCAIXE-2026-12-25.md`. |
| R12 | **Nenhuma tela de design do dente.** | busca no pacote por design, abaulado, côncavo/convexo, emergência, toggle, espelhada, autonomia: nenhuma ocorrência ligada a isso | alta para o seu pedido | Seção 4 deste documento. |

### 1.3 Como eu resolveria os dois defeitos que ele pediu (M1 e M2)

**M2 — a imagem voltou no lugar?** (sem gastar IA)

```text
render do STL ──► silhueta A (pixel com triângulo = dentro)
imagem pintada ─► silhueta B (pixel que NÃO é fundo azul = dentro)

1. sobreposição A∩B ÷ A∪B          → abaixo do limite: vista REJEITADA, não vota
2. tentar deslocar B de −8 a +8 px  → o melhor encaixe é em (0,0)? se não, é DESLOCADA
3. por dente: a borda do dente em B caiu sobre a borda em A?  → se não, só aquele dente não vota
```

Regra: vista rejeitada é **contada**, nunca corrigida em silêncio. Os limites são ponto de partida, a calibrar com mais de um STL.

**M1 — o triângulo solto**

| Passo | O que faz |
|---|---|
| 1 | Ligar os triângulos do dente pelos lados em comum |
| 2 | Ficar com a maior região; o resto volta para "sem decisão" e é contado |
| 3 | Só então medir altura e margem |
| 4 | Teste que derruba: colar de propósito 1 triângulo a 3 mm; a altura não pode mudar |

### 1.4 As sete confirmações que ele me pediu

| # | Pergunta dele | Resposta | Tipo |
|---|---|---|---|
| 1 | Quem importa `tissue-projection.ts`? | `ArchPaint.tsx`, `ScanCanvas.tsx`, `scan-capture.ts`, `scan-simulation-form.ts`, `scan-simulation.functions.ts` e o teste. Nenhum outro no commit atual. | FATO |
| 2 | Os 6 arquivos fecham a lógica? | A projeção sim: `tissue-projection` só depende de `scan-marking` (já copiado) e de `zod`. **Mas a parte que captura o id-buffer e chama a votação mora dentro da tela** (`ScanCanvas.tsx`, componente `MaskCapture`, função `project`). Ele refez isso no servidor, o que está certo. | FATO |
| 3 | O prompt mudou? | Última alteração em `scan-simulation-form.ts`: 13/12/2026. Nada depois. | FATO |
| 4 | Câmera em perspectiva ou ortográfica? | **Perspectiva**, abertura de 36°, posição inicial `[0, 2, 27]` (`ScanCanvas.tsx:409`). A câmera exata de cada vista é gravada como matriz por arcada. | FATO |
| 4b | Isso afeta a votação? | Não, desde que a foto enviada e o id-buffer usem **a mesma** projeção. A ortográfica dele é válida. O que muda é a cobertura entre os dentes. | OPINIÃO |
| 5 | Configuração da chamada | modelo `openai/gpt-image-2.5-sunburst` pelo gateway da Lovable, `1536x1024`, qualidade `high`, saída `webp`, duas imagens (foto e mapa por dente) | FATO |
| 6 | Como `MARGIN_MM2` (1,2 mm) e os limiares foram calibrados? | **Não foram calibrados em STL real.** São valores de partida. Nenhum dos nossos testes usa escaneamento real. | FATO |
| 7 | `viewer-inertia.ts` existe? | Sim: `src/lib/viewer-inertia.ts` e `use-viewer-inertia.ts`, criados no commit `3817d77`. | FATO |

### 1.5 Os cinco pedidos dele

| # | Pedido | Resposta |
|---|---|---|
| 1 | Módulos com teste fora do `ORIGEM.json` | Temos **67 arquivos de teste** em `src/test`; ele cita 49 (25 portados + 24 não portados). Os que tocam a lente e **não aparecem em nenhuma das duas listas dele**: `mold-profile` (`tooth-fill`, `basal-cap`, `atlas-transfer`), `cervical-reference` (`enamel-finish`), `veneer-closure` e `veneer-density` (`scan-restorations`, `basal-cap`), `treatment-quote`, `treatment-plan`, `tissue-review`, `viewer-inertia-hook`. Não sei quais estão entre os 25 que ele portou; ele deve cruzar com a lista dele. |
| 2 | Divergências no porte | (a) ele decide só tecido, nós também nomeamos o dente; (b) `keepCervicalAtMargin` não portado; (c) ele reamostra imagem de tamanho diferente, nós exigimos o quadro fixo; (d) 4 vistas contra 7; (e) sem a vista inferior. Nenhuma é erro; todas mudam cobertura. |
| 3 | M1 e M2 | Seção 1.3. |
| 4 | Conjunto de referência (verdade-terreno) | **Não existe.** É a maior lacuna dos dois lados. Proposta: o gabarito do próprio Dr. Caio, conferido pelo Dr. Esteves, como caso número 1. |
| 5 | Como validamos os 10 créditos por exame | `CREDITS_PER_EXAM = 10` é um valor fixo, cobrado uma vez na primeira vista bem-sucedida de um conjunto (`examChargeLabel`). É decisão comercial, não cálculo de custo. Se o Manager cobrar, o valor deve vir de configuração por clínica. |

**RESUMO EM 1 LINHA:** a coloração do Replit está bem construída e honesta, mas ainda é uma segunda opinião sobre gengiva em dois dentes; falta separar todos os dentes, medir a borda em milímetros e conferir o alinhamento da imagem antes de qualquer lente — e a tela de design não existe.

---

## 2. Suas perguntas, respondidas direto

| Pergunta | Resposta |
|---|---|
| O Replit fez a tela de design? | **Não.** O que existe no Manager, segundo ele, é a "receita" de espessura por dente (0,3 / 0,5 / 0,6 mm) e o Estúdio com Lente, Entrega e Dente ausente (não reli hoje). |
| E no nosso site? | Parcialmente. O Estúdio de Lentes tem: **Face externa** (Preservar, Suavizar, Reparar, com intensidade), **Contorno incisal** (Natural, Reta, Redonda, Ponta), **Abraço incisal** (0 / 0,4 / 0,8 mm) e espessura. Esses itens já têm preço aprovado por você. |
| O que não existe em lugar nenhum? | Cobertura da cervical, abaulado, lisura medida, cópia do padrão das lentes existentes, permissão para o protético, tela espelhada. |
| Dá para arquitetar? | Sim. Seções 3 a 6. |
| Côncavo-convexo, chave e fechadura, mantendo o padrão? | Sim, e é a regra central: a face de dentro é a chave (copia o seu dente, com a folga do cimento); a face de fora é o desenho. O design nunca toca a de dentro. |

### 2.1 "Tenho 10 lentes em cima; quero lente nos dentes do fundo também"

| Situação do dente do fundo | O que o sistema faz |
|---|---|
| **Existe, sem lente** | Recebe lente com o **mesmo DNA de design** das dez que você já tem (seção 4.3). A indicação em molar é decisão do dentista; o sistema só desenha e mede. Nosso código de lente não restringe por tipo de dente, mas **nunca foi testado em molar**. |
| **Não existe mais** | Lente não tem onde assentar. O caminho é implante com coroa ou ponte; a **face de fora da coroa herda o mesmo DNA**, para o sorriso ficar igual de ponta a ponta. |
| **Já tem lente** (os dez da frente) | Vale o que desenhamos antes: o dentista escolhe **manter** (viram doadoras do desenho) ou **substituir** (projeto em dois tempos). |

---

## 3. A ideia que organiza tudo: o design mora do lado de fora

```text
            LADO DE DENTRO                         LADO DE FORA
        (a chave na fechadura)                  (o que a língua sente)

   dente do paciente  ──copia──►  face interna        face externa  ◄── DNA de design
          +                          │                     │
   folga do cimento                  │    espessura        │
                                     └──────── lente ──────┘
                                             │
                                       borda (margem)
                                 onde as duas faces se encontram

   quem manda:  o escaneamento              quem manda:  dentista → (protético, se liberado)
   quem muda:   ninguém pela tela           quem muda:   a Tela de Design
```

| Regra | Consequência |
|---|---|
| A Tela de Design só altera a face de fora, a borda e a espessura | Mexer no design **não pode** estragar o encaixe |
| Toda mudança de design refaz sozinha a Prova de Encaixe | O protético nunca exporta um desenho bonito que não entra |
| A face de dentro tem uma impressão digital (hash) | Teste simples: mudar qualquer controle e a impressão digital da face interna tem de continuar igual |

---

## 4. A Tela de Design

### 4.1 Tela do dentista (computador)

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│  DESIGN DO SORRISO · Paciente [SANDBOX]            Arcada superior · 14 dentes · versão D-03  │
├───────────────────────────┬──────────────────────────────────────────┬───────────────────────┤
│  1 · PADRÃO                │                                          │  O QUE FOI MEDIDO      │
│  (•) Copiar as lentes que  │                                          │                       │
│      o paciente já tem     │          modelo 3D da arcada             │  Encaixe      ENCAIXA │
│  ( ) Biblioteca de formas  │      (gira sozinho; para no pior ponto)  │  Cervical coberta 96% │
│  ( ) Espelhar o outro lado │                                          │  Degrau na borda 0,03 │
│                            │                                          │  Língua: 0 saltos     │
│  2 · COMO O PACIENTE SENTE │   [ Frente ][ Bochecha ][ Língua ][ Corte ]│  Gengiva: sem pressão │
│  Cervical     [Coberta ▣]  │                                          │  Espessura mín. 0,31  │
│  Borda        [Rente   ▣]  │   ┌─ corte do dente 16 ────────────┐     │                       │
│  Abaulado     ○──●────○    │   │   gengiva ▓▓▓╲                 │     │  14 dentes            │
│               plano natural│   │              ╲▁▁ lente ▁▁      │     │  12 iguais ao padrão  │
│                    abaulado│   │   dente ░░░░░░░░░░░░░░│        │     │   2 exceções  [ver]   │
│  Lisura       [Lisa    ▣]  │   └────────────────────────────────┘     │                       │
│  Entre dentes [Fechado ▣]  │                                          │                       │
│                            │                                          │                       │
│  3 · PONTA DO DENTE        │   Aplicar a:  [Todos] [Só do fundo] [Escolher dentes]            │
│  Natural Reta Redonda Ponta│                                          │                       │
│  Abraço  0 · 0,4 · 0,8     │                                          │                       │
├───────────────────────────┴──────────────────────────────────────────┴───────────────────────┤
│  PROTÉTICO PODE AJUSTAR O DESIGN   [ ●──── LIGADO ]      limite: [ Ajuste fino ▾ ]             │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│  [ ↑ ][ ↓ ]      [ Desfazer ]      [ Comparar com o padrão ]      [ APROVAR DESIGN D-03 ]      │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

Celular: as três colunas viram três telas na ordem **modelo → escolhas → medições**, com a barra de baixo fixa.

### 4.2 Os controles falam a língua do paciente

| O que você disse | Controle | O que o sistema faz por baixo | O que ele mede e mostra |
|---|---|---|---|
| "a cervical exposta me dá uma coceirinha, quero coberta" | **Cervical: Coberta** | estica a borda da lente até cobrir os triângulos que a coloração marcou como cervical | **Cervical coberta: 0 a 100%**, por dente |
| "bem encaixadinho na gengiva" | **Borda: Rente** | a borda acompanha a linha da gengiva e afina até quase zero, sem degrau | **Degrau na borda**, em mm, pior ponto e onde fica |
| "mais abauladinho" | **Abaulado**: plano · natural · abaulado | aumenta a curva da face de fora no terço do meio do dente | altura da curva em mm e onde é o ponto mais saliente |
| "passo a língua e quero lisinho" | **Lisura: Lisa** | suaviza a face de fora e a passagem de um dente para o outro | **Saltos sentidos pela língua** (seção 4.4) |
| "encaixado do lado da bochecha" | vista **Bochecha** | mesma medição, pela face de fora | saltos pela bochecha |
| "o mesmo padrão em todos" | **Padrão** | uma receita só, aplicada a todos os dentes escolhidos | quantos dentes saíram iguais ao padrão e quantos viraram exceção |

Os controles novos (Cervical, Borda, Abaulado, Lisura, Entre dentes) **ainda não têm preço**: a tabela é editável na Configuração, por clínica, e o valor é decisão sua.

### 4.3 O DNA de design: como manter o mesmo padrão em dentes diferentes

```text
 suas 10 lentes                        DNA (uma receita pequena)                dentes do fundo
 no escaneamento                                                                 16 · 17 · 26 · 27
 ┌──┐┌──┐┌──┐┌──┐┌──┐    medir    ┌──────────────────────────────┐   aplicar   ┌───┐ ┌───┐
 │15││14││13││12││11│ ──────────► │ curva da face de fora         │ ──────────► │16 │ │17 │
 └──┘└──┘└──┘└──┘└──┘             │ (em % da altura e da largura) │  na escala  └───┘ └───┘
                                  │ ponto mais saliente           │  de cada
                                  │ como sai da gengiva           │  dente
                                  │ lisura · passagem entre dentes│
                                  └──────────────────────────────┘
```

| Item | Regra |
|---|---|
| O DNA é guardado em proporção, não em milímetros | o mesmo desenho serve para um incisivo de 9 mm e um molar de 10 mm de largura |
| Três origens possíveis | copiar as lentes existentes · biblioteca · espelhar o outro lado |
| Copiar é uma **medição**, não um palpite | cada dente doador dá a sua curva; o DNA é a mediana; doador muito diferente dos outros é mostrado e pode ser excluído |
| Limite honesto | o escaneamento mostra a lente por fora; ele não diz onde a lente antiga termina por baixo. Para **copiar o desenho** isso basta. Para **substituir** as dez, não basta. |

### 4.4 O teste da língua (a régua que ninguém fez)

Você descreveu o critério com o corpo: a língua passa e não pode tropeçar. Dá para medir isso.

```text
       uma esfera do tamanho da ponta da língua rola sobre os dentes prontos

   ●→→→→→→●→→→→→→●→→↓↑→→→●→→→→→→●        ↓↑ = a esfera pulou
   ─────╲_╱─────╲_╱──┐┌──╲_╱─────           = salto que a língua sentiria
     15     14    13 ││ 12    11
                     degrau entre lentes

   3 caminhos:  ao longo da arcada   ·   da gengiva para a ponta   ·   pela bochecha
```

| Medida | Como aparece |
|---|---|
| Saltos acima de um limite | contagem, e um ponto vermelho no 3D onde cada um está |
| Maior salto | em mm, com o dente e o lado |
| Passagem gengiva → lente | medida separada: é onde mora a sua "coceirinha" |

O tamanho da esfera e o limite do salto são **ponto de partida**; quem calibra é o seu gabarito, conferido pelo Dr. Esteves. Sem medição, o painel mostra **NÃO MEDIDO**, nunca verde.

### 4.5 O que a tela não deixa fazer

| Trava | Por quê |
|---|---|
| Abaulado encostando na gengiva | lente gordinha junto à gengiva junta placa e inflama. O abaulado mora no meio do dente; junto à gengiva a lente sai rente. A tela mostra em vermelho onde o desenho pressionaria a gengiva. |
| Borda abaixo da gengiva por conta própria | entrar sob a gengiva é decisão clínica do dentista, nunca do controle "Coberta". O automático para **na linha** da gengiva. |
| Espessura abaixo do mínimo do material | o Manager já tem espessura mínima por material (DentalWorks) |
| Exportar com Prova de Encaixe reprovada ou não medida | o design nunca passa por cima do encaixe |
| Cobrir cervical onde a coloração está em dúvida | a borda herda a confiança da origem: cervical de um só voto vira pergunta, não lente |

Estas travas são regras de software. Não substituem o julgamento do Dr. Esteves.

---

## 5. O interruptor do protético e a tela espelhada

### 5.1 Como funciona

```text
   DENTISTA                                            PROTÉTICO
   escolhe o design D-03
        │
        ├── interruptor DESLIGADO ──────────────►  vê o design, as medições e gera os STL
        │                                          controles travados (cinza, com cadeado)
        │
        └── interruptor LIGADO ─────────────────►  mesma tela, controles liberados
                                                   + ajuste por dente e por terço do dente
                                                        │
                                                   salva como P-01 (o D-03 fica intacto)
                                                        │
        ◄──────── "o protético mudou 3 coisas" ────────┘
        │   mapa de diferença em mm sobre o 3D
        │
   [ Aceitar P-01 ]   [ Ficar com D-03 ]      ← um clique
```

### 5.2 Tela do protético (interruptor ligado)

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│  DESIGN · versão do dentista D-03  →  minha versão P-01            LIBERADO: ajuste fino      │
├──────────────────────────────┬───────────────────────────────┬───────────────────────────────┤
│   COMO O DENTISTA PEDIU       │   COMO EU DEIXEI              │  O QUE MUDOU                  │
│   (travado)                   │   (editável)                  │                               │
│                               │                               │  16 · abaulado  +0,08 mm      │
│        3D  D-03               │        3D  P-01               │  17 · borda     −0,04 mm      │
│                               │                               │  26 · lisura    mais lisa     │
│   as duas vistas giram juntas │                               │                               │
│                               │                               │  Encaixe      ENCAIXA         │
│                               │  Dente [16 ▾]  Terço [meio ▾] │  Língua       0 saltos        │
│                               │  Abaulado   ○───●──○          │  Cervical     96% → 98%       │
│                               │  Borda      ○──●───○          │                               │
├──────────────────────────────┴───────────────────────────────┴───────────────────────────────┤
│  [ Voltar ao D-03 ]   [ Gerar STL: 1 · 2 · 3 · todos ]          [ ENVIAR P-01 AO DENTISTA ]    │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Regras do interruptor

| Regra | Detalhe |
|---|---|
| Quem liga | só o dentista responsável pelo caso; a permissão é conferida **no servidor**, pela sessão, nunca pelo botão |
| O que libera | três níveis: **Travado** · **Ajuste fino** (dentro de uma faixa em torno do pedido) · **Livre** |
| Como o protético ajusta | pelos mesmos controles, mais fino (por dente e por terço). **Sem arrastar linha e sem pincel.** |
| O original nunca é sobrescrito | cada versão é nova (D-01, D-02, P-01…); nada é apagado |
| Toda versão passa pelas mesmas provas | encaixe, cervical, borda, língua |
| Quem assina | o dentista aceita ou recusa a versão do protético com um clique; fica registrado quem, quando e sobre qual versão |
| O que o protético melhora vira aprendizado | um ajuste aceito pode virar forma nova na biblioteca **daquela clínica** |
| Isolamento | versões, biblioteca e permissões separadas por empresa; outra clínica recebe "acesso negado" |

---

## 6. Para o motor: o que a tela exige (de cima para baixo)

### 6.1 Contrato mínimo

```text
DesignDNA
  origem            copiar_existentes | biblioteca | espelhar
  doadores          lista de dentes usados para medir (se copiar)
  cervical          preservar | cobrir
  borda             rente | acima_da_gengiva (mm)
  abaulado          0..1      (plano → abaulado), ponto mais saliente em % da altura
  lisura            natural | lisa
  entre_dentes      natural | fechado
  ponta             natural | reta | redonda | ponta        ← já existe
  abraco_mm         0 | 0,4 | 0,8                            ← já existe
  face_externa      preservar | suavizar | reparar + força   ← já existe
  espessura_mm      valor                                    ← já existe

DesignVersao
  id, caso, empresa (da sessão), autor, papel (dentista | protético)
  baseadaEm         versão anterior
  dna               DesignDNA
  excecoes          por dente e por terço: só o que difere do DNA
  stlHash           impressão digital do escaneamento
  faceInternaHash   impressão digital da face de dentro  (não pode mudar entre versões)
  provas            encaixe · cervical coberta · degrau na borda · saltos da língua
  estado            rascunho | enviada | aceita | recusada

PermissaoProtetico
  caso, nivel (travado | ajuste_fino | livre), ligadaPor, ligadaEm
```

### 6.2 Ordem de construção

| Passo | O quê | Depende de |
|---|---|---|
| 1 | **Tela navegável com dentes simulados** `[SANDBOX / DADOS SIMULADOS DE PROTÓTIPO]`: controles, corte do dente, interruptor, tela espelhada, diferenças | nada. Pode ser feita já, para você ver e corrigir |
| 2 | Separar **todos** os dentes da arcada (R1) | coloração + geometria |
| 3 | Alinhamento da imagem e ilha solta (R5, R6) | coloração |
| 4 | Borda medida em mm e cervical por dente (R3, R7) | passos 2 e 3 |
| 5 | Lente por construção: face interna com folga e eixo de entrada; Prova de Encaixe | passo 4 |
| 6 | Face externa a partir do DNA; teste da língua | passo 5 |
| 7 | Copiar o DNA das lentes existentes | passos 2 e 6 |
| 8 | Versões, interruptor no servidor, isolamento por empresa | qualquer momento depois do 1 |

### 6.3 Testes que derrubam cada promessa

| Promessa | Teste |
|---|---|
| O design não toca o encaixe | mudar cada controle, um por vez: `faceInternaHash` igual antes e depois |
| "Coberta" cobre mesmo | dente sintético com faixa de cervical conhecida: cobertura ≥ limite; com "Preservar": 0% |
| "Rente" não deixa degrau | sabotagem: engrossar a borda em 0,2 mm → o medidor tem de acusar |
| A língua sente | sabotagem: desalinhar duas lentes vizinhas em 0,15 mm → 1 salto, no lugar certo |
| Mesmo padrão em dentes diferentes | aplicar o DNA em dois dentes de tamanhos diferentes: curva igual em proporção |
| Abaulado não pressiona a gengiva | abaulado no máximo: o terço junto à gengiva não muda |
| Interruptor desligado trava | protético tenta gravar → acesso negado, pelo servidor |
| Uma clínica não vê a outra | clínica B pede o design da clínica A → acesso negado |
| Nada some | gravar P-01 e conferir D-03 byte a byte |
| Sem medição não há verde | apagar uma prova → painel mostra NÃO MEDIDO e a exportação bloqueia |

---

## 7. Kaizens novos desta rodada

| # | Kaizen | Em uma linha |
|---|---|---|
| KD1 | O design mora fora | o encaixe fica protegido por construção, não por atenção |
| KD2 | DNA do sorriso | uma receita em proporção serve para qualquer dente |
| KD3 | Teste da língua | o critério do paciente vira número e ponto no 3D |
| KD4 | A cervical da coloração vira alvo | o que hoje é só contagem passa a guiar a borda |
| KD5 | A gengiva não paga a conta | abaulado só onde não inflama; a tela mostra o limite |
| KD6 | Escolher entre três, não regular dez | para o paciente: três prévias lado a lado ("qual você prefere?") em vez de controles |
| KD7 | A queixa vira controle | "coceirinha na cervical" liga Cervical: Coberta; o pedido do paciente fica guardado junto ao design |
| KD8 | Um padrão, quatorze dentes, só exceções | o humano olha os 2 que saíram do padrão, não os 14 |
| KD9 | O protético ensina a biblioteca | ajuste aceito vira forma nova da clínica |
| KD10 | Diferença em milímetros, não em opinião | dentista e protético discutem sobre um mapa de cor, não sobre "ficou melhor" |

---

## 8. O que eu não sei e o que não foi provado

| Item | Situação |
|---|---|
| Lente em molar com o nosso código | nunca testado |
| Medir o DNA das lentes existentes num escaneamento real | hipótese; depende de separar todos os dentes |
| Tamanho da esfera e limite do salto da língua | ponto de partida, sem calibração |
| Limites de alinhamento da imagem | ponto de partida, um só caso real existe |
| Lateralidade determinável pela geometria | opinião minha, contrária à do Replit; precisa de um caso conferido |
| Estúdio do MATRIX no Manager | não reli hoje |
| Quais 25 testes ele portou | não consta no pacote |
| Validação clínica | nenhuma, dos dois lados |

## 9. Uma pergunta ao Dr. Caio

Os dentes do fundo "que faltam":

- **A)** existem na boca e estão sem lente (recomendada como leitura: é o que o texto sugere)
- **B)** foram perdidos
- **C)** os dois casos

O documento já cobre os três; a resposta só define por onde o protótipo começa.
