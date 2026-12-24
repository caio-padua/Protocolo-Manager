# PX-E1-24H-L10 — ADENDO (24/12/2026)

Manager DEV privado. Nada commitado, nada enviado ao GitHub, nada em produção, nenhuma Etapa 2.
Dados 100% sintéticos (ordem OS-L10-ENSAIO-SINTETICO-1, dentes 11 e 21, cliente sintético já existente na empresa 5).

## 1. Entendimento

| Item pedido | O que foi feito |
|---|---|
| Não duplicar tentativas | Conferido antes de gastar: odonto_ia_chamadas 0, rodadas 0, saídas 0, campanha desligada, pago 0, reservado 0. |
| Contrato para modelos reais | Cada papel recebe agora, escrito pelo servidor, o FORMATO EXATO da saída (nomes, tipos, enums, faixas), os FDI permitidos e a lista ordenada das imagens anexadas. Sem hashes e sem valor de exemplo. |
| Achado do dente 21 | Resolvedor único de rodada: vale a rodada em que o dente é principal OU tem proposta explícita da IA 2 (origem receita). Vizinho de linha de base nunca qualifica. Disputa entre rodadas de principais diferentes = ambiguidade = bloqueio. Sem queda para revisão velha. |
| Hash dos arquivos lidos | Nova verificação vinculo_peca_arquivos no manifesto EXP: o SHA-256 do STL4 e do GLB4 efetivamente lidos precisa ser o do vínculo revalidado do dente. |
| etapaEsperada no chamador | proteticoApi.avancarCaso e o botão Avançar da tela agora enviam a etapa que a tela mostrava; o servidor já respondia 409 etapa_mudou. |
| Rodada real | Executada UMA vez (Gemini, Claude pela API de mensagens, OpenAI), mais UM teste cego real. Sem retry. |
| Claude 3D Builds | A documentação Replit não descreve integração com esse nome. Usado Claude pela API de mensagens (AI Integrations) + motor geométrico do Manager. Não se alega uso do Builds. |

## 2. Contrato por papel (o que o modelo recebe)

| Papel | Campos/regras enviados |
|---|---|
| IA 1 visão | segmentos[fdi, tipo dente/gengiva/papila, confianca 0 a 1, origem observado/inferido, vista = id exato de imagem anexada, caixa2d normalizada com x+largura<=1 e y+altura<=1]; naoVisto[fdi]; FDI permitidos 11, 21; ids das vistas na ordem das imagens. |
| IA 2 projeto | Único campo materializável: espessuraIncisalMm, unidade mm, faixa efetiva 0,05 a 3 mm (lida do código do motor, não digitada). confiancaDeclarada inteiro 0 a 100; justificativa 1 a 400 caracteres; medida em mm na justificativa precisa estar na receita; uma proposta por dente; dente sem proposta permanece como está; margemDistalMm, espessuraCervicalMm e espessuraMeioMm declarados NÃO materializáveis (bloqueiam a rodada antes da IA 3). |
| IA 3 auditoria | parecer sem_ressalva/com_ressalva/recomenda_nao_seguir; achados[fdi, severidade info/atencao/bloqueio, descricao até 400, evidencia 1+ textos até 200]; bloqueio exige recomenda_nao_seguir; sem_ressalva só com achados info; abstenção = achado info começando por "Abstenção:"; pode apontar qualquer dente da ordem. Lista ordenada das imagens (originais, reprojeções, mapas). |

Falha de pré-validação corrigida: a IA 3 só podia citar dentes que a IA 2 propôs. Um achado em dente sem proposta reprovaria a rodada DEPOIS do gasto. Agora vale a lista do servidor (dentes da ordem); dente fora da ordem continua recusado (teste PASS).

Correção extra: o SDK da Gemini devolve 429 como "Too Many Requests" sem número; antes virava "incerta" (falha de rede). Agora é reconhecido como 429 (definitivo), a reserva volta e a campanha se desliga sozinha.

## 3. Autorização de cota desconhecida (restrita)

- Migração aditiva scripts/migrations/pax-e1-24h-l10-cota-desconhecida.sql (aplicada 2 vezes no DEV: repetível).
- Colunas na campanha: autorizada_em, autorizada_por, max_chamadas. O banco só aceita preenchê-las para a chave px-e1-24g-ensaio, empresa 5, com 1 a 6 chamadas.
- cota_verificada_em CONTINUA vazia (nunca falseada). Teto, pior custo, reserva atômica, limites da clínica e recibo obrigatório para "real" ficam intactos.
- Autorizado: 3 chamadas para a rodada principal, depois elevado a 6 para um teste cego. Esgotada, a rodada seguinte é bloqueada antes da rede (teste PASS).
- Consulta ao Usage: não feita, por ordem do titular. A plataforma decide a disponibilidade.

## 4. Testes (banco descartável, servidor local; nenhum provedor real)

| Teste | Resultado |
|---|---|
| tsc api-server | PASS, 0 erros |
| tsc padcom | PASS, 0 erros |
| odonto-24f-rodada.test.ts (inclui 12 testes novos L10) | PASS, 53 de 53 |
| Regressão odonto + protético (31 arquivos) | PASS, 667 de 667 (antes 655) |

Casos novos: IA 2 recebe campo/unidade/faixa/FDI e nenhum hash ou valor do gabarito; IA 1 recebe FDI, ids e imagens png com bytes idênticos ao pacote; IA 2 sem imagem; IA 3 com 7 imagens listadas na ordem e achado em dente sem proposta aceito; dente 48 recusado; principal 11 com propostas 11 e 21 resolve 21; vizinho sem proposta = sem rodada; outra empresa e outra ordem = sem rodada; duas rodadas disputando = ambiguidade (bloqueio); manifesto do 21 com vínculo e arquivos conferidos; troca do STL4/GLB4 do 21 = falha em vinculo_peca_arquivos; autorização restrita (outra chave, outra empresa, 7 chamadas, campanha ativa, banco recusa outra campanha); sem autorização não liga; esgotada bloqueia; 429 desliga a campanha e não reenvia.

Logs: logs/l10-regressao-667.log, logs/l10-rodada-real-1.log, logs/l10-teste-cego-defeito21.log.

## 5. Recibos sanitizados (chamadas reais, origem oficial Replit AI Integrations)

Rodada 1 (variante base, dente principal 11, estado consolidada, real, modo real)

| Papel | Modelo pedido = resolvido | Recibo (truncado) | Tokens ent/saída | Latência | Custo US$ |
|---|---|---|---|---|---|
| Visão (Gemini) | gemini-4-neon | 3Ykta-...DiAE | 1895 / 359 | 18,3 s | 0,011070 |
| Projeto (Claude) | claude-sonnet-5-6 | msg_01...yErP | 1904 / 442 | 3,0 s | 0,008228 |
| Auditoria (OpenAI) | gpt-6.1-sol | chatcm...JrMD | 1862 / 483 | 12,0 s | 0,008554 |

Rodada 2, teste cego (só os pixels mudam: defeito no dente 21)

| Papel | Modelo resolvido | Tokens ent/saída | Latência | Custo US$ |
|---|---|---|---|---|
| Visão | gemini-4-neon | 1895 / 278 | 21,2 s | 0,009855 |
| Projeto | claude-sonnet-5-6 | 1902 / 439 | 3,2 s | 0,008194 |
| Auditoria | gpt-6.1-sol | 1862 / 410 | 9,6 s | 0,007824 |

Livro-caixa final: pago US$ 0,053725; reservado 0; teto US$ 10,00; 6 chamadas, nenhuma incerta; campanha DESLIGADA; cota_verificada_em vazia. A reserva do pior custo foi feita antes de cada chamada (reservado voltou a 0). Custo calculado pelo preço público oficial gravado; o saldo real de créditos Replit só se vê na página Usage (não conferida, por ordem).

## 6. Resultado dos modelos

- IA 2 usou o nome exato espessuraIncisalMm, unidade mm, e propôs 0,6 mm para 11 e 21 nas duas rodadas (valor igual ao parâmetro local sintético que a entrada já traz; o gabarito não foi revelado).
- Rodada 1: a IA 3 apontou marca escura no dente 11 (parecer com_ressalva, severidade atenção).
- Teste cego: com o defeito movido para o 21, a IA 3 apontou o dente 21 (com_ressalva). Acerto de localização: PASS (1 de 1).
- Revalidação no DEV depois da rodada: dente 11 ok; dente 21 ok (como proposta explícita da rodada do 11); outra empresa = sem_rodada.
- Limite honesto: um único teste cego com uma variante (defeito21). Ruído e oclusão (abstenção) NÃO foram rodados com modelos reais: as 6 chamadas autorizadas acabaram. Essas duas variantes estão provadas só offline.
- A IA 3 não aprovou nada (parecer com_ressalva); nenhuma liberação de fabricação.

## 7. Impedimentos reais e pontos de atenção

- Cota de créditos: não verificável por programa; as 6 chamadas passaram, então havia crédito na conta no momento.
- 10/25 continua sem definição no repositório (interpretação literal já declarada).
- Para ruído e oclusão com modelos reais, é preciso nova autorização de chamadas (máximo 6 por campanha pela trava do banco).
- A ordem sintética ficou gravada no DEV (caso 14 do laboratório 143, simulado=true, exames 3 e 4 do cliente sintético 5298). Nada foi apagado.

## 8. Arquivos

Alterados: odonto-ia/{rodada-e1,contratos,campanha-e1,transportes,reconstrucao-peca-e1}.ts, odonto/{manifesto,manifesto-exp,manifesto-tipos}.ts, padcom proteticoApi.ts e CasoEDentalWorks3D.tsx, testes odonto-24f-rodada.
Novos: scripts/migrations/pax-e1-24h-l10-cota-desconhecida.sql, src/scripts/ensaio-l10-real.ts (modos preparar, estado, rodar, cego).

---

# CORREÇÃO ADICIONAL (24/12/2026): perda do status HTTP 429 no SDK da Gemini — exclusivamente offline

Nenhuma chamada paga nova. A ordem L10 (caso 14, rodadas 1 e 2) não foi repetida nem reiniciada. Nada commitado, nada enviado.

## A. Causa conferida (versão instalada @google/genai 1.52.0)

| Fato lido no código do SDK instalado | Consequência |
|---|---|
| `apiCall`: se NÃO há `retryOptions`, faz `fetch` direto (um envio). Se há `retryOptions` (mesmo `attempts: 1`), entra num laço de retry | A opção anterior `{ attempts: 1 }` trocava o caminho simples pelo laço |
| No laço, 429/500/502/503/504 viram `new Error("Retryable HTTP Error: <texto>")` e os demais erros viram `AbortError("Non-retryable exception ...")`, SEM número de status | 429 chegava sem status; 400 também. O número só existe em `ApiError` (lançado por `throwErrorIfNotOK`, que só roda no caminho simples) |
| Reproduzido aqui contra servidor local de falhas | com a opção: 429 e 400 sem status; sem a opção: `ApiError.status` = 429 e 400; em ambos, 1 envio só |

Observação honesta: a correção anterior (reconhecer "Too Many Requests" no texto) era um remendo que cobria só o 429 e adivinhava status por texto. Foi REMOVIDA.

## B. Solução implementada (transportes.ts)

| Mudança | Efeito |
|---|---|
| Removido `retryOptions` do cliente Gemini | Um único `fetch` nativo, sem retry escondido; o SDK devolve `ApiError` com `status` |
| Status lido só de `e.status` (nunca de texto de mensagem) | Sem número = INCERTO |
| `classificar`: 4xx é definitivo, exceto 408 e 409; 429 definitivo; todo 5xx incerto | Rejeição explícita libera a reserva; 503/500/502/504 mantêm a reserva |
| Bloqueio de produção intacto | `ORIGENS_OFICIAIS.producao` continua vazia; sem permissão local, destino não oficial é recusado antes da rede |

Antes e depois da correção, o 429 já desligava a campanha e devolvia a reserva no ensaio real (nenhum 429 ocorreu nas 6 chamadas reais: todas concluíram).

## C. Prova com servidor local de falhas (`src/tests/odonto-transporte-falhas.test.ts`)

48 testes, 3 transportes (Gemini com o SDK real, Claude com o SDK da Anthropic, OpenAI por HTTP), sem provedor real, sem banco, sem custo.

| Caso | Esperado | Resultado |
|---|---|---|
| Versão do SDK = 1.52.0 | trava a prova à versão testada | PASS |
| Evidência do defeito antigo: com `retryOptions {attempts:1}` o 429 e o 400 perdem o status; sem a opção chegam com status; sempre 1 envio | | PASS |
| Sucesso | 1 envio, recibo (id, modelo resolvido, tokens) | PASS x3 |
| 400, 401, 403, 404, 422, 429 | status preservado, definitivo, 1 envio | PASS x18 |
| 408, 409, 500, 502, 503, 504 | status preservado, INCERTO, 1 envio | PASS x18 |
| Conexão derrubada após o envio | incerto, sem status, 1 envio | PASS x3 |
| Sem resposta até o prazo (abort) | incerto, 1 envio | PASS x3 |
| Produção / destino não oficial / sem permissão local | bloqueado antes da rede, 0 envios | PASS |

Contagem de envios feita no próprio servidor local (cada requisição recebida é registrada).

## D. Resultados desta correção

| Verificação | Resultado |
|---|---|
| tsc api-server / padcom | PASS, 0 erros nos dois |
| odonto-24f-rodada (inclui "429 desliga a campanha", agora passando pelo SDK real da Gemini) + transporte-falhas | PASS, 101 de 101 |
| Regressão odonto + protético, 32 arquivos | PASS, 715 de 715 |

Logs: logs/l10-transporte-falhas-48.log, logs/l10-regressao-715-pos-correcao-gemini.log.

## E. O que já foi executado (sem repetir) e estado do complemento de créditos 24H-L10

| Item | Estado efetivo |
|---|---|
| Rodada real principal (dente 11) | Executada 1 vez; consolidada; 3 chamadas; US$ 0,028 |
| Teste cego real (defeito no dente 21) | Executado 1 vez; consolidada; 3 chamadas; US$ 0,026; a IA 3 apontou o 21 |
| Total | pago US$ 0,053725; reservado 0; teto US$ 10,00; 6 chamadas, nenhuma incerta; campanha DESLIGADA |
| Autorização de cota desconhecida | gravada (máx. 6 chamadas), usada integralmente; esgotada = novas rodadas bloqueadas antes da rede |
| cota_verificada_em | vazia (nunca falseada); Usage não consultado |
| Bloqueios | Nenhum bloqueio da plataforma ocorreu (sem 402/403/429). Ruído e oclusão com modelos reais: NÃO rodados (autorização de 6 chamadas esgotada); exigem nova autorização escrita |
| Etapa 2 | Não iniciada |
