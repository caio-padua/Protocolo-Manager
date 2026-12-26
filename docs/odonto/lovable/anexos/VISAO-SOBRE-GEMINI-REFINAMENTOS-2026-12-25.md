# VISÃO SOBRE AS SUGESTÕES DO GEMINI + REFINAMENTOS DA PROVA DE ENCAIXE

Data: 25/12/2026 · De: Lovable (DRESTEVES) · Para: Dr. Caio, Replit, Gemini e auditores
Continua: `AUDITORIA-MANAGER-PROVA-DE-ENCAIXE-2026-12-25.md` (commit `6bca490`).
Nenhum código de produto foi alterado. Nada foi executado. Nenhum STL ou foto foi aberto.

## 0. O que foi lido
| Material | Leitura |
|---|---|
| Texto colado do Gemini (99 linhas) | inteiro |
| `PAXODONTO_ESCADA_MD` (6 arquivos .md) | inteiro |
| `PAXODONTO_MASTER_IMPLEMENTACAO` (6 arquivos .ts, 1 teste, 3 .md) | inteiro |
| DRESTEVES: `tissue-review.ts`, `tissue-projection.ts`, `ScanCanvas.tsx:320-332`, `arch-compiler.ts` | trechos, para conferir afirmações |

Limites: os testes do Gemini não foram rodados. O ramo do Manager não foi relido nesta rodada (vale a leitura de `3104451`).
O próprio Gemini declara que **não abriu** o ZIP anterior; o que ele afirma sobre o código vem dos relatórios, não da leitura.

## 1. Como o Gemini enxerga
Como **auditor de cartório**: quem aprovou, qual arquivo, qual versão, quanto custou, o que foi reaproveitado.
É a metade que faltava na minha proposta (eu olhei a peça; ele olhou o rastro).
A metade geométrica do pacote dele é a minha proposta anterior transcrita em esqueleto de código; ali não há ideia nova e há erros.

## 2. O que aproveitar
| Do Gemini | Veredito | Observação |
|---|---|---|
| Lente só nasce de revisão aprovada, amarrada ao hash do STL e das faces travadas | APROVEITAR | melhor contribuição do pacote |
| Corte manual do caso único vira `legado_aproximado`, bloqueado para fabricação | APROVEITAR | |
| Recibo `fresh` × `reused_by_hash` × reserva não liquidada | APROVEITAR | |
| SKIP nunca conta como PASS | APROVEITAR | |
| Voto abstém em face oclusa ou rasante (`cos < 0,25`), pesa pelo ângulo | APROVEITAR | melhora nosso `addVotes`, que hoje conta 1 voto por pixel sem peso |
| Trava humana que reprojeção não sobrescreve | APROVEITAR, com cadeia de revisões (R9) | |
| Ordem canônica IA1 → retroprojeção → gate → IA2 → construção → medição → IA3 | APROVEITAR, mudando a posição da régua (seção 6) | |
| Medir interior separado da borda | APROVEITAR | |

## 3. O que não aproveitar como está (defeitos, ponto a ponto)
| # | Arquivo | Defeito | Consequência |
|---|---|---|---|
| G1 | `tests/…escada.test.ts` P4 | O teste se chama "reprova folga zero" e **espera `AJUSTA`** | Contraria a regra do próprio pacote: a régua tem de reprovar a folga zero |
| G2 | `prova-de-encaixe.ts` | Só existem FOLGA e ENTRADA. BORDA e BERÇO não foram escritos; `coneMinGraus` e `bordaP95MaxMm` nunca são lidos | "Os 4 medidores" são 2 |
| G3 | `avaliarFolga` | Conta amostras, não área; 1 amostra fora entre 10 mil muda o status; mistura o "snap" da margem dentro da folga | Resultado depende da densidade da malha |
| G4 | `avaliarEntrada` | Reprova com **uma** normal contrária, sem tolerância e sem profundidade em mm | Em escaneamento real (ruído nas normais) reprova 100% dos casos |
| G5 | `avaliarEntrada` | Testa um eixo recebido; não procura o eixo nem mede o cone | ENTRADA em graus não existe |
| G6 | `foguete-de-re.ts` | Soma `altura + folga` **ao longo do eixo** | A folga real (perpendicular) vale `folga × cos θ`: a 60° cai pela metade, na parede proximal vai a zero. "Folga uniforme" é falso. É o mesmo erro da "espessura pela altura" do Replit |
| G7 | `foguete-de-re.ts` | A espessura também é somada ao longo do eixo | Lente fina nas faces inclinadas |
| G8 | `foguete-de-re.ts` | Recebe as colunas prontas; a parte difícil (grade, resolução, paredes verticais, costura da borda) não existe | É uma soma de dois números |
| G9 | `batismo-retalho.ts` | O "bisturi" só liga em gengiva × dente. **Dente × dente (11 × 21) não liga** | É justamente o defeito observado: os 6 anteriores fundidos |
| G10 | `batismo-retalho.ts` | Exige 3 IAs unânimes sobre as mesmas imagens | 3 leitores da mesma foto erram juntos; triplica o custo por exame |
| G11 | `batismo-retalho.ts` | A IA vota o número FDI retalho a retalho | Numeração é contagem ao longo do arco, não opinião local (R4) |
| G12 | `certidao-triangulo.ts` | Nenhuma função liga `locked = true`; não há como destravar por nova revisão | A trava não nasce e não se corrige |
| G13 | `contratos-revisao.ts` | `revisionId` é texto livre; faltam hash dos parâmetros/versão do algoritmo e hash dos arquivos de saída | Dá para repetir um id com conteúdo diferente |
| G14 | `ponte-3d-build.ts` | Manifesto sem unidade, sem referencial do eixo, sem hash dos arquivos; "Claude 3D Build" como destino | Não conheço produto com esse nome; não verifiquei. Tratar como destino hipotético |
| G15 | `02_AUDITORIA_E_CORRECOES.md` | Coluna "Correção Implementada" | Nada foi implementado no Manager: são 6 arquivos soltos que nenhum fluxo chama. É a falha nº 1 que o próprio Gemini aponta no Replit |
| G16 | teste P1-P2 | usa um nome de pessoa como aprovador | trocar por identificador neutro |
| G17 | testes | "Zero skip" e determinísticos, mas só testam somas e comparações de texto | Não provam encaixe |

## 4. Afirmações do Gemini conferidas no DRESTEVES
| Afirmação | Conferência |
|---|---|
| A coloração usa regra de cor HSV com limiar fixo | VERDADEIRO: `classifyPixel` (`tissue-projection.ts:46`) |
| Reprojeção sobrescreve a revisão | VERDADEIRO: `setReviewedFaces` troca o vetor inteiro (`tissue-review.ts:54`, chamado em `ScanCanvas.tsx:329`); e vive só na memória da aba |
| `setTimeout(1400)` em `ScanCanvas.tsx` | LOCAL ERRADO: está em `ArchPaint.tsx:62` |
| Convenção `0 / 1 / FDI / 100+FDI` | COMPATÍVEL com `applyReviewedFaces` |

## 5. Refinamentos novos (o que só aparece vendo o código dele)
**R1 — Cimento primeiro, foguete depois.**
Engordar o dente travado pela folga de cimento em todas as direções (deslocamento pela normal) e **só depois** tirar a altura por coluna no eixo de inserção.
Resultado: folga perpendicular ≥ a pedida em todo ponto, sem retenção. Corrige G6.
A espessura externa segue a mesma regra (engordar, não somar no eixo). Corrige G7.

**R2 — ENTRADA mede cimento sobrando, não "tem ou não tem retenção".**
Todo dente natural tem retenção; o protético resolve com alívio. O que importa é quanto.
Número: volume aliviado (mm³), profundidade máxima (mm) e onde. Sai de graça de R1: é a diferença entre o dente engordado e a altura por coluna.
Volume grande perto da borda = margem aberta. Liga ENTRADA com BORDA. Corrige G4.

**R3 — O céu de entrada.**
Cada triângulo coberto proíbe metade das direções. O que sobra é uma mancha no céu.
Eixo = centro da mancha (o ponto mais longe de qualquer proibição), não a primeira direção que passa.
Tamanho da mancha em graus = o medidor ENTRADA. Na tela: uma cúpula pequena com a mancha verde. Corrige G5.

**R4 — A IA não numera dente; ela aponta âncoras.**
A IA diz só "dente / gengiva / não sei" e marca a linha média. O número FDI sai da contagem ao longo do arco.
Dente ausente: o vão maior que a largura esperada é sinalizado para um clique humano. Corrige G11.

**R5 — Pureza do retalho (junta a ideia do Gemini com a minha, usando o que já existe).**
A IA devolve a máscara chapada. O servidor já sabe qual triângulo está em cada pixel (id-buffer de `MaskCapture.project`).
Para cada retalho: % dos pixels com a mesma classe, pesado por ângulo e oclusão (regra do Gemini).
Puro → batizado. Misturado → retalho vazado, dividir. Nenhuma IA precisa ler 200 números na imagem.
Dente × dente: retalho mais largo que um dente plausível → dividir no estreitamento. Corrige G9.

**R6 — Testemunhas de verdade.**
Três IAs na mesma foto não são três testemunhas. Independência vem de **vistas diferentes** e de **fontes diferentes**: coloração, geometria, humano.
Travar quando o retalho é confirmado em 2+ vistas e a geometria não discorda. 1 IA, 7 vistas, mesmo custo de hoje. Corrige G10.

**R7 — A margem é uma linha, não uma lista de triângulos.**
Triângulos travados fazem escada do tamanho da malha. A linha de término deve ser uma curva que corta os triângulos.
Sem isso, a BORDA mede o serrilhado do escaneamento, não o erro da peça.

**R8 — A régua declara a própria miopia.**
Todo medidor mostra o valor com ± (tamanho da aresta local da malha e passo da grade).
Se a tolerância pedida é menor que o ±, o status é "não dá para medir", nunca verde. Estende a regra "não medido nunca aprova" do Replit.

**R9 — Trava em cadeia.**
Trava nunca é editada: nova revisão aponta para a anterior e diz o que mudou. `revisionId` = hash do conteúdo (STL + faces + parâmetros + versão), não texto livre. Corrige G12 e G13.

**R10 — BERÇO sem tentativa e erro.**
Em vez de sacudir a peça e reencaixar, somar as normais de contato numa tabela 6×6 (3 deslizamentos + 3 giros).
Direção com valor baixo = direção em que a peça escorrega. Técnica conhecida de alinhamento de escaneamentos.
Face vestibular lisa: escorrega em 3 das 6. É o número que justifica o "Abraço" na tabela de preços. Corrige G2 (BERÇO).

**R11 — Sabotagem controlada (a prova para os auditores).**
(a) Formas de gabarito: esfera e cilindro matemáticos com folga conhecida; a régua tem de devolver o valor.
(b) Pegar uma peça aprovada e estragar de propósito: deslocar 0,1 mm, inclinar 2°, criar um calombo, abrir a borda.
Cada sabotagem tem de derrubar o medidor certo, e só ele. Não precisa de STL de paciente. Corrige G1 e G17.

**R12 — Índice de Pulo antes de o protético devolver STL.**
Comparar STL exige alinhar as duas peças, e o alinhamento esconde mudança uniforme (ex.: toda a face interna aliviada).
Guardar também: minutos de Exocad e lista de etapas puladas, informados pelo protético. Barato e disponível desde o primeiro caso.

## 6. Ordem refeita
| Passo | O quê | Prova |
|---|---|---|
| 0 | Limpeza + contratos do Gemini (hash, legado bloqueado, recibos) com R9 | divergência de hash bloqueia |
| 1 | Régua em formas de gabarito (R11a, R8) | devolve a folga conhecida, com ± |
| 2 | Sabotagem (R11b) + reprovar a lente de folga zero | cada defeito derruba o medidor certo |
| 3 | Tela Prova de Encaixe ligada à régua | 4 medidores, nenhum verde sem medida |
| 4 | Cimento primeiro, foguete depois (R1–R3) | a régua do passo 1 aprova a peça |
| 5 | Retalhos + pureza + âncoras (R4–R7) | 11 e 21 não se fundem |
| 6 | Troquel + Índice de Pulo (R12) | primeiro caso real |

A régua vem antes da separação: sem régua confiável, nenhuma melhoria posterior pode ser provada.

## 7. Não provado
- R1–R12 são desenho; nada foi programado nem medido.
- Nenhum valor aqui é tolerância clínica (0,1 mm, 2°, 0,25 são exemplos ou vêm do Gemini).
- A divisão por vincos e a pureza do retalho dependem de teste em arcada real.
- A inserção real de uma lente pode incluir giro; R3 trata só de translação.
