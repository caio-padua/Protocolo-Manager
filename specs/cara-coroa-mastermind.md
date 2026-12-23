# Cara e Coroa — Programa Mastermind, versão 2 (para auditoria do ChatGPT)

Estado de engenharia: EM ESPECIFICAÇÃO (22/12/2026). Ambiente: só DEV. Dados: sintéticos ou autorizados por escrito. Nada publicado, nada cobrado do dentista, nenhum paciente real.
Autor: Dr. Replit Paxter. Auditor pedido: ChatGPT (modo Ultra), por indicação do Dr. Caio. Decisor final: Dr. Caio.
Este documento não contém código. Os caminhos de arquivo citados são referências para o auditor conferir.
Rótulos usados: VISTO = li e/ou executei agora; SÓ NO CÓDIGO = li e não executei; PRECISO VERIFICAR = não sei e declaro.

---

## 0. O desafio e a regra do jogo

O Dr. Caio pediu uma disputa entre este plano e o do ChatGPT. O juiz não é opinião: é medida.

| Critério de vitória | Como se confere |
|---|---|
| 1. Fato verificado contra promessa | cada afirmação tem rótulo VISTO, SÓ NO CÓDIGO ou PRECISO VERIFICAR |
| 2. Cobertura dos 15 pedidos do Dr. Caio | matriz da seção 20 |
| 3. Testabilidade | cada entrega tem teste determinístico e semântico com PASS/FAIL |
| 4. Risco clínico e legal controlado | matriz de falhas da seção 17 |
| 5. Tempo até aparecer algo na tela | ordem de construção da seção 18 |
| 6. Custo medido, não estimado | placar de custo da seção 14 |

Regra de empate: vence o plano que o outro não consegue derrubar com fato. Se o ChatGPT trouxer ideia melhor, ela entra neste documento com o nome dele ao lado; se o plano dele for melhor no conjunto, o Dr. Caio decide a troca. Não defenderei este texto por orgulho.

---

## 1. Objetivo (uma frase)

Transformar o escaneamento STL de um paciente em um projeto individual por dente (lente, coroa, implante com coroa ou proposta de dente ausente), mostrado ao paciente em três estados (sem gengiva, com gengiva, com lentes), colocado no rosto dele por foto, e entregue ao laboratório com prova de integridade, enquanto o sistema mede a si mesmo e melhora por Kaizen.

---

## 2. O que existe hoje (referências para o auditor conferir)

| Capacidade | Onde está | Situação |
|---|---|---|
| STL 1 original, STL 2 superfícies de estudo, STL 3 projeto individual, STL 4 peça de estudo (definição) | `docs/odonto/MATRIX-ETAPA1-PAXTER-LOOP.md` | VISTO (documento) |
| Exportação e releitura independente do STL 4, pacote ZIP com hash | `artifacts/padcom/src/pages/cockpit-cliente/odonto/atlas/stl4.ts` | VISTO; limite de 400.000 triângulos para a checagem de auto-interseção, acima disso o resultado é "não verificado" |
| Separação por dente, ocultar gengiva, isolar, preencher dentes, estúdio da lente (um dente por vez), aba de implante | `.../odonto/matrix/MatrixPainel.tsx` e `.../odonto/matrix/EstudioMatrix.tsx` | VISTO; a lente aparece só no dente selecionado |
| Adaptador compartilhado scan para lente | `.../odonto/coroa/scanParaLente.ts` | VISTO |
| Reconstrução de dente: tronco e raízes são concatenados sem união volumétrica | `artifacts/padcom/src/motor-dresteves/lib/tooth-reconstruction.ts` (funções que montam o dente completo) | VISTO; é o defeito a corrigir na cópia integrada, sem duplicar o motor |
| Catálogo de implantes: 9 tipos, com restrição de arcada e de posição | `motor-dresteves/lib/implants.ts` e `.../odonto/atlas/implantes.ts` | VISTO; hoje não é possível pôr qualquer tipo em qualquer dente |
| Estúdio Facial (HOF e Bucomaxilo): fotos por vista, antes e depois, face 3D de demonstração | `.../odonto/estudio-facial/` | VISTO (busca por IA nos arquivos: nenhuma; a aba Simulação HOF só marca regiões); não há alinhamento foto com 3D |
| Fotos Clínicas: 12 vistas em 3 grupos, armazenamento privado por clínica, sem duplicata | `specs/odonto-fotos-clinicas.md`, `.../odonto/fotos/` | VISTO (spec; os arquivos existem e não citam IA); estado EM TESTE |
| Única chamada de IA do Odonto 4D: Claude Haiku 5.5, só texto, só parâmetros em milímetros | `artifacts/api-server/src/lib/odonto-4d/ia-real.ts` | VISTO; nenhum modelo recebe foto ou malha hoje |
| Guarda de IA por empresa, cabeçalhos do gateway e livro de consumo | `artifacts/api-server/src/lib/ai-central.ts` (tabela `ai_usage_log`) | VISTO; o ambiente do CEO tem `PADAXOR_AI_BYPASS` ligado |
| Concessão por ordem com expiração e revogação | `artifacts/api-server/src/lib/odonto-4d/servico.ts` e `artifacts/api-server/src/lib/odonto-4d/acesso-laboratorio.ts` | SÓ NO CÓDIGO; usa clínica e laboratórios fixos do caso sintético |
| Avanço de etapa do DentalWorks não exige peça aprovada | `artifacts/api-server/src/lib/protetico/servico.ts` (função de avançar etapa) | VISTO |
| Escritor de GLB: grava só posições, sem normais, cores nem camadas | `artifacts/api-server/src/lib/odonto-4d/glb.ts` | VISTO |
| Espessura mínima por material e indicação, editável, nunca apagada | tabela `protetico_espessura_minima` (`specs/pax-protetico.md`, item 20) | SÓ NO CÓDIGO |
| Pacotes de IA no servidor: Anthropic e Google instalados; OpenAI não | `artifacts/api-server/package.json` | VISTO |

Teste de capacidade executado agora (VISTO), imagem sintética de 96 por 96 pontos com três faixas verticais (vermelha, amarela, azul), pergunta: "cores da esquerda para a direita".

| Modelo | Aceitou imagem | Ordem correta |
|---|---|---|
| Claude Opus 5.6 | sim | sim |
| Claude Fable 5.2 | sim | sim |
| GPT-6 Astra | sim | NÃO (inverteu) |
| GPT-6.3 Astra | sim | NÃO (inverteu) |
| Gemini 4 Neon | sim | sim |

Leitura honesta: uma amostra, imagem sintética, não é ranking. O que ela prova: (a) os três provedores recebem imagem pelo gateway; (b) esquerda e direita são um risco real para numeração FDI (lado direito do paciente é a esquerda da foto). Daí o canário de orientação da seção 14.

Limites da integração (VISTO nas instruções da plataforma): sem API de embeddings (OpenAI e Gemini), sem ajuste fino (fine-tuning) em nenhum dos três, sem API de arquivos, sem lote na Anthropic. Nos modelos Opus, Fable e Sonnet da família 5, não se informa temperatura e não se força chamada de ferramenta: a saída estruturada é pedida no texto e validada por esquema no servidor.

Não verificado: se o recurso "Claude 3D Builds" (noticiado pelo Olhar Digital em 21/12/2026) existe na API. A integração só lista a interface de mensagens. PRECISO VERIFICAR.

---

## 3. Princípios (inalterados do alinhamento PAX-6-CLINICAS, mais quatro novos)

| # | Princípio |
|---|---|
| 1 | O motor geométrico determinístico mede e fecha a malha. A IA propõe; nunca escreve vértice, nunca libera peça. |
| 2 | Três papéis de IA, de provedores diferentes quando possível: IA1 segmenta (multivista), IA2 propõe restrições e receitas, IA3 audita de forma independente. Divergência vai ao dentista. |
| 3 | STL 3 tem dois critérios: A) coroa observada com fechamento rastreável; B) raízes inferidas, opcionais, sem invasão. STL 4 deriva só do A. Fonte original sempre preservada. |
| 4 | Estender o controle de concessão que já existe no Odonto 4D a ordens e versões reais; bloquear o avanço à fresadora sem peça aprovada. Não duplicar. |
| 5 | "IA indisponível" nunca se confunde com "inferência comprovada". |
| 6 | Simulação roda no crédito do CEO, com teto configurável. Produção consome o crédito do dentista com chave idempotente (`odonto_consumo`). |
| 7 | NOVO — Receita fechada: a IA entrega uma receita em vocabulário fechado (operações permitidas, limites numéricos, unidades), validada por esquema; o motor executa. Código livre escrito por IA nunca roda no caminho clínico. |
| 8 | NOVO — Canário de orientação: toda chamada de visão leva uma imagem de controle com resposta conhecida; se o modelo errar o controle, a resposta daquela chamada é descartada. |
| 9 | NOVO — Prova de não-alteração: em qualquer edição de foto do rosto por IA, os pontos fora da máscara da boca devem ficar idênticos aos da foto original. Medido, não prometido. |
| 10 | NOVO — Zero hardcode: limiares, espessuras, textos, preços e tetos de custo ficam no banco, com tela administrativa editável, desativação com cadeado e nunca exclusão. Dados isolados por `empresa_id`. |

---

## 4. A Linha de Produção do Dente (do STL do paciente ao plano final)

Fluxo: **E0 ORIGINAL -> E1 LIMPAR -> E2 SEPARAR -> E3 COMPLETAR -> E4 PROJETAR -> E5 PROVAR -> E6 APRESENTAR E ENTREGAR**, e a estação **E7 APRENDER** recebe o resultado de todas e devolve melhoria a todas.

| Estação | O que entra | Quem faz | O que sai | Como se mede | O que bloqueia |
|---|---|---|---|---|---|
| E0 Original (STL 1) | arquivo do escâner | humano envia; servidor guarda | bytes idênticos, hash | hash igual após reabrir | arquivo alterado |
| E1 Limpar | malha bruta | motor determinístico | malha orientada, em milímetros, sem buracos triviais | arestas abertas, normais, escala | malha irrecuperável |
| E2 Separar (STL 2) | malha limpa | IA1 propõe rótulos por multivista; motor aplica e mede | superfícies por classe: dente (FDI), gengiva, cervical, papila, sem classe | acerto de FDI, sobreposição por dente, erro de linha cervical em mm | divergência entre IA1 e IA3 |
| E3 Completar | dente observado parcial | IA2 propõe restrições; motor reconstrói (atlas, espelho do lado oposto, vizinhos) | critério A (coroa observada fechada) e critério B (raiz inferida, opcional) | volume positivo, sem invasão do vizinho | invasão de vizinho |
| E4 Projetar (STL 3) | dente completo e vontade do dentista | IA2 propõe receitas candidatas; motor pontua; dentista escolhe | projeto individual por dente: lente, coroa, implante com coroa, proposta de ausente | espessura mínima do banco, margem, espaço com vizinhos e antagonista | espessura abaixo do mínimo |
| E5 Provar (STL 4) | peça projetada | motor e leitor independente; IA3 audita | peça de estudo com relatório | fechamento, auto-interseção, espessura, hash, releitura | qualquer reprovação |
| E6 Apresentar e entregar | peça aprovada | motor monta; IA de imagem só no rosto | Vitrine em 3 estados, GLB 2, rosto, pacote ao laboratório | prova de não-alteração, hash do pacote | peça não aprovada nunca vai à fresadora |

Exemplo em palavras (dente 21 com papila inflamada): o escaneamento chega (E0); o motor orienta e confere a escala (E1); a IA1 marca o dente 21, a gengiva ao redor e a papila entre 11 e 21, e o motor mede que a papila ficou 0,8 mm mais volumosa que a do lado oposto (E2); a IA2 pede a reconstrução usando o 11 espelhado (E3); a IA2 propõe cinco receitas de lente com margens diferentes e o motor descarta as duas que ficam finas demais para o material escolhido (E4); sobram três, o dentista escolhe uma, o leitor independente confirma que a malha está fechada (E5); a Vitrine mostra o 21 sem gengiva, com gengiva e com lente, e a foto do sorriso recebe o resultado, rotulado "simulação" (E6).

---

## 5. As sete categorias de melhoria do STL do paciente

Cada melhoria futura entra em uma destas categorias. Isso organiza o Kaizen e o torneio.

| Cat. | Melhoria | Problema do escaneamento | Quem resolve | Métrica de sucesso |
|---|---|---|---|---|
| C1 | Fidelidade | ruído, buracos, orientação, escala, malha dupla | motor | arestas abertas igual a zero, escala conferida |
| C2 | Segmentação | quais triângulos são de qual dente, gengiva, cervical, papila | IA1 mais motor | acerto de FDI, sobreposição, erro cervical em mm |
| C3 | Completar | o escâner não vê faces proximais, bases e raízes | IA2 mais motor | volume positivo, sem invasão, critério A separado do B |
| C4 | Projetar | desenhar lente, coroa, implante, gengiva ideal | IA2 propõe, motor pontua | pontuação do motor, escolha do dentista |
| C5 | Provar | garantir que a peça é íntegra e respeita limites | motor, leitor independente, IA3 | zero reprovações geométricas, hash conferido |
| C6 | Apresentar | mostrar ao paciente e ao laboratório | motor, IA de imagem no rosto | prova de não-alteração, tempo até a tela |
| C7 | Aprender | cada caso corrigido ensina o próximo | banco de casos, torneio | taxa de correção do dentista caindo |

---

## 6. Uma peça por dente (tirar a lente ou a coroa de cada dente)

Cada dente é um item de projeto independente: FDI, tipo de peça, receita, versão imutável, hash do STL de origem, `empresa_id`. Editar um dente não altera os bytes dos outros (teste de isolamento por FDI, antes e depois).

| Tipo de peça | O que o scan fornece | O que falta | Rótulo na tela |
|---|---|---|---|
| Lente de contato dental | face vestibular e margem cervical | confirmar margem com o dentista | "peça de estudo" |
| Coroa sobre dente natural | dente sem preparo | a coroa final exige escaneamento do preparo | "coroa de estudo (sem preparo medido)" |
| Implante com coroa | espaço edêntulo e vizinhos | osso e posição real (exame de imagem) | "estudo, não é plano cirúrgico" |
| Dente ausente (proposta) | vizinhos e antagonista | modelo de origem (coroa do paciente, espelho, atlas) | "proposta de estudo" |

PRECISO VERIFICAR com um dentista e um protético: o fluxo exato da coroa final (preparo, margem, escaneamento do preparo). Esta especificação não afirma que a coroa de estudo substitui o trabalho clínico.

---

## 7. Gengiva, cervical e papila

O escaneamento STL não carrega cor. Portanto inflamação verdadeira (vermelhidão) não se mede do STL; só se mede um indício geométrico (papila arredondada, volume aumentado, perda da ponta). A cor vem de foto ou de arquivo com cor (PLY, OBJ), quando o escâner exportar. PRECISO VERIFICAR com arquivos reais de escâneres.

Separar CLASSE de ESTADO:

| Classe (o que é) | Estados possíveis (como está) | De onde vem o estado |
|---|---|---|
| Dente | íntegro, desgastado, fraturado, restaurado, implante presente | geometria |
| Gengiva inserida | normal, recessão (em mm), hiperplasia | geometria |
| Margem gengival livre e zênite | simétrica ou assimétrica entre lados (diferença em mm) | geometria |
| Papila interdental | normal, aumentada, arredondada, ausente; "inflamada" só com foto ou cor | geometria mais foto |
| Cervical (junção dente e gengiva) | contínua, com degrau | geometria |
| Mucosa alveolar | normal | geometria |
| Sem classe | aparece em âmbar, nunca escondida | motor |

Gengiva perfeita: três saídas separadas e rotuladas. (1) Gengiva atual, limpa. (2) Gengiva proposta: simulação de zênites e papilas harmonizados, rotulada "exige procedimento periodontal, simulação". (3) Gengiva protética: rosa de peça, quando a peça incluir. As medidas de simetria e os limites aceitáveis vêm do banco e são definidos pelo dentista; o motor mede e mostra, não decide.

---

## 8. Vitrine do Sorriso (os três estados) e o GLB 2

| Estado | O que a tela mostra | Observação honesta |
|---|---|---|
| 1. Sem gengiva | dentes com a base de fechamento rotulada | o que fica sob a gengiva não está no escaneamento; raízes só aparecem se o dentista ligar o critério B, em tom diferente |
| 2. Com gengiva, sem lentes | estado atual do paciente | é o escaneamento |
| 3. Com lentes | lentes de todos os dentes escolhidos ao mesmo tempo | hoje a lente é de um dente por vez; é a mudança central da primeira onda |

Mesma tela, três botões fixos (Lei do lugar fixo), arcada girável, comparação lado a lado, tema claro e escuro, celular e computador.

GLB 2 = plano de tratamento em camadas nomeadas: gengiva, dente natural de cada FDI, lente de cada FDI, implante de cada FDI, rosto (opcional). A Vitrine liga e desliga as camadas. O escritor de GLB atual precisa ganhar normais, materiais por camada e nomes. SÓ NO CÓDIGO: não executei exportação para visualizadores externos.

---

## 9. O rosto do paciente

Base existente (VISTO): Fotos Clínicas com grupo "Rosto e sorriso" (3 vistas) e "Perfis e giro" (4 vistas), armazenamento privado, hash. Estúdio Facial com antes, cenário e depois por vista.

Três caminhos que se combinam. Todos terminam com o selo "simulação, não é resultado garantido".

| Caminho | O que faz | Quem faz | Prova |
|---|---|---|---|
| A. Registro 2D com 3D (determinístico) | estima a câmera da foto e desenha as lentes por cima do sorriso, com a mesma perspectiva | IA de visão dá a pose inicial e a máscara da boca; o motor refina minimizando o erro de reprojeção | erro de reprojeção em pontos; mapa de diferença entre foto e render |
| B. Harmonização por IA de imagem (generativo) | ajusta luz, translucidez e encontro com a gengiva dentro da máscara | gpt-image-2 (edição) ou Gemini nano-banana-3 / gemini-3-pro-image, pela integração | prova de não-alteração fora da máscara |
| C. Medidas faciais | linha média, curva do sorriso, exposição incisal, corredor bucal | marcos faciais locais (MediaPipe, o repositório já usa o modelo canônico de face) | medidas em milímetros por calibração |

Privacidade: marcos faciais no navegador significam que a foto não precisa sair do aparelho para medir. Foto de paciente real só vai a provedor de IA com consentimento por escrito por finalidade (regra "sem paciente real sem ordem escrita" continua valendo). Nos testes: rostos sintéticos gerados por IA ou voluntários com consentimento. PRECISO VERIFICAR: pacote de marcos faciais no navegador e qualidade real de edição de imagem para sorrisos; haverá piloto antes de prometer.

Design reverso: o dentista sobe a foto de um sorriso desejado ou um desenho; a IA extrai o alvo (comprimento, largura, forma, tom); o motor procura a receita de lente por dente que mais se aproxima do alvo (objetivo calculado pelo motor).

---

## 10. Implantes em qualquer dente

Hoje (VISTO): 9 tipos (cônico, cilíndrico, estreito, largo, curto, zigomático, pterigoide, basal, subperiósteo), cada um restrito a arcada e posições. Resposta direta: não é possível pôr todos em todos.

Plano: modo estudo liberando todas as combinações, com faixa vermelha fixa "combinação fora do catálogo clínico, apenas estudo". O motor continua medindo colisão e espaço. Nada disso vira plano cirúrgico, e o catálogo clínico permanece como regra do modo normal. Lista de tipos e restrições vai para o banco com tela administrativa (Zero hardcode).

---

## 11. Os três provedores de IA: elenco, papéis, custo

Não se usa plano básico para o trabalho difícil. Mas "o melhor" não é presumido: a própria plataforma avisa que versão maior ou preço maior não prova desempenho melhor. Entram no torneio os modelos de topo e decide o placar.

| Provedor | Entram no torneio (topo) | Triagem barata (só passos simples) | Imagem |
|---|---|---|---|
| Anthropic | Opus 5.6, Fable 5.2, Sonnet 5.6 | Haiku 5.5 | não oferece geração de imagem |
| OpenAI | GPT-6 Astra, GPT-6.3 Astra, GPT-6.1 Sol | GPT-6 Luna | gpt-image-2 (geração e edição) |
| Google | Gemini 4 Neon, Gemini 4 Argon | Gemini 4 Hydrogen, Gemini 3.8 Flash | Gemini nano-banana-3, gemini-3-pro-image |

Papéis iniciais (hipótese, o torneio corrige): Opus como projetista de receitas e raciocínio estruturado; Fable como auditor de raciocínio longo; Gemini 4 Neon como leitor de imagem e multivista; GPT-6 Astra como segunda opinião. A atribuição final por tipo de caso sai do placar.

Crédito: simulação no crédito do Dr. Caio, com teto por caso e por dia configurável no banco; produção no crédito do dentista, com chave idempotente. O consumo é medido em tokens reais por chamada no livro `ai_usage_log`. Preços em reais ficam como PRECISO VERIFICAR até a primeira medição: não invento tarifa.

Gatilhos de monetização (só medição nesta fase, sem cobrança): consumo por operação de IA, módulo Rosto como candidato a módulo licenciável, relatório de custo por caso.

---

## 12. Fábrica de casos sintéticos (verdade conhecida)

Existe um gerador de arcada sintética (`.../odonto/prototipo/arcadaSintetica.ts`: o arquivo existe, o conteúdo detalhado SÓ NO CÓDIGO e a ser lido na primeira onda). A fábrica a varia por parâmetros e guarda a verdade de cada caso.

| Eixo de variação | Valores iniciais (proposta, editáveis no banco) |
|---|---|
| Ausências | nenhuma, 1, vários, arcada desdentada parcial |
| Posição e apinhamento | normal, apinhado, diastemas |
| Gengiva | normal, recessão em mm, papila aumentada, papila arredondada |
| Desgaste | nenhum, incisal, fratura |
| Implante presente | nenhum, um, vários |
| Qualidade do escaneamento | limpo, ruidoso, parcial, com buracos |

Cada caso nasce com a resposta certa (FDI de cada dente, classe de cada triângulo, linha cervical, estado). Tamanho do lote: começar com 20 casos por tipo para medir custo, depois ampliar conforme o orçamento medido. Casos sintéticos têm rótulo fixo "sintético" e nunca se misturam a casos de pacientes.

---

## 13. Supor, parametrizar e aprender

"Supor" é uma operação formal, não adivinhação: a IA devolve uma Ficha de Suposição.

| Campo da ficha | Conteúdo |
|---|---|
| Hipótese | frase curta (ex.: papila do 21 aumentada) |
| Parâmetros | números com unidade (ex.: volume adicional estimado em milímetros) |
| Evidências | quais vistas, medidas ou fotos sustentam |
| Confiança declarada | de 0 a 100 |
| Desfecho | confirmada, corrigida ou refutada pelo dentista |

Aprendizado em quatro camadas, nenhuma depende de ajuste fino (não existe na integração):

| Camada | O que aprende | Como |
|---|---|---|
| 1. Banco de casos | exemplos corrigidos e confirmados | recuperação dos casos parecidos e uso como exemplos no pedido à IA |
| 2. Roteador | qual IA vence em qual tipo de caso, com qual custo | placar do torneio, atualizado a cada lote |
| 3. Calibração | confiança declarada versus acerto | curva de calibração por modelo e tipo de caso |
| 4. Parâmetros do motor | limiares e pesos do motor | ajuste por Kaizen com teste de regressão e versão; nunca sobrescreve a anterior |

Como recuperar "casos parecidos" sem API de embeddings: o motor calcula um descritor geométrico determinístico (larguras, alturas, assimetrias, contagem de dentes, estado da gengiva) e a busca compara descritores. PRECISO VERIFICAR se a extensão de vetores do banco está disponível; não é necessária para começar.

Dados e consentimento: casos de uma clínica não cruzam para outra. Aprendizado global só com descritores anonimizados e consentimento por finalidade (padrão já adotado em outra frente, ver memória "Formatador da Helena e cérebro global"). Nenhum nome, CPF ou imagem identificável entra no descritor.

---

## 14. Torneio das IAs, placar e Kaizen

### 14.1 Placar (medido pelo motor, nunca por opinião de outra IA)

| Relógio | Mede | Meta |
|---|---|---|
| 1 Exatidão | acerto de FDI (separado: lado direito versus esquerdo), sobreposição por dente, erro da linha cervical em mm | definida pelo dentista no banco |
| 2 Fechamento | arestas abertas, não-manifold, auto-interseções | zero |
| 3 Custo | tokens e reais por caso | abaixo do teto do banco |
| 4 Tempo | segundos por estação e até a tela | medido, meta no banco |
| 5 Confiança calibrada | confiança declarada versus acerto | curva próxima da diagonal |
| 6 Humano | porcentagem de dentes que o dentista alterou | caindo a cada lote |
| 7 Honestidade | respostas que declararam "não sei" quando deviam | alta |

Regras do torneio: mesma entrada para todos, três repetições por caso (mede variância), canário de orientação em toda chamada de visão, empate vai ao mais barato, resultado versionado.

### 14.2 O ciclo Kaizen

Ciclo: **MEDIR (placar) -> ESCOLHER o pior relógio -> HIPÓTESE (IA propõe) -> TESTAR no lote sintético -> REGRESSÃO (nada pode piorar) -> PROMOVER ou REVERTER (nada se apaga)**.

### 14.3 Esta é a última versão?

Não, e isso é intencional. Uma versão "final" estaria errada no dia seguinte. O que posso afirmar: é a melhor versão que consigo defender hoje, com um motor que se corrige por medida. Pontos fracos que declaro, para o auditor atacar:

| # | Ponto fraco | Por que importa |
|---|---|---|
| 1 | STL sem cor não mede inflamação real | papila inflamada depende de foto ou arquivo com cor |
| 2 | Proximal e raiz são inferência | por isso critérios A e B separados |
| 3 | Qualidade da edição de imagem em sorrisos não testada | piloto antes de prometer |
| 4 | Licenças de atlas e conjuntos públicos | anatomia da origem exige crédito (CC BY-SA); conjunto Teeth3DS+ tem artigo com licença CC BY-NC-ND 4.0 (não comercial, sem derivadas), e a licença do conjunto está em arquivo à parte no repositório OSF; só como régua externa de pesquisa até um advogado ler |
| 5 | Terceiro pouso depende de laboratório | peça fresada precisa ser escaneada de volta |
| 6 | Custo real desconhecido até medir | teto configurável protege o crédito |
| 7 | Validação clínica é humana | nada aqui é liberação clínica |

---

## 15. Foguete reutilizável: três pousos

A mesma linha de produção e o mesmo placar servem a três fontes de verdade. Cada voo volta, é medido e relançado melhor.

| Pouso | Fonte da verdade | O que ensina | Disponível |
|---|---|---|---|
| 1. Sintético | caso gerado com resposta conhecida | erro exato, em lote, sem paciente | primeiro |
| 2. Dentista | correção real feita na tela (antes, depois, autor, clínica) | o que a clínica realmente corrige | depois do pouso 1 |
| 3. Laboratório | peça fresada ou impressa escaneada de volta e comparada com o projeto (mapa de distâncias em mm) | a realidade física fecha o ciclo | depende de laboratório parceiro; falta campo para anexar o scan da peça devolvida |

---

## 16. Âncoras: STLs, desenhos e fotos de referência

Biblioteca de Âncoras com procedência: origem, licença, FDI, hash, rótulo. Regras: só material próprio, licenciado ou sintético; nada sem licença conferida; âncora nunca é apresentada como o paciente.

| Tipo de âncora | Para quê | Fonte inicial |
|---|---|---|
| STLs de arcadas sintéticas variadas | verdade conhecida para o torneio | fábrica de casos |
| Atlas de dentes por FDI | reconstrução e espelho | `.../odonto/atlas/` (VISTO) |
| Desenhos de morfologia dental | orientar a visão por vista (frente, perfil, oclusal) | PRECISO VERIFICAR fontes licenciadas |
| Fotos de referência de sorriso | design reverso | do dentista, com consentimento |
| Conjuntos públicos de escaneamentos com FDI | régua externa de pesquisa | Teeth3DS+ (existe, VISTO em busca), licença a conferir |

---

## 17. Matriz de falhas

| # | Falha | Gravidade | Barreira | Teste |
|---|---|---|---|---|
| F1 | IA inventa geometria | Alta | só o motor escreve malha; receita validada por esquema | receita fora do vocabulário é recusada |
| F2 | Esquerda e direita trocadas | Alta | canário, orientação enviada pelo motor, FDI conferido contra posição | canário reprovado descarta resposta |
| F3 | Custo estoura | Alta | teto por caso e por dia no banco, chave idempotente | simular teto atingido |
| F4 | Foto de paciente vaza | Alta | armazenamento privado, consentimento, sem log do conteúdo | clínica errada recebe 404 |
| F5 | Rosto alterado fora da boca | Alta | prova de não-alteração | diferença fora da máscara igual a zero |
| F6 | Simulação lida como resultado | Alta | selo fixo no resultado e no arquivo | verificação do selo em captura e GLB |
| F7 | Editar um dente muda outro | Média | isolamento por FDI | hash por FDI antes e depois |
| F8 | Peça sem aprovação chega à fresadora | Alta | bloqueio no avanço da etapa | tentar avançar sem aprovação retorna recusa |
| F9 | Clínica vê peça de outra | Alta | `empresa_id` em tudo, concessão com expiração e revogação | teste de duas clínicas |
| F10 | Malha grande passa sem checagem | Média | acima de 400.000 triângulos o estado é "não verificado" e bloqueia aprovação | malha grande não aprova |
| F11 | Aprendizado contamina clínicas | Alta | descritor anonimizado, consentimento | busca nunca retorna caso de outra clínica |
| F12 | Tronco e raízes sem união | Média | corrigir a reconstrução na cópia integrada | volume e fechamento do dente completo |
| F13 | Resposta ilegível da IA | Média | validação por esquema, nova tentativa limitada, falha declarada sem inventar | resposta truncada vira erro explícito |
| F14 | Modelo indisponível | Média | roteador troca de modelo, resultado registra qual rodou | derrubar um modelo e ver a troca |

---

## 18. Ordem de construção (contínua, sem parar entre degraus)

A ordem é sequencial, uma implementação por vez, sem agentes paralelos. Não há pausa por aprovação entre ondas; há pausa apenas nos cinco portões: (1) dinheiro real, (2) produção, (3) dado de paciente real, (4) apagar qualquer coisa, (5) teste vermelho de propósito que o Dr. Caio determinou manter.

| Onda | Entrega | Você vê na tela | Depende de IA |
|---|---|---|---|
| 1 | Vitrine do Sorriso em 3 estados com lentes em todos os dentes; GLB 2 em camadas; classes e estados da gengiva por geometria; implantes em modo estudo | tela única para mostrar ao paciente | não |
| 2 | Fábrica de casos, torneio e placar | tela "Placar das IAs" por tipo de caso | sim |
| 3 | Fotos ancoradas ao 3D, sorriso no rosto, medidas faciais, prova de não-alteração | tela "Sorriso no rosto" antes e depois | sim |
| 4 | Ficha de suposição, banco de casos, casos parecidos | painel "Casos parecidos" | sim |
| 5 | STL 2, 3 e 4 gravados no servidor; reconstrução corrigida; concessão por ordem real; bloqueio no DentalWorks | pacote ao laboratório | não |
| 6 | Kaizen contínuo; pouso 3 com laboratório | painel de relógios | sim |

---

## 19. Testes (cada onda mostra o registro real de PASS ou FAIL)

| Tipo | O que cobre (exemplos) |
|---|---|
| Determinístico | geometria fechada, hash, espessura contra o banco, isolamento por FDI, empresa errada, teto de custo, canário, prova de não-alteração, descritor igual em repetição |
| Semântico | resposta da IA em linguagem natural sem inventar medida; "não sei" quando deve; rótulo de simulação presente; ficha de suposição coerente com a evidência |
| Visual | capturas em computador (1366) e celular (402), tema claro e escuro |
| Regressão | suíte existente do Odonto; `artifacts/padcom/src/pages/cockpit-cliente/odonto/matrix/matrix.test.ts` mantém as 2 falhas propositais |

---

## 20. Cobertura dos pedidos do Dr. Caio (22/12/2026)

| # | Pedido | Seção |
|---|---|---|
| 1 | 3D por código nos STL 1 a 4 | 3 (princípio 7), 4, 11 |
| 2 | Todos os implantes em cada dente | 10 |
| 3 | Gengiva, cervical, papila inflamada e variações | 7 |
| 4 | Plano de autoaprendizado | 13 |
| 5 | Melhoria Kaizen | 14, 15 |
| 6 | Recursos máximos de IA | 11 |
| 7 | Mostrar sem gengiva, sem lentes e com lentes | 8 |
| 8 | Sorriso no rosto a partir de fotos | 9 |
| 9 | Dentista pedirá fotos do paciente | 2, 9 |
| 10 | Mastermind, degrau a degrau, sem validadores | 18 |
| 11 | Pensamentos fora da caixa, engenharia reversa | 9, 15 |
| 12 | IA aprende a supor e parametrizar | 13 |
| 13 | Mais STLs e desenhos como âncora | 16 |
| 14 | Crédito da simulação x produção | 11 |
| 15 | ChatGPT audita; disputa por mérito | 0, 21 |

---

## 21. Pedido ao auditor (ChatGPT)

Responda em tabela, um item por linha, com PASS, FAIL ou PARCIAL e a correção sugerida:

1. Algum fato da seção 2 está errado ou desatualizado? Cite a fonte.
2. A Linha de Produção (seção 4) tem estação faltando ou na ordem errada?
3. Os papéis das IAs (seção 11) fazem sentido? Que ferramentas, modelos ou técnicas melhores existem hoje para cada estação, sem depender de ajuste fino nem de API de embeddings?
4. A receita fechada (princípio 7) é suficiente para "3D por código" no caminho clínico? Que operações devem entrar no vocabulário?
5. Os três caminhos do rosto (seção 9) são viáveis? O que você faria diferente?
6. A prova de não-alteração e o canário (princípios 8 e 9) têm falha?
7. A matriz de falhas (seção 17) esqueceu risco clínico, legal ou de segurança?
8. A ordem de ondas (seção 18) entrega algo visível mais cedo?
9. Sua proposta é melhor em quais pontos? Seja específico: qual seção e por quê.

Peço que o auditor não valide por cortesia: aponte falha com fato ou proponha melhoria mensurável.

---

## Definição de PRONTO deste documento

Cada referência de arquivo existe; não há trecho de código; cada afirmação tem rótulo; cada pedido do Dr. Caio aponta para uma seção; os pontos fracos estão declarados. Revisão independente: a feita pelo ChatGPT a pedido do Dr. Caio.

## Linhas vermelhas

Não editar o motor DRESTEVES fora da cópia integrada acordada; não tocar produção; não apagar dados; sem paciente real sem ordem escrita; sem cobrança do dentista nesta fase; nenhuma IA libera peça clínica; nada de simulação sem selo.
