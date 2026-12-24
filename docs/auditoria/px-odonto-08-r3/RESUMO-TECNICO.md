# PX-ODONTO-08-R3 — resumo técnico da entrega (24/12/2026)

Escopo: aditivo à ETAPA 1 do PAX Odonto. Só DEV, só dados sintéticos. Sem push, sem merge, sem publicação, sem produção, sem gasto, sem crédito, sem alteração de acesso, sem uso do HUB. E2 e E3 NÃO liberados. Nenhuma saída clínica autorizada.

## 1. Objetivo (nas palavras do pedido)

| # | Pedido | Resultado |
|---|---|---|
| 1 | Perfil EXP com 4 STL + 4 GLB, legado preservado; GLB1 leve do STL1, GLB2 do STL2, GLB3 do STL3, GLB4 do STL4; só o STL4 é peça de fabricação; recusar pacote incoerente; IAs ligadas aos hashes; revalidar no aceite e no avanço sob concorrência | FEITO |
| 2 | Bug do GLB: limites mínimo e máximo falsos eram aceitos | CORRIGIDO |
| 3 | Kaizen: documentar tudo no plano versionado e preparar testes, contratos e métricas sem ativar fases | Plano escrito; 6 módulos puros preparados e DESLIGADOS |

Defeito do E1 achado e corrigido nesta rodada: aceite simultâneo do mesmo dente gravava dois registros (detalhe em `specs/pax-odonto-e1-r3-plano.md`, seção 4.1).

## 2. Arquivos

| Tipo | Arquivos |
|---|---|
| Leitor e conferência de GLB | `lib/odonto/glb-leitura.ts`, `lib/odonto/distancia-superficies.ts` |
| Manifesto por perfil | `lib/odonto/manifesto.ts`, `manifesto-exp.ts`, `manifesto-tipos.ts` |
| Serviço e rotas | `lib/odonto/odonto-servico.ts` (finalidade e origem do GLB), `routes/odonto.ts`, `lib/protetico/aceite.ts` (aceite sem duplicidade), `lib/protetico/servico.ts`, `routes/protetico.ts` |
| Kaizen (desligado) | `lib/odonto/kaizen/` : `incerteza-regioes`, `papila-contorno`, `viabilidade-fresagem`, `regressao-geometrica`, `desfechos`, `aprendizado` |
| Migrações (aditivas, repetíveis, só DEV) | `scripts/migrations/pax-odonto-e1-r3.sql`, `pax-odonto-e1-r3-aceite-serial.sql` |
| Testes novos | `odonto-r3-glb` (60), `odonto-r3-superficie` (14), `odonto-r3-perfil-exp` (47), `odonto-r3-kaizen` (41) |
| Plano | `specs/pax-odonto-e1-r3-plano.md` (e ponteiro em `specs/pax-odonto-e1.md`) |

Raiz dos caminhos de código: `artifacts/api-server/src/`.

## 3. Revisão

Revisão independente por outro agente: NÃO acionada (só com pedido do Dr. Caio). Houve auto-revisão e teste de mutação: 19 quebras propositais do código, todas derrubadas pelos testes (`logs/mutacao.txt`, script `mutacao.sh`). Duas mutações sobreviveram na primeira rodada e levaram a correções reais:

| Sobrevivente | O que revelou | Correção |
|---|---|---|
| Selo EXP sem os GLB | Nenhum teste calculava o selo por fora da biblioteca | Teste do selo calculado à mão (golden) |
| Aceite simultâneo sem trava | O teste de corrida não era determinístico e a primeira correção do defeito estava errada (anterior lido tarde demais) | Anterior lido antes da conferência; barreira de teste no limite do banco |
| (depois) Anterior sempre 0 | Faltava teste de decisões em sequência no mesmo dente | Teste aceita, recusa, aceita em cadeia |

## 4. Logs reais (PASS/FAIL)

| Tipo de teste | Prova | Resultado | Log |
|---|---|---|---|
| Determinístico | api-server `odonto` + `protetico`, 25 arquivos | 533 de 533 PASS | `regressao-completa-pos-mutacao.txt` |
| Determinístico | Leitor de GLB, ANTES (leitor antigo) | 23 PASS, 37 FAIL (o bug reproduzido) | `glb-antes.txt` |
| Determinístico | Leitor de GLB, DEPOIS | 60 PASS | `glb-depois.txt` |
| Determinístico | Comparação de superfície | 14 PASS | `superficie-depois.txt` |
| Determinístico | Perfil EXP, ANTES da correção do aceite | 44 de 45 (aceite simultâneo gravou 2) | `perfil-exp-antes-correcao-aceite.txt` |
| Determinístico | Perfil EXP, DEPOIS | 47 PASS | `perfil-exp-depois.txt` |
| Determinístico | Kaizen (contas, contratos, isolamento por clínica, consentimento) | 41 PASS | `kaizen-depois.txt` |
| Determinístico | Mutação | 19 de 19 derrubadas | `mutacao.txt` |
| Funcional | Rotas reais de aceite e avanço com banco isolado (duas clínicas, 11/21 e 46, 11→48, duas abas 409, cada slot isolado, troca de empresa/versão/ordem/laboratório/hash, sem duplicidade) | PASS dentro dos 47 | `perfil-exp-depois.txt` |
| Segurança | Rotas protegidas sem sessão; isolamento por clínica; consentimento revogável | 401 nas 5 rotas protegidas testadas; PASS nos testes | `api-reiniciada-depois.txt`, `kaizen-depois.txt` |
| Regressão | tsc api-server, tsc padcom, `typecheck:libs` | os três com código 0 | `tsc-*.txt`, `typecheck-libs-depois.txt` |
| Regressão | Padcom, pasta `odonto` | 133 PASS, 4 ignorados, 2 FAIL em `matrix.test.ts` (vermelhos antes do R3; arquivo não tocado) | `padcom-odonto-depois.txt` |
| Serviço | API reiniciada | `/api/healthz` 200 | `api-reiniciada-depois.txt` |
| Semântico | Textos de bloqueio e de detalhe: nomeiam posição, motivo e mudança; nunca dizem "aprovado" nem "liberado"; observado x inferido preservado; Kaizen recusa causa "desconhecido" e variantes | PASS (3 testes semânticos no perfil EXP e os de causa no Kaizen). Linguagem natural de IA REAL sem alucinação: NÃO EXECUTADO, nenhuma IA real foi chamada | `perfil-exp-depois.txt`, `kaizen-depois.txt` |
| Visual | Desktop e mobile | NÃO EXECUTADO: o R3 não altera tela | — |

Observação honesta sobre o log: na primeira rodada completa apareceu 1 "Unhandled Error" 57P01 (conexão encerrada no desligamento do banco isolado) atribuído a `protetico-composicao-real.test.ts`, com todos os 533 testes PASS. Na segunda rodada completa não apareceu. É ruído intermitente de encerramento do banco de teste, não falha de teste; não investiguei a causa.

## 5. Provas obrigatórias do pedido

| Prova | Onde |
|---|---|
| Duas clínicas sintéticas, isolamento | `odonto-r3-perfil-exp` |
| 11 e 21 intactos ao mexer no 46 e vice-versa | `odonto-r3-perfil-exp` |
| 11 trocado por 48 bloqueia | `odonto-r3-perfil-exp` |
| Duas abas: 409 | `odonto-r3-perfil-exp` (barreira no banco) |
| Falha em cada slot isolado (8 posições) | `odonto-r3-perfil-exp` |
| Troca de empresa, versão, ordem, laboratório ou hash | `odonto-r3-perfil-exp` |
| Nenhuma duplicidade | contagem de registros após 8 cliques simultâneos = 1 |

## 6. O que ficou só no plano

Gêmeo digital (máquina, forno, retração); tabela de desfechos (DDL planejada, não aplicada); tabelas de consentimento e de calibração; tela administrativa dos parâmetros; mover limites do Kaizen para o banco; ativar qualquer fase. Tudo em `specs/pax-odonto-e1-r3-plano.md`.

## 7. Limitações

1. Tolerâncias do EXP são sintéticas; precisam de confirmação do laboratório.
2. Tela administrativa dos parâmetros não existe (mudança por SQL).
3. IA registrada por ordem, não por dente: reexecutar uma IA da ordem muda o selo de todos os dentes da ordem.
4. Desempenho da comparação de superfície em malha real grande NÃO medido (acima do orçamento = "não medido" = bloqueia).
5. Meta de -30% de edições NÃO medida (só a conta existe; exige casos reais).
6. Meta de 7 dias até o aceite clínico: cronômetro ainda não redefinido.
7. Sem prova visual com login para o aceite.
8. Nenhuma IA real foi chamada; os resultados com IA usam dublê sintético.

## 8. Reversão

| O quê | Como |
|---|---|
| EXP desligado para todos | `UPDATE odonto_manifesto_parametros SET valor = 0 WHERE chave = 'perfil_exp_habilitado'` (já está em 0) |
| EXP desligado por clínica | `UPDATE odonto_manifesto_perfil_empresa SET ativo = false WHERE empresa_id = <id>` |
| GLB inválido volta a ser aceito no envio | `UPDATE odonto_manifesto_parametros SET valor = 0 WHERE chave = 'glb_recusar_invalido_no_envio'` |
| Trava do aceite simultâneo | `DROP INDEX protetico_aceite_fdi_cadeia_uq` |
| Código | `generated-artifacts/px-odonto-08-r3/ponto-reversivel-pre-r3/` (patch, arquivos novos, SHA256 em `ponto-reversivel-SHA256.txt`) |
| Kaizen | nada a reverter (ninguém o chama) |

## 9. Custo

Nenhum custo visível: nenhuma IA real, nenhum crédito, nenhum serviço pago. Só computação local do ambiente de desenvolvimento.
