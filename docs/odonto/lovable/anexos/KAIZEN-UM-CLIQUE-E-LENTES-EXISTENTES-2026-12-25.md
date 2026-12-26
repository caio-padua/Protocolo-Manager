# KAIZEN — VALIDAÇÃO EM UM CLIQUE, LENTES JÁ EXISTENTES E O LAÇO COMO PROTÓTIPO

Data: 25/12/2026 · De: Lovable (DRESTEVES) · Para: Dr. Caio, Replit, Anderson (protético) e Dr. Esteves
Natureza: **desenho**. Nenhum código alterado, nada executado, nenhum STL ou foto aberto.
Continua: `DESENHO-ORIGEM-DAS-DECISOES-E-PROVA-DE-ENCAIXE-2026-12-25.md` (mesma pasta).

---

## 0. A virada

O desenho anterior ainda pedia ao humano que **respondesse perguntas**. Para o Anderson, isso continua sendo trabalho.
A virada: **o sistema prova, o humano assina**. Ele não procura o erro; o sistema mostra o pior ponto e ele decide se libera.

| Hoje (Exocad) | Alvo |
|---|---|
| ~8 horas para 10 lentes | conferir e liberar o lote |
| desenha margem, eixo e forma com o mouse | não arrasta nada |
| procura o defeito girando o modelo | o modelo gira sozinho e para nos piores pontos |
| corrige ajustando linha | escolhe entre opções já prontas e já medidas |

Orçamento de cliques do protético por lote: **1** se tudo aprovou · **1 + 1 toque por exceção** se não.

---

## 1. A tela primeiro

### Tela 1 — Conferência (bater o olho)

```text
┌───────────────── LOTE · ARCADA SUPERIOR · 10 LENTES ─────────────────┐
│  15   14   13   12   11 │ 21   22   23   24   25                      │
│  ●    ●    ●    ●    ●  │ ●    ●    ◐    ●    ●                       │
│                                                                       │
│  [ modelo girando sozinho · 360° · para 2 s em cada pior ponto ]      │
│   "Pior ponto do lote: dente 23, borda distal"                        │
│                                                                       │
│  9 aprovadas · 1 com exceção                                          │
│                                  [ LIBERAR AS 9 APROVADAS ]           │
│  Dente 23 — escolha uma:   (A) borda no sulco  (B) 0,3 mm acima  (C) refazer vista │
│               cada opção já mostra os 4 medidores calculados          │
└───────────────────────────────────────────────────────────────────────┘
```

### Tela 2 — Medições e arquivos

```text
 Dente │ Folga │ Entrada │ Borda │ Berço │ Régua ± │ Arquivo
  11   │   ●   │    ●    │   ●   │   ●   │  ±0,0x  │ lente-11.stl
  23   │   ●   │    ●    │   ◐   │   ●   │  ±0,0x  │ aguardando escolha
 ─────────────────────────────────────────────────────────────
 [ Gerar STL: 1 lente ] [ Gerar selecionadas ] [ Gerar lote + laudo ]
```

Regras das telas:
- Nenhum controle de arrastar linha, ponto ou margem. Nunca.
- "Não medido" bloqueia o botão daquela lente, não o lote.
- O laudo sai junto com os arquivos e carrega a revisão que os gerou.

---

## 2. Como tirar o humano das perguntas (o que substitui a resposta dele)

O desenho anterior tinha 3 testemunhas (humano, coloração, geometria). Para o humano virar só assinatura, entram **mais testemunhas que não custam cliques**:

| # | Testemunha nova | O que afirma | Custo |
|---|---|---|---|
| T4 | **Declaração do paciente** (§3) | quais dentes já têm lente/coroa | 1 frase do paciente |
| T5 | **O outro lado** (espelho) | a margem do 11 deve espelhar a do 21 | zero |
| T6 | **O vizinho** | a linha cervical é contínua de dente para dente; salto brusco é suspeito | zero |
| T7 | **O lote** | 10 lentes do mesmo caso têm folga e eixo parecidos; a que destoa é exceção | zero |
| T8 | **A própria prova de encaixe** | entre duas fronteiras possíveis, vale a que gera lente aprovada | cálculo |

T8 é a peça que mais reduz clique: em área incerta, o sistema **monta as duas ou três lentes possíveis, mede todas** e só pergunta se mais de uma passar com resultados diferentes. Quando só uma passa, não há pergunta.

Quando ainda sobra dúvida, a pergunta nunca é "ajuste a linha". É **A, B ou C**, com as três já construídas e medidas.

---

## 3. "Tenho 10 lentes na arcada superior" — a declaração do paciente

Verificado no código em 25/12: **o site não tem hoje nenhum campo para o paciente declarar lentes ou coroas existentes**. É ferramenta nova.

### 3.1 O que a frase vira

```text
"Tenho 10 lentes em cima, cinco de cada lado"
        │
        ▼
 arcada superior · dentes 15 14 13 12 11 | 21 22 23 24 25 · tipo: lente
        │
        ▼  (confirmação visual: os 10 dentes acendem; paciente toca "é isso")
```
O paciente fala ou toca; não digita número de dente. A contagem "cinco de cada lado" usa a mesma regra de espelho a partir da linha média que o plano de tratamento já usa.

### 3.2 O que o sistema passa a saber antes de olhar o STL

| Sem declaração | Com declaração |
|---|---|
| trata toda superfície como dente natural | sabe que a superfície daqueles 10 é **cerâmica**, não esmalte |
| proporia preparo em todos | **não propõe preparo** onde vai manter |
| procura só a fronteira dente × gengiva | procura também o **degrau da lente antiga** junto à cervical |
| a cor diferente confunde a coloração | a cor diferente passa a ser esperada |

A declaração é testemunha, não verdade: o sistema procura o degrau da lente em cada dente declarado. Declarou e não achou → marca "declarado, não confirmado no escaneamento" e mostra ao dentista. Achou sem declaração → pergunta ao dentista, uma vez.

### 3.3 Uma pergunta só: **manter ou substituir?**

Por grupo (as 10), com opção de marcar exceção por dente. Quem responde é o **dentista**, não o protético.

**Manter:**
- nenhum preparo, nenhuma lente nova nesses dentes;
- as lentes existentes viram **doadoras de desenho**: proporção largura × altura, borda incisal, curvatura da face da frente e alinhamento são copiados, espelhados e ajustados para as lentes novas em outros dentes. O sorriso novo nasce combinando com o que o paciente já tem.

**Substituir — o limite físico que ninguém pode pular:**
- o escaneamento com a lente antiga no lugar mostra **só o lado de fora**. O dente preparado está escondido embaixo;
- a face interna da lente nova depende do dente **depois** da remoção. Não dá para fabricar a definitiva a partir deste STL;
- kaizen: **projeto em dois tempos**.

```text
 TEMPO 1 (hoje, com a lente antiga)        TEMPO 2 (após remover, novo escaneamento)
 forma externa aprovada ─────────────┐     dente real aparece
 (cópia da antiga ou ajustada)       │              │
                                     └──► sistema alinha os dois escaneamentos pelos
                                          dentes que não mudaram, veste a forma
                                          guardada sobre o dente real, roda a
                                          Prova de Encaixe → Tela 1
```
No Tempo 2 o protético não redesenha: a forma já estava decidida. Sobra para ele a conferência.

O alinhamento automático entre os dois escaneamentos é **hipótese a provar**; se os dentes de referência forem poucos (caso das 10 de cima, onde só os posteriores não mudam), o erro de alinhamento entra no "±" da régua.

### 3.4 Dado e origem

A declaração entra no mesmo caderno de eventos: papel "paciente", texto normalizado (lista de dentes e tipo), resposta do dentista (manter/substituir), e se o escaneamento confirmou. Nada de áudio guardado.

---

## 4. Mais kaizens

**K1 — Passeio pelos piores pontos.** O giro de 360° é automático e faz paradas nos 3 piores pontos de cada lente, com o número na tela. O olho humano confere o que importa em segundos.

**K2 — Validar em outro elemento.** Cada lente é conferida contra o dente do outro lado: a margem e a forma do 21, espelhadas, são comparadas com as do 11. Diferença grande não reprova (bocas não são simétricas), mas **rebaixa de verde para exceção**. Variante forte para testar o método: construir a lente do 21 **sem olhar o 21**, só a partir do 11 espelhado, e medir quanto ela erra no 21 real — isso dá o tamanho do erro do método sem precisar de gabarito humano.

**K3 — Um antes de dez.** Antes do lote, imprime-se **uma lente e o troquel do próprio dente**. Assentou na mão → libera as outras nove. É o teste de encaixe físico mais barato que existe e protege o lote inteiro.

**K4 — A exceção ensina.** Toda escolha A/B/C do Anderson fica registrada. Se ele escolhe sempre "0,3 mm acima", esse passa a ser o padrão **daquele laboratório** (configurável por empresa, nunca fixo no código).

**K5 — Confiança conquistada.** Depois de N lotes seguidos liberados sem nenhuma troca, o sistema passa a oferecer "liberação direta com conferência por amostra". N é definido pela clínica. Enquanto isso não for conquistado, o clique existe.

**K6 — Relógio do Exocad.** A tela mede o tempo entre "lote aberto" e "lote liberado". O alvo do produto vira um número: minutos por lente, comparado às ~48 min de hoje (8 h ÷ 10).

**K7 — Nome que a impressora entende.** Arquivo por lente (`lente-21.stl`), arquivo do lote e laudo, todos com a revisão. Suportes e posição de impressão continuam no programa da impressora; não são prometidos aqui.

---

## 5. O laço como protótipo (o que construir primeiro)

Protótipo navegável com **dentes sintéticos**, marcado como dados simulados, sem STL de paciente:

| Parte | No protótipo |
|---|---|
| Declaração do paciente (toque nos dentes + frase) | funciona de verdade |
| Manter / substituir e suas consequências no plano | funciona de verdade |
| 10 dentes sintéticos com lentes sintéticas | geometria gerada, não escaneada |
| Os 4 medidores | **calculados de verdade** sobre a geometria sintética |
| Giro automático com paradas nos piores pontos | funciona de verdade |
| Exceção A/B/C com medidores recalculados | funciona de verdade |
| Estragos de propósito (botão "sabotar") | funciona — é o teste da régua ao vivo |
| Gerar STL | gera o STL da lente sintética |
| Coloração por IA, separação de escaneamento real | **fora** do protótipo |

O que o protótipo prova: que a tela de um clique é suficiente e que a régua pega cada estrago.
O que ele **não** prova: que funciona na boca de alguém.

---

## 6. Teste de encaixe — desenho

| Nível | Teste | Aprova quando |
|---|---|---|
| 1 Régua | Peça boa + 7 estragos de propósito (tabela do documento anterior) | cada estrago derruba o medidor certo e só ele |
| 2 Método | Outro elemento: lente do 21 feita só pelo 11 espelhado | o erro medido cabe no "±" declarado |
| 3 Lote | 10 lentes sintéticas, 1 sabotada às escondidas | o sistema aponta exatamente a sabotada |
| 4 Dois tempos | Dente sintético com "lente antiga", depois sem | a forma guardada veste o dente novo e passa na prova |
| 5 Físico | Um antes de dez (K3) | a lente assenta no troquel impresso |
| 6 Humano | Anderson recebe o mesmo caso no Exocad e na Tela 1 | ele libera a peça do sistema sem refazer; tempo registrado |

Os níveis 1 a 4 não precisam de paciente. 5 e 6 precisam de impressora e do Anderson.

---

## 7. Zerar o humano — resposta franca

Dá para chegar a **um clique por lote**. Zerar não é recomendável para a liberação final: quem responde pela peça é o dentista e o protético, e a assinatura é o registro dessa responsabilidade. O que dá para zerar é o **trabalho**: desenhar, procurar, ajustar.

## 8. O que não está provado

- Nada foi programado nem medido.
- Achar o degrau de uma lente antiga no escaneamento é hipótese; lente bem adaptada pode não deixar degrau visível.
- O alinhamento entre os dois escaneamentos (§3.3) é hipótese.
- "48 minutos por lente" vem do relato do dono (8 h para 10), não de medição.
- Nenhum valor aqui é tolerância clínica; as faixas pertencem à Configuração.
