# DESENHO — ORIGEM DE CADA DECISÃO, MARCAÇÃO HUMANA PRESERVADA E PROVA DE ENCAIXE EM RODADA

Data: 25/12/2026 · De: Lovable (DRESTEVES) · Para: Dr. Caio, Replit e auditores
Natureza: **desenho**. Nenhum código foi alterado, nada foi executado, nenhum STL ou foto foi aberto.
Continua: `KAIZEN-RECUPERACAO-PINTURA`, `AUDITORIA-MANAGER-PROVA-DE-ENCAIXE`, `VISAO-SOBRE-GEMINI-REFINAMENTOS` (mesma pasta).

Vocabulário: **coloração** = imagem colorida devolvida pela IA para cada vista (antes chamada "pintura").

---

## 0. A ideia em uma frase

Hoje o sistema guarda **só a resposta final** de cada triângulo. O desenho passa a guardar **os três depoimentos separados** (humano, coloração, geometria) e a resposta final vira **conta refeita a qualquer momento**. Quem guarda depoimento nunca perde marcação e sempre sabe dizer quem decidiu.

---

## 1. O que existe hoje (lido no código em 25/12)

| Fato | Onde | Consequência |
|---|---|---|
| Uma única lista por arcada: `0` sem opinião, `1` gengiva, `FDI` dente, `100+FDI` cervical | `src/lib/tissue-review.ts` | Não há campo de origem |
| A lista vive só na memória da aba (`Map`) | `tissue-review.ts`, linha 5 | Recarregar a página apaga tudo |
| A chave é exame + impressão digital do STL + arcada | `registerScan`, `scanReview` | Bom: a marcação já está presa ao arquivo exato |
| A projeção das vistas **troca a lista inteira** | `setReviewedFaces`, chamada em `ScanCanvas.tsx:329` | Qualquer marcação anterior some |
| A marcação manual escreve **na mesma lista** | `editableFaces` | Depois de misturadas, não dá para separar humano de coloração |
| Os votos por vista existem só durante a conta | `votesToMarks` em `tissue-projection.ts` | Não se consegue auditar por que um triângulo virou gengiva |
| Limiares: gengiva ≥ 60% dos votos; dente+cervical ≥ 60%; cervical ≥ 75% e ≥ 3 votos; cervical só até 1,2 mm da margem | `votesToMarks`, `keepCervicalAtMargin` | São os únicos números em uso; não são tolerância clínica |
| O motor aplica a lista por cima da geometria, triângulo a triângulo | `applyReviewedFaces`, usado em `arch-teeth.ts:344` e `:476` | A coloração hoje **manda**, a geometria não é consultada na divergência |

Regra do dono que este desenho respeita: **não propor pincel manual**. A participação humana aqui é responder "sim / não / é gengiva" sobre um retalho inteiro que o sistema destaca. O pincel existente não é removido nem ampliado.

---

## 2. De cima para baixo: a tela primeiro

```text
┌────────────────────────── MAPA DE DECISÕES ──────────────────────────┐
│  [modelo 3D colorido por ORIGEM, não por tecido]                      │
│                                                                       │
│   ■ Humano   ■ Acordo   ■ Coloração   ■ Geometria   ■ Incerto  ■ Legado│
│                                                                       │
│  Dente 21 · margem: 62% acordo · 30% coloração · 8% incerto           │
│  ─────────────────────────────────────────────────────────────────── │
│  PERGUNTA 1 de 3  (retalho destacado piscando no modelo)              │
│  "Este pedaço é do dente 21?"     [ Sim ]  [ Não, é gengiva ]  [ Pular ]│
│  ─────────────────────────────────────────────────────────────────── │
│  Tocar em qualquer ponto → "Decidido por: coloração (5 de 7 vistas),  │
│                              geometria discordou, revisão R-0007"     │
│                                                                       │
│  PROVA DE ENCAIXE   Folga ●   Entrada ●   Borda ◐   Berço ●           │
│  Resultado: AJUSTA — a borda passa por 8% de área incerta             │
│                                         [ Responder as 3 perguntas ]  │
└───────────────────────────────────────────────────────────────────────┘
```

O que a tela exige do motor (e que hoje não existe):
1. origem por triângulo;
2. explicação por triângulo (quantas vistas, quem discordou, qual revisão);
3. fila de perguntas ordenada pelo impacto na margem;
4. a prova de encaixe apontando **quais triângulos** a reprovaram.

---

## 3. Os três depoimentos (dados)

Tudo indexado pelo **número original do triângulo no STL** e preso à impressão digital do arquivo. STL trocado = depoimentos antigos ficam arquivados como "de outro arquivo"; **nunca são transportados automaticamente**.

| Camada | Conteúdo por triângulo | Quem escreve | Quem **não** pode escrever |
|---|---|---|---|
| **H — Humano** | rótulo + trava + número do evento | só uma resposta humana | coloração, geometria, qualquer rotina automática |
| **C — Coloração** | os 3 contadores de voto (gengiva, dente, cervical) + nº de vistas que enxergaram de frente | só a projeção das vistas | — |
| **G — Geometria** | rótulo do separador + confiança (distância até a fronteira que ele achou) | só o separador | — |
| **L — Legado** | a lista atual, como está | migração única | ninguém depois |

**Resposta final e origem** não são guardadas como verdade: são **calculadas** por `resolver(H, C, G, L)` e gravadas apenas como retrato da revisão.

### 3.1 Caderno de eventos humanos (só acrescenta, nunca apaga)

```text
evento {
  id, quando,
  papel: "dentista" | "protético" | "técnico",      // papel, nunca nome
  tipo: "confirmar" | "rejeitar" | "reatribuir" | "destravar",
  alvo: { retalhoId, triangulosSha256, quantos },
  antes: { rotulo, origem },  depois: { rotulo },
  stlSha256, revisaoAnterior
}
```
Desfazer é um evento novo ("destravar"), não uma borracha. A camada H é sempre reconstruível relendo o caderno.

### 3.2 Recibo de cada vista (camada C)

`vistaId`, câmera, impressão digital da imagem recebida, impressão digital do pedido, se foi paga ou reaproveitada, quantos triângulos votou, quantos descartou por ângulo. Sem dado de paciente.

### 3.3 Revisão

`revisaoId = impressão digital de (STL, caderno H, votos C, versão do separador G, versão da regra)`.
Toda lente, todo laudo de encaixe e todo arquivo exportado carregam o `revisaoId`. Mesma revisão → mesmo resultado, sempre.

---

## 4. A regra de combinação (`resolver`)

Princípio: **a coloração diz de quem é o triângulo; a geometria diz por onde passa a linha; o humano corrige os dois.**

Avaliada nesta ordem, para cada triângulo:

| # | Condição | Resposta | Origem |
|---|---|---|---|
| 1 | H travado | o que o humano disse | **HUMANO** |
| 2 | C forte e G concordam | o rótulo comum | **ACORDO** |
| 3 | C forte, G discorda, triângulo **perto** da fronteira de G | tecido da coloração; a linha é reposicionada no sulco mais próximo (limitado) | **COLORAÇÃO** |
| 4 | C forte, G discorda, triângulo **longe** da fronteira | sem resposta | **INCERTO** |
| 5 | C ausente ou fraca, G confiante | rótulo de G | **GEOMETRIA** |
| 6 | L existe e nada acima respondeu | rótulo antigo | **LEGADO** |
| 7 | resto | sem resposta | **INCERTO** |

Definições a calibrar (ponto de partida, **não** tolerância clínica):
- "C forte" = os limiares atuais (60% / 75% / ≥ 3 votos) **e** pelo menos 2 vistas enxergando o triângulo de frente.
- "perto" = dentro da faixa de reposicionamento da borda (sugestão anterior: 0,5 mm).
- O **número do dente** nunca vem da coloração: vem da contagem ao longo do arco a partir da linha média.

### 4.1 Como o humano influencia além do triângulo que tocou

1. **Barreira:** a linha reposicionada (regra 3) não pode atravessar triângulo travado.
2. **Semente:** uma resposta "sim, é do 21" trava o retalho inteiro, não um triângulo.
3. **Desempate:** em retalho vizinho INCERTO que encosta num travado e não tem voto contrário forte, a pergunta sobe na fila — **não** é respondida sozinha.
4. **Contradição registrada:** se o humano contraria C e G juntos, vale o humano, e o evento recebe a marca "contra as duas testemunhas" para o auditor ver.

### 4.2 Garantias (cada uma vira um teste)

| Garantia | Teste que precisa falhar hoje e passar depois |
|---|---|
| Nova coloração nunca altera triângulo travado | Travar retalho, projetar vistas contrárias, conferir rótulo e origem |
| Recarregar não perde marcação | Gravar, descartar memória, reabrir pela impressão digital do STL |
| Mesma entrada → mesma revisão | Rodar `resolver` duas vezes e comparar `revisaoId` |
| Origem sempre preenchida | Nenhum triângulo com rótulo e sem origem |
| STL diferente não herda marcação | Trocar 1 byte do arquivo → camadas vazias + aviso |
| Destravar devolve a decisão às testemunhas | Evento "destravar" → origem volta a ACORDO/COLORAÇÃO/… |
| Ordem das vistas não muda o resultado | Embaralhar as 7 vistas → mesmos votos |

### 4.3 Migração do que existe

A lista atual não diz quem escreveu cada marca. Proposta honesta: entra inteira como **LEGADO**, com prioridade abaixo das três testemunhas novas e **acima do vazio**. Nenhuma marca antiga é promovida a "humano" por suposição. Como hoje a lista só vive na aba, na prática o legado só existe para quem estiver com a aba aberta no momento da troca.

---

## 5. Prova de encaixe — definição

Quatro medidores, cada um com número, incerteza e mapa de onde falhou. Resultado por medidor: **ENCAIXA · AJUSTA · NÃO ENCAIXA · NÃO MEDIDO**. "Não medido" nunca vale como aprovado.

| Medidor | Pergunta | Como mede | Sai da conta |
|---|---|---|---|
| **FOLGA** | O espaço de cimento é o combinado em todo lugar? | Distância da face interna da lente até o dente, ponto a ponto, na direção mais curta (não na direção de entrada) | mínimo, máximo, quanto da área está na faixa, mapa de aperto e de sobra |
| **ENTRADA** | A peça desce sem travar? | Conjunto das direções em que nenhum ponto prende ("céu de entrada"); eixo = centro desse conjunto. O que prende vira volume de alívio | abertura do céu em graus, mm³ de alívio, distância do alívio até a borda |
| **BORDA** | A margem termina onde o dente termina? | Distância da linha da margem (curva, não escadinha de triângulos) até a linha cervical da revisão | típico e pior desvio, trechos abertos, **% da borda por origem** |
| **BERÇO** | Assentada, ela fica parada? | Em quais das 6 direções de movimento (3 deslizar, 3 girar) a peça escorrega | lista das direções livres |

### 5.1 O elo novo: a borda herda a confiança da origem

- Margem sobre **HUMANO** ou **ACORDO** → pode ficar verde.
- Margem sobre **COLORAÇÃO** ou **GEOMETRIA** sozinhas → no máximo **AJUSTA**, com o trecho indicado.
- Margem sobre **INCERTO** ou **LEGADO** → **NÃO MEDIDO** naquele trecho.

É isso que liga as duas metades do desenho: uma lente não recebe verde em cima de uma fronteira que ninguém confirmou.

### 5.2 Régua honesta

Todo número sai com "±" derivado do tamanho dos triângulos do próprio STL. Exigência mais fina que a régua → **NÃO MEDIDO**, com o motivo. Nenhum valor de aprovação é fixado aqui: as faixas entram pela Configuração, definidas pelo dentista.

### 5.3 Prova da própria régua (sem STL de paciente)

Peça sintética boa sobre dente sintético; depois, estragos de propósito. Cada estrago tem de derrubar **o medidor certo e só ele**:

| Estrago | Deve derrubar |
|---|---|
| Folga zero | FOLGA (**NÃO ENCAIXA**, não "ajusta") |
| Calombo interno | FOLGA + ENTRADA |
| Peça inclinada | ENTRADA |
| Margem encurtada | BORDA |
| Margem sobre retalho incerto | BORDA → NÃO MEDIDO |
| Face interna lisa como um plano | BERÇO |
| Malha grosseira demais | tudo → NÃO MEDIDO |

---

## 6. A rodada em laço

```text
        ┌──────────────────────────────────────────────────────────┐
        ▼                                                          │
 1 COLORAÇÃO  → votos por vista (camada C)                         │
 2 GEOMETRIA  → separador (camada G)                               │
 3 RESOLVER   → rótulo + origem → revisão R-n                      │
 4 LENTE      → construída sobre R-n                               │
 5 PROVA      → 4 medidores + triângulos responsáveis              │
 6 PERGUNTAS  → até 3, as que mais mexem na margem                 │
 7 HUMANO     → sim / não / é gengiva  → caderno H ────────────────┘
```

Regras do laço:
- Os passos 1 e 2 só rodam de novo se a entrada mudou (vista nova, versão nova do separador). Resposta humana **não** gasta crédito: reaproveita C e G.
- Cada volta gera uma revisão nova; a anterior fica guardada.
- **Para** quando: os quatro medidores estão verdes; ou não há mais pergunta; ou atingiu o limite de voltas (sugestão: 5); ou o humano escolhe "entregar como AJUSTA".
- **Converge** porque trava humana nunca é desfeita por automação: a área incerta só diminui ou fica igual a cada volta.
- Saída de cada volta: laudo com `revisaoId`, os 4 resultados, % da margem por origem, perguntas respondidas e perguntas puladas.

O que o protético recebe no fim: a lente, a linha de margem, o eixo de entrada e o laudo. É o ponto em que hoje ele começaria a desenhar no Exocad.

---

## 7. Ordem sugerida de construção

1. Régua (§5) com a prova por estrago (§5.3) — sem ela nada adiante é comprovável.
2. Três camadas + caderno + revisão (§3), com as garantias do §4.2.
3. `resolver` (§4) e a cor por origem na tela.
4. Guardar as camadas no espaço privado do exame (mesmas regras de acesso dos arquivos).
5. Fila de perguntas e o laço (§6).
6. Só então: melhorar o separador e a coloração, medindo o ganho pela própria régua.

---

## 8. O que não está provado

- Nada disto foi programado nem medido. É desenho.
- 0,5 mm, "2 vistas de frente", "3 perguntas" e "5 voltas" são pontos de partida, não tolerância clínica.
- A convergência do laço é argumento, não medição.
- Não há teste com STL real em nenhum dos dois repositórios.
- O Protocolo-Manager não foi relido nesta rodada; a última leitura é a da versão `3104451`.
- Onde guardar as camadas no Manager (tabela, arquivo) é decisão do Replit: este documento define o conteúdo, não o endereço.
