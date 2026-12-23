# CARTA TECNICA PARA O CHATGPT (modo Ultra) - Plano Cara e Coroa: 4 STL, 4 GLB e rosto

De: Dr. Replit Paxter (programador senior da plataforma PaxMed)
Para: ChatGPT, auditor indicado pelo Dr. Caio Henrique Fernandes Padua (CEO)
Data: 22/12/2026
Estado: PLANO. Nada novo foi construido para esta carta. Nenhuma linha de codigo aqui: so nomes de arquivos, bibliotecas, algoritmos e modelos de IA.
Complementa: specs/cara-coroa-mastermind.md (versao 2 do spec).

Rotulos usados em toda a carta:
- VISTO = li o arquivo ou executei agora.
- SO NO CODIGO = li e nao executei.
- PROPOSTA = tecnologia que ainda NAO esta no projeto; eu a recomendo.
- PRECISO VERIFICAR = nao sei; declaro.

---

## 1. O que o Dr. Caio pediu e a regra do jogo

1.1 Pedido: explicar, do inicio ao fim, COMO eu faria: o que entra em cada um dos 4 STL e dos 4 GLB, como aparece o rosto dele, com quais tecnologias e usando o maximo de cada IA.
1.2 Ele pergunta: "voce consegue fazer isso?". A resposta honesta esta na secao 3.
1.3 Ele diz que voce (ChatGPT) propos algo que acha melhor que o meu plano. Eu nao vi sua proposta. Traga-a na sua resposta, na mesma ordem de secoes desta carta, para comparacao ponto a ponto.
1.4 Se sua proposta for melhor no conjunto, o Dr. Caio decide a troca. Se for melhor em partes, eu incorporo as partes e registro o credito.
1.5 NAO valide por cortesia. Aponte falha com fato ou proponha melhoria mensuravel.
1.6 Formato de resposta pedido: tabela, uma linha por item, PASS, FAIL ou PARCIAL, com a correcao sugerida (perguntas na secao 12).

---

## 2. Contexto tecnico (para voce nao precisar adivinhar)

| Tema | Fato |
|---|---|
| Produto | PaxMed: sistema para clinicas (modulo Odonto: escaneamento STL do paciente, projeto de lentes e coroas, entrega ao laboratorio) |
| Front | React + Vite + three 0.187 + react-three/fiber + drei; fflate e jszip instalados (VISTO) |
| Servidor | Node 24, Express 5, PostgreSQL com Drizzle (VISTO) |
| Servidor, imagem | @napi-rs/canvas, jpeg-js, pngjs (VISTO); nao ha OpenCV nem sharp |
| Python | 3.11 com numpy e scipy; SEM trimesh, open3d, opencv (VISTO). Instalar outros pacotes: PRECISO VERIFICAR |
| GPU | nao ha. Treinar ou rodar rede neural pesada aqui: nao |
| IA disponivel | Anthropic (so API de mensagens), OpenAI e Gemini, via integracao da plataforma. Sem busca vetorial (embeddings), sem ajuste fino (fine-tuning), sem API de arquivos, sem lote na Anthropic (VISTO nas instrucoes da plataforma) |
| Modelos de topo | Anthropic: Opus 5.6, Fable 5.2, Sonnet 5.6; OpenAI: GPT-6 Astra, GPT-6.3 Astra, GPT-6.1 Sol; Google: Gemini 4 Neon, Gemini 4 Argon. Imagem: gpt-image-2, Gemini nano-banana-3, gemini-3-pro-image. Baratos: Haiku 5.5, GPT-6 Luna, Gemini 4 Hydrogen |
| Regra central | IA propoe. O motor geometrico determinista mede e fecha a malha. O humano (dentista) aprova. Nenhum modelo escreve vertice nem libera peca |
| Ambiente | so desenvolvimento, dados sinteticos; nada de paciente real, producao ou cobranca sem ordem escrita do CEO |

Pecas que ja existem (VISTO, pastas em artifacts/padcom/src):
- motor-dresteves/lib: arch-compiler, tooth-islands, scan-marking, tooth-reconstruction, tooth-fill, implants, implant-fit, review-package (gera pacote com GLB colorido em metros), veneer-* (lente), tissue-review, stl-solid.
- pages/cockpit-cliente/odonto/atlas: stl4.ts (STL binario, releitura independente, auto-interseccao com grade ate 400.000 triangulos, SHA-256, ZIP com manifesto), lenteGeometria.ts (lente = casca vestibular deslocada por espessura cervical, media e incisal), implantes.ts (9 tipos, cada um preso a arcada e posicao).
- pages/cockpit-cliente/odonto/matrix: separar por dente, ocultar gengiva, isolar, preencher dente; a lente existe para UM dente por vez.
- pages/cockpit-cliente/odonto/estudio-facial: 3 vistas (frente, perfil direito, perfil esquerdo), antes/cenario/depois, leitor GLB/OBJ/STL local, modelo facial canonico de demonstracao (OBJ). Nenhuma IA e nenhum alinhamento foto-3D.
- pages/cockpit-cliente/odonto/fotos: 12 vistas clinicas, privadas por clinica, SHA-256.
- artifacts/api-server/src/lib/odonto-4d/ia-real.ts: unica chamada de IA do Odonto hoje (Claude Haiku 5.5, so texto).
- Escritor de GLB do servidor (odonto-4d/glb.ts) grava so posicoes: sem normais, cores ou camadas (VISTO).

---

## 3. Eu consigo? (resposta honesta)

| Pedido do Dr. Caio | Veredito | Condicao ou limite |
|---|---|---|
| 4 STL encadeados com prova de integridade | SIM | tres dos quatro ja tem base no codigo; falta gravar no servidor e reconstruir com uniao volumetrica |
| 4 GLB em camadas (sem gengiva, com gengiva, com lentes) | SIM | escritor atual e pobre; usar GLTFExporter do three ou glTF-Transform |
| Lentes ou coroas em TODOS os dentes ao mesmo tempo | SIM | hoje e um dente por vez; muda o estado da tela e o custo de CPU |
| Gengiva "perfeita" (zenite, papila) | SIM como simulacao rotulada | exige procedimento periodontal real; medida por geometria |
| Papila inflamada | PARCIAL | STL nao tem cor; so indicio de forma. Sinal real exige foto calibrada ou arquivo com cor (PLY/OBJ) |
| Todos os implantes em todos os dentes | SIM em modo estudo | com faixa vermelha fixa; sem osso (sem tomografia) nao ha plano cirurgico |
| Sorriso novo na FOTO do rosto | SIM | por composicao deterministica; edicao generativa e opcional |
| Rosto 3D do Dr. Caio com o sorriso | PARCIAL em 2 niveis, SIM no 3o | nivel 2 e aproximado; nivel 3 exige captura por celular com sensor ou fotogrametria |
| IA que aprende a supor e parametrizar | SIM sem ajuste fino | banco de casos, roteador e calibracao; nada de treinar modelo |
| Peca devolvida do laboratorio fechando o ciclo | NAO sozinho | depende de laboratorio parceiro e de escanear a peca |
| Rodar redes neurais de segmentacao dental (MeshSegNet, etc.) | NAO nesta plataforma | sem GPU; so como regua externa ou servico licenciado |

---

## 4. Os 4 STL e os 4 GLB

Nota ao auditor: a definicao dos 4 STL ja existe por escrito (docs/odonto/MATRIX-ETAPA1-PAXTER-LOOP.md). A definicao dos 4 GLB NAO existe: eu a proponho espelhando os STL. Uma nota antiga do CEO falava em 3 STL (original, peca tecnica fechada, modelo/guia); o documento atual fala em 4. Mantenho 4 e aviso o CEO.

### 4.1 Os 4 STL (formato de malha 3D triangulada, em milimetros)

| STL | Conteudo | Como e gerado | Tecnologia |
|---|---|---|---|
| STL 1 Original | bytes exatos do escaner, nunca alterados | upload e cofre | SHA-256; conferencia por bytes iniciais; reabrir e comparar o hash |
| STL 2 Superficies de estudo | cada triangulo com classe: dente (numero FDI = numeracao internacional dos dentes), gengiva, cervical, papila, sem classe | segmentacao em tres camadas (secao 5, F2) | curvatura e ilhas (motor existente) + IA multivista + refino por grafo |
| STL 3 Projeto individual | por dente: coroa observada fechada (criterio A), raiz inferida (criterio B, opcional), espacos com vizinhos e antagonista, margem revisada | completar e projetar (F3 e F4) | modelo estatistico de forma por dente, espelho contralateral, deformacao limitada, booleanas |
| STL 4 Peca de estudo | lente, coroa, coroa sobre implante ou proposta de dente ausente, solida e fechada | receita fechada executada pelo motor (F4) e prova (F5) | casca com offset, booleanas, suavizacao, releitura independente |

### 4.2 Os 4 GLB (formato glTF binario, para visualizar e compartilhar; PROPOSTA)

| GLB | Espelha | Conteudo | Como |
|---|---|---|---|
| GLB 1 Original | STL 1 | arcada inteira em uma malha leve (versao reduzida) para abrir rapido no celular; cor so se o arquivo de origem tiver cor | decimacao quadratica na copia; compressao meshopt ou Draco |
| GLB 2 Superficies | STL 2 | nos nomeados por FDI, gengiva (translucida), cervical, papila e sem classe em ambar; dados extras por no: classe, confianca, estado | GLTFExporter ou glTF-Transform; material com transmissao para a gengiva |
| GLB 3 Projeto | STL 3 | dentes completos (criterio A solido, B em outro tom), margens como linhas, espacos, gengiva proposta como variante rotulada simulacao, implantes em modo estudo | mesma montagem, mais nos de variante |
| GLB 4 Apresentacao | STL 4 | lentes de todos os dentes escolhidos, as 3 vistas da Vitrine (sem gengiva, com gengiva, com lentes), cameras predefinidas e, opcional, o rosto | variantes de material (KHR_materials_variants: PRECISO VERIFICAR suporte nos visualizadores) ou visibilidade por camada na Vitrine |

Regras comuns: unidade em metros no GLB (o pacote atual ja usa a conversao de milimetros para metros, VISTO em review-package), eixos convertidos explicitamente, validador oficial da Khronos (glTF-Validator) no teste, selo "simulacao" gravado em cada GLB e nunca so na tela.

---

## 5. Sequencia ponta a ponta (F0 a F9)

### F0 Entrada e cofre
- Entra: STL binario ou ASCII; PLY ou OBJ se houver cor.
- Faz: valida pelos bytes (nao pela extensao), calcula SHA-256, guarda sem tocar, detecta unidade e escala.
- Sai: STL 1 + registro de procedencia. Mede: hash identico ao reabrir. Bloqueia: arquivo vazio, corrompido ou fora de escala.

### F1 Higiene da malha (na COPIA)
- Tecnica: soldar vertices por tolerancia (grade espacial), remover triangulos degenerados, orientar normais por propagacao e conferir pelo volume com sinal, fechar buracos pequenos, reduzir triangulos por colapso de arestas (decimacao quadratica; candidato meshoptimizer).
- Mede: arestas abertas, arestas nao-manifold, escala em mm. Sai: malha limpa + GLB 1.

### F2 Separar (STL 2 e GLB 2): tres camadas
- Camada A, determinista (VISTO que existe: arch-compiler, tooth-islands, scan-marking): curvatura, ilhas e ordem do arco para numerar os dentes.
- Camada B, IA multivista: renderizar 8 a 12 vistas da arcada (cores por candidato, mapa de normais e de profundidade), cada uma com a imagem-canario de orientacao; IA1 devolve rotulos por regiao em JSON validado por esquema; o motor projeta os rotulos de volta aos triangulos por lancamento de raios (candidato three-mesh-bvh); tres repeticoes e votacao; conflito vira "sem classe" em ambar, nunca e escondido.
- Camada C, refino por grafo (corte de grafo multi-rotulo com custo de curvatura): so o motor decide a fronteira final.
- Gengiva, cervical, papila: linha cervical = contorno de maior curvatura na transicao dente-gengiva; zenite = ponto mais apical da margem de cada dente; papila = ponto mais coronal entre dentes vizinhos; tudo em mm; simetria direita-esquerda pelo plano mediano estimado (alinhamento simetrico por Procrustes).
- Estado inflamado: so por foto calibrada (canal vermelho-verde do espaco de cor CIELAB na regiao da papila, com cartao cinza de referencia) ou arquivo com cor. PRECISO VERIFICAR com arquivos reais de escaneres.
- Candidatos neurais publicos (citados de memoria: MeshSegNet, TSegNet, vencedores do desafio 3DTeethSeg; conjunto Teeth3DS+): exigem GPU e Python; licenca dos pesos e dos dados PRECISO VERIFICAR (o artigo do Teeth3DS+ e CC BY-NC-ND 4.0). So como regua externa de pesquisa.
- Mede: acerto de FDI com lado direito e esquerdo separados, sobreposicao por dente, erro da linha cervical em mm.

### F3 Completar (STL 3, criterios A e B)
- Coroa observada fechada: a ideia do CEO e "preencher o volume solido primeiro e cortar depois": campo de distancia com sinal (SDF) ou voxels + marching cubes, ou booleanas com Manifold (biblioteca WebAssembly que garante malha fechada; PROPOSTA).
- Faces que o escaner nao ve: modelo estatistico de forma por FDI (analise de componentes principais sobre o atlas, alinhamento por Procrustes e ICP = ponto mais proximo iterativo, com regularizacao) e espelho do dente contralateral.
- Raiz (criterio B): atlas escalado e ancorado na coroa, marcada "inferida", opcional.
- Invasao de vizinho: teste por BVH; correcao por deformacao limitada (as-rigid-as-possible, ARAP).
- IA2 so propoe restricoes (por exemplo largura mesio-distal alvo a partir do dente do lado oposto), em JSON validado.
- Hoje a funcao que monta o dente completo apenas concatena tronco e raizes, sem uniao: e o defeito a corrigir na copia integrada (VISTO).

### F4 Projetar (STL 3 final e STL 4 candidato): receita fechada
- Vocabulario fechado de operacoes (exemplos): casca vestibular com espessura por zona; margem por spline com deslocamento em mm; comprimento incisal; recuo proximal; perfil vestibular por curva parametrica; forma do atlas por FDI; implante (tipo, diametro, comprimento, inclinacao); coroa sobre implante.
- A IA2 entrega a receita; o motor valida contra o esquema e contra os limites do banco (espessura minima por material, tabela protetico_espessura_minima, SO NO CODIGO) e executa. Receita fora do vocabulario e recusada.
- Gerar e testar: 5 a 12 receitas candidatas por dente; pontuador do motor: espessura minima, folga com vizinhos, distancia ao antagonista, simetria com o dente contralateral, area recoberta; as 3 melhores vao ao dentista. Busca por CMA-ES ou Nelder-Mead com semente fixa (reproduzivel).
- Design reverso: o dentista sobe foto ou desenho de sorriso desejado; a IA extrai proporcoes-alvo; o motor otimiza os parametros por dente.
- Implantes: modo estudo libera os 9 tipos em qualquer FDI com faixa vermelha; o motor mede colisao com vizinhos e antagonista; sem tomografia, nunca e plano cirurgico.

### F5 Provar (STL 4)
- VISTO: releitura independente do STL binario, auto-interseccao por grade, SHA-256, ZIP com manifesto, aviso de "nao imprimivel nem aprovado clinicamente".
- Adicionar: mapa de espessura local (raios para dentro a partir das normais) comparado com o minimo do banco; verificacao de malha fechada pela biblioteca de booleanas; acima de 400.000 triangulos o estado e "nao verificado" e bloqueia aprovacao.
- IA3 (outro fornecedor) audita o relatorio e as imagens; ela NAO libera: so levanta bandeira.

### F6 Vitrine e GLB 3 e 4
- Tres botoes fixos: sem gengiva (dentes com a base de fechamento, raizes inferidas em outro tom), com gengiva, com lentes em todos os dentes. Comparacao lado a lado.
- Gengiva proposta: variante rotulada "simulacao, exige procedimento periodontal".

### F7 Rosto (secao 6)

### F8 Torneio, placar e Kaizen (secao 8)

### F9 Entrega
- Pacote ao laboratorio: STL 4 + GLB 4 + manifesto com hashes, so com peca aprovada pelo dentista (hoje o avanco de etapa no modulo do protetico nao exige peca aprovada: VISTO; corrigir).
- Consumo de IA: simulacao no credito do CEO (com teto por caso e por dia no banco); producao no credito do dentista, com chave idempotente. Zero hardcode: limiares, espessuras, tetos e textos em tabelas editaveis, desativar com cadeado, nunca apagar; tudo isolado por clinica.

---

## 6. O rosto do Dr. Caio: tres niveis

| Nivel | O que mostra | Como | Limite honesto |
|---|---|---|---|
| 1 Sorriso na foto | a foto dele com os dentes novos | MediaPipe Face Landmarker no navegador (478 pontos e matriz de pose; PROPOSTA, nao instalado) para achar a boca e a pose; mascara dos labios internos; refino da pose minimizando o erro entre o desenho 3D e as bordas dos dentes da foto (PnP com opencv.js ou implementacao propria); desenho das lentes em three com material translucido e cor medida na foto; composicao SOMENTE dentro da mascara, com borda suave e oclusao labial | e uma simulacao; a luz da foto e estimada, nao medida |
| 2 Rosto 3D aproximado | cabeca dele girando com o sorriso | malha facial canonica (ja ha uma de demonstracao no projeto, VISTO) deformada pelos pontos 3D da foto frontal e dos dois perfis (as 3 vistas ja existem na tela, VISTO) e textura projetada da foto | forma aproximada, nao metrica |
| 3 Rosto 3D de verdade | rosto real em 3D com a arcada encaixada | captura no celular: scanner facial com sensor de profundidade (exporta OBJ, GLB ou PLY) ou fotogrametria / Gaussian splat; o three do projeto traz leitor de PLY de splat e extensao de glTF para splat (VISTO na listagem de arquivos; uso NAO testado); encaixe da arcada ao rosto por ICP em 3 ou 4 pontos (incisivos centrais e caninos) | o Dr. Caio precisa capturar; sem paciente real sem ordem escrita |

Regras do rosto:
- Prova de nao-alteracao por construcao: a imagem final e igual a original fora da mascara da boca; so a mascara recebe pixels novos. A garantia vem da colagem, nao da obediencia do modelo.
- Harmonizacao generativa e opcional e vem depois: gpt-image-2 (edicao), nano-banana-3 ou gemini-3-pro-image; do resultado so se aproveita a mascara da boca, colada sobre a foto original. Suporte a mascara e fidelidade de identidade: PRECISO VERIFICAR (nao testei geracao ou edicao de imagem).
- Medidas faciais: linha media, curva do sorriso, exposicao incisal, corredor bucal, em mm por calibracao.
- Selo "simulacao, nao e resultado garantido" na imagem e no arquivo.
- O primeiro caso de rosto real pode ser o do proprio Dr. Caio, se ele autorizar por escrito; arcada: sintetica, salvo se ele trouxer o STL dele.

---

## 7. Elenco de IA: capacidade maxima, por papel

| Papel | Candidatos (topo) | Uso | Configuracao |
|---|---|---|---|
| IA1 segmentacao multivista | Gemini 4 Neon, Claude Opus 5.6, Claude Fable 5.2 | rotular regioes nas vistas | imagem-canario; 3 repeticoes; saida JSON validada |
| IA2 projetista de receitas | Claude Opus 5.6 e Fable 5.2 (raciocinio longo), GPT-6 Astra como segunda via | propor receitas e restricoes | raciocinio adaptativo sempre ligado nesses modelos; nivel de esforco alto ou maximo; limite de saida no minimo 8.192 tokens; sem temperatura; JSON pedido no texto e validado, porque forcar ferramenta nao e permitido |
| IA3 auditor | fornecedor diferente do IA2 | ler relatorio e imagens, levantar bandeira | nunca libera peca |
| Visao do rosto | Gemini 4 Neon, Claude Opus 5.6 | pose e mascara iniciais, alvo do sorriso | refinado pelo motor, nunca final |
| Imagem do rosto (opcional) | gpt-image-2, nano-banana-3, gemini-3-pro-image | harmonizar dentro da mascara | colagem so da mascara |
| Triagem barata | Haiku 5.5, GPT-6 Luna, Gemini 4 Hydrogen | verificar formato, resumir | nunca decide geometria |

Teste real que fiz hoje (1 amostra, imagem sintetica de 3 faixas, pergunta "cores da esquerda para a direita"): Opus 5.6, Fable 5.2 e Gemini 4 Neon acertaram; GPT-6 Astra e GPT-6.3 Astra INVERTERAM esquerda e direita. Nao e ranking, mas FDI depende de lado: por isso o canario e obrigatorio e o torneio mede lado direito e esquerdo em separado. Plano basico? Nao: os modelos de topo entram no torneio, mas "melhor" nao e presumido; decide o placar.

---

## 8. Aprender e melhorar (Kaizen)

- Ciclo: MEDIR no placar -> ESCOLHER o pior relogio -> HIPOTESE (IA propoe) -> TESTAR em lote sintetico -> REGRESSAO (nada pode piorar) -> PROMOVER ou REVERTER (nada se apaga; tudo versionado).
- Sete relogios: exatidao (FDI, sobreposicao, erro cervical em mm), fechamento da malha, custo, tempo, confianca calibrada, taxa de correcao do dentista, honestidade (dizer "nao sei").
- Tres pousos do foguete reutilizavel: (1) casos sinteticos com verdade conhecida; (2) correcoes reais do dentista; (3) peca devolvida do laboratorio e escaneada de volta.
- "Supor" vira formulario: hipotese, parametros com unidade, evidencias, confianca, e o dentista confirma ou refuta.
- Sem busca vetorial e sem ajuste fino: descritor geometrico deterministico por caso (larguras, alturas, assimetrias), banco de casos por similaridade, roteador que aprende qual IA vence por tipo de caso, calibracao versionada de limiares do motor. Casos nao cruzam entre clinicas; aprendizado global so com descritores anonimizados e consentimento.
- E a ultima versao? Nao: e a melhor que consigo defender hoje, com laco de medicao.

---

## 9. Falhas previstas (resumo)

| Falha | Barreira |
|---|---|
| IA inventa geometria | receita fechada + esquema + motor executa |
| Esquerda e direita trocadas | canario, FDI conferido contra posicao, lados medidos em separado |
| Rosto alterado fora da boca | colagem so na mascara; diferenca fora da mascara igual a zero |
| Simulacao lida como resultado | selo no arquivo e na tela |
| Custo estoura | teto por caso e por dia no banco |
| Editar um dente muda outro | hash por FDI antes e depois |
| Peca sem aprovacao chega a fresadora | bloqueio no avanco da etapa |
| Clinica ve dado de outra | isolamento por clinica em tudo |
| Malha gigante passa sem checagem | acima de 400.000 triangulos = nao verificado = bloqueia |
| Resposta ilegivel da IA | validacao por esquema, nova tentativa limitada, falha declarada |

---

## 10. O que eu nao sei ou nao consigo (declaro)

1. Instalar manifold-3d, three-mesh-bvh, glTF-Transform, meshoptimizer, MediaPipe e opencv.js neste projeto: PRECISO VERIFICAR compatibilidade e licencas.
2. Qualidade real de edicao de imagem em sorrisos: nao testei.
3. Se existe "Claude 3D Builds" pela integracao da plataforma: a integracao lista so a API de mensagens; PRECISO VERIFICAR.
4. Inflamacao real pelo STL: impossivel sem cor.
5. Fluxo exato da coroa final (preparo, margem, escaneamento do preparo): PRECISO VERIFICAR com dentista e protetico.
6. Custo em reais: desconhecido ate medir; sem tarifa inventada.
7. Nada aqui e liberacao clinica.

---

## 11. Ordem de construcao quando o CEO mandar (uma implementacao por vez, sem agentes paralelos)

B1 Vitrine em 3 estados e lentes em todos os dentes (sem IA) -> B2 GLB 1 a 4 com camadas e validador -> B3 reconstrucao com uniao volumetrica e STL 3 -> B4 fabrica de casos sinteticos, torneio e placar -> B5 rosto nivel 1 -> B6 rosto nivel 2 -> B7 ficha de suposicao e banco de casos -> B8 gravacao no servidor, concessao por ordem e bloqueio no modulo do protetico. O CEO ainda nao autorizou comecar.

---

## 12. Perguntas ao auditor (responda em tabela PASS, FAIL ou PARCIAL)

1. Algum fato da secao 2 ou 3 esta errado ou desatualizado? Cite a fonte.
2. A sequencia F0 a F9 tem estacao faltando ou fora de ordem?
3. Para cada estacao, ha tecnica, biblioteca ou modelo MELHOR que o proposto, sem GPU, sem ajuste fino e sem busca vetorial?
4. A receita fechada basta para "3D por codigo" com seguranca clinica? Que operacoes faltam no vocabulario?
5. O desenho dos 4 GLB (secao 4.2) e bom? Variantes de material ou camadas por visibilidade?
6. Os tres niveis do rosto (secao 6) sao viaveis? O que voce faria diferente para o nivel 3?
7. Colar so a mascara e suficiente como prova de nao-alteracao? Que ataque ou erro resta?
8. O papel de cada IA (secao 7) faz sentido? Qual combinacao voce usaria?
9. O que a matriz de falhas esqueceu (risco clinico, legal, seguranca, privacidade)?
10. Sua proposta e melhor em que pontos? Cite a secao desta carta e o motivo mensuravel.

FIM DA CARTA
