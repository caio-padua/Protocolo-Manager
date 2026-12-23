# PAX-MASTER-05 — Especificação mestre multifrentes (Odonto: Linha Única, consentimento, pipeline, DentalWorks, métricas)

Versão 1 · 23/12/2026 · Ramo `homologacao/paxmed-modelo-2b` · Ambiente: desenvolvimento privado isolado, dados 100% sintéticos.
Estado de engenharia: EM CONSTRUÇÃO (acompanhamento por entrega em `specs/pax-master-05-status.md`).

Esta especificação NÃO repete a doutrina. A doutrina e o programa estão em `specs/cara-coroa-mastermind.md` (linha de produção, categorias, gengiva/papila, vitrine, IAs, matriz de falhas). Ela é o ÍNDICE EXECUTÁVEL: dependências, estados, falhas previstas por frente, contratos e o que é construído nesta ordem. Documentos vizinhos preservados: `specs/matrix-estudio.md`, `specs/odonto-estudio-projeto.md`, `specs/odonto-fotos-clinicas.md`, `specs/pax-protetico.md`, `docs/odonto/dentalworks-limitacoes.md`.

## 0. Autorização e limites (ordem do Dr. Caio, 23/12/2026)

| Item | Regra |
|---|---|
| Escritor do Manager | Um só (este agente). Codex trabalha FORA do Manager (modelos locais, motor, testes) e recebe o contrato portátil da seção 9. |
| Proibido | Publicar; merge ou push manual; tocar produção; apagar histórico; migrar base real; dado clínico real; cobrar; enviar comunicação externa; serviço pago ou automação em segundo plano; credencial nova; inferência externa com dado real. |
| Homologação | Só sintética, com ações reais locais, preservando código anterior. Nenhuma liberação clínica ou industrial automática. |
| Método | PAXTER Loop, Arts. 75 a 83 do Código Paxter: entregas incrementais e reversíveis, revisão independente sequencial, correção de causas, evidência por entrega. |
| Dados | Todo caso desta onda é rotulado `sintetico`. Número real nunca é inventado; sem medição, o campo diz "não medido". |

## 1. Objetivo

Entregar, em fatias verificáveis, a experiência de Linha Única 3D por dente no estúdio MATRIX/DentalWorks (frente A) e a base de segurança, contratos, laboratório e métrica que a sustenta (frentes B a E), sem declarar pronto o que não foi executado.

## 2. Mapa de dependências

```
A  Linha Única (motor puro + painel + versões) ----+
        |                                          |
        v                                          v
D  DentalWorks (trava de aceite, ajuste geral,   E  Métricas (cronômetro, livro,
   livro de resultados, refação sem cobrança)       agregados com grupo mínimo)
        ^                                          ^
        |                                          |
B  Consentimento odontológico (finalidade, ----> C  Pipeline 3 IAs e vitrine
   revogação, exclusão de treino, derivados)        (contratos versionados)
```

| Frente | Depende de | Produz para |
|---|---|---|
| A | motor `@workspace/linha-unica` (novo, puro); Atlas/MATRIX existentes (apenas leitura) | D (peça com linha aceita), E (tempo por etapa) |
| B | tabelas aditivas; sessão de empresa do Manager | C (treino só com autorização), E (derivados rastreados) |
| C | A (linha), B (autorização), provedor de IA (ausente = "não executado") | D (projeto validado), vitrine |
| D | A, C; `lib/odonto-4d/servico.ts`; `lib/protetico/servico.ts` | E (livro de resultados) |
| E | A, D, B | decisão comercial do Dr. Caio |

## 3. Estados de engenharia (Art. 77) e política desta onda

PLANEJADO, EM ESPECIFICAÇÃO, EM CONSTRUÇÃO, EM REVISÃO, EM TESTE, BLOQUEADO, HOMOLOGADO. Esta onda só usa HOMOLOGADO se houver revisão independente concluída E evidência da revisão atual; caso contrário o teto é EM TESTE (testes passando, revisão pendente). O estado de cada entrega mora no arquivo de status.

## 4. O que já existe e é REUSADO (nada é reescrito)

| Peça | Onde | Uso nesta onda |
|---|---|---|
| Estúdio MATRIX (abas Lente, Entrega, Dente ausente, Implante) | `artifacts/padcom/src/pages/cockpit-cliente/odonto/matrix/` | Nova aba "Linha" no mesmo painel; gravação por cliente já existente permanece. |
| Atlas e geometria de lente | `.../odonto/atlas/` | Leitura; a superfície real entra pelo adaptador de superfície (seção 5.1). |
| Motor DRESTEVES copiado | `artifacts/padcom/src/motor-dresteves/` | INTOCÁVEL. Só consumido. |
| Estudos gravados | `lib/odonto/estudo-matrix.ts`, tabela `odonto_estudos_matrix` | Padrão de versão que só cresce, idempotência por conteúdo, corrida por índice único. |
| Caso demonstrativo Cara e Coroa | `lib/odonto-4d/servico.ts`, rotas `/odonto4d/demo/*` | Base da generalização de `decidirAjuste` e do livro de resultados. |
| DentalWorks | `lib/protetico/servico.ts` | Trava de aceite em `avancarEtapa`. |
| Isolamento de teste | `tests/helpers/isolated-postgres.ts` | Banco descartável para todos os testes de servidor. |

## 5. Frente A — Linha Única

### 5.1 Modelo (mm, quadro da arcada: u ao longo da arcada, v vertical com incisal positivo, z profundidade vestibular)

1. `Superficie` é uma interface (`z(u, v)` e domínio). A fixture sintética `superficieSintetica` serve aos testes; o adaptador para a malha real é a próxima integração (item aberto declarado, seção 10).
2. Cada dente tem DUAS camadas na mesma linha: `observado` (travado, vem do scan; cada ponto com `confianca`) e `termino` (proposto, arrastável). Um ponto observado com confiança abaixo do limiar é INFERIDO e aparece em âmbar; o término sobre trecho inferido também.
3. Papila pertence ao PAR de dentes e nasce por VIZINHANÇA de superfície: duas extremidades de dentes consecutivos a no máximo `toleranciaVizinhoMm` compartilham UMA papila; acima disso (diastema) não há papila compartilhada. Nenhuma regra por número FDI.
4. Hipótese nunca vira escaneamento: nenhuma função altera `origem`/`confianca` do observado; os trechos inferidos são medidos à parte (`trechoInferidoMm`).
5. Parâmetros (limiar de confiança, curvatura máxima, janela de preservação, tolerância de vizinho, limite de embrasura, folga de contato etc.) viajam NA VERSÃO gravada (banco) e têm valor inicial de estudo no código, declarado como tal. Tela administrativa global dos parâmetros: fora desta onda (seção 10).

### 5.2 Requisitos

| N | Requisito | Prova |
|---|---|---|
| A1 | Arrastar um ponto do término move-o SOMENTE na normal da curva (produto escalar do deslocamento com a tangente = 0) e o ponto permanece SOBRE a superfície (z recomputado). | teste determinístico |
| A2 | Arrastar a papila do par move as duas extremidades, recalcula o contato 11/21 e arrasta os vizinhos da janela com atenuação; fora da janela o dente vizinho fica idêntico (impressão igual). | teste determinístico |
| A3 | Arrastar interior de um dente não altera o vizinho (impressão igual) nem a papila. | teste determinístico |
| A4 | Concavidade do término ajustável por dente; esconder gengiva e corte são estados de visualização do painel (não mudam o modelo). | teste do painel |
| A5 | Desfazer, refazer, restaurar original (inteiro e por dente); restaurar é desfazível. | teste determinístico |
| A6 | Candidatas (supragengival, equigengival, subgengival, com concavidade) são medidas pelo motor: comprimento, curvatura máxima, invasão de vizinho, auto-interseção, profundidade subgengival, trecho inferido. | teste determinístico |
| A7 | Falha provocada (invadir vizinho, curvatura excessiva, auto-interseção) é detectada e corrigida preservando as áreas boas; relatório lista cada correção. | teste determinístico |
| A8 | O que não pode ser medido sem volume (espessura, eixo de inserção, folga de cimentação) sai como `naoMedido`, nunca como aprovado. | teste determinístico |
| A9 | Gravar versão por caso e clínica: só acrescenta, conteúdo idêntico devolve a existente, o servidor RECALCULA a validação e ignora métrica enviada pelo cliente, outra clínica = 404. | teste de integração com Postgres descartável |
| A10 | Painel funciona com mouse e toque (eventos de ponteiro, `touch-action: none`), alças em lugar fixo, texto exato dos botões (seção 8). | teste da tela + captura |

### 5.3 Falhas previstas (Art. 75)

| ID | Falha | Gravidade | Barreira | Recuperação | Teste |
|---|---|---|---|---|---|
| F-A1 | Arrasto sai da superfície ou da normal. | alta | z sempre recomputado da superfície; projeção na normal | restaurar dente | A1 |
| F-A2 | Mexer no 11 estraga áreas boas do 21. | alta | janela de preservação + impressão por ponto | desfazer | A2 |
| F-A3 | Papila duplicada ou por número FDI errado. | alta | pareamento por vizinhança, id único | invariante falha alto | A2 |
| F-A4 | Término atravessa o vizinho ou se cruza. | alta | validação + correção localizada | corrigir/recusar | A7 |
| F-A5 | Hipótese gravada como observação. | crítica | camadas separadas, observado imutável, medida própria do inferido | n/a | A8 |
| F-A6 | Duas gravações simultâneas perdem versão. | média | índice único + nova tentativa | repetir | A9 |
| F-A7 | Cliente forja métrica aprovada. | crítica | servidor recalcula | recusa 422 em invariante quebrada | A9 |
| F-A8 | Toque rola a página em vez de arrastar. | média | `touch-action: none` na alça | n/a | A10 |
| F-A9 | Clínica A lê caso da clínica B. | crítica | `empresa_id` em toda consulta | 404 | A9 |

## 6. Frente B — Consentimento e captura

| N | Requisito |
|---|---|
| B1 | Anamnese odontológica é registro SEPARADO da médica (tabela própria, mesma identidade de cliente). |
| B2 | Autorização opcional, específica por FINALIDADE e CATEGORIA, sem pré-marcação, com assistência preservada na recusa; cada aceite grava texto, versão do texto, escopo, data e profissional; revogação gravada sem apagar o aceite. |
| B3 | Exclusão de novos treinos após revogação e rastreio de derivados (o que foi gerado a partir de cada aceite). |
| B4 | PAXCARE guiado (face, perfis, intraorais, oclusais) em Imagens > Odontologia privadas por clínica, com autorização a cada etapa. |
| B5 | STL sem cor, arquivos coloridos separados, contrato futuro OralScan independente, adaptadores locais para integrações externas. |

Falhas: pré-marcação silenciosa; revogação que não alcança derivados; foto em pasta de outra clínica; aceite sem texto/versão. Todas com teste de servidor.

## 7. Frentes C, D e E (resumo executável)

| Frente | Entrega desta onda | Fica registrado como "não executado" |
|---|---|---|
| C | Contratos versionados de entrada e saída das 3 IAs (visão, projeto, auditoria) com validador; provedor ausente = "não executado"; contrato portátil para o Codex. | Chamada a provedor real; vitrine em três estados; 10 lentes; 4 STL e 4 GLB completos; rosto; coroa sobre preparo. |
| D | Trava mecânica de aceite em `avancarEtapa` (hoje não confere peça); `decidirAjuste` generalizado além da distal; livro de resultados (acerto, falha, desconhecido) com separação erro de desenho x desvio de forno; refação sem duplicar pedido nem cobrança; relato por texto com confirmação de ambiguidade (já existe `interpretar`). | Relato por voz com transcrição; gêmeo de máquina; scan de retorno; prova física de bancada. |
| E | Cronômetro por etapa x fluxo habitual em casos de elegibilidade fixada antes; agregados PAX Invest com tamanho mínimo de grupo; meta de 7 dias marcada "a testar". | Números reais (nenhum inventado); recompra, margem e custos reais. |

## 8. Texto exato dos botões da aba "Linha" (padrão Paxter, lugar fixo)

Linha 1 (sempre os mesmos, nunca mudam de lugar): `Desfazer`, `Refazer`, `Restaurar original`. Linha 2: `Esconder gengiva`, `Corte`, `Concavidade` (controle deslizante). Linha 3: `Candidatas`, `Provocar falha de teste`, `Gravar versão`. Lista de versões abaixo, com `Carregar versão`. Cada alça do término é arrastável por mouse ou dedo. Estados: verde-azulado do sistema para observado, âmbar para inferido.

## 9. Contrato portátil para o Codex

Arquivo `lib/linha-unica/src/` é TypeScript puro, sem dependência de rede, banco ou navegador: o Codex pode rodar os testes sozinho (`pnpm --filter @workspace/linha-unica test`). A interface pública está em `lib/linha-unica/src/index.ts`. Superfície real, adaptadores de malha e modelos locais entram pela interface `Superficie`; o Codex NÃO escreve no Manager. O que o Codex entrega volta como arquivos que este agente integra.

## 10. Itens abertos declarados (próximo ponto exato fica no status)

Adaptador da malha real (STL) para `Superficie`; tela administrativa global dos parâmetros; migração em produção (exige ordem escrita); provedores de IA reais; prova física em laboratório parceiro; enquadramento regulatório e LGPD do treino global (PRECISO VERIFICAR com jurista).

## 11. Definição de PRONTO por entrega

1. Requisitos da entrega cumpridos e listados com o teste que prova cada um.
2. Testes determinísticos e semânticos com PASS/FAIL real, ambiente e comando registrados.
3. Revisão independente concluída (ou BLOQUEADO declarado).
4. Nenhuma linha vermelha violada (seção 12).
5. Rollback descrito e possível sem apagar dado.

## 12. Linhas vermelhas

Não editar `motor-dresteves`; não apagar Atlas 4D, protótipo sintético nem Cara/Coroa; migração só aditiva e só em desenvolvimento; sem commit sem ordem escrita; fixture sintética nunca aparece em vitrine real; sem cobrança, envio externo ou IA externa.
