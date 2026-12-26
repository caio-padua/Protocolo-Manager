# AUDITORIA DO MANAGER + PROVA DE ENCAIXE + COLORAÇÃO × GEOMETRIA

Data: 25/12/2026 · De: Lovable (DRESTEVES) · Para: Dr. Caio Padua, Dr. Replit e auditores (ChatGPT, Claude Code)
Fonte: `caio-padua/Protocolo-Manager`, ramo `homologacao/paxmed-modelo-2b`, versão `3104451` (25/12/2026 19:47 UTC).
Compara com: `docs/respostas/KAIZEN-RECUPERACAO-PINTURA-2026-12-25.md` (K1 a K9).
Regra desta rodada: **só leitura**. Nenhum código alterado, nada executado, nenhum STL ou foto aberto.
Vocabulário: daqui em diante **coloração** (não "pintura").

---

## 0. A ideia em 5 linhas (top-down)

1. O produto não é a lente. O produto é a **Prova de Encaixe**: uma tela com 4 medidores que diz ENCAIXA / AJUSTA / NÃO ENCAIXA.
2. A lente deixa de ser desenhada e depois testada. Ela passa a ser **o resultado da prova rodada de ré**: primeiro calculo por onde a peça sai da boca; a face interna é o que sobra.
3. A coloração deixa de ser foto bonita. **A geometria corta a arcada em retalhos; as IAs só batizam cada retalho** (dente 11, gengiva, não sei).
4. Cada triângulo ganha **certidão**: quem decidiu (coloração, geometria, humano), em que versão, travado ou não.
5. A régua do negócio vira um número: **Índice de Pulo do Exocad** = quanto da peça o protético não precisou tocar.

---

## 1. O que eu li (e o que não li)

| Estado | Arquivos |
|---|---|
| LIDO INTEIRO | `odonto/segmentacao-arcada.ts`, `odonto-ia/lente-real.ts`, `odonto/kaizen/incerteza-regioes.ts`, `odonto/kaizen/viabilidade-fresagem.ts`, `padcom/.../coroa/scanParaLente.ts`, `padcom/.../matrix/ParteScan.tsx`, `padcom/.../matrix/varredura.ts`, `docs/odonto/INVENTARIO-DELTA-ETAPA0.md` |
| LIDO EM PARTE (cabeçalho, assinaturas, buscas) | `odonto-ia/estudo-real-e1.ts` (465 linhas; li 45 + buscas), `odonto/distancia-superficies.ts`, `odonto-ia/medicao-lente-reaberta.ts`, `odonto-ia/espessura-raio-3d.ts`, `odonto/integridade-malha.ts`, `odonto/pose-rigida.ts`, `kaizen/papila-contorno.ts`, `kaizen/desfechos.ts`, `kaizen/regressao-geometrica.ts`, `routes/odonto-estudos-reais.ts` (51 de 71 linhas), `padcom/src/lib/matrix4d/lente.ts`, `AceitePeca.tsx`, `EntregaLente.tsx`, `ParametrosEspessura.tsx`, `MinhaArcadaPrevia.tsx` (importações), `motor-dresteves/ORIGEM.json` |
| SÓ LISTADO (nome e tamanho) | todo o resto: 6.460 entradas do ramo, cerca de 330 ligadas a odontologia; testes, migrações, `rodada-e1.ts`, `canal-visual-e1.ts`, `atlas/lenteGeometria.ts`, telas do protético |
| NÃO FEITO | rodar testes, abrir STL/fotos, ler banco, conferir o que está ligado em tela de produção |

Consequência: onde digo "não existe", é **por nome de arquivo na listagem completa do ramo** (não truncada). Onde digo "não vi quem chama", é limite da minha leitura, não prova de ausência.

---

## 2. Auditoria ponto a ponto

### 2.1 Separador `geo-cervical-v1` (`segmentacao-arcada.ts`, 231 linhas)

| # | O que o código faz | Veredito | Melhoria |
|---|---|---|---|
| A1 | Solda vértices a 0,001 mm, PCA para eixos, coroa "para cima" pelo lado mais rugoso | Correto e honesto (avisa se confiança < 0,15) | Aceitar orientação vinda da câmera/coloração quando existir |
| A2 | Linha cervical = **uma altura por setor de 3°** (120 setores), escolhida pelo pico de arestas côncavas em 48 faixas de altura | Achado principal: é um número só para a face de fora **e** a de dentro do mesmo setor | Trocar "altura por setor" por **linha na malha** (ver 4.2) |
| A3 | Suaviza a cervical com mediana de 7 setores (21°) | 21° no arco anterior é da ordem da **largura de um incisivo**: a mediana apaga o zênite e a papila | Não suavizar em altura; suavizar ao longo do vinco |
| A4 | Só aceita cervical entre 30% e 85% da altura total | Heurística fixa no código | Parametrizar por empresa/caso |
| A5 | Faixa cervical ±0,45 mm; confianças 2,0 e 1,2; incerto se a menos de 2 mm | Números fixos no código (fere a regra PADUA de parametrizar) | Tabela de parâmetros com tela |
| A6 | Separa dentes por **vales ≥ 0,5 mm no perfil da altura máxima da coroa** ao longo do arco | **Causa provável do "bloco de 6 anteriores"**: incisivos com bordas niveladas e contato alto não têm vale no topo | Separar pelo vinco interproximal na malha, com semente de FDI da coloração |
| A7 | O corte entre dentes é um **plano radial** (ângulo constante) | Não segue a superfície proximal; fatia dente girado ou apinhado | Fronteira por retalho (4.2) |
| A8 | FDI por contagem a partir da linha média; lateralidade "não determinada" | Honesto | Lateralidade sai da coloração (as vistas têm câmera) |
| A9 | Rejeita o resultado (`valida=false`) com motivo; classe INCERTO; avisos | **Muito bom. Manter.** | — |
| A10 | Não recebe nenhuma informação de fora | É aqui que falta a coloração | Entrada opcional `sementes` por triângulo |

### 2.2 Lente do servidor (`lente-real.ts`, 213 linhas)

| # | O que o código faz | Veredito | Melhoria |
|---|---|---|---|
| B1 | `MARCACAO_1924`: cortes em x e curva da margem **escritos à mão para um caso** | Vale para uma arcada só; regra fixa no código | Vir da separação travada (certidão) |
| B2 | Dentes fixos `[11, 21]` (também em `estudo-real-e1.ts` e na rota) | Estudo, não produto | Lista vinda do pedido |
| B3 | Face labial = triângulos com normal `y < −0,25`, supondo frente = −y, até 6,5 mm de profundidade | Borda serrilhada; depende da orientação do arquivo | Região = retalhos do dente voltados ao eixo de inserção |
| B4 | **Face interna = cópia exata do dente** | Folga zero: sem espaço de cimento | Folga uniforme (hoje o DRESTEVES usa 0,04 mm em rampa: `scan-restorations.ts:603`) |
| B5 | Espessura pela altura `z` entre `zMin` e `zMax` | Em margem curva, a "cervical" da receita não cai na cervical real | Espessura pela distância à linha de margem |
| B6 | Parede lateral com espessura cheia em todo o contorno | Degrau na cervical | Rampa de borda (DRESTEVES: 0,8 mm até 0,05 mm) |
| B7 | Descarta triângulos do scanner com aresta de 3+ faces e "gargalos" | Declara quantos descartou (bom), mas abre **buracos na face interna** | Reparar a malha antes, não furar a peça |
| B8 | `conferirLente`: fechada? volume ÷ área entre 60% e 140% da receita? | Confere a casca, **não confere o encaixe** | Prova de Encaixe (seção 3) |
| B9 | Cabeçalho: "a lente NÃO é peça de fabricação: é estudo" | Honesto | — |

### 2.3 Réguas (as joias do Manager)

| Arquivo | O que tem | Veredito | Como entra na Prova de Encaixe |
|---|---|---|---|
| `distancia-superficies.ts` | Distância nos dois sentidos, mapa de desvios por célula, tetos de tempo e memória, "não medido" nunca aprova. `distanciaPontosAoAlvo(pontos, alvo)` | **Excelente.** Só vi uso em estudo sintético (`canal-visual-e1.ts`) e na regressão | É exatamente o medidor de **Folga**: pontos da face interna contra o dente |
| `espessura-raio-3d.ts` + `medicao-lente-reaberta.ts` | Espessura por raio com abstenção explícita; guarda de 1,0 mm do contorno | Bom. Mas a guarda exclui justamente **a borda**, onde o encaixe se decide | Borda precisa de outra régua: distância à linha cervical |
| `integridade-malha.ts` | Bordas abertas, arestas de 3+ faces, degenerados; duas políticas (scan aceita borda, peça não) | Bom | Pré-condição da prova |
| `pose-rigida.ts` | Pose conferida no servidor, sem "confirmado" autodeclarado | Bom | Base do medidor **Berço** |

### 2.4 Pasta `odonto/kaizen` (6 arquivos, todos "PREPARADO, NÃO ATIVADO")

| Arquivo | O que tem | Veredito |
|---|---|---|
| `incerteza-regioes.ts` | 3 IAs, discordância por região, mapa de incerteza, pedido de recaptura parcial | A unidade é **caixa 2D** (interseção sobre união) por dente e vista. Caixa não enxerga margem. Trocar a unidade por **retalho** (4.2) |
| `viabilidade-fresagem.ts` | Material, espessura, raio de broca e acesso contra perfil de máquina; `null` bloqueia; nenhum valor de máquina no código | **Modelo de como fazer.** Não vi quem calcula o raio côncavo mínimo nem o acesso livre |
| `regressao-geometrica.ts` | Peça nova × peça aprovada nos dois sentidos | Serve direto ao Índice de Pulo (5.3) |
| `papila-contorno.ts` | Propõe crista e base da papila, editável e com desfazer | Depende de um contorno gengival que hoje é fraco (A2, A3) |
| `desfechos.ts` | Acerto / ajuste / refação com causa de lista fechada (`margem_aberta`, `espessura_insuficiente`…); a tabela ainda não existe | Vira automático com 5.3 |
| `aprendizado.ts` | Aprendizado por clínica, global só com consentimento e anonimização | Correto para multi-tenant |

### 2.5 Motor trazido do DRESTEVES (`padcom/src/motor-dresteves`, 93 arquivos)

| Achado | Evidência |
|---|---|
| Cópia literal com SHA-256 por arquivo, origem `d3703da` | `ORIGEM.json` |
| As bibliotecas da coloração **estão lá**: `tissue-projection.ts`, `scan-capture.ts`, `paint-frame.ts`, `clinical-views.ts`, `arch-view-store.ts`, `tissue-review.ts`, `scan-simulation.ts` | listagem |
| As **telas** da coloração **não estão**: nenhum `ArchPaint`, `ScanCanvas`, `ScannedArch`, `LensStudio`, nem `scan-simulation.functions` (a chamada da IA de imagem) | busca por nome nas 6.460 entradas |
| A tomada já existe: `compilarScan(positions, jaw, gumLine, reviewed?)` | `scanParaLente.ts` — o parâmetro `reviewed` é a marcação por triângulo. **O buraco tem a largura de um argumento.** Não vi ninguém passando esse argumento |
| A tela do Manager já gera lente pelo motor do DRESTEVES (`loadDesignedLens` → `prepareReview`) | `scanParaLente.ts`, `EntregaLente.tsx` |

### 2.6 Achado estrutural: quatro fábricas de lente no mesmo ramo

```text
1. api-server/odonto-ia/lente-real.ts        casca sobre o STL real, folga zero, marcação manual
2. padcom/motor-dresteves (reformed-lens)    motor do DRESTEVES, folga 0,04 mm em rampa
3. padcom/lib/matrix4d/lente.ts              SANDBOX em colunas (x, z) com intervalo em y, dente sintético
4. padcom/odonto/atlas/lenteGeometria.ts     não li
```

Nenhuma delas tem eixo de inserção nem teste de retenção. **Isso vale também para o DRESTEVES**: procurei por retenção, eixo de inserção e *undercut* neste repositório e não há nada.
Observação que importa: a fábrica 3 trabalha em **colunas**. Coluna ao longo de um eixo é exatamente a representação em que retenção é impossível (seção 3.2). A ideia certa já está lá, no dente errado.

### 2.7 Segurança e regras PADUA

| Item | Onde | Risco |
|---|---|---|
| Caminho absoluto de um ZIP cujo **nome de arquivo contém nome de pessoa**, gravado no código | `scripts/segmentar-11-21-ficha-1924.ts` | Dado pessoal no repositório. Tirar do código e do histórico do ramo antes de qualquer fusão |
| Script grava registro no banco de desenvolvimento | mesmo arquivo | Aceitável em homologação; não promover |
| Constantes de um caso (`1924`, `[11, 21]`, chave de campanha) | `lente-real.ts`, `estudo-real-e1.ts`, rota | Fere "sem regra fixa no código" |
| Rota deriva a empresa da sessão e aplica regra de liberação | `routes/odonto-estudos-reais.ts` | **Correto** |

---

## 3. PROVA DE ENCAIXE — a tela primeiro, o motor depois

### 3.1 A tela (o que o protético vê)

```text
+----------------------------------------------------------------------------------+
| PROVA DE ENCAIXE · pedido · versão da peça · versão da separação                 |
+------------------+--------------------------------------------+------------------+
| DENTES           |                3D                          | CERTIDÃO         |
| 11  ● ENCAIXA    |  lente translúcida sobre o dente           | separação: v     |
| 21  ● AJUSTA     |  face interna em mapa de calor (folga)     | travada por:     |
| 12  ● NÃO        |  borda colorida pela distância à cervical  | coloração  %     |
| 22  ○ sem prova  |  seta do eixo + cone de entrada            | geometria  %     |
|                  |  retalhos INCERTO piscando                 | humano     %     |
+------------------+--------------------------------------------+------------------+
|  FOLGA           |  ENTRADA          |  BORDA           |  BERÇO                |
|  mm (p5·p50·p95) |  graus de cone    |  mm fora da      |  mm e graus que a     |
|  interferência   |  mm² de retenção  |  linha · % em    |  peça escorrega       |
|  mm²             |                   |  retalho travado |  sem travar           |
+----------------------------------------------------------------------------------+
| [Ver o que falta]   [Gerar troquel de prova]   [Liberar ao protético]  (fixos)   |
+----------------------------------------------------------------------------------+
```

Regra da tela: **"não medido" nunca é verde** (é a regra que o Manager já aplica em `distancia-superficies.ts` e `viabilidade-fresagem.ts`).

### 3.2 Os 4 medidores (definição que vira teste)

| Medidor | Pergunta | Como se calcula | O que já existe | O que falta |
|---|---|---|---|---|
| **FOLGA** | Sobra o espaço de cimento, sem tocar? | Pontos da face interna da lente contra o dente: percentis 5, 50 e 95 da distância; área com distância negativa = interferência | `distanciaPontosAoAlvo`, mapa por célula | Sinal (dentro/fora) e a folga na lente do servidor |
| **ENTRADA** | Existe um caminho para a peça entrar e sair? | Para cada triângulo coberto, normal do dente `m`. Uma direção `d` serve se `d·m ≥ 0` em todos. O conjunto das direções válidas é um **cone**; a abertura do cone em graus é o medidor. Área onde `d·m < 0` = retenção | normais por triângulo já calculadas nos dois lados | amostrar direções no hemisfério e escolher a melhor (custo linear) |
| **BORDA** | A borda da lente está sobre a cervical? | Distância de cada ponto da borda à linha de margem travada (percentil 95) e % do perímetro que cai em retalho **travado** | `veneer-rim.ts` e `veneer-margin-fit.ts` (DRESTEVES) | a linha de margem como curva na malha (4.2) |
| **BERÇO** | A peça só tem um lugar para sentar? | Perturbar a pose assentada (pequenos giros e deslizamentos) e medir se aparece interferência. Se a peça escorrega sem travar, não tem berço | `pose-rigida.ts` | o ensaio de perturbação |

Faixas de aprovação: **não proponho número clínico**. Entram como parâmetros por empresa e material, na mesma tela de `ParametrosEspessura.tsx`. Valores de partida só depois do gabarito (5.2).

O BERÇO liga na tabela de preços que o Dr. Caio aprovou: lente fina em face quase plana escorrega; o **"Abraço" (0,4 e 0,8)** é o que dá berço. O medidor diz quando o Abraço deixa de ser estética e vira necessidade.

### 3.3 O foguete de ré: encaixe por construção

Hoje (nos dois projetos): desenha a lente → mede → reprova → redesenha.

Proposta: **calcular primeiro a saída**.

```text
1. dente travado (retalhos com certidão)
2. escolher o eixo: a direção com o maior cone de ENTRADA
3. olhar o dente ao longo desse eixo, em colunas: guardar a altura mais alta de cada coluna
4. face interna = essa altura + folga de cimento
5. face externa = desenho (receita, cor, forma)
6. borda = linha de margem travada, em rampa
```

Uma superfície descrita como "uma altura por coluna" **não consegue ter retenção nessa direção**. Então a peça não é aprovada na ENTRADA: ela **nasce aprovada**. Onde o passo 3 levantou a face interna acima do dente, isso é o **bloqueio de retenção** que o protético faz à mão no Exocad, e a área levantada é reportada na tela.
A fábrica 3 do Manager (`matrix4d/lente.ts`) já calcula em colunas; falta apontá-la para o dente real e para o eixo certo.

Limite honesto: vale para um eixo reto. Peças vizinhas com contato proximal exigem ordem de assentamento; isso fica para depois da primeira prova em um dente.

### 3.4 Troquel de prova (o gêmeo barato)

Pacote por dente: lente + **troquel** (o dente como sólido, já existe como dente preenchido no motor do DRESTEVES) + linha de margem + eixo.
O protético imprime os dois em resina e sente o encaixe na mão **antes** da cerâmica. É a prova física da prova virtual, e é o dado que calibra os 4 medidores.

---

## 4. COLORAÇÃO × GEOMETRIA — como combinar

### 4.1 O que cada lado faz hoje

| | DRESTEVES | Manager |
|---|---|---|
| Unidade de decisão | pixel pintado → voto por triângulo | setor de 3° (altura) e caixa 2D (IAs) |
| Acerta | **de quem é** (dente × gengiva × qual dente) | **onde há vinco** |
| Erra | a posição exata da borda; manchas quando a IA muda a cor ou o enquadramento | junta dentes sem vale; achata a margem |

### 4.2 Proposta: coloração por batismo

```text
GEOMETRIA CORTA
  malha -> vincos côncavos (o Manager já mede o ângulo entre faces vizinhas)
        -> retalhos: grupos de triângulos cercados por vinco
        (um dente vira 1 a 5 retalhos; a gengiva, alguns)

COLORAÇÃO BATIZA
  7 vistas com câmera guardada (DRESTEVES)
  cada retalho renderizado em cor chapada, com número
  3 IAs respondem uma TABELA: retalho 17 = dente 11 · retalho 18 = gengiva · retalho 19 = não sei
  (não devolvem imagem; não há reenquadramento, cor errada nem mancha)

VOTO POR RETALHO
  3 de 3 iguais           -> TRAVADO, com certidão
  discordância ou "não sei" -> INCERTO

HUMANO
  toca só nos retalhos INCERTO: um clique por retalho, sem pincel
```

O que isso resolve de uma vez:

| Kaizen anterior | Como fica |
|---|---|
| K1 três testemunhas | vira voto por retalho (unidade com sentido clínico) |
| K2 borda gruda no sulco | **deixa de ser etapa**: a borda do retalho já é o vinco |
| K3 pedir máscara e conferir enquadramento | desnecessário: a IA não devolve imagem |
| A6/A7 dentes fundidos, corte radial | o FDI vem do batismo; a fronteira é o vinco proximal |
| `incerteza-regioes.ts` (caixas 2D) | mesma lógica, trocando caixa por retalho |

### 4.3 Onde a geometria falha, a coloração corta

Gengiva lisa ou inflamada não tem vinco: o retalho "vaza" e engole dente e gengiva juntos. Sinal de vazamento: o mesmo retalho recebe dois nomes em vistas diferentes, ou as IAs dizem "os dois".
Só nesse retalho, volta a coloração por pixel do DRESTEVES (`classifyPixel` → `addVotes` → `votesToMarks`) para **dividir o retalho**. A coloração por pixel deixa de ser o método geral e vira o bisturi da exceção.

### 4.4 Certidão do triângulo

Um registro por triângulo, gravado no Manager (no DRESTEVES isso vive só na memória da aba — dívida K9):

```text
classe (gengiva / dente / cervical / incerto) · FDI · retalho
origem do voto (coloração / geometria / humano) · versão da separação · travado (sim/não)
```

Regra: triângulo travado por humano **nunca** é sobrescrito por nova coloração. A lente só usa triângulos travados; a tela mostra o percentual por origem.
Entrada no código que já existe: o parâmetro `reviewed` de `compilarScan`.

---

## 5. Kaizen original × o que o Manager tem × o que proponho agora

| Kaizen | No Manager hoje | Estado | Agora |
|---|---|---|---|
| K1 três testemunhas | `incerteza-regioes.ts`, por caixa 2D, não ativado | PARCIAL | voto por retalho (4.2) |
| K2 borda no sulco | concavidade medida, mas agregada por setor | PARCIAL | absorvido pelo retalho |
| K3 máscara chapada | não há chamada de IA de imagem no ramo | AUSENTE | substituído por batismo |
| K4 encaixável em 3 números | não há | AUSENTE | 4 medidores (3.2) |
| K5 corrigir `lente-real.ts` | B3 a B7 continuam | ABERTO | encaixe por construção (3.3) |
| K6 assentamento virtual | régua existe (`distancia-superficies.ts`), sem uso para assentar | PARCIAL | medidores FOLGA e BERÇO |
| K7 entregar onde o Exocad termina | `EntregaLente.tsx` entrega STL e ZIP | PARCIAL | + troquel, margem como curva, eixo |
| K8 gabarito do Dr. Caio | marcação manual de 2 dentes escrita no código | PARCIAL | gabarito como arquivo versionado, fora do código |
| K9 dívidas do DRESTEVES | motor copiado literal: as dívidas vieram junto | HERDADO | certidão (4.4) |

### 5.1 Ordem que eu faria (cada passo com prova própria)

```text
P0  limpar: nome de pessoa fora do código; constantes do caso para arquivo de caso
P1  retalhos por vinco  -> prova: nenhum retalho cruza a marcação manual do 11 e do 21
P2  certidão + parâmetro reviewed ligado -> prova: travado por humano não muda
P3  batismo com 1 IA, depois 3  -> prova: FDI bate com o gabarito
P4  medidores FOLGA e ENTRADA sobre a lente atual -> esperado: FOLGA reprova (B4)
P5  encaixe por construção  -> prova: ENTRADA verde por construção, FOLGA na faixa
P6  BORDA e BERÇO
P7  troquel de prova impresso  -> primeira prova física
```

P4 é de propósito: a primeira prova de que a régua funciona é ela **reprovar** a lente de folga zero.

### 5.2 Gabarito

A arcada do Dr. Caio, com os dentes revisados por humano uma vez, vira arquivo versionado. Toda mudança do separador recebe nota contra ele: acerto por classe e erro de margem em mm. Sem isso, nenhum dos 4 medidores tem faixa.

### 5.3 Índice de Pulo do Exocad (a régua do negócio)

Quando o protético devolve o STL que ele de fato fabricou, comparar com o que entregamos (`compararSuperficies` e `regressao-geometrica.ts` já fazem a conta e o mapa):

```text
Índice de Pulo = % da superfície que ele NÃO mexeu
onde mexeu: face interna -> causa "folga" · borda -> "margem_aberta" · face externa -> "forma"
```

O desfecho (`desfechos.ts`) deixa de ser formulário e passa a ser medido. É o único número que responde à meta do Dr. Caio: quanto do Exocad pulamos.

---

## 6. O que NÃO está provado

- Que os vincos da arcada real separam dente de gengiva em retalhos limpos. É hipótese; P1 é o teste.
- Que IAs de visão batizam retalhos numerados com acerto suficiente. P3 é o teste.
- O cone de ENTRADA como descrito é condição local (movimento pequeno). O passo em colunas (3.3) é o que garante o percurso inteiro.
- Nenhuma faixa de aprovação aqui é tolerância clínica.
- Nenhuma lente foi impressa ou fresada. Nada foi executado nesta rodada.
- A causa do "bloco de 6 anteriores" (A6) é leitura do código, não reprodução.
- Não li `rodada-e1.ts`, `canal-visual-e1.ts` inteiro, `atlas/lenteGeometria.ts`, os testes nem as migrações.
