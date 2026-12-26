# PAXODONTO · PACOTE MASTER — da tela ao motor, em um documento só

Data: 25/12/2026 (22:25 Brasília · 26/12 01:25 UTC) · Autor: Lovable (projeto DRESTEVES) · Dono das decisões: Dr. Caio Pádua
Para: Dr. Replit (escritor único do Protocolo-Manager) · Cópia: auditores
Substitui como entrada única os sete documentos de 15 e 25/12 (seguem em `anexos/`, inteiros, para consulta).
No GitHub: `caio-padua/Protocolo-Manager`, ramo próprio `lovable/paxodonto-master-2026-12-25` (criado a partir de `3104451`), pasta `docs/odonto/lovable/`. O ramo de homologação do Replit não foi tocado.

Este documento é uma **proposta de ordem**, não uma tarefa criada por mim. A fila do Manager continua sendo uma tarefa por vez, autorizada pelo Dr. Caio. Nada aqui manda apagar dado, arquivo ou menu.

Legenda de cada afirmação:

| Marca | Significa |
|---|---|
| **FATO** | conferi hoje na fonte (GitHub do Manager, código do DRESTEVES ou pacote do Replit) |
| **PROVADO-GABARITO** | teste executado hoje, com resultado real, em forma matemática ou dado sintético — não em boca |
| **DESENHO** | arquitetura proposta, não programada |
| **HIPÓTESE** | precisa de teste em escaneamento real |
| **RELATO** | o Replit declarou no dossiê; eu não pude conferir no GitHub |

---

## 0. Conclusão em 10 linhas

1. O produto não é a lente. É **o protético conferir e liberar um lote com um clique**, sem arrastar linha. Tudo abaixo existe para sustentar essa tela.
2. O humano deixa de procurar erro. **O sistema prova, o humano assina.** Exceção vira escolha entre A, B ou C já construídas e já medidas.
3. A coloração (antes "pintura") diz **de quem é** cada triângulo. A geometria diz **onde passa a linha**. O humano corrige as duas. Guardam-se **os três depoimentos separados**; a resposta final é conta refeita.
4. A lente é **chave e fechadura**: a face de dentro copia o dente (com o espaço do cimento) e ninguém mexe nela pela tela. **O design mora só do lado de fora.**
5. A lente não é desenhada e depois testada: ela **nasce encaixável** — primeiro o cimento em todas as direções, depois o caminho de saída.
6. Quatro medidores, quatro palavras, em toda tela: **ENCAIXA · AJUSTA · NÃO ENCAIXA · NÃO MEDIDO**. "Não medido" nunca é verde.
7. A borda só fica verde sobre fronteira confirmada por humano ou por duas testemunhas.
8. A régua vem **antes** da separação. Sem régua confiável, nenhuma melhoria se prova.
9. Entrego junto um **código de referência da régua e das decisões, com 63 provas reais passando** (seção 8). Ele prova a régua em formas matemáticas; não prova encaixe em boca.
10. **Primeira trava de hoje:** a coloração que o Replit construiu **não está no GitHub**. Sem o envio dela, ninguém de fora consegue auditar nem continuar.

---

## 1. O que conferi hoje no GitHub do Manager

| Item | Resultado | Marca |
|---|---|---|
| Repositório | `caio-padua/Protocolo-Manager` | FATO |
| Ramo lido | `homologacao/paxmed-modelo-2b` | FATO |
| Versão no topo | `3104451` — "Implement motor-dresteves domain logic and tests", 25/12/2026 19:47 UTC | FATO |
| Mudou desde a minha auditoria da tarde? | **Não.** Mesma versão. | FATO |
| Arquivos no ramo | 6.460 (listagem completa, não cortada) | FATO |
| Arquivos com "pintura", "pintar" ou "coloracao" no nome | **0** | FATO |
| `pintura-render.ts`, `pintura-ia.ts`, `pintura-classificar.ts`, `pintura-separacao.ts`, `pintura-arcada.ts`, `routes/odonto-pinturas.ts`, migração `pax-odonto-pintura-arcada.sql` | descritos no dossiê de 25/12; **ausentes do ramo** | FATO (ausência) + RELATO (existência) |
| Telas de coloração do DRESTEVES (`ArchPaint`, `ScanCanvas`, `LensStudio`) | ausentes (decisão do dono: Lovable é lógica, Manager é tela) | FATO |
| Bibliotecas da coloração copiadas do DRESTEVES | presentes: `motor-dresteves/lib/tissue-projection.ts`, `tissue-review.ts` e testes | FATO |
| Skill visual | `.agents/skills/skill-layout-paxter/SKILL.md` (1.200 linhas) | FATO |
| Telas do dentista | `padcom/src/pages/cockpit-cliente/odonto/` (matrix, coroa, estudos-reais, fotos, atlas…) | FATO |
| Telas do protético | `…/odonto/protetico/` com 13 seções (`CasoEDentalWorks3D`, `AceitePeca`, `ParametrosEspessura`, `Fresadora`, `Forno`…) | FATO |
| Outros ramos | 8 no total; nenhum com nome de coloração | FATO |
| Mapa do ecossistema | DRESTEVES ↔ `caio-padua/DRESTEVES`; PAXMED tem como motor o `Protocolo-Manager`. O mapa **não registra** DRESTEVES ligado ao Manager | FATO |

Consequência: **tudo o que digo sobre a coloração do Replit vem do dossiê dele, não do código.** A auditoria do separador, da lente e das réguas (seção 2) vem do código do ramo.

Pedido zero ao Replit: enviar ao GitHub o trabalho de 25/12 (commit no ramo de homologação), com a identidade dele.

---

## 2. O que ele tem, onde falhou, o que se aproveita

### 2.1 O que está bom e fica (não refazer)

| O quê | Onde | Por que fica |
|---|---|---|
| "Não medido nunca aprova" | `odonto/distancia-superficies.ts`, `kaizen/viabilidade-fresagem.ts` | é a regra-mãe da régua |
| Distância entre superfícies nos dois sentidos, com teto de tempo e memória | `odonto/distancia-superficies.ts` (`distanciaPontosAoAlvo`) | é o medidor FOLGA pronto, faltando o sinal |
| Espessura por raio com abstenção | `odonto-ia/espessura-raio-3d.ts`, `medicao-lente-reaberta.ts` | serve ao miolo; a borda precisa de outra régua |
| Integridade de malha com duas políticas | `odonto/integridade-malha.ts` | pré-condição da prova |
| Pose conferida no servidor | `odonto/pose-rigida.ts` | base do alinhamento em dois tempos |
| Peça nova × peça aprovada | `kaizen/regressao-geometrica.ts` | base do Índice de Pulo |
| Desfecho com causa em lista fechada | `kaizen/desfechos.ts` | vira automático |
| Perfil de máquina sem valor fixo no código | `kaizen/viabilidade-fresagem.ts` | modelo de parametrização |
| Empresa derivada da sessão | `routes/odonto-estudos-reais.ts` | correto |
| Separador rejeita com motivo e tem classe INCERTO | `odonto/segmentacao-arcada.ts` | honesto |
| Recibo, hash de tudo, reserva de custo, resposta perdida vira `incerta` | coloração (RELATO) | correto |
| Triângulo sem voto não entra por palpite | coloração (RELATO) | correto |
| Saída em PNG, sem perda | coloração (RELATO) | melhor que o WebP do DRESTEVES para classificar cor |
| Cada afirmação marcada VISTO / PROVADO / HIPÓTESE | dossiê | manter em toda entrega |

### 2.2 Onde falhou (lista única, sem repetição)

| # | Falha | Evidência | Efeito na boca | Conserto (seção) |
|---|---|---|---|---|
| F1 | A importação trouxe a lógica e deixou a porta de entrada: a coloração só era chamada pelas telas, que não vieram | `motor-dresteves` tem `tissue-projection`, não tem quem o chame | o Manager perdeu gengiva × cervical × dente | 5.1 |
| F2 | Os seis dentes da frente saem fundidos num bloco | separa por vale ≥ 0,5 mm no perfil do topo da coroa; incisivos nivelados não têm vale (`segmentacao-arcada.ts`) | não há "dente 11" para vestir | 5.2, 5.4 |
| F3 | A linha da gengiva é uma altura por setor de 3°, alisada por mediana de 21° | 21° na frente ≈ largura de um incisivo | apaga zênite e papila; borda achatada | 5.2, 5.5 |
| F4 | O corte entre dentes é um plano radial | idem | fatia dente girado ou apinhado | 5.2 |
| F5 | O dente vem de faixas escritas à mão para um caso (`MARCACAO_1924`) e de dentes fixos `[11, 21]` | `lente-real.ts`, `estudo-real-e1.ts`, rota | vale para uma arcada só | 5.3, 5.4 |
| F6 | Face interna da lente = cópia exata do dente | `lente-real.ts` | **folga zero: não assenta** | 5.6 |
| F7 | Espessura pela altura z | idem | cervical irregular em margem curva | 5.6 |
| F8 | Parede lateral com espessura cheia | idem | degrau na gengiva | 5.6 |
| F9 | Face labial por corte seco de direção (`n.y < −0,25`) | idem | borda serrilhada; depende da orientação do arquivo | 5.6 |
| F10 | Furar a peça onde o scanner tem defeito | idem | buraco na face interna | 5.6 |
| F11 | `conferirLente` confere a casca, não o encaixe | idem | aprova peça que não entra | 6 |
| F12 | Quatro fábricas de lente no mesmo ramo, nenhuma com caminho de entrada | `lente-real.ts`, `motor-dresteves`, `matrix4d/lente.ts`, `atlas/lenteGeometria.ts` | **vale também para o DRESTEVES** | 5.6 |
| F13 | A tomada existe e ninguém liga: `compilarScan(positions, jaw, gumLine, reviewed?)` | `coroa/scanParaLente.ts` | o buraco tem a largura de um argumento | 5.3 |
| F14 | Caminho de arquivo com nome de pessoa gravado em script | `scripts/segmentar-11-21-ficha-1924.ts` | dado pessoal no repositório | 9, passo P0 |
| F15 | Constantes de um caso e números fixos (30%–85%, ±0,45 mm, 2,0 / 1,2) no código | separador e lente | fere "sem regra fixa no código" | 7 |
| F16 | A coloração só decide tecido e só em dois dentes | dossiê, `separarDentesPintados` (RELATO) | não existe "10 lentes + dentes do fundo" | 5.4 |
| F17 | Largura idêntica nos dois métodos apresentada como concordância | dossiê, tabela 2: 8,81/8,81 e 8,54/8,54 | os dois usam o mesmo corte em x | 6.5 |
| F18 | Jaccard 0,85–0,87 esconde ~1.000 triângulos de diferença por dente, na borda | dossiê: "só manual 975 / 1.187" | a diferença está onde a lente termina | 6.5 |
| F19 | 15% do próprio dente sem voto (1.142 de 7.542; 1.128 de 7.255) | dossiê | borda decidida pela regra antiga | 5.1 |
| F20 | Não confere se a imagem voltou no lugar | dossiê, M2 | 6 pixels de desvio e a borda vota errado | 5.1 — **referência pronta** |
| F21 | Triângulo solto escondido por percentil | dossiê, M1 | o espinho continua na lente | 5.1 — **referência pronta** |
| F22 | Cervical contada e não usada (8.777 triângulos) | dossiê | — | 4.3 |
| F23 | "Lateralidade não determinável" | dossiê | — | discordo; 5.4 |
| F24 | Só arcada superior e 4 vistas | dossiê | cobertura | 5.1 |
| F25 | Nenhuma tela de design do dente; nenhum campo de lentes existentes | busca no ramo e no dossiê; no DRESTEVES também não há | o pedido central do dono não tem onde morar | 4 |

### 2.3 Dívidas do meu lado (DRESTEVES) que **não** devem ser copiadas

| Dívida | Onde | No Manager |
|---|---|---|
| Marcações só na memória da aba | `tissue-review.ts` | gravar (5.3) |
| Nova coloração troca a lista inteira, inclusive o que o humano marcou | `setReviewedFaces`, `ScanCanvas.tsx:329` | trava humana |
| Um voto por pixel, sem peso por ângulo | `addVotes` | pesar pelo cosseno; abster abaixo de 0,25 |
| Espera fixa de 1.400 ms antes da captura | `ArchPaint.tsx:62` | sincronizar pelo quadro |
| Cobrança na primeira vista com sucesso | `exam-credits.ts` | cobrar no conjunto completo; valor por clínica |
| Cervical descartada além de 1,2 mm | `keepCervicalAtMargin` | parâmetro, não regra |
| Corta antes de preencher | `arch-compiler.ts` | a regra do dono é preencher antes de cortar |
| Limiares 60% / 75% / 3 votos **nunca calibrados em escaneamento real** | `votesToMarks` | parâmetros; calibrar com o gabarito |
| Nenhum teste usa STL real | 67 arquivos de teste | gabarito (9, P1) |
| Sem caminho de entrada nem teste de retenção | motor inteiro | 5.6 |

---

## 3. O produto visto de cima

```text
                            PAXMED (Manager) · B2B2B · uma empresa por clínica e por laboratório
   ┌───────────────────────────┐        ┌──────────────────────────────────┐        ┌────────────────────────────┐
   │ PACIENTE                  │        │ PAXODONTO · dentista ("Cara")     │        │ DENTALWORKS · protético     │
   │                           │        │ cockpit → ODONTOGRAMA 3D          │        │ ("Coroa")                   │
   │ T1 Declaração             │──────► │ T2 Coloração e Mapa de decisões   │        │ cockpit → DentalWorks 3D    │
   │ "tenho 10 lentes em cima" │        │ T3 Design do sorriso              │──────► │ T5 Conferência do lote      │
   │                           │        │    interruptor: protético ajusta? │        │ T6 Medições e arquivos      │
   │ escolhe entre 3 prévias   │◄────── │ T7 Prova de Encaixe (detalhe)     │◄────── │ T4 Design espelhado         │
   └───────────────────────────┘        │    aceita ou recusa a versão P-n  │  P-n   │    (só com interruptor)     │
                                        └──────────────────────────────────┘        └────────────────────────────┘
        empresa A (clínica)                       empresa A (clínica)                     empresa B (laboratório)
```

Regras de fronteira:

| Regra | Detalhe |
|---|---|
| Empresa sempre da sessão, no servidor | nunca do corpo do pedido nem do botão |
| Laboratório só vê o caso que a clínica liberou | outra empresa recebe "acesso negado" |
| O interruptor é permissão no servidor | quem liga é o dentista responsável; o botão só mostra o estado |
| Nenhuma versão é sobrescrita | D-01, D-02, P-01… só acrescenta |
| Preço e limite por empresa, na Configuração | nenhum valor de negócio no código |
| Telas com a cara do Manager | skill `skill-layout-paxter`: painel 3D saliente e côncavo, cantos quadrados, Lei do Lugar Fixo, vírgula decimal, datas no formato brasileiro, sem emoji |

A **Lei do Lugar Fixo** combina com o um clique: `LIBERAR` e `APROVAR DESIGN` nunca mudam de lugar, de texto nem de largura; a confirmação mora num espaço reservado ao lado.

---

## 4. As telas (o motor existe para elas)

As sete telas estão desenhadas por inteiro nos anexos. Aqui ficam as duas que definem o produto e o que cada uma exige do motor.

### 4.1 T5 · Conferência do lote — o um clique do protético

```text
┌───────────────── LOTE · ARCADA SUPERIOR · 14 LENTES · revisão R-0007 ─────────────────┐
│  17  16  15  14  13  12  11 │ 21  22  23  24  25  26  27                              │
│  ●   ●   ●   ●   ●   ●   ●  │ ●   ●   ◐   ●   ●   ●   ●                               │
│                                                                                       │
│  [ modelo gira sozinho · 360° · para 2 s em cada pior ponto ]                          │
│   "Pior ponto do lote: dente 23, borda distal"                                         │
│                                                                                       │
│  13 aprovadas · 1 com exceção                                                          │
│  Dente 23 — escolha uma:  (A) borda no sulco   (B) 0,3 mm acima   (C) refazer a vista   │
│                           cada opção já mostra os 4 medidores calculados               │
├───────────────────────────────────────────────────────────────────────────────────────┤
│  [ ↑ ][ ↓ ]              [ Ver medições ]              [ LIBERAR AS 13 APROVADAS ]      │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

| A tela promete | O motor precisa entregar |
|---|---|
| Um ponto por dente com uma de quatro palavras | os 4 medidores por peça (6) |
| Parar no pior ponto | cada medidor devolve **onde** falhou, não só quanto |
| A, B ou C já medidas | montar as alternativas e medir todas antes de perguntar (5.7) |
| Não medido bloqueia só aquela lente | resultado por peça, não por lote |
| Nenhum controle de arrastar | toda correção é parâmetro ou escolha |
| O laudo sai com os arquivos | `revisaoId` em tudo (5.3) |

Orçamento de cliques do protético por lote: **1** se tudo passou; **1 + 1 toque por exceção** se não.

### 4.2 T3 · Design do sorriso — dentista

```text
┌───────────────────────────────────────────────────────────────────────────────────────────┐
│  DESIGN DO SORRISO · [SANDBOX]                 Arcada superior · 14 dentes · versão D-03   │
├──────────────────────────┬────────────────────────────────────────┬───────────────────────┤
│ 1 · PADRÃO               │                                        │ O QUE FOI MEDIDO       │
│ (•) Copiar as lentes que │        modelo 3D da arcada             │ Encaixe       ENCAIXA  │
│     o paciente já tem    │   (gira sozinho; para no pior ponto)   │ Cervical coberta 96%   │
│ ( ) Biblioteca de formas │                                        │ Degrau na borda 0,03   │
│ ( ) Espelhar o outro lado│  [Frente][Bochecha][Língua][Corte]     │ Língua       0 saltos  │
│                          │                                        │ Gengiva   sem pressão  │
│ 2 · COMO O PACIENTE SENTE│  ┌─ corte do dente 16 ──────────┐      │ Espessura mín.  0,31   │
│ Cervical    [Coberta ▣]  │  │ gengiva ▓▓▓╲                 │      │                       │
│ Borda       [Rente   ▣]  │  │            ╲▁▁ lente ▁▁      │      │ 14 dentes              │
│ Abaulado    ○──●────○    │  │ dente ░░░░░░░░░░░░░│         │      │ 12 iguais ao padrão    │
│ Lisura      [Lisa    ▣]  │  └──────────────────────────────┘      │  2 exceções   [ver]    │
│ Entre dentes[Fechado ▣]  │                                        │                       │
│ 3 · PONTA DO DENTE       │  Aplicar a: [Todos][Só do fundo][Escolher]                     │
│ Natural Reta Redonda Ponta · Abraço 0 · 0,4 · 0,8                                          │
├──────────────────────────┴────────────────────────────────────────┴───────────────────────┤
│  PROTÉTICO PODE AJUSTAR O DESIGN   [ ●──── LIGADO ]     limite: [ Ajuste fino ▾ ]           │
├───────────────────────────────────────────────────────────────────────────────────────────┤
│  [ ↑ ][ ↓ ]     [ Desfazer ]     [ Comparar com o padrão ]     [ APROVAR DESIGN D-03 ]      │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

Celular: as três colunas viram três telas na ordem modelo → escolhas → medições, com a barra de baixo fixa.

### 4.3 O pedido do dono, traduzido em controle e em medida

| O que o Dr. Caio disse | Controle | O que o sistema faz | O que mede |
|---|---|---|---|
| "a cervical exposta dá uma coceirinha, quero coberta" | Cervical: Coberta | leva a borda até cobrir a faixa cervical | cervical coberta 0–100%, por dente |
| "bem encaixadinho na gengiva" | Borda: Rente | a borda segue a linha da gengiva e afina até quase zero | degrau na borda em mm, pior ponto |
| "mais abauladinho" | Abaulado | aumenta a curva de fora, no terço do meio | altura da curva e ponto mais saliente |
| "passo a língua e quero lisinho" | Lisura: Lisa | suaviza a face de fora e a passagem entre dentes | saltos sentidos pela língua |
| "do lado da bochecha" | vista Bochecha | a mesma medição pela face de fora | saltos pela bochecha |
| "o mesmo padrão nos dentes do fundo" | Padrão | uma receita só, em proporção | quantos saíram iguais; quantos são exceção |
| "chave e fechadura" | — (não é controle) | a face de dentro nunca muda pela tela | impressão digital da face interna igual entre versões |

Confirmado pelo dono em 25/12: **os dentes do fundo existem e estão sem lente.** Recebem lente com o mesmo padrão das dez da frente. A indicação em molar é decisão do Dr. Esteves. Dente perdido não recebe lente: recebe coroa, e a face de fora da coroa herda o mesmo padrão.

### 4.4 O que a tela não deixa fazer

| Trava | Por quê |
|---|---|
| Abaulado encostando na gengiva | junta placa e inflama; o abaulado mora no meio do dente |
| Borda abaixo da gengiva por conta do controle "Coberta" | entrar sob a gengiva é decisão clínica; o automático para na linha |
| Espessura abaixo do mínimo do material | o DentalWorks já tem o mínimo por material |
| Exportar com prova reprovada ou não medida | o design nunca passa por cima do encaixe |
| Cobrir cervical onde a coloração está em dúvida | a borda herda a confiança da origem |

São travas de software. Não substituem o julgamento do Dr. Esteves.

### 4.5 As outras telas, em uma linha (desenho completo nos anexos)

| Tela | Quem | O que faz | Anexo |
|---|---|---|---|
| T1 Declaração | paciente | toca nos dentes ou fala "10 lentes em cima, cinco de cada lado"; os dentes acendem; confirma | UM-CLIQUE §3 |
| T2 Mapa de decisões | dentista | 3D colorido por **origem**; fila de perguntas sim/não sobre um retalho inteiro; sem pincel | DESENHO-ORIGEM §2 |
| T4 Design espelhado | protético | dois 3D lado a lado (como o dentista pediu × como eu deixei), lista do que mudou em mm, envia P-n | ANALISE-REPLIT §5 |
| T6 Medições e arquivos | protético | tabela por dente com os 4 medidores e o ±; gera STL de 1, de algumas ou do lote, com laudo | UM-CLIQUE §1 |
| T7 Prova de Encaixe | os dois | lente translúcida, mapa de calor da folga, borda colorida, seta do eixo e a cúpula do céu de entrada | AUDITORIA §3.1 |

---

## 5. O motor, etapa por etapa

```text
 STL + declaração do paciente
   │
   ├─► E1 COLORAÇÃO   vistas → IA → confere alinhamento → votos pesados      (depoimento C)
   ├─► E2 GEOMETRIA   vincos → retalhos → linha na malha                     (depoimento G)
   │                                             humano: sim / não / é gengiva (depoimento H)
   ▼
   E3 RESOLVER  →  rótulo + ORIGEM por triângulo  →  revisão R-n (impressão digital)
   E4 NUMERAR   →  FDI por contagem ao longo do arco
   E5 MARGEM    →  linha (curva), não escada de triângulos
   E6 LENTE     →  cimento primeiro · céu de entrada · face interna por colunas
   E7 DESIGN    →  só a face de fora, a borda e a espessura
   E8 PROVA     →  FOLGA · ENTRADA · BORDA · BERÇO (+ VIZINHOS)
   E9 LOTE      →  exceções A/B/C já medidas  →  um clique
   E10 ENTREGA  →  STL por lente · troquel · laudo · relógio · Índice de Pulo
        ▲                                                           │
        └──────────── resposta humana volta ao caderno ─────────────┘   (não gasta IA)
```

### 5.1 E1 · Coloração

| Regra | Origem | Estado |
|---|---|---|
| Vista só vota se a imagem voltou no lugar: silhueta do render × silhueta devolvida; busca de −8 a +8 px | F20 | **referência pronta** (`conferirAlinhamento`) |
| Vista rejeitada é contada, nunca corrigida em silêncio | F20 | idem |
| Peso do voto = cosseno do ângulo de visão; abaixo de 0,25 o pixel se abstém | Gemini (aproveitado) | **referência pronta** (`purezaDosRetalhos`) |
| A IA diz só **tecido** (dente, gengiva, cervical, não sei). Nunca o número do dente | R4 | `resolver` |
| Testemunha de verdade é **vista diferente**, não três IAs lendo a mesma foto: 1 IA, 7 vistas | R6 | DESENHO |
| Vistas extras escolhidas **pelo que falta ver** (seção 10, N1), não por lista fixa | F19, F24 | DESENHO |
| Tirar a ilha da **malha**: fica a maior região ligada por arestas; o resto volta a "sem decisão" e é contado | F21 | **referência pronta** (`maiorRegiaoLigada`) |
| "Sem voto" mostrado por dente e por região (borda, entre dentes, face), não pela arcada inteira | F19 | DESENHO |
| Manter PNG, recibo, hash, reserva de custo | acertos dele | já existe (RELATO) |
| Nosso conjunto tem 7 vistas, com a oclusal inferior (`clinical-views.ts`); câmera em perspectiva de 36° | F24 | FATO no DRESTEVES |

Configuração que usamos, para ele conferir: `openai/gpt-image-2.5-sunburst` pelo gateway da Lovable, 1536×1024, qualidade alta, duas imagens de entrada (foto e mapa por dente). A projeção ortográfica dele é válida desde que foto e mapa de identidade usem a mesma câmera.

### 5.2 E2 · Geometria: cortar em retalhos

```text
 malha → vincos côncavos (o separador já mede o ângulo entre faces vizinhas)
       → RETALHOS: grupos de triângulos cercados por vinco
         (um dente vira de 1 a 5 retalhos; a gengiva, alguns)
```

| Regra | Resolve |
|---|---|
| A unidade de decisão passa a ser o **retalho**, não o setor de 3° nem a caixa 2D | F2, F3, F4 |
| Pureza do retalho: % dos pixels com a mesma classe, pesado por ângulo. Puro → batizado. Misturado → **vazou**, dividir | gengiva lisa sem vinco |
| Retalho mais largo que um dente plausível → dividir no estreitamento | F2 (dente × dente) |
| Só dentro do retalho vazado volta a coloração por pixel (`classifyPixel` → `addVotes` → `votesToMarks`), como bisturi da exceção | — |
| `incerteza-regioes.ts` continua, trocando caixa por retalho | aproveitamento |

HIPÓTESE central: que os vincos de uma arcada real separam dente de gengiva em retalhos limpos. O primeiro teste é: nenhum retalho cruza a marcação manual do 11 e do 21.

### 5.3 E3 · Três depoimentos, um caderno, uma revisão

Hoje guarda-se só a resposta final. Passa-se a guardar **quem disse o quê**.

| Camada | Conteúdo por triângulo | Quem escreve | Quem não pode escrever |
|---|---|---|---|
| **H** humano | rótulo + trava + número do evento | só uma resposta humana | qualquer rotina automática |
| **C** coloração | 3 contadores de voto + nº de vistas de frente | só a projeção das vistas | — |
| **G** geometria | rótulo + confiança + distância à fronteira + dente vizinho | só o separador | — |
| **L** legado | o corte manual do caso único, como está | migração única | ninguém depois |

A regra, nesta ordem (**PROVADO-GABARITO**: `resolver`, 18 provas):

| # | Condição | Resposta | Origem |
|---|---|---|---|
| 1 | H travado | o que o humano disse | HUMANO |
| 2 | C forte e G concordam no lado | rótulo comum; o número do dente vem de G | ACORDO |
| 3 | C forte, G discorda, **perto** da fronteira | tecido da coloração; a linha anda até o sulco | COLORAÇÃO |
| 3b | C forte, G não opinou | gengiva decide; dente precisa do número do vizinho, senão é pergunta | COLORAÇÃO ou INCERTO |
| 4 | C forte, G discorda, **longe** | sem resposta | INCERTO |
| 5 | C ausente ou fraca, G confiante | rótulo de G | GEOMETRIA |
| 6 | só o legado respondeu | rótulo antigo | LEGADO |
| 7 | resto | sem resposta | INCERTO |

| Garantia | Prova |
|---|---|
| Nova coloração nunca altera triângulo travado | PASS |
| Recarregar não perde marcação (H é relida do caderno) | PASS |
| Destravar é evento novo; devolve a decisão às testemunhas; nada é apagado | PASS |
| STL diferente não herda marcação | PASS |
| A ordem das vistas não muda os votos | PASS |
| Mesma entrada → mesma revisão; qualquer mudança → outra | PASS |
| Resposta humana só encolhe a área incerta (o laço converge) | PASS |
| O legado nunca é promovido a humano | PASS |
| Humano contra as duas testemunhas vale, e fica marcado para o auditor | PASS |

`revisaoId` = impressão digital (SHA-256) de **STL + caderno humano + votos + versão do separador + regra**. Nunca texto livre. Toda lente, laudo e arquivo carregam o `revisaoId`.

Onde ligar no código que já existe: o parâmetro `reviewed` de `compilarScan` (F13). O corte manual do caso único entra como **LEGADO**, bloqueado para fabricação (ideia do Gemini, aproveitada).

### 5.4 E4 · Numerar os dentes

| Regra | Detalhe |
|---|---|
| O número FDI sai da **contagem ao longo do arco**, a partir da linha média | nunca de voto local de IA |
| A IA só aponta âncoras: "isto é dente" e onde é a linha média | — |
| Vão maior que a largura esperada → possível dente ausente → um toque humano | — |
| Lateralidade | OPINIÃO minha, contrária à do Replit: um escaneamento não vem espelhado; sabendo a arcada, a frente e a face de mastigação, direita e esquerda ficam definidas. Derruba esta afirmação: um STL real que, conferido por dentista, apareça invertido. Enquanto isso, a confirmação de um toque que ele propôs (M14) fica |
| Declaração do paciente | entra como testemunha: "esses 10 são cerâmica, não esmalte" (5.8) |

### 5.5 E5 · A margem é uma linha

Triângulos travados fazem escada do tamanho da malha. A linha de término é uma **curva que corta os triângulos**. Sem isso, o medidor BORDA mede o serrilhado do scanner, não o erro da peça. A cervical deixa de ser "classe de triângulo" e vira **a faixa entre duas linhas** (seção 10, N2).

### 5.6 E6 · A lente nasce encaixável

```text
 1. dente travado (rótulos com origem)
 2. CIMENTO PRIMEIRO: engordar o dente pelo espaço do cimento em TODAS as direções (pela normal)
 3. CÉU DE ENTRADA: de todas as direções em que nada prende, escolher o centro   → eixo + cone em graus
 4. olhar o dente engordado ao longo do eixo, em colunas; guardar a altura mais alta de cada coluna
 5. face interna = essa altura                       (o que foi levantado = ALÍVIO, medido em mm³)
 6. face externa = design (seção 5.7), engordando pela normal — nunca somando no eixo
 7. borda = linha de margem, em rampa
```

| Por que nesta ordem | Prova |
|---|---|
| Somar a folga **ao longo do eixo** dá folga real = folga × cos(ângulo): a 60° cai pela metade; na parede lateral vai a zero | **PROVADO-GABARITO** (esfera, 0°, 30°, 60°, 80°) |
| Engordar pela normal dá a folga pedida em todo ponto | **PROVADO-GABARITO** |
| "Uma altura por coluna" não consegue ter retenção naquela direção: a peça nasce aprovada na ENTRADA | argumento; a provar no dente real |
| O eixo é o ponto do céu mais longe de qualquer proibição, não a primeira direção que passa | **PROVADO-GABARITO**: conicidade de 10° → cone de 20°; dente inclinado 15° → o eixo acompanha |

A fábrica 3 do Manager (`matrix4d/lente.ts`) **já trabalha em colunas**. Falta apontá-la para o dente real e para o eixo certo. É a ideia certa, no dente errado.

O que trazer do DRESTEVES para a lente do servidor: folga de 0,04 mm em rampa (`scan-restorations.ts`) e borda em rampa de 0,8 mm até 0,05 mm (`veneer-rim.ts`, `veneer-margin-fit.ts`). São valores de partida, não tolerância clínica.

Limites honestos: vale para entrada **reta**; inserção com giro não é tratada. Peças vizinhas com contato exigem ordem de assentamento (seção 10, N4).

### 5.7 E7 · O design mora do lado de fora

```text
        LADO DE DENTRO                              LADO DE FORA
   (a chave na fechadura)                      (o que a língua sente)

  dente  ──copia──►  face interna        face externa  ◄── DNA de design
    +                    │                    │
  cimento                └────── lente ───────┘
                               borda

  manda: o escaneamento                  manda: dentista → (protético, se liberado)
  muda pela tela: ninguém                muda pela tela: a Tela de Design
```

| Regra | Teste que a derruba |
|---|---|
| A Tela de Design só altera face de fora, borda e espessura | mudar cada controle, um por vez: a impressão digital da face interna tem de continuar igual |
| Toda mudança de design refaz a Prova de Encaixe sozinha | apagar uma prova → painel mostra NÃO MEDIDO e a exportação bloqueia |
| **DNA do sorriso**: a receita é guardada em proporção, não em milímetros | aplicar em dois dentes de tamanhos diferentes: curva igual em proporção |
| Três origens do DNA: copiar as lentes que o paciente já tem · biblioteca · espelhar o outro lado | — |
| Copiar é medição: cada dente doador dá a sua curva; o DNA é a mediana; doador que destoa é mostrado | HIPÓTESE (depende de E4) |
| Um padrão, quatorze dentes, só exceções | o humano olha os 2 que saíram do padrão |
| Exceção A/B/C: em área incerta, montar as 2 ou 3 lentes possíveis, medir todas e só perguntar se mais de uma passar com resultados diferentes | — |
| Antes de perguntar ao humano, **tentar os eixos vizinhos** dentro do céu | Gemini V3 (aproveitado) |

### 5.8 Lentes que o paciente já tem

| Passo | Regra |
|---|---|
| Declaração | "tenho 10 lentes em cima, cinco de cada lado" → 15 14 13 12 11 · 21 22 23 24 25; confirmação visual |
| É testemunha, não verdade | o sistema procura o degrau da lente antiga em cada dente declarado. Declarou e não achou → "declarado, não confirmado" |
| Uma pergunta ao **dentista**: manter ou substituir? | por grupo, com exceção por dente |
| **Manter** | nenhum preparo; as lentes antigas viram **doadoras do DNA** |
| **Substituir** — limite físico | o escaneamento com a lente no lugar mostra só o lado de fora. A face interna da nova depende do dente **depois** da remoção |
| Projeto em dois tempos | Tempo 1: forma externa aprovada. Tempo 2: novo escaneamento; o sistema alinha os dois pelos dentes que não mudaram, veste a forma guardada e roda a prova |

HIPÓTESES: achar o degrau de uma lente bem adaptada; alinhar dois escaneamentos quando poucos dentes ficaram iguais (o erro entra no ± da régua).

---

## 6. Prova de Encaixe — a régua

### 6.1 Os quatro medidores

| Medidor | Pergunta | Como mede | Sai da conta | Referência |
|---|---|---|---|---|
| **FOLGA** | sobra o espaço do cimento, sem tocar? | distância assinada da face interna ao dente, na direção mais curta, **por área** | mínimo, p5, p50, p95, mm² de interferência, de "sem cimento", de aperto e de sobra | `medirFolga` — 10 provas |
| **ENTRADA** | a peça desce sem travar? | o céu de entrada: cada triângulo proíbe meio céu; eixo = centro do que sobra | eixo, cone em graus, mm² e % de área retentiva | `ceuDeEntrada` — 5 provas |
| **BORDA** | a margem termina onde o dente termina? | distância da linha de margem à linha cervical da revisão | p95, pior ponto, **% da borda por origem** | `medirBorda` — 5 provas |
| **BERÇO** | assentada, fica parada? | tabela 6×6 das normais de contato (3 deslizar + 3 girar) | quantas das 6 direções escorregam | `medirBerco` — 5 provas |

Resultado da peça = o pior dos quatro; faltou um medidor → NÃO MEDIDO.

### 6.2 Regras que a régua nunca quebra

| Regra | Prova |
|---|---|
| Folga zero **reprova**, não "ajusta" | PASS |
| Encostar (0,003 mm) e entrar no dente (−0,5 mm) reprovam por **motivos diferentes** | PASS |
| O resultado não depende da densidade da malha | PASS (300 × 30.000 amostras) |
| Uma amostra ruim em dez mil não muda o status quando a área tolerada é parâmetro | PASS |
| Ruído do scanner não reprova a entrada quando a área tolerada é parâmetro | PASS |
| Régua mais grossa que a faixa pedida → NÃO MEDIDO | PASS |
| Todo número sai com ± (aresta local da malha e passo da grade) | no contrato |

### 6.3 A borda herda a confiança da origem (**PROVADO-GABARITO**)

| Margem passa sobre | Máximo que pode receber |
|---|---|
| HUMANO ou ACORDO | ENCAIXA |
| COLORAÇÃO ou GEOMETRIA sozinhas | AJUSTA, com o trecho indicado |
| INCERTO ou LEGADO | NÃO MEDIDO naquele trecho |

É o que liga as duas metades: nenhuma lente recebe verde em cima de fronteira que ninguém confirmou.

### 6.4 O BERÇO explica o "Abraço" da tabela de preços (**PROVADO-GABARITO**)

| Forma de contato | Escorrega em |
|---|---|
| Plano | 3 de 6 |
| Esfera | 3 de 6 |
| Cilindro | 2 de 6 |
| Três faces em canto | 0 de 6 |
| Lente lisa (calota rasa) | **3 de 6** |
| Lente lisa + um abraço incisal | **1 de 6** |
| Lente lisa + dois abraços | **0 de 6** |

O medidor diz quando o Abraço (0,4 e 0,8, já com preço aprovado) deixa de ser estética e vira necessidade. O BERÇO mede a forma do contato, não o atrito nem o cimento.

### 6.5 Trocar as réguas que enganam

| Régua atual | Problema | Régua nova |
|---|---|---|
| Jaccard de área entre dois métodos | premia o miolo, onde ninguém discorda | distância em mm **entre as duas linhas de margem**, ponto a ponto: mediana, pior ponto e onde |
| Largura do dente | os dois métodos usam o mesmo corte | não apresentar como resultado até E4 |
| Altura por percentil | esconde o espinho | tirar a ilha da malha e então medir |
| "Sem voto" da arcada inteira | parece melhor do que é | por dente e por região |
| `conferirLente` (casca fechada, volume ÷ área) | não confere encaixe | os 4 medidores |

### 6.6 Prova da própria régua: sabotagem controlada (**PROVADO-GABARITO**)

| Estrago de propósito | FOLGA | ENTRADA | BORDA | BERÇO |
|---|---|---|---|---|
| Nenhum (peça boa) | ● | ● | ● | ● |
| Folga zero | **NÃO ENCAIXA** | ● | ● | ● |
| Calombo interno | **NÃO ENCAIXA** | **NÃO ENCAIXA** | ● | ● |
| Margem encurtada 0,5 mm | ● | ● | **NÃO ENCAIXA** | ● |
| Margem sobre retalho incerto | ● | ● | **NÃO MEDIDO** | ● |
| Face interna lisa como um plano | ● | ● | ● | **NÃO ENCAIXA** |
| Malha grosseira demais | **NÃO MEDIDO** | ● | **NÃO MEDIDO** | ● |

Cada estrago derruba o medidor certo, e só ele. As sete linhas passaram.

### 6.7 Os seis níveis de teste de encaixe

| Nível | Teste | Precisa de | Estado |
|---|---|---|---|
| 1 Régua | forma de gabarito + sabotagem | nada | **feito na referência** |
| 2 Método | construir a lente do 21 **sem olhar o 21**, só pelo 11 espelhado, e medir o erro | dentes sintéticos; depois o gabarito | a fazer |
| 3 Lote | 14 lentes, 1 sabotada às escondidas: o sistema aponta a certa | dentes sintéticos | a fazer |
| 4 Dois tempos | dente sintético com "lente antiga", depois sem | dentes sintéticos | a fazer |
| 5 Físico | **um antes de dez**: imprimir uma lente e o troquel do próprio dente | impressora | a fazer |
| 6 Humano | o protético recebe o mesmo caso no Exocad e na T5; tempo registrado | o protético | a fazer |

---

## 7. Contratos de dados

Conteúdo, não endereço: tabela ou arquivo é decisão do Replit. Tudo isolado por empresa derivada da sessão.

```text
Depoimentos (por STL, pela impressão digital do arquivo)
  H  caderno de eventos  { id, quando, papel: dentista|protético|técnico|paciente,
                           tipo: confirmar|rejeitar|reatribuir|destravar,
                           alvo: { retalhoId, triângulos, impressão digital da lista },
                           antes, depois, stlSha256, revisaoAnterior }       ← só acrescenta; papel, nunca nome
  C  votos por triângulo { gengiva, dente, cervical, vistasDeFrente }
     recibo por vista    { vistaId, câmera, sha da imagem, sha do pedido, paga|reaproveitada,
                           alinhamento: ALINHADA|DESLOCADA|REJEITADA, triângulos votados, descartados por ângulo }
  G  por triângulo       { rótulo, confiante, distFronteiraMm, fdiVizinho, retalhoId }  + versão do separador
  L  legado              { rótulo }                                           ← migração única, bloqueado para fabricação

Revisao
  revisaoId = SHA-256( stlSha256 + caderno H + votos C + versão do separador + regra )
  retrato   = rótulo + origem por triângulo (HUMANO|ACORDO|COLORACAO|GEOMETRIA|LEGADO|INCERTO)

DeclaracaoPaciente
  arcada, dentes[], tipo: lente|coroa|implante, confirmadaNoEscaneamento: sim|não|não procurado
  decisaoDentista: manter|substituir (por grupo, com exceções por dente)

DesignDNA
  origem: copiar_existentes|biblioteca|espelhar · doadores[]
  cervical: preservar|cobrir · borda: rente|acima_da_gengiva(mm) · abaulado: 0..1 + ponto saliente em % da altura
  lisura: natural|lisa · entre_dentes: natural|fechado
  ponta, abraco_mm, face_externa, espessura_mm                                ← já existem no DRESTEVES, com preço

DesignVersao
  id (D-n | P-n), caso, autor, papel, baseadaEm, dna, excecoes (por dente e por terço)
  revisaoId, faceInternaHash                                                  ← não pode mudar entre versões
  provas, estado: rascunho|enviada|aceita|recusada

PermissaoProtetico
  caso, nivel: travado|ajuste_fino|livre, ligadaPor, ligadaEm                 ← conferida no servidor

LaudoPeca
  fdi, revisaoId, designVersao
  folga{…} entrada{ eixo, coneGraus, alivioMm3 } borda{ p95, pior, %porOrigem } berco{ livres } vizinhos{…}
  incertezaMm, resultado: ENCAIXA|AJUSTA|NAO_ENCAIXA|NAO_MEDIDO, piorPonto{ onde, quanto }
  arquivos[]{ nome, sha256, unidade: mm, referencial do eixo }

Lote
  caso, peças[], aprovadas, exceções[]{ fdi, opções A|B|C com laudo }, escolhas[], abertoEm, liberadoEm, liberadoPor(papel)
  minutosDeExocadInformados, etapasPuladas[]
```

### 7.1 Parâmetros (todos editáveis por empresa; nenhum é tolerância clínica)

| Parâmetro | Valor de partida | De onde veio |
|---|---|---|
| Faixa de folga do cimento | a definir pelo protético e pelo material | — |
| Folga usada hoje no DRESTEVES | 0,04 mm em rampa | código |
| Borda em rampa | 0,8 mm até 0,05 mm | código |
| Cone mínimo de entrada | a definir | — |
| Área retentiva tolerada (ruído) | a calibrar com o gabarito | — |
| Desvio máximo da borda | a definir | — |
| Direções livres toleradas no berço | a definir | — |
| Coloração forte | ≥ 60% dos votos e ≥ 2 vistas de frente | código + R6 |
| Cervical | ≥ 75% e ≥ 3 votos | código |
| "Perto" da fronteira | 0,5 mm | sugestão inicial |
| Abstenção por ângulo | cosseno < 0,25 | Gemini |
| Busca de alinhamento | ±8 px | sugestão inicial |
| Perguntas por volta / voltas | 3 / 5 | sugestão inicial |
| Esfera da língua, janela e limite do salto | a calibrar com o dono | — |
| Créditos por exame | 10 no DRESTEVES; no Manager, por clínica | decisão comercial |
| Controles novos de design (Cervical, Borda, Abaulado, Lisura, Entre dentes) | **sem preço** | decisão do Dr. Caio |

---

## 8. Código de referência entregue junto

Pasta `referencia/`. No GitHub os arquivos terminam em `.ts.txt`, para nenhuma ferramenta do Manager compilar por engano; no ZIP entregue ao Dr. Caio terminam em `.ts`, prontos para `bun test`.

| Arquivo | Conteúdo | Linhas |
|---|---|---|
| `regua.ts.txt` | `medirFolga`, `ceuDeEntrada`, `medirBerco`, `medirBorda`, `resultadoDaPeca` | 167 |
| `decisoes.ts.txt` | `camadaHumana`, `somarVistas`, `resolver`, `revisaoId` | 75 |
| `conferencias.ts.txt` | `conferirAlinhamento`, `purezaDosRetalhos`, `maiorRegiaoLigada`, `testeDaLingua` | 66 |
| `*.test.ts.txt` | as provas | 209 |
| `PROVAS-REAIS.log` | saída real da execução | — |

Execução real, 26/12/2026 01:37 UTC, `bun test` 1.4.5, fora do site:

```text
 63 pass
 0 fail
 107 expect() calls
Ran 63 tests across 3 files.
```

| Grupo | Provas | PASS | FAIL |
|---|---|---|---|
| FOLGA em esfera de folga conhecida | 10 | 10 | 0 |
| ENTRADA em tronco de cone de conicidade conhecida | 5 | 5 | 0 |
| BERÇO em formas de resposta conhecida | 5 | 5 | 0 |
| BORDA × origem | 5 | 5 | 0 |
| Sabotagem controlada | 8 | 8 | 0 |
| `resolver`, as 7 linhas | 11 | 11 | 0 |
| Garantias (trava, caderno, revisão, convergência) | 7 | 7 | 0 |
| Alinhamento da imagem | 3 | 3 | 0 |
| Pureza do retalho | 4 | 4 | 0 |
| Triângulo solto | 1 | 1 | 0 |
| Teste da língua | 4 | 4 | 0 |
| **Total** | **63** | **63** | **0** |

Durante a escrita uma prova falhou de verdade (degrau de 0,02 mm contra limite de 0,01 mm): o erro era da prova, não do código, e foi corrigida. Também achei e fechei uma lacuna minha: coloração forte sem geometria caía em INCERTO — o mesmo defeito que apontei no código do Gemini.

Checagem de tipos: os três arquivos passam em TypeScript no modo estrito.

**O que este código não é:**

| Limite | Detalhe |
|---|---|
| Não foi executado no Manager | é referência para portar, com as provas junto |
| Não lê STL | recebe amostras, normais e áreas; a ponte com `distancia-superficies.ts` é do Replit |
| Não mede o alívio em mm³ | depende das colunas (E6) |
| Não trata inserção com giro | só translação reta |
| O teste da língua é em um caminho, 2D | o 3D é a mesma conta ao longo de três caminhos |
| O alinhamento só acha deslocamento | escala e giro caem em REJEITADA, sem dizer qual |
| Nenhuma faixa de aprovação embutida | tudo por parâmetro |
| **Não prova encaixe em boca** | prova que a régua mede certo o que tem resposta conhecida |

---

## 9. Ordem de construção

Uma tarefa por vez. Cada passo só começa com a ordem do Dr. Caio e só termina com a prova ao lado.

| Passo | O quê | Pronto quando | Usa da referência |
|---|---|---|---|
| **P0** | Enviar ao GitHub o trabalho de 25/12. Tirar do código o caminho com nome de pessoa (F14). Constantes do caso para arquivo de caso | o ramo mostra os arquivos `pintura-*`; busca pelo nome não acha nada | — |
| **P1** | **Gabarito**: a arcada do caso único, revisada uma vez por humano, vira arquivo versionado fora do código | existe um arquivo com rótulo por triângulo e quem conferiu | — |
| **P2** | **Régua** no servidor: portar os 4 medidores sobre `distancia-superficies.ts`, com ± | as 25 provas de régua e as 8 de sabotagem passam no Manager | `regua` |
| **P3** | Rodar a régua na lente atual (`lente-real.ts`) | **a FOLGA tem de reprovar** (folga zero). Se aprovar, a régua está errada | — |
| **P4** | Conferência de alinhamento e ilha solta na coloração | vista deslocada 6 px é recusada; 1 triângulo a 3 mm não muda a altura | `conferencias` |
| **P5** | Três depoimentos + caderno + `revisaoId`; ligar o parâmetro `reviewed` | as 9 garantias passam; recarregar não perde nada | `decisoes` |
| **P6** | **T2 Mapa de decisões** (cor por origem, perguntas sim/não) | um toque mostra "decidido por…"; nenhum pincel | — |
| **P7** | Retalhos por vinco + pureza + numeração por contagem | **11 e 21 não se fundem**; nenhum retalho cruza o gabarito | `conferencias` |
| **P8** | Margem como linha; borda medida em mm contra o gabarito | sai mediana, pior ponto e onde — no lugar do Jaccard | — |
| **P9** | Lente por construção (cimento, céu, colunas) | a régua do P2 aprova a peça; face interna com impressão digital | `regua` |
| **P10** | **T7 Prova de Encaixe**, **T5 Conferência**, **T6 Medições** | nenhum verde sem medida; A/B/C já medidas | — |
| **P11** | **T3 Design** + DNA + teste da língua + **T4** e interruptor | mudar qualquer controle não muda a face interna; protético com interruptor desligado recebe acesso negado | `conferencias` |
| **P12** | **T1 Declaração**, manter × substituir, dois tempos | dentes sintéticos passam no nível 4 | — |
| **P13** | Um antes de dez: lente + troquel impressos; relógio e Índice de Pulo | primeira prova física, com o tempo anotado | — |

A régua (P2, P3) vem antes da separação (P7): sem régua, nenhuma melhoria posterior se prova. A primeira prova de que a régua funciona é ela **reprovar** a lente que existe hoje.

A tela navegável com dentes simulados pode ser feita a qualquer momento, em paralelo ao motor: o dono pediu, em 25/12, **só o desenho por enquanto**.

---

## 10. Melhorias novas desta rodada

| # | Ideia | Em uma linha | Por quê |
|---|---|---|---|
| **N1** | A próxima vista é a que mais enxerga o que falta | depois do primeiro conjunto, o servidor calcula de qual câmera se vê de frente a maior área sem voto e pede só essa | cada vista paga rende o máximo; substitui "subir de 4 para 7" por "subir até não faltar" |
| **N2** | A cervical é uma faixa entre duas linhas | linha da gengiva e linha onde o esmalte termina; "cobrir a cervical" = fechar a faixa; a cobertura é área, não contagem de triângulos | dá sentido clínico aos 8.777 triângulos e ao controle Cervical |
| **N3** | Ensaio geral sem IA | arcada sintética com resposta conhecida; uma "IA dublê" colore a partir da resposta com erros de propósito (6 px, cor desbotada, um dente a mais). Mede quanto erro de IA a cadeia aguenta **antes** de gastar | junta o "laço de custo zero" do Gemini com a sabotagem; o pintor dublê do Replit já existe |
| **N4** | Quinto medidor leve: **VIZINHOS** | interferência entre duas lentes vizinhas e distância no ponto de contato, na ordem de assentamento | os 4 medidores olham uma peça; 14 lentes se tocam entre si |
| **N5** | Orçamento de erro | cada etapa declara o seu ± (scanner, malha, linha de margem, alinhamento em dois tempos, impressora) e a soma tem de caber na faixa do cimento. A tela mostra a barra e quem gasta mais | diz onde vale a pena melhorar; impede prometer 0,02 mm com malha de 0,1 mm |
| **N6** | A impressora é um parâmetro | compensação por equipamento (o DentalWorks já tem Fresadora e Forno): folga alvo = cimento + compensação, calibrada pelo troquel do "um antes de dez" | fecha o ciclo entre a prova virtual e a física |
| **N7** | Uma palavra, quatro estados, em todo lugar | ENCAIXA · AJUSTA · NÃO ENCAIXA · NÃO MEDIDO na T2, T3, T5, T6, T7, no laudo e no nome do arquivo | Lei do Lugar Fixo aplicada à linguagem |
| **N8** | Troquel com o número em relevo | `21-R07` gravado na base do troquel (ideia do Gemini): dente e revisão legíveis na bancada | ninguém troca peça de dente nem de versão |
| **N9** | A queixa vira controle e fica guardada | "coceirinha na cervical" liga Cervical: Coberta e fica anotada junto ao design, como motivo | o protético entende o porquê sem telefonar |
| **N10** | Três prévias, não dez botões, para o paciente | o paciente escolhe entre três resultados lado a lado | decide quem não sabe regular |

---

## 11. Nada se perdeu: o livro-razão das ideias

Cada item de cada rodada, com o destino neste documento. ✔ = incorporado · ↻ = substituído por algo melhor · ✖ = recusado, com motivo.

### 11.1 Kaizen da recuperação (K1–K9)

| Id | Ideia | Destino |
|---|---|---|
| K1 | três testemunhas por triângulo | ✔ 5.3 (H, C, G) |
| K2 | a borda gruda no sulco | ✔ 5.3 regra 3; ↻ 5.2 (a borda do retalho já é o vinco) |
| K3 | pedir máscara chapada e conferir a silhueta | ✔ 5.1 (alinhamento) |
| K4 | "encaixável" em três números | ↻ 6.1 (quatro medidores) |
| K5 | corrigir `lente-real.ts` | ✔ 5.6, F6–F10 |
| K6 | assentamento virtual | ✔ 6.1 FOLGA e BERÇO |
| K7 | entregar onde o Exocad termina | ✔ E10, 7 `LaudoPeca` |
| K8 | gabarito do dono | ✔ P1 |
| K9 | dívidas do DRESTEVES | ✔ 2.3 |

### 11.2 Auditoria do Manager (A1–A10, B1–B9)

| Id | Destino | Id | Destino |
|---|---|---|---|
| A1 orientação por PCA | ✔ fica; aceitar câmera da coloração | B1 `MARCACAO_1924` | ✔ F5 → LEGADO |
| A2 altura por setor | ✔ F3 → 5.5 | B2 dentes fixos | ✔ F5 |
| A3 mediana de 21° | ✔ F3 | B3 corte seco de normal | ✔ F9 |
| A4 30%–85% fixo | ✔ F15 → 7.1 | B4 folga zero | ✔ F6 → P3 |
| A5 números fixos | ✔ F15 | B5 espessura por z | ✔ F7 |
| A6 vale no topo | ✔ F2 → 5.2 | B6 parede cheia | ✔ F8 |
| A7 plano radial | ✔ F4 | B7 furar a peça | ✔ F10 |
| A8 lateralidade | ✔ 5.4 | B8 confere a casca | ✔ F11 → 6 |
| A9 rejeita com motivo | ✔ 2.1 | B9 "é estudo" | ✔ 2.1 |
| A10 não recebe nada de fora | ✔ F13 | — | — |

Também da auditoria: encaixe por construção ✔ 5.6 · troquel de prova ✔ P13, N8 · coloração por batismo ↻ 5.2 (pureza do retalho, sem IA lendo números) · certidão do triângulo ✔ 5.3 · Índice de Pulo ✔ E10 · quatro fábricas ✔ F12.

### 11.3 Do Gemini — o que se aproveita

| Ideia | Destino |
|---|---|
| Lente só nasce de revisão aprovada, amarrada ao hash | ✔ 5.3 |
| Corte manual vira `legado_aproximado`, bloqueado para fabricação | ✔ 5.3 camada L |
| Recibo `fresh` × `reused_by_hash` | ✔ 7 recibo por vista |
| SKIP nunca conta como PASS | ✔ 6 |
| Abstenção em face oclusa ou rasante | ✔ 5.1 |
| Trava humana que reprojeção não sobrescreve | ✔ 5.3 |
| Medir interior separado da borda | ✔ 6.1 |
| Ordem canônica das etapas | ✔ com a régua antes (9) |
| Laço sem custo de IA | ✔ N3 |
| Retentativa nos eixos vizinhos antes de perguntar | ✔ 5.7 |
| Troquel com gravação em relevo | ✔ N8 |
| Organização das telas | ✔ 3, 4 |

### 11.4 Do Gemini — o que não se aproveita como está (G1–G17 e os 4 erros medidos)

| Id | Defeito | Destino |
|---|---|---|
| G1 | teste "reprova folga zero" espera AJUSTA | ✖ corrigido: prova "folga zero REPROVA" |
| G2 | só 2 dos 4 medidores existem | ✖ os 4 estão na referência |
| G3 | folga conta amostras, não área | ✖ corrigido e provado |
| G4 | entrada reprova com uma normal contrária | ✖ área tolerada por parâmetro, provado |
| G5 | não procura o eixo nem mede o cone | ✖ `ceuDeEntrada`, provado |
| G6 | soma a folga ao longo do eixo | ✖ provado que está errado; ↻ cimento primeiro |
| G7 | espessura somada no eixo | ✖ engordar pela normal |
| G8 | recebe as colunas prontas | aberto: a grade é trabalho do P9 |
| G9 | o bisturi não liga em dente × dente | ✖ 5.2 (largura plausível) |
| G10 | três IAs unânimes na mesma imagem | ✖ vistas diferentes |
| G11 | IA vota o número FDI | ✖ contagem ao longo do arco |
| G12 | nada liga a trava; não há como destravar | ✖ caderno, provado |
| G13 | `revisionId` texto livre | ✖ impressão digital, provado |
| G14 | manifesto sem unidade, referencial nem hash; destino "Claude 3D Build" | ✖ 7 `LaudoPeca`; destino não verificado |
| G15 | "Correção implementada" sem nada implementado | ✖ aqui cada item tem marca |
| G16 | nome de pessoa em teste | ✖ papel, nunca nome |
| G17 | testes só de soma e texto | ✖ gabarito e sabotagem |
| V3-1 | coloração forte sem geometria → INCERTO | ✖ regra 3b, provado |
| V3-2 | berço com 0 direções livres aprovado e 1 livre reprovado, sem definir o que é "livre" | ✖ BERÇO mede a peça **assentada**; a saída é da ENTRADA |
| V3-3 | 0,003 mm tratado igual a −0,5 mm | ✖ motivos distintos, provado |
| V3-4 | cone real de ~20° medido como 154,3° | ✖ provado: 10° de conicidade → 20° |

### 11.5 Meus refinamentos (R1–R12)

| Id | Ideia | Destino |
|---|---|---|
| R1 | cimento primeiro, foguete depois | ✔ 5.6 — provado |
| R2 | ENTRADA mede cimento sobrando (mm³) | ✔ 5.6 passo 5 — a fazer no P9 |
| R3 | o céu de entrada | ✔ 6.1 — provado |
| R4 | a IA aponta âncoras; o número vem da contagem | ✔ 5.4 |
| R5 | pureza do retalho | ✔ 5.2 — provado |
| R6 | testemunhas de verdade | ✔ 5.1 |
| R7 | a margem é uma linha | ✔ 5.5 |
| R8 | a régua declara a própria miopia | ✔ 6.2 — provado |
| R9 | trava em cadeia | ✔ 5.3 — provado |
| R10 | BERÇO pela tabela 6×6 | ✔ 6.4 — provado |
| R11 | sabotagem controlada | ✔ 6.6 — provado |
| R12 | Índice de Pulo antes de o protético devolver STL | ✔ 7 `Lote` (minutos e etapas) |

### 11.6 Origem das decisões e o laço

| Ideia | Destino |
|---|---|
| três camadas + legado | ✔ 5.3 |
| caderno só acrescenta; desfazer é evento | ✔ 5.3 — provado |
| `resolver` em 7 linhas | ✔ 5.3 — provado, com a 3b nova |
| barreira, semente, desempate, contradição registrada | ✔ 5.3; semente por retalho na T2 |
| a borda herda a confiança | ✔ 6.3 — provado |
| o laço em 7 passos, com parada e laudo por volta | ✔ diagrama da seção 5; convergência provada no modelo |
| migração honesta para LEGADO | ✔ 5.3 |

### 11.7 Um clique e lentes existentes

| Id | Ideia | Destino |
|---|---|---|
| — | o sistema prova, o humano assina | ✔ 0, 4.1 |
| T4 | declaração do paciente | ✔ 5.8 |
| T5 | o outro lado (espelho) | ✔ 6.7 nível 2 |
| T6 | o vizinho (linha contínua) | ✔ N4 |
| T7 | o lote (quem destoa) | ✔ 6.7 nível 3 |
| T8 | a própria prova escolhe a fronteira | ✔ 5.7 |
| KU1 | passeio pelos piores pontos | ✔ 4.1 |
| KU2 | validar em outro elemento | ✔ 6.7 nível 2 |
| KU3 | um antes de dez | ✔ P13 |
| KU4 | a exceção ensina | ✔ parâmetro por laboratório |
| KU5 | confiança conquistada | ✔ parâmetro por clínica |
| KU6 | relógio do Exocad | ✔ 7 `Lote` |
| KU7 | nome que a impressora entende | ✔ `lente-21.stl`, N8 |
| — | manter × substituir, dois tempos | ✔ 5.8 |
| — | zerar o humano | ✖ recomendado zerar o **trabalho**, não a assinatura |

### 11.8 Tela de Design (KD1–KD10) e melhorias da coloração (RC1–RC12)

| Id | Destino | Id | Destino |
|---|---|---|---|
| KD1 o design mora fora | ✔ 5.7 | RC1 coloração não separa dentes | ✔ F16 |
| KD2 DNA do sorriso | ✔ 5.7 | RC2 largura idêntica | ✔ F17 |
| KD3 teste da língua | ✔ provado | RC3 Jaccard esconde a borda | ✔ F18, 6.5 |
| KD4 cervical vira alvo | ✔ N2 | RC4 15% sem voto | ✔ F19, N1 |
| KD5 a gengiva não paga a conta | ✔ 4.4 | RC5 alinhamento | ✔ provado |
| KD6 três prévias | ✔ N10 | RC6 ilha na malha | ✔ provado |
| KD7 a queixa vira controle | ✔ N9 | RC7 cervical não usada | ✔ N2 |
| KD8 um padrão, só exceções | ✔ 5.7 | RC8 lateralidade | ✔ 5.4 |
| KD9 o protético ensina a biblioteca | ✔ por clínica | RC9 4 vistas, só superior | ✔ F24, N1 |
| KD10 diferença em mm | ✔ T4 | RC10 custo por tabela de outro modelo | aberto (dele) |
| — | — | RC11 a lente não mudou | ✔ F6–F12 |
| — | — | RC12 sem tela de design | ✔ 4 |

### 11.9 As melhorias que o próprio Replit propôs (M1–M14, P1–P5)

| Id | Proposta dele | Minha posição |
|---|---|---|
| M1 | percentil p99,9 para o triângulo solto | ↻ tirar a ilha da malha (referência pronta) |
| M2 | conferir alinhamento | ✔ referência pronta |
| M3 | portar `keepCervicalAtMargin` | ✔ como parâmetro; depois ↻ N2 |
| M4 | 4 → 7 vistas | ↻ N1 |
| M5 | voto pesado pelo ângulo | ✔ |
| M6 | mediana na fronteira | ✖ é o defeito F3 com outro nome; usar retalho e linha |
| M7 | perspectiva em vez de ortográfica | neutro: importa foto e mapa usarem a mesma câmera |
| M8 | vistas pelo eixo da arcada | ✔ incluído em N1 |
| M9 | duas rodadas de IA | ✖ dobra o custo; vistas diferentes rendem mais |
| M10 | WebP para guardar | ✔ só para arquivo; classificar em PNG |
| M11 | preço oficial do modelo | ✔ dele |
| M12 | regressão com o STL real | ✔ P1 |
| M13 | separar todos os dentes | ✔ P7 — é o mais importante |
| M14 | confirmar lateralidade uma vez | ✔ até a geometria provar |
| P1 | tela de validação clínica | ✔ é a T2 + P1 |
| P2 | PDF de uma página | ✔ é o laudo |
| P3 | link seguro para o protético | ✔ T5/T6 no DentalWorks |
| P4 | linha do tempo da arcada | depois |
| P5 | orçamento automático | ✔ `treatment-catalog` já tem os preços aprovados |

---

## 12. O que não está provado

| Item | Situação |
|---|---|
| Encaixe em boca | nada. Nenhuma lente foi impressa, fresada nem provada |
| Validação clínica | nenhuma, dos dois lados |
| Teste com STL real | nenhum no DRESTEVES; um caso no Manager (RELATO) |
| Vincos separam dente de gengiva em retalhos limpos | HIPÓTESE (P7) |
| Lente em molar | nunca testada |
| Copiar o DNA de lentes existentes num escaneamento real | HIPÓTESE |
| Achar o degrau de uma lente antiga | HIPÓTESE |
| Alinhar dois escaneamentos (dois tempos) | HIPÓTESE |
| Inserção com giro | não tratada |
| Todos os números da seção 7.1 | pontos de partida, não tolerância clínica |
| "8 horas para 10 lentes" e "30 a 40 min por dente" | relato do dono, não medição |
| A coloração do Replit | li o dossiê, não o código (não está no GitHub) |
| Se o Manager executa o que este documento descreve | nada foi executado lá |
| Arcada privada do dono no DRESTEVES | não reconferida desde 13/12 |

---

## 13. Uma pergunta ao Dr. Caio

Por onde o Replit começa, depois de enviar o trabalho ao GitHub (P0)?

- **A) Pela régua (P1 a P3)** — recomendada. É o que permite provar qualquer coisa depois, e a primeira prova é reprovar a lente atual.
- **B) Pela separação de todos os dentes (P7)** — o que mais aparece na tela, mas sem régua não há como dizer se melhorou.
- **C) Pela tela (P10/P11) com dentes simulados** — para ver e corrigir o desenho antes do motor.

---

## 14. Anexos (inteiros, na pasta `anexos/`)

| Arquivo | Conteúdo |
|---|---|
| `RESPOSTAS-PERGUNTA-UNIFICADA-2026-12-15.md` | função por função do motor do DRESTEVES; tabela de números |
| `KAIZEN-RECUPERACAO-PINTURA-2026-12-25.md` | K1–K9 |
| `AUDITORIA-MANAGER-PROVA-DE-ENCAIXE-2026-12-25.md` | auditoria do ramo `3104451`; T7 |
| `VISAO-SOBRE-GEMINI-REFINAMENTOS-2026-12-25.md` | G1–G17, R1–R12 |
| `DESENHO-ORIGEM-DAS-DECISOES-E-PROVA-DE-ENCAIXE-2026-12-25.md` | três depoimentos, laço; T2 |
| `KAIZEN-UM-CLIQUE-E-LENTES-EXISTENTES-2026-12-25.md` | T1, T5, T6; dois tempos |
| `ANALISE-REPLIT-E-TELA-DE-DESIGN-2026-12-25.md` | RC1–RC12; T3, T4; respostas às 7 confirmações e 5 pedidos do Replit |

RESUMO EM 1 LINHA: a tela de um clique manda; a coloração diz de quem é, a geometria diz onde, o humano corrige e tudo fica com origem; a lente nasce encaixável e o design mora só do lado de fora; a régua está provada em gabarito com 63 provas e ainda não em boca; e o primeiro passo é o Replit enviar ao GitHub o que construiu.
