---
name: Odonto — Estúdio de Projeto (implante, coroa, ponte, lente)
description: Terceiro botão de cada painel da vitrine e ordem de construção do motor vindo do repositório do Dr. Esteves.
---
Cada painel da vitrine tem 3 botões embaixo: Conteúdo, Opções, Projeto. Projeto = implante, coroa, ponte, lente + saídas (apresentar ao cliente, enviar ao protético). Hoje tudo INDISPONÍVEL com motivo escrito; ordem de construção em specs/odonto-estudio-projeto.md.
**Why:** Dr. Caio vai licenciar para dentistas de facetas/lentes; fluxo = STL -> projeto -> apresentar ao cliente -> STL de cada peça ao protético.
**How to apply:** ponte e persistência de projeto NÃO existem na origem (desenhar aqui); liberação de peça é validada no servidor; uma etapa por vez; nunca arcada ou peça genérica no lugar de dado real.

## Achados de 15/12/2026 (leitura da origem e do Drive)
- A origem JÁ tem pipeline quase completo de lente automática: arch-compiler/tissue-projection (separa dente, gengiva, cervical por COR de fotos pintadas por IA paga), tooth-fill (dente do atlas do mesmo FDI moldado no scan; rugosidade só pinta a cor da cervical), tooth-reconstruction (envelope por fatias), scan-restorations/veneer-* (lente 0,2/0,4/0,6), review-geometry/review-package (malha fechada + ZIP). Medido só no dente 11 do atlas e arcada sintética; precisão em scan real NÃO medida.
- Drive do Dr. Caio, pasta PROJETO PAXODONTO ROBO IMPLANTE: só 3 documentos (robô de implante com Fábio Morgon via 3 fiduciais; especificação; "blindagem" jurídica/técnica). Nada sobre lente automática; a visão "pular o Exocad" é pedido novo. Cópias de leitura em generated-artifacts/drive-paxodonto.
- Dr. Caio quer blindar o motor (mover geometria para o servidor, INPI): combina com liberação validada no servidor.
- Erro meu corrigido: afirmei que a regra de rugosidade não existia; existe em tooth-fill.ts (surfaceRoughness), usada só para tom da cervical.
**How to apply:** ZIP de STL real do Dr. Caio está no Drive (nome com CAIO_HENRIQUE_FERNANDES_STL); é o caso de teste natural para medir a origem.

## Método combinado com o CEO (15/12/2026)
- Passo a passo: o Dr. Replit audita o espelho do Esteves, escreve UM arquivo de perguntas (generated-artifacts/pergunta-unificada/) para o CEO colar no Lovable e no chat; só programa depois das respostas.
- **Why:** o CEO desenhou as decisões-chave (cervical=raiz exposta, preencher antes de cortar, vizinhos esq/dir, 3 STLs); sozinho o Replit não chegaria ao estado atual.
- **How to apply:** não programar o motor de STL sem resposta colada; ordem real hoje = segmentar e dar dono ao triângulo, depois preencher (inverso de R5) — confirmar com o Lovable.

## Carta do CEO de 15/12/2026 (alinhamento de equipe) + fluxograma das 3 rotas
- Visão do CEO: não é CRUD nem visualizador; elimina o gargalo do protético (Exocad 30 a 50 min por dente + resina + revestimento + injeção). Ideia central do CEO: preencher o volume sólido primeiro e cortar depois (malha 100% fechada). Cockpit: 1 GLB leve (gengiva translúcida, dentes separados, implante alternável) + spline cervical com alças; backend recalcula e exporta 3 STLs (original intacto, peça técnica fechada, modelo/guia).
- Três rotas de fabricação da lente: 1 premium (fresagem de bloco e.max), 2 custo-benefício = rota atual do Anderson (impressão em resina calcinável + injeção de pastilha BL1), 3 ultra-rápida (resina cerâmica híbrida impressa). Todas começam no STL da lente fechada + arcada completa para conferência.
**Why:** a carta pede alinhamento; o repositório NÃO prova que o worker privado e a validação em bancada já existem — não afirmar como feito.
**How to apply:** continuar o método combinado acima; só programar após respostas do Lovable/chat.

## Etapa 0 do PAXODONTO (ordem do ChatGPT, 15/12/2026) — protótipo isolado
- Remoto DRESTEVES estava 1 documento à frente do espelho local (respostas do Lovable); código idêntico. Números do Lovable nunca foram verificados aqui.
- Protótipo 3 painéis x 3 linguetas vive em `odonto/prototipo/`, montado em `OdontoModal` só em DEV, recolhido, dentro da sub "paineis". NÃO criar sub nova: teste exige exatamente 12.
- Transferir entre painéis = mover REFERÊNCIA FDI (Alt = copiar); decisão A confirmada pelo CEO em 15/12/2026 (soltar move a referência; Alt copia). Fixture sintética nunca entra nas vitrines reais (regra "nenhuma arcada genérica").
**Why:** a ordem exige fatia reversível e isolada, sem banco real nem dado de paciente.
**How to apply:** Etapa 1 (arcada principal) só após aceite escrito do CEO; a prova de ida e volta por DISTÂNCIA (provasMalha.ts) substitui a contagem de triângulos de arcadaPrevia.provarIdaEVolta quando houver STL real.
- Armadilha: capturar o ponteiro (setPointerCapture) já no pointerdown impede o onClick do R3F; capturar só depois de arrasto > 3 px. E2E com visor abaixo da dobra: scrollIntoViewIfNeeded antes de usar coordenadas do mouse.

## Seletor de periodo (15/12/2026, decisao do CEO)
- Periodo da arcada se escolhe em CASCATA dentro do botao CONTEUDO de cada painel (Arcada real > periodo > arcada), NUNCA em um quarto botao. Pensamento top-down: a tela define a arquitetura.
- Upload: desmembrar uma vez, gravar tudo; entrar no prontuario ja abre a arcada atual; novo upload = novo periodo, o anterior nunca some.
- Estado: so o ZIP original do cliente 1924 esta gravado; desmembrados e data_exame ainda vazios.

## Decisões de desenho 15/12/2026 (blueprint, nada programado)
- 2º andar = 5 botões de MESMA largura: ARQUIVO, EXIBIR (substituiu VER), ESPECIFICAÇÃO, PROJETO, ENVIAR; cabeçalho congelado por painel (linha 1 botão do painel com ícones; linha 2 os 5 botões); imagem limpa.
- Um único botão ampliar/restaurar (sem "+" e "-"); ícone 360 no lugar do texto APRESENTAÇÃO; balão de leitura ao passar o mouse no estilo SeletorTransmutacao; painéis redimensionáveis.
- NÃO mexer na movimentação da arcada. **Why:** o CEO a considera perfeita. Hoje existem duas: OrbitControls nos Painéis reais e viewer-navigation.ts só no protótipo; qual ele chama de perfeita está em aberto — congelar as duas.
- Botão "Recentrar" existe sobre a imagem (VitrineGrade); conflita com imagem limpa; decisão pendente.
- Dossiê v2 em generated-artifacts/pacote-pax-odonto-v2-magnanimo(.zip); v1 preservada. Hash correto do Manager no dossiê: o git local, nunca o a4a50a7f da v1.

## Decisão do Dr. Caio (19/12/2026): Lovable = lógica, Manager = tela
Não copiar as telas do Lovable. Pegar a lógica/cálculo do Lovable (motor-dresteves) e aprimorar nas telas e na skill de design do Manager (skill-layout-paxter). **Why:** o usuário disse "a nossa é legal"; quer a inteligência do Lovable com a cara do Manager. **How to apply:** ligar preencher, cortar, lente (preserve/soften/repair), implante e raiz a componentes novos no padrão Paxter, nunca portar LensStudio/ScanCanvas/Implant3D literalmente.

## Estúdio do MATRIX (19/12/2026)
Painel único (Lente · Entrega · Dente ausente) em `odonto/matrix/`, doca fixa via portal (Padrão 52 da skill). Cálculo = motor-dresteves copiado (acrescentados listados em ORIGEM.json; `anatomical-proposal` ganhou `fonteDeModelo` como `filled-tooth`).
**Why:** o Dr. Caio quer a lógica do Lovable nas telas Paxter, sem painéis repetidos.
**How to apply:** teste local `e2e/odonto-matrix-arcada-local.spec.ts -g ESTÚDIO` (precisa de `generated-artifacts/arcada-real` e `generated-artifacts/atlas-teste`, ambos fora do Git; atlas servido do disco porque a sessão sintética toma 401). No STL real: dente 11 gera lente e STL coerente; dente 28 sem proposta (falta espaço medido). Fora: implante, gengiva úmida, persistência.


## Aba Implante no Estúdio (19/12/2026)
Implante ligado ao motor já copiado (nenhuma biblioteca faltava; eu havia afirmado o contrário sem verificar). Sem mapa de ambiente, verniz/brilho/titânio refletem PRETO. O Lovable usa Environment com 4 Lightformers (scene-parts); no MATRIX isso vive em `EstudioDeLuz` dentro de `vista`, só enquanto o MATRIX está exibido. O acabamento do esmalte (degradê colo-pérola-opala, estrias, verniz) e da gengiva (verniz) vem do ScanLayer do Lovable, aplicado em `ParteScan.tsx` com enamel-finish do motor. Lovable só tinha STL sem cor: o aspecto "foto" do print dele não vem do STL. Renderizar com transmissão é lento no navegador de teste sem placa de vídeo (capturas após girar demoram minutos). A tela refaz o enquadramento (`refitKey`) ao isolar dente ou colocar implante.
**Why:** sem isso o implante some sob a gengiva ou aparece escuro e minúsculo.
**How to apply:** teste local `-g DEMO` grava vídeo em generated-artifacts/arcada-real/estudio; implante só aparece na aba Implante; gengiva só fica translúcida pelo botão manual (regra do motor).

## Preenchimento e gravação do estudo (19/12/2026)
Preenchimento do dente usa só coroa "own" do motor (botão desligado por padrão; no STL real: 26 de 31 preenchidos). Estudo gravado por cliente + chave = hash do conteúdo do STL, versões que só crescem, formato validado no servidor.
**Why:** tela do Lovable preenche dente pela anatomia; o Dr. Caio exigiu implante/versões sobreviverem ao fechar.
**How to apply:** tabela odonto_estudos_matrix existe só no DEV (migração em scripts/migrations); produção só com ordem escrita; teste de tela `-g "GRAVAR e CARREGAR"`; o 401 do Atlas no teste é sessão sintética, não defeito.

## Programa Mastermind Cara-Coroa (22/12/2026) — decisões de método
Spec de auditoria sem código em specs/cara-coroa-mastermind.md. IA = receita fechada validada por esquema; motor mede e fecha malha; nenhum modelo escreve vértice nem libera peça. Torneio entre os três provedores com canário de orientação (esquerda/direita) em toda chamada de visão.
**Why:** teste real com imagem sintética de 3 faixas (1 amostra): GPT-6 Astra e GPT-6.3 Astra inverteram esquerda/direita; Opus 5.6, Fable 5.2 e Gemini 4 Neon acertaram. Não é ranking, mas FDI depende de lado. Integração Replit não tem embeddings nem ajuste fino em nenhum provedor; Teeth3DS+ tem artigo CC BY-NC-ND (uso comercial não presumido).
**How to apply:** não afirmar "melhor IA" sem placar medido; STL não tem cor (papila inflamada só por proxy geométrico ou foto/PLY); implantes só liberam todas as combinações em modo estudo rotulado. Decisão pendente do Dr. Caio: ondas contínuas sem pausa por degrau (parar só em dinheiro real, produção, paciente real, apagar, teste vermelho proposital).
Carta técnica ao ChatGPT (22/12/2026) em cartas/: "4 GLB" NÃO tinha definição escrita no repositório; proposta = GLB 1..4 espelhando STL 1..4 (original, superfícies, projeto, apresentação). Nota antiga do CEO falava em 3 STL; documento vigente fala em 4. Bibliotecas citadas como PROPOSTA (manifold-3d, three-mesh-bvh, glTF-Transform, MediaPipe) não estão instaladas; Python local só tem numpy e scipy, sem GPU.
**Why:** evitar afirmar instalado ou definido o que só foi proposto.
**How to apply:** antes de construir GLB ou rosto, conferir a decisão do CEO sobre a definição dos 4 GLB e verificar instalação/licença de cada biblioteca.
Finalidade declarada pelo CEO (22/12/2026): "lente express" que o protético imprima ou frese sem Exocad, depois coroas. Escopo: substituir o CAD (desenho), não o CAM (caminho da fresa/camadas da impressora; cada máquina já tem o seu e lê STL).
**Why:** o CEO quer pular o Exocad (30 a 50 min por dente, número dele, não medido); liberdade total de escolha da abordagem ("faça o que achar melhor").
**How to apply:** STL 4 evolui por estados e só perde o aviso "não imprimível" por combinação máquina+material+resina+laboratório após validação física (peça devolvida e escaneada); coroa exige segundo scan (dente preparado); implante exige bibliotecas de conexão; liberar a OUTRAS clínicas exige parecer regulatório (software como dispositivo médico, preciso verificar).
Doutrina do CEO sobre autonomia (22/12/2026): as IAs devem ter autonomia máxima e NÃO carregam responsabilidade clínica; a responsabilidade é física, entre dentista e protético (o protético prova a peça, se falhar refaz em 1 a 2 horas). O STL não é sentença. Quer o protético só com UMA linha (curva cervical) para arrastar no mouse; a IA deve posicionar a linha sozinha.
**Why:** o CEO percebeu que o plano deixava humano e portões demais no meio da esteira; "medo de assumir responsabilidade" não se aplica a quem desenha.
**How to apply:** peça sai pré-pronta com zonas estimadas marcadas; manter só travas mecânicas (malha fechada, espessura mínima) que não exigem humano; prova física vira placar de aprendizado, não porta. Segmentação de gengiva/cervical/papila é o núcleo do produto e vem antes de fabricabilidade e máquina; papila não é classe no código (só rótulos 0, gengiva 1, FDI e cervical 100+FDI).
CORREÇÃO: cartas e specs gravados no repositório são salvos e enviados ao GitHub pela plataforma sem eu pedir; o ChatGPT lê o repositório. Nunca afirmar "nada commitado" sem rodar git status e comparar com a origem.
Crítica do ChatGPT aceita: segmentação por IA estava na 7ª posição da ordem de construção; spec diz "GLB 2 = plano" e a carta diz "GLB 4 = apresentação" (unificar em 4 GLB). Números do ChatGPT (raízes 18/32 etc.) não foram reproduzidos aqui.

## PAX-MASTER-05 — lições da revisão independente (23/12/2026)
Contrato de IA com lista de chaves proibidas NÃO basta: campo em outro idioma ou grafia passa. Usar esquema FECHADO por objeto (allowlist), na entrada e na saída, em todos os níveis; as listas proibidas ficam só como mensagem específica.
**Why:** o revisor reprovou a primeira versão (`approved`, `canManufacture`, `vertex`, `nomePaciente` passariam).
**How to apply:** todo contrato novo de IA ou de integração nasce com allowlist e teste negativo com chaves compostas e `__proto__`.
Consentimento: revogar e registrar derivado simultâneos exigem gatilho no banco com `pg_advisory_xact_lock` por (empresa, cliente, finalidade, categoria); checar só no código deixa corrida. Erro de gatilho vem com prefixo (`consent_corrida:`) e o serviço traduz em 409, olhando `message` e `cause.message`. Filtro de pendência/busca por id vai no SQL, nunca em memória depois de `LIMIT`.
Cronômetro de métricas usa o relógio do servidor. Tabela "só acrescenta" precisa de gatilho de verdade: conferir por teste de UPDATE/DELETE direto antes de escrever "o banco garante" no status. Semente de flag em migração repetível deve nascer junto com a coluna, para não religar o que alguém desligou.

## PX-ODONTO-08 (E1) — decisões que o E2 precisa respeitar (23-24/12/2026)
Manifesto (4 STL, 2 GLB, 3 papéis = as 3 IAs) é por (clínica, ordem, dente) e calculado no servidor; `conferirSaida` é o portão único que o E2 deve chamar antes de qualquer fabricação. IA de auditoria nunca libera sozinha. Ordem sem remessa ou enviada a mais de um laboratório bloqueia a saída. Parâmetros (margem, escala, posição, GLB, dublê) vivem em `odonto_manifesto_parametros`; valores de partida são sintéticos e a tela admin NÃO existe.
**Why:** o CEO exigiu que trocar arquivo ou 11→48 bloqueie a saída inteira e que nenhum "confirmado" de quem envia valha como prova.
**How to apply:** E2 liga fabricação em `conferirSaida`, nunca em campo do cliente; dublê só vale com `aceita_duble_homologacao=1`; a meta comercial (economizar 7 dias até o aceite clínico) ainda não está medida: o cronômetro atual termina na última etapa e precisa ser redefinido com o Dr. Caio.
Teste de rota que mocka o banco com `rows: []` quebra quando a rota passa a gravar: o dublê de `exec` precisa devolver `id` na gravação de `odonto_ia_saidas`. Teste de mutação (quebrar a regra de propósito e ver o teste ficar vermelho) provou que os 44 testes do manifesto detectam hash, selo, margem e dente adulterados.

## PX-ODONTO-08-R3 — lições de método (24/12/2026)
Perfil EXP 4+4 só liga com interruptor global E autorização por clínica; sem downgrade; GLB nasce com finalidade e hash do STL-pai calculado no servidor; Kaizen existe só como módulos puros em `lib/odonto/kaizen/`, ninguém os chama. Plano e limitações em specs/pax-odonto-e1-r3-plano.md.
**Why:** o CEO autorizou só a ETAPA 1; E2/E3 e qualquer ativação do Kaizen dependem de ordem escrita.
**How to apply:** concorrência de aceite usa cadeia otimista (`anterior_id` + índice único parcial) e o anterior tem de ser LIDO ANTES da conferência de vigência; calcular dentro da gravação deixa a corrida passar. Prova de corrida precisa de barreira no limite do banco (segurar o INSERT até todos chegarem), não de `Promise.all` puro; barreira em leitura de arquivo trava quando o caminho de recusa não lê arquivo. Teste de mutação achou lacuna real (faltava decisão em sequência no mesmo dente): sempre rodar mutações depois de corrigir.

## Rodada de 3 IAs (PX-E1-24F)
- Limite de custo autorizado em `odonto_ia_limites`: sem linha ativa = BLOQUEADO; o código nunca inventa limite, nunca compra crédito e nunca troca serviço real por dublê.
- Transporte real se testa contra servidor HTTP local (env `AI_INTEGRATIONS_*_BASE_URL`) com `logAiUsage` mockado (senão grava no banco de dev).
- `Executor` não tem transação: reserva de custo + chamada em UMA instrução (CTE); timeout pós-envio = incerta, nunca reenvia.
- **Why:** ordem escrita do Dr. Caio (sem gasto não autorizado, sem recibo fabricado).

## Lição 24G (24/12/2026)
- Servidor local/stub nunca é inferência "real": origem oficial é lista fechada por serviço e ambiente; local só por dependência de teste e gravado como `local_declarado`.
- Reserva do pior custo é atômica e vem antes da rede; teto de US$ 3 é cumulativo no banco; sem cota ou preço verificável a campanha fica `ativo=false` (créditos Replit não têm consulta de saldo).
- Fixture de GLB2 deve ser partição real (6+6) com papéis declarados no envio; duas etiquetas sobre a mesma malha são reprovadas. Banco descartável de teste precisa aplicar a migração 24G.
- `alterarUmByte` nos testes depende de existir a string "PAX" no GLB; gravadores novos precisam levá-la no `generator`.
- Teto de campanha de IA é por linha (`teto_maximo_usd`): padrão 3; só a chave `px-e1-24g-ensaio` na empresa 5 chega a 10, imposto por CHECK no banco e por lista fechada no servidor; ajuste só por script do servidor (nunca rota/body), campanha inativa, com trilha append-only. Limites ativos da clínica também valem na via oficial (contador `chamadas_reservadas`). O teste de concorrência de avanço em `odonto-r3-perfil-exp` é intermitente sob regressão paralela (passa isolado).

## Ficha real do Dr. Caio (cliente 1924, empresa 5) autorizada em DEV
- Cliente 1924 (empresa 5, Instituto Pádua) é a ficha do próprio Dr. Caio. Em 24/12/2026 ele ordenou, por escrito, trabalho REAL nela (STL + fotos), em DEV, com resultados gravados na ficha, datados, editáveis por Chat/Codex/Gemini. Ele NÃO é cliente da empresa 15 (Odontologia Esteves; 0 clientes).
- Gravar sempre registro NOVO e datado; ZIP original (exame 1) nunca alterado. Cliente 44 continua protegido.
- Não repetir pedido de "autorizo": ele já deu e se irritou ao ser perguntado de novo.
**Why:** ele pediu o trabalho no scan real e rejeitou ficha sintética/avatar.
**How to apply:** usar `registrarExame` (categoria scan/photo, grupoImportacao real-1924-...); 5 STL (ids 5-9) e 4 fotos (ids 10-13) já gravados. Claude 3D Build não existe como integração; não rotular Claude comum assim.
- Arcada real 1924: o separador automático junta os 6 dentes anteriores num bloco (largura 42,5 mm) e recusa a inferior; os centrais 11/21 foram marcados à mão na vista labial (cortes x=-8,2/0,3/8,5 mm). Lateralidade vem da orientação do STL (frente=-y), supõe arquivo não espelhado, sem prova por foto. Vista labial renderizada é a melhor forma de conferir.

## Estudo real com 3 IAs (24/12/2026)
- Gemini conta o raciocínio dentro do teto de saída: com 8192 devolveu resposta vazia e cobrou o pior caso; usar teto >= 24000 e cobrar entrada + (saída + raciocínio). Resposta vazia nunca é reenviada.
- A lente só fecha (malha fechada) depois de limpar arestas com 3+ faces e vértices "gargalo" do scanner; conferir sempre reabrindo o STL gravado.
- Estudos ficam em odonto_estudos_reais, por data, na ficha, com arquivos em odonto_exames e PDF no cofre PaxCare; estudo que falhou fica gravado (Regra de Ouro).
- Clínica parceira (Esteves) enxerga via paxcare_vinculos + cliente_clinicas_vinculadas + cofre_liberacao odontologia/exame; sem cliente duplicado.
**Why:** CEO exigiu resultado real gravado com data, sem dublê. **How to apply:** novo estudo = rodar src/scripts/estudo-real-1924.ts rodar (teto de campanha no livro-caixa).

## Estudo real: revisão derivada sem IA (25/12/2026)
- Cor do mapa de visibilidade = espessura SOLICITADA na receita, nunca medição; legenda única em `LEGENDA_MAPA_RECEITA`. Amarelo = empate/abster.
- Mudou a evidência = NOVA revisão derivada (tabela `odonto_estudos_reais_revisoes`, custo de IA travado em 0 por CHECK); a linha do estudo, recibos e IA 3 originais ficam intocados. A IA 3 anterior fica vinculada à evidência antiga e não vale como auditoria da revisão nova.
- Reconstruir lente só vale se o hash do STL reconstruído bater com o gravado; se divergir, recusar.
- Oito posições: STL1/STL4 reaproveitam exames existentes (sem duplicar); GLB só persiste via `registrarResultado3d` com finalidade glb1..glb4 e deve reabrir com `lerGlb`. STL3/GLB3 ficam declarados ausentes (nada inventado). Manifesto lacrado exige 8 posições + perfil EXP autorizado: não montado.
- `espessura-raio-3d.ts` é só candidato em teste unitário; não é medição anatômica nem liga ao fluxo real.
- Produção (consulta somente leitura em 25/12/2026): tabelas de estudos, revisões, resultados 3D e perfil EXP não existem; IA real bloqueada pois `ORIGENS_OFICIAIS.producao` está vazia. Nada migra sem ordem escrita.
- Testes do anexo de terceiros (10/6/11) não contam como PASS meu; os meus estão em odonto-raster-mapa-raio.test.ts e odonto-estudo-real-revisao.test.ts.
- Justificativa da IA 2 é OBJETO estruturado conferido pelo servidor (`justificativa-projeto.ts`); texto antigo = "não verificado", preservado byte a byte; avaliação na leitura, nunca regrava a resposta paga nem bloqueia o estudo. Pedido futuro envia REFERENCIAS para copiar.
- Recibo de uso (`recibo-uso.ts`): parcela desconhecida nunca vale zero. Hoje só é AVALIADO e guardado no recibo das chamadas novas; liquidação no livro-caixa (colunas recibo_estado etc.) NÃO aplicada. Campo de escrita de cache da OpenAI não foi conferido (REST, sem SDK).
- Raio 3D v3.1 (Gemini+ChatGPT, 17 casos) substituiu o v2 como candidato isolado; continua fora do fluxo real.
- Foto importada sem vista (subtipo NULL) fica invisível na galeria: agora aparece em "Não classificadas" e a vista é definida por humano na MESMA linha (PATCH), nunca presumida. Estudo real: 4 fotos (exames 10-13) estavam assim.
- Liquidação por provedor em `liquidacao-chamada.ts`: soma antiga (saída+raciocínio para todos) cobrava 2x na OpenAI. Recibo incompleto não paga nem libera; custo exibido é estimativa. Cota da campanha real: 12 chamadas (6 usadas), teto US$ 25.
- Ordem de 25/12 SUBSTITUI a restrição "só DEV/sem IA paga": IA paga até US$ 25 cumulativos na campanha real; produção só migração aditiva; push só de código e migrações. Produção NÃO se altera por script: schema novo chega pelo publish (botão do Dr. Caio); consulta à produção é só leitura.
- matrix.test.ts do front falha 14x16 peças (anterior a esta frente, arquivo não tocado).
- Raio na casca reaberta (medicao-lente-reaberta v2.1 integrado): validar correspondência de TODA face (incluindo paredes) contra a referência reconstruída antes de medir; o nome passado a construirLente entra no cabeçalho do STL (para comparar bytes use `estudo N dente D`). Resultado é amostral (cobertura + mínimo amostral), nunca "mínimo contínuo". Gravado em `evidencias.medicaoRaioV2` da revisão e em `medidas.medicaoRaioV2` dos estudos novos. Dente 21 tem outliers (mín. 0,02 mm, máx. 3,04 mm) a revisar.
