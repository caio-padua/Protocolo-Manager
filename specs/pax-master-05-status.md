# PAX-MASTER-05 — Status de construção (frentes A a E)

Atualizado em 23/12/2026 · Ramo `homologacao/paxmed-modelo-2b` · HEAD `19f5e1e3` (nada foi commitado nesta onda) · Ambiente: desenvolvimento privado, dados 100% sintéticos.
Especificação mestre: `specs/pax-master-05-mestre.md`. Doutrina: `specs/cara-coroa-mastermind.md`.

## 0. Conclusão

**Todas as cinco frentes têm construção entregue e testada em desenvolvimento. O estado máximo desta onda é EM TESTE.** A revisão independente foi feita uma vez, reprovou a primeira versão e as correções já foram aplicadas e testadas (seção 9); ela NÃO foi repetida. Nada é "PRONTO": faltam prova física de bancada, jurista, decisões do Dr. Caio (seção 5) e as telas listadas na seção 7. Nada foi publicado, commitado, migrado em produção nem enviado a provedor externo.

| Regra da onda | Cumprida? | Como se vê |
|---|---|---|
| Só dado sintético | Sim | `sintetico` com CHECK no banco em `odonto_linha_unica_casos` e `odonto_metricas_coortes`; no código (não no banco) em `odonto_linha_unica_versoes`, nos contratos de IA (recusam `sintetico: false`) e nas rotas; testes usam bancos descartáveis |
| Sem produção, sem commit, sem push | Sim | `git status` só mostra arquivos novos e editados; HEAD inalterado |
| Sem IA externa, sem cobrança, sem envio | Sim | nenhum provedor configurado: `POST /odonto/ia/:papel/executar` responde `nao_executado`; nenhuma rota nova cobra ou envia |
| Motor DRESTEVES intocável | Sim | nenhum arquivo em `artifacts/padcom/src/motor-dresteves` editado |
| Regra de Ouro (nunca apagar) | Sim | tabelas de registro novas "só se acrescentam" (gatilho no banco, provado por teste de UPDATE e DELETE direto); tabelas de catálogo e parâmetros (perguntas, textos, parâmetros de métricas) são editáveis por desenho; reversões só renomeiam |

---

## 1. Matriz de entregas

| Frente | Entrega | Estado | Caminhos principais | Prova (seção 2) |
|---|---|---|---|---|
| A | Motor puro da Linha Única 3D (término, papila, gengiva, candidatas, falha provocada, desfazer/refazer) | EM TESTE | `lib/linha-unica/src/*` | T1 |
| A | Gravação de casos e versões (servidor recalcula a validação; só acrescenta) | EM TESTE | `lib/odonto/linha-unica.ts`, `routes/odonto.ts`, `scripts/migrations/odonto-linha-unica.sql` | T2 |
| A | Painel na aba "Linha" (ponteiro real, mouse e toque) | EM TESTE | `padcom/.../odonto/linha/*` | T3, T4 |
| B | Anamnese odontológica separada da médica (11 perguntas versionadas, nada pré-respondido) | EM TESTE | `lib/odonto/consentimento.ts` (anamnese) | T5 |
| B | Autorização por finalidade x categoria (18 combinações), sem pré-marcação, texto versionado, recusa sem prejuízo | EM TESTE | idem; textos v1 PROVISÓRIOS | T5 |
| B | Revogação que só acrescenta + derivados rastreados + pendência de exclusão | EM TESTE | idem | T5 |
| B | PAXCARE guiado: 12 vistas, autorização por categoria a cada etapa | EM TESTE | idem + `routes/odonto.ts` | T5 |
| B | STL sem cor (recusa 422); cor em PLY/OBJ separado; contrato OralScan | EM TESTE | `lib/odonto/stl-sem-cor.ts`, `oralscan-contrato.ts` | T5 |
| C | Contratos versionados das 3 IAs (visão, projeto, auditoria) + validador + porta única de execução | EM TESTE | `lib/odonto-ia/contratos.ts`, rotas `/odonto/ia/*` | T6 |
| C | Provedor real, vitrine em 3 estados, 10 lentes, 4 STL e 4 GLB, rosto, coroa sobre preparo | NÃO EXECUTADO (fora do escopo desta onda) | — | — |
| D | Trava mecânica de aceite do protético em `avancarEtapa` | EM TESTE | `lib/protetico/aceite.ts`, `servico.ts`, `AceitePeca.tsx` | T7, T8 |
| D | Ajuste do laboratório generalizado (incisal, cervical, vestibular, distal) | EM TESTE | `lib/odonto-4d/ajuste.ts`, `servico.ts` | T9 |
| D | Livro de resultados (acerto, falha, desconhecido) e refação sem duplicar pedido nem cobrança | EM TESTE | `lib/odonto-4d/resultados.ts`, `routes/odonto4d.ts` | T9 |
| D | Tela do livro de resultados e da refação; tela geral de região+medida | NÃO EXECUTADO (pendência) | — | — |
| E | Cronômetro por etapa x fluxo (PaxMed e habitual), elegibilidade fixada antes, banco recusa ordem errada | EM TESTE | `lib/odonto/metricas.ts`, `scripts/migrations/pax-master-05-odonto-metricas.sql` | T10 |
| E | Agregado PAX Invest com grupo mínimo de casos E de clínicas (parâmetros no banco), só dono da plataforma | EM TESTE | idem + rota `/odonto/metricas/agregado` | T10 |
| E | Meta de 7 dias marcada "a testar" (nunca declarada cumprida) | EM TESTE | idem | T10 |
| E | Tela do cronômetro e tela do PAX Invest | NÃO EXECUTADO (pendência) | — | — |

---

## 2. Evidências (execução real, 23/12/2026, ambiente de desenvolvimento)

Resultado do conjunto completo do servidor, rodado DEPOIS das correções da revisão independente: **13 arquivos, 227 testes, 227 PASS, 0 FAIL.** (Antes das correções eram 214.)

| Id | O que prova | Comando | Resultado |
|---|---|---|---|
| T1 | Motor puro da Linha Única (determinístico) | `cd lib/linha-unica && pnpm test` | 31 de 31 PASS |
| T2 | Casos e versões da Linha Única no servidor (banco descartável) | `cd artifacts/api-server && pnpm exec vitest run src/tests/odonto-linha-unica.test.ts` | 10 de 10 PASS (inclui: o banco recusa alterar, apagar e caso não sintético) |
| T3 | Painel e lógica da Linha (renderização e regras) | `cd artifacts/padcom && pnpm exec vitest run src/pages/cockpit-cliente/odonto/linha` | 12 de 12 PASS |
| T4 | Ponteiro real no navegador, computador e celular | `CHROMIUM_PATH=<chromium do Nix> PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/odonto-linha-unica.spec.ts --timeout=170000` | 2 de 2 PASS (executado antes desta sessão de testes finais; não repetido hoje) |
| T5 | Consentimento, anamnese, revogação, derivados, captura guiada, STL sem cor, contrato OralScan, corrida entre derivado e revogação, mais de 500 pendências | `... vitest run src/tests/odonto-consentimento.test.ts` | 28 de 28 PASS |
| T6 | Contratos das 3 IAs: determinístico (esquema, limites, chaves proibidas, sem provedor) e semântico (texto livre que tenta virar medida ou liberação) | `... vitest run src/tests/odonto-ia-contratos.test.ts` | 24 de 24 PASS (inclui esquema fechado: campo fora do contrato, em português ou inglês, é recusado em qualquer nível) |
| T7 | Trava de aceite no servidor (aceite humano exige validação mecânica sem falha) | `... vitest run src/tests/protetico-aceite-peca.test.ts src/tests/protetico.test.ts src/tests/protetico-composicao-real.test.ts` | 61 de 61 PASS (inclui: aceite só se acrescenta no banco; repetir a migração não reativa a trava) |
| T8 | Tela do aceite da peça | `cd artifacts/padcom && pnpm exec vitest run src/pages/cockpit-cliente/odonto/protetico/aceitePeca.test.tsx` | 4 de 4 PASS |
| T9 | Ajuste geral, livro de resultados e refação | `... vitest run src/tests/odonto-4d-ajuste-resultados.test.ts` | 18 de 18 PASS |
| T10 | Cronômetro e agregados (ordem do tempo, duração exata, mediana, quartis, grupo mínimo por casos e por clínicas, isolamento, banco que só acrescenta, meta a testar) | `... vitest run src/tests/odonto-metricas.test.ts` | 17 de 17 PASS |
| T11 | Regressão do servidor (13 arquivos juntos) | `... vitest run` nos 13 arquivos: T2, T5, T6, T7, T9, T10 mais `odonto-4d-integracao`, `odonto-4d-dominio`, `odonto-fotos-clinicas`, `odonto-motor`, `odonto-estudo-matrix` | 227 de 227 PASS |
| T12 | Regressão do painel odontológico do padcom | `cd artifacts/padcom && pnpm exec vitest run src/pages/cockpit-cliente/odonto` | 127 PASS, 4 ignorados, **2 FAIL esperados** em `matrix.test.ts` (vermelhos de propósito, documentados; não foram ajustados) |
| T13 | Tipos | `pnpm run typecheck:libs` e `cd artifacts/api-server && pnpm exec tsc -p tsconfig.json --noEmit` | sem erros (reexecutados depois das correções) |
| T14 | Rotas novas montadas no servidor reiniciado depois das correções | `curl` sem sessão em `/api/odonto/ia/contratos`, `/api/odonto/metricas/parametros`, `/api/odonto/linha-unica/casos` | todas 401 (exigem sessão) |
| T15 | Migrações corrigidas repetíveis e reversão compatível com os novos gatilhos | `psql -f` duas vezes em cada uma das 3 migrações alteradas; renomear as tabelas com gatilho dentro de transação desfeita | sem erro nas duas rodadas; renomeio ok |

### Cobertura por tipo de teste

| Tipo | Onde está |
|---|---|
| Determinístico (regras exatas, matemática, isolamento por empresa) | T1, T2, T5, T7, T9, T10 e a parte de esquema de T6 |
| Semântico (linguagem natural sem inventar medida, liberação ou identificação) | T6 (justificativa com medida diferente da receita é recusada; "pode fabricar" em texto não vira liberação; identificação na entrada é barrada) e T10 (texto da meta nunca diz cumprida) |

---

## 3. Contrato portátil para o Codex

O Codex NÃO escreve no Manager. Ele copia os arquivos abaixo (TypeScript puro, sem rede, sem banco, sem navegador), roda os testes e devolve arquivos que este agente integra.

| Pacote | Arquivos | Como rodar sozinho |
|---|---|---|
| Linha Única | `lib/linha-unica/src/*` (interface pública em `index.ts`; malha real entra pela interface `Superficie`) | `pnpm --filter @workspace/linha-unica test` |
| Contratos das 3 IAs | `artifacts/api-server/src/lib/odonto-ia/contratos.ts` e `artifacts/api-server/src/lib/odonto-4d/ajuste.ts` (o único arquivo de que ele depende) | copiar os dois com a mesma estrutura de pastas e rodar `src/tests/odonto-ia-contratos.test.ts` (o teste também importa a rota; para uso isolado, ignorar o bloco "rota") |
| STL sem cor e OralScan | `lib/odonto/stl-sem-cor.ts`, `lib/odonto/oralscan-contrato.ts` | funções puras: `inspecionarStl(buffer)`, `validarManifestoEscaneamento(objeto)` |

Regras do contrato das IAs (versão 1): a IA 1 só devolve segmentos 2D normalizados com confiança e origem (observado ou inferido); a IA 2 só devolve receita em vocabulário fechado (`CAMPOS_DA_RECEITA`), com valor dentro dos limites de `CAMPO_POR_REGIAO`, e **nunca coordenada, vértice ou malha**; a IA 3 só audita e **nunca libera**; saída fora do contrato é descartada inteira; medida citada em texto precisa existir na receita estruturada; entrada nunca leva identificação. Provedor ausente = `{ estado: "nao_executado" }`. Quem ligar um provedor real injeta uma função `Provedor` em `executarIA` (hoje só os testes fazem isso, via `DepsOdonto.provedorIA`).

---

## 4. Migrações (todas aditivas e só no desenvolvimento)

| Ordem | Arquivo | Reversão (só renomeia, nada é apagado) |
|---|---|---|
| 1 | `scripts/migrations/odonto-linha-unica.sql` | `rollback/odonto-linha-unica.down.sql` |
| 2 | `scripts/migrations/pax-master-05-dentalworks-aceite.sql` | `rollback/pax-master-05-dentalworks-aceite.down.sql` |
| 3 | `scripts/migrations/pax-master-05-resultados-refacao.sql` | `rollback/pax-master-05-resultados-refacao.down.sql` |
| 4 | `scripts/migrations/pax-master-05-odonto-consentimento.sql` | `rollback/pax-master-05-odonto-consentimento.down.sql` |
| 5 | `scripts/migrations/pax-master-05-odonto-metricas.sql` | `rollback/pax-master-05-odonto-metricas.down.sql` |

**RISCO antes de qualquer publicação:** o código novo consulta tabelas e colunas que SÓ existem no desenvolvimento: `exige_aceite`, `protetico_caso_aceites`, `odonto4d_resultados`, `odonto_consent_*`, `odonto_anamnese_*`, `odonto_linha_unica_*` e `odonto_metricas_*`. Publicar o código sem aplicar as cinco migrações em produção faria essas rotas falharem. Aplicar em produção exige ordem escrita do Dr. Caio. Cada migração é repetível (rodada duas vezes no desenvolvimento).

Gatilhos "só se acrescenta": alterar linha é sempre bloqueado; apagar é bloqueado para empresa menor que 990000 (faixa reservada a testes sintéticos). Cobrem: aceites e derivados de consentimento, anamnese, exclusões, casos e versões da Linha Única, aceites do protético e as tabelas de métricas (coortes e marcos). Duas travas extras de concorrência (consentimento): derivado só nasce de autorização ativa e `recusou` nunca cobre autorização ativa, ambas serializadas por trava do Postgres por cliente, finalidade e categoria.

A flag `exige_aceite` da etapa "Ajuste e aprovação" é semente inicial: nasce ligada junto com a coluna e repetir a migração não a religa se alguém a desligar depois.

---

## 5. Decisões de modelagem (para o Dr. Caio confirmar ou trocar)

| Item | Decisão tomada | Padrão recomendado |
|---|---|---|
| Região vestibular do ajuste | mapeada para `espessuraMeioMm` | confirmar com o protético |
| Mesial, palatina, lingual | recusadas (422): o modelo da peça não tem esses campos | criar os campos só quando o protético pedir |
| Estorno de cobrança na refação | só quando o resultado é `erro_desenho` | confirmar |
| Contar contra a IA | só `erro_desenho`; desvio de forno não conta | manter |
| Grupo mínimo do PAX Invest | 10 casos e 3 clínicas (valores iniciais de estudo, no banco) | Dr. Caio define o definitivo |
| Meta de 7 dias | início = primeiro início de etapa; fim = último fim; só fluxo PaxMed; só caso com as 7 etapas medidas | PRECISO CONFIRMAR com o Dr. Caio a definição exata |
| STL com cor | recusado; cor vai em PLY ou OBJ separado | manter |
| Revogação e fotos do prontuário | foto do prontuário não é excluída; só derivados de treino viram pendência de exclusão | PRECISO VERIFICAR retenção com jurista |

---

## 6. Falhas previstas e como ficaram

| Falha prevista | Defesa | Prova |
|---|---|---|
| IA inventa geometria | contrato recusa chave de coordenada/malha em qualquer profundidade | T6 |
| IA "libera" fabricação | campo de liberação barrado; consolidação sempre diz `decisaoHumana: obrigatoria` | T6 |
| Texto livre vira medida | medida em texto precisa existir na receita | T6 |
| Identificação vai para a IA | chaves de identidade barradas na entrada | T6 |
| Duas autorizações simultâneas, uma "esquecida" na revogação | revogação alcança todas as autorizações ativas do escopo | T5 |
| Treino depois da revogação | registro de derivado exige autorização ativa; lista de elegíveis lê a última linha | T5 |
| Marcação antes da elegibilidade fixada | rota recusa e o banco recusa (gatilho de ordem) | T10 |
| Clínica pequena exposta no agregado | suprime por casos E por clínicas; nenhuma chave de caso ou clínica sai | T10 |
| Meta dada como cumprida | estado fixo `a_testar`; texto "não a declara cumprida" | T10 |
| Corrida na mesma chave | reexecução devolve `repetido`; chave com outro conteúdo dá 409 | T5, T9, T10 |
| IA devolve campo fora do contrato (`approved`, `canManufacture`, `vertex`, `nomePaciente`) | esquema fechado: qualquer campo não previsto é recusado em todos os níveis, na entrada e na saída | T6 |
| Derivado de treino nasce no mesmo instante da revogação | gatilho no banco confere autorização ativa sob trava; o perdedor recebe 409 e todo derivado existente aparece na lista de exclusão | T5 |
| Lista de exclusão pendente passa de 500 itens | filtros feitos no banco, sem teto para pendência e busca por id | T5 |
| Registro da Linha Única ou aceite do protético editado ou apagado por SQL | gatilho só-acrescenta no banco | T2, T7 |

---

## 7. Pendências declaradas e próximo ponto exato

| Pendência | Quem | Observação |
|---|---|---|
| Regra de dominância no agregado PAX Invest (ocultar média quando uma clínica domina ou quando a diferença entre dois recortes revela um caso) | Dr. Caio decide antes de qualquer dado real | achado MENOR da revisão; hoje só há dado sintético |
| Laboratório parceiro para prova física | Dr. Caio | sem prova física nada é "PRONTO" |
| Autorização escrita do rosto do Dr. Caio | Dr. Caio | necessária para qualquer vitrine com rosto |
| Enquadramento regulatório (Anvisa) e LGPD do treino global e dos textos | jurista | PRECISO VERIFICAR; textos v1 estão marcados PROVISÓRIO |
| Provedor de IA real (visão, projeto, auditoria) e vitrine em 3 estados | próxima onda | exige ordem escrita (serviço externo) |
| Adaptador de malha real (STL) para `Superficie` | próxima onda | hoje o motor da Linha Única trabalha com superfícies sintéticas |
| Telas administrativas: parâmetros de métricas, flag `exige_aceite`, catálogo e textos de consentimento | próxima onda | Zero Hardcode: hoje ficam no banco, sem tela |
| Telas: anamnese, consentimento, captura guiada, livro de resultados/refação, região+medida, cronômetro, PAX Invest | próxima onda | rotas e regras prontas e testadas; falta a camada visual |
| Vínculo do caso da Linha Única a um cliente | próxima onda | hoje o caso é sintético e solto |
| Agregador global entre clínicas (`treino_ia_global`) | próxima onda | hoje só existe a lista por clínica |
| Campos mesial, palatina e lingual no modelo da peça | depende do protético | — |

**Próximo ponto exato:** (1) Dr. Caio decide as linhas "confirmar" da seção 5 e a regra de dominância do agregado; (2) construir as telas da lista acima, começando pela de consentimento e captura guiada (maior ganho de segurança), uma por vez.

---

## 8. Rollback

Código: nada foi commitado, então descartar as alterações do ramo restaura o estado anterior (usar o painel Git, com ordem do Dr. Caio). Banco de desenvolvimento: aplicar os arquivos de `scripts/migrations/rollback/pax-master-05-*.down.sql` e `odonto-linha-unica.down.sql`; eles só renomeiam as tabelas para `*_desativada`, sem apagar dado.

---

## 9. Revisão independente

Executada UMA vez (revisor independente, com o diff completo). **Resultado: REPROVADO na primeira versão.** As correções abaixo foram aplicadas e retestadas; a revisão NÃO foi repetida (regra da onda: uma vez). O estado continua EM TESTE até o Dr. Caio decidir se quer uma segunda revisão.

| # | Gravidade | Achado | Correção | Prova |
|---|---|---|---|---|
| 1 | Impeditivo | Contratos das IAs barravam só uma lista de chaves ruins; campo em outro idioma ou grafia (`approved`, `canManufacture`, `vertex`, `nomePaciente`) passaria | Esquema fechado por objeto, na entrada e na saída, em todos os níveis; campo desconhecido é recusado. As listas de chaves proibidas continuam como defesa extra e agora valem para todos os papéis | T6: 24 de 24 PASS |
| 2 | Impeditivo | Corrida entre registrar derivado e revogar autorização (derivado nascia de autorização revogada e ficava fora da lista de exclusão); `recusou` podia cobrir autorização ativa | Gatilhos no banco com trava do Postgres por cliente, finalidade e categoria; erro `consent_corrida` vira resposta 409; pendências e busca por id sem teto de 500 | T5: 28 de 28 PASS, inclui disputa simultânea e 505 pendências |
| 3 | Importante | Status afirmava `sintetico` com CHECK e gatilho só-acrescenta em tabelas que não os tinham | Gatilho só-acrescenta em casos e versões da Linha Única e em aceites do protético; CHECK `sintetico` na tabela de casos da Linha Única; textos do status corrigidos | T2 e T7 PASS; T15 |
| 4 | Menor | Agregado do PAX Invest mostra `casos` exato e média: dá para inferir um caso por diferença; falta regra de clínica dominante | NÃO alterado (só há dado sintético); registrado como decisão do Dr. Caio antes de qualquer dado real (seção 7) | — |
| 4b | Menor | Migração do aceite religava `exige_aceite` ao ser repetida | Flag nasce junto com a coluna e não é religada | T7 PASS |

Aprovado pelo revisor sem ressalva: isolamento entre empresas, rotas exigem sessão, agregado exige dono da plataforma (403 sem ele), migrações aditivas e repetíveis com reversão por renomeio.

**Limite desta revisão:** foi feita pela ferramenta de revisão do ambiente sobre o diff, sem rodar o sistema com dado real. Ela não substitui prova física de bancada nem parecer jurídico.
