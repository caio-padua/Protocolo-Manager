# PAX DentalWorks: regressão, isolamento e validação autenticada (20/12/2026)

Ambiente: somente desenvolvimento. Nada foi aplicado em produção. Dados: sintéticos de homologação.
Registros brutos (logs e capturas): `generated-artifacts/regressao-dentalworks/` (fora do Git).

## 1. Três falhas de regressão: causa, prova de que eram anteriores ao DentalWorks, correção

Versão anterior usada na comparação: commit `3f743f17` (imediatamente antes do DentalWorks), extraído com `git archive` e servido em outra porta. O mesmo teste foi executado contra essa versão.

| Falha | Causa | Prova contra a versão anterior | Correção | Resultado depois |
|---|---|---|---|---|
| Segundo andar, computador | O teste esperava a tela "INDISPONÍVEL NESTA ETAPA" no Estúdio de Lentes. Desde 18/12/2026 essa aba abre o atlas de referência | Mesmas 2 falhas na versão anterior. `OdontoModal.tsx` idêntico entre as duas versões | Teste atualizado para o comportamento atual | 7 PASS, 1 ignorado de propósito (ver seção 3.1) |
| Segundo andar, celular | Mesma causa | Mesma prova | Mesma correção | Incluído nos 7 PASS acima |
| Cara e Coroa, "Origem não permitida" | O servidor recusa (403) navegador cuja origem é `localhost`. Regra de segurança, igual nas duas versões | O teste antigo falha igual na versão anterior | O teste passa a apresentar a origem da prévia oficial. O servidor não foi alterado | Computador e celular: PASS |

Regra seguida: a correção ajusta o teste, nunca a segurança do servidor.

## 2. Falha real encontrada e corrigida: dono da plataforma gravando na clínica escolhida

| Item | Situação |
|---|---|
| Sintoma | O dono da plataforma que escolhia o laboratório (cabeçalho `x-empresa-id`) conseguia GRAVAR nele. Com `?empresaId=` a gravação já era recusada |
| Causa | O contexto da sessão já troca a empresa para a escolhida. A guarda "só grava na própria empresa" comparava a empresa pedida com a da sessão, que passavam a ser iguais |
| Por que os testes antigos não viram | Simulavam o contexto da sessão. Agora há teste com o contexto real |
| Correção | O contexto da sessão passa a informar `empresaSelecionadaPeloDono`. As 8 rotas de gravação do laboratório respondem 403 quando o dono escolheu a clínica |
| Prova no teste | `protetico-composicao-real.test.ts`: 7 de 7. Sem a correção, o mesmo teste falha ("registrar caso: esperado 403, recebido 201") |
| Prova no servidor real de desenvolvimento | Dono lê o laboratório 143 por `?empresaId=` e por `x-empresa-id` (200). Gravar atalho e registrar caso pelos dois caminhos: 403. Sem sessão: 401. Contagem no banco do laboratório 143 antes e depois: 7 casos e 7 atalhos |
| Efeito em outras rotas | Só o laboratório usa este sinal. Outras rotas não foram alteradas |

## 3. Bateria MATRIX (duas interpretações verificadas)

| Teste | Resultado |
|---|---|
| `odonto-matrix-etapa1.spec.ts` (navegador) | 3 de 3 PASS |
| `odonto-matrix-arcada-local.spec.ts`, teste 1 (MATRIX no STL local do dono) | PASS em 54,4 s |
| Mesmo arquivo, testes 2 a 6 | NÃO CONCLUÍDOS. A rodada ficou 14 minutos sem saída e foi interrompida por ordem do Dr. Caio. Resultado parcial em `matrix-arcada-local-PARCIAL.txt`. Pendente |
| `matrix/matrix.test.ts`, "superior" e "inferior" (confrontar numeração) | 2 FALHAS, ESPERADAS E DOCUMENTADAS. A arcada sintética tem 16 dentes por arcada; o reconhecimento devolve 14 (faltam 18, 28, 38 e 48) |

Sobre as 2 falhas do `matrix.test.ts`:

| Item | Situação |
|---|---|
| Origem | Teste deixado vermelho de propósito em 19/12/2026 ("até explicar a divergência. Não ajustar o esperado ao motor"). Registrado em `MATRIX-ETAPA1-PAXTER-LOOP.md`, seção "Achado que impede aceite da numeração" |
| Anterior ao DentalWorks | Sim. Arquivos do teste, da arcada sintética, do compilador e do motor são idênticos entre `3f743f17` e o estado atual (diferença vazia) |
| Por que NÃO foi corrigido | A causa provável está no motor espelhado do DRESTEVES (intocável). O próprio documento manda relatar o bloqueio e parar. Ajustar o esperado para 14 esconderia o achado |
| Causa | Não provada. Hipóteses anotadas no documento: numeração inicial até o sétimo dente, posicionador de raízes com 14 posições |
| Estado | BLOQUEADO para aceite da numeração dos sisos. Não afeta os 3 botões nem o DentalWorks |

### 3.1 Teste ignorado

| Teste | Motivo |
|---|---|
| Segundo andar, "CEO: prévia de Odontologia" no celular | Ignorado de propósito no código: o seletor "Visões da Plataforma" fica no menu lateral do computador. A prévia do CEO no celular foi exercitada na validação autenticada (seção 4), pelo mesmo seletor |

## 4. Validação autenticada (sessão real de teste, cliente sintético)

| Item | Natureza |
|---|---|
| Sessão | Token criado só para o teste, do dono da plataforma, validade de 1 hora. NÃO é login normal de usuário do laboratório nem da clínica |
| Prévia | Clínica escolhida no seletor "Visões da Plataforma" (prévia do CEO, somente leitura) |
| Servidor e banco | Reais, de desenvolvimento |
| Cliente do cartão | Sintético (id 42, "Cliente Sintético Homologação"), respondido pelo próprio teste. Nenhum paciente real da empresa 5 é lido |
| Casos do laboratório | 7 de 7 com `simulado = true` |
| Gravações | Qualquer chamada diferente de leitura é abortada pelo teste, e o teste confere que nenhuma saiu |
| Teste | `e2e/dentalworks-sessao-autenticada.spec.ts` |

Resultado (4 de 4 PASS: computador e celular, clínica e laboratório):

| Conferência | Clínica Odontológica Aurora | Instituto Anderson (laboratório) |
|---|---|---|
| Régua (3 botões) | AVALIAÇÃO ODONTOLÓGICA, ODONTOGRAMA 3D, HOF — ANTES E DEPOIS | PAX DENTALWORKS, ODONTOGRAMA 3D, CHEGADA DO CASO |
| Grade do cartão | Os 6 botões clínicos originais e PULSO DIÁRIO + DIRETRIZ | Resumo, Mensagens, Imagens mantidos; 6 atalhos (Produção 3D, Ordens de serviço, Forno, Fresadora, Estoque e compras, Clínicas) e VISÃO GERAL no lugar do par Pulso Diário e Diretriz |
| DentalWorks na clínica / botões originais no laboratório | Nenhum atalho DentalWorks | Nenhum dos 6 botões originais |
| Nove seções | Não se aplica | Todas abrem e ficam marcadas como página atual |
| Assinatura | Não se aplica | Base, Máquinas, Estoque, Financeiro e Odontograma 3D "Liberado"; Visualizador 3D, Rede e Inteligência "Não contratado" |
| Atalhos | Não se aplica | 7 posições no editor; atalho Fresadora abre a seção Fresadora |
| Chamadas ao servidor | Nenhuma de DentalWorks | `GET /api/protetico/panorama?empresaId=143` e histórico do caso, ambos 200 |
| Escritas | Nenhuma | Nenhuma (qualquer escrita seria abortada e o teste confere) |

Observação: a régua da clínica mostra "HOF — ANTES E DEPOIS" no terceiro lugar porque a Aurora tem a especialidade Harmonização Orofacial no banco. É regra anterior ao DentalWorks (sem HOF, o botão é PLANO DE TRATAMENTO, coberto em `pax-protetico.spec.ts`). A primeira execução do teste falhou por eu ter esperado "Plano de tratamento"; o erro era do teste, não da tela.

Reversão do atalho (desativar devolve o botão original): provada pelo teste de composição real do servidor (gravação por administrador do laboratório e desativação sem apagar) e pela tela com dados simulados (`pax-protetico.spec.ts`). NÃO foi exercitada na tela real, porque o dono só lê o laboratório e não existe usuário do próprio laboratório em desenvolvimento.

Um login de usuário do próprio laboratório 143 não existe em desenvolvimento (a empresa não tem profissionais vinculados). Esse caminho está provado só no servidor (teste de composição real), não na tela.

## 5. Comparação objetiva

| Item | Antes (trabalho anterior e protótipo de referência) | Agora |
|---|---|---|
| 3 botões PAX Odonto da clínica | Avaliação odontológica, Odontograma 3D, Plano de tratamento (HOF — Antes e Depois com a especialidade HOF) | Preservado |
| Odontograma 3D e dados existentes | Existentes | Preservado |
| 7 atalhos reversíveis do laboratório | Criados na ampliação | Preservado |
| 9 seções do DentalWorks | Criadas na etapa 2 | Preservado |
| Gravação do dono em clínica alheia | Aberta por `x-empresa-id` | Corrigido (403) |
| Testes obsoletos | 3 falhas | Testes ajustados, servidor intacto |
| Protótipo de referência (ChatGPT) | Cockpit de 3 zonas com números fictícios | Estrutura aplicada com relevo 3D do Paxter e dados do banco, nunca os números do protótipo |

## 6. O que NÃO foi provado

| Item | Situação |
|---|---|
| Visualizador STL, linha de término, medição de espessura | Não existem. A espessura é a informada no cadastro |
| Cobrança, nota fiscal, custo por ordem | Não existem |
| Máquinas (fresadora, impressora, forno) | Sem integração. O status é manual |
| Login de usuário do próprio laboratório na tela | Não testado visualmente |
| MATRIX testes 2 a 6 da arcada local | Pendente |
| Numeração dos sisos (18, 28, 38, 48) no MATRIX | Bloqueado, fora do escopo do DentalWorks (seção 3) |
| Servidor da versão anterior | Só a tela foi comparada; o servidor anterior não foi executado |
