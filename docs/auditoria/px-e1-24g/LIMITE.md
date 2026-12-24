# PX-E1-24G-L10 — Limite de US$ 10 para o ensaio (24/12/2026)

Escopo: Manager, DEV privado, somente o ensaio `px-e1-24g-ensaio` (Etapa 1, inclui teste cego). Nenhum provedor chamado. Sem push, publicação, E2, produção, HUB, dado real, cobrança.

## 1. Conclusão

| Item | Situação |
|---|---|
| Teto cumulativo do ensaio | US$ 3,00 -> **US$ 10,00** (aplicado no DEV) |
| Campanha | **continua desligada** (`ativo = false`) |
| Cota de créditos | **continua NÃO comprovada** (`cota_verificada_em` vazio) |
| Pago / reservado | US$ 0,00 / US$ 0,00 (preservados; nada zerado, nada duplicado) |
| Saldo livre sob o teto | US$ 10,00 |
| Chamadas a provedor | ZERO |

## 2. Releitura da linha (banco DEV, antes e depois)

| Campo | Antes | Depois |
|---|---|---|
| id / chave / empresa | 1 / px-e1-24g-ensaio / 5 | igual |
| teto_total_usd | 3,0000 | 10,0000 |
| teto_maximo_usd | 3,0000 | 10,0000 |
| ativo | false | false |
| pago_usd / reservado_usd | 0 / 0 | 0 / 0 |
| cota_verificada_em | vazio | vazio |
| bloqueio | "cota não verificável" | idêntico (preservado) |
| autorizado_por | "até US$ 3 no total, incluindo o teste cego" | "Autorizo US$ 10 no total para as chamadas reais no Manager" (o texto anterior fica na trilha) |
| Chamadas ligadas à campanha | 0 | 0 |

Trilha `odonto_ia_campanha_autorizacoes`: 1 linha (de 3 para 10; pago 0; reservado 0; campanha inativa). Tabela somente inclusão (UPDATE e DELETE são recusados por gatilho).

## 3. Como o limite funciona

| Regra | Onde é imposta |
|---|---|
| Teto 3 continua padrão de qualquer campanha | `TETO_TOTAL_USD = 3` (`abrirCampanha`, soma global) e CHECK `teto_maximo_usd <= 3` |
| Só `px-e1-24g-ensaio` na empresa 5 chega a 10 | CHECK `odonto_ia_campanhas_teto_maximo_ck` no banco + lista fechada `AUTORIZACOES_ELEVADAS` no servidor |
| Não vem de rota nem de corpo de requisição | Só `ajustarTetoAutorizado` chamada pelo script do servidor `aplicar-limite-10-ensaio.ts` |
| Atômico | Uma única instrução SQL com `FOR UPDATE`; repetição ou corrida grava 1 mudança e 1 linha de trilha |
| Gasto passado e reservas (inclusive incertas) contam | Recusa se pago + reservado > novo teto ou se a reserva do livro for menor que a das chamadas vivas |
| Nunca ativa | Só altera teto, teto máximo e autorização; recusa se a campanha estiver ativa |
| Soma pago + reservado <= teto | CHECK `odonto_ia_campanhas_soma_ck` (intacta): 10,01 é recusado, 10,00 aceito |
| Limites mais restritos da clínica | Na via oficial, limite ativo de custo por chamada e de quantidade (contador `chamadas_reservadas`) bloqueia antes da rede; sem retries |

## 4. Bloqueio mantido

| Condição | Resultado (testado) |
|---|---|
| Campanha desligada | "Sem campanha ... autorizada e ativa"; nada enviado |
| Ligada sem cota verificada | "Cota de créditos NÃO verificada"; nada enviado |
| Outra clínica tentando usar a campanha da empresa 5 | "Sem campanha"; nada enviado |

## 5. Arquivos

| Arquivo | Mudança |
|---|---|
| `scripts/migrations/pax-e1-24g-l10-teto-ensaio.sql` | NOVO, aditivo e repetível (aplicado 2 vezes no DEV sem erro). Migração histórica 24G NÃO foi editada |
| `artifacts/api-server/src/lib/odonto-ia/campanha-e1.ts` | lista fechada, `tetoMaximoUsd`, `ajustarTetoAutorizado` |
| `artifacts/api-server/src/lib/odonto-ia/rodada-e1.ts` | limites ativos da clínica valem na via oficial |
| `artifacts/api-server/src/scripts/aplicar-limite-10-ensaio.ts` | NOVO, execução única feita no DEV |
| `artifacts/api-server/src/tests/odonto-24f-rodada.test.ts` | 7 casos novos L10; 1 caso 24G ajustado (limite por chamada da clínica agora vale também na via oficial; o teste o libera explicitamente) |
| Logs | `log-l10-tsc.txt`, `log-l10-regressao.txt`, `log-l10-regressao-1a-rodada-com-falha-intermitente.txt` |

## 6. Testes (todos sintéticos, sem provedor)

| Teste | Resultado |
|---|---|
| Determinístico: CHECKs (3,01 recusado antes; 10,01 recusado; outra chave/empresa recusada), centavo a mais (pago + reservado 10,01 recusado; 10,00 aceito; reserva com 1 centavo faltando bloqueia, com folga passa), corrida de 3 ajustes (1 mudança, 1 trilha), corrida de 2 rodadas (só 1 chamada cabe), idempotência, recusa se ativa, recusa se teto < gasto, livro-caixa inconsistente | PASS (`odonto-24f-rodada.test.ts`: 34 de 34) |
| Isolamento: outras campanhas e outras clínicas inalteradas; limite da clínica não alterado | PASS |
| Regressão `odonto` + `protetico` | PASS: 30 arquivos, 628 de 628 (2ª rodada) |
| Tipos (`tsc`) | PASS: 0 erros |
| Saúde da API após reinício | PASS: 200 |

Observação honesta: na 1ª rodada da regressão, 1 teste de `odonto-r3-perfil-exp.test.ts` (avanço simultâneo de etapa, protético, sem relação com campanhas) falhou uma vez em execução paralela; passou isolado 2 vezes e na rodada completa seguinte. Tratado como intermitente; o log da 1ª rodada está preservado.

## 7. Não executado

| Item | Motivo |
|---|---|
| Chamada a qualquer provedor | proibido nesta etapa |
| Verificação de cota/saldo | só o Dr. Caio comprova na página Usage |
| Teste semântico com modelo real | nenhuma inferência real feita |
| Teste visual | nenhuma tela alterada |
| Produção, push, publicação, E2 | fora do escopo |

## 8. Discrepância a decidir

O pedido fala em "tenant sintético". No banco, a empresa 5 é o **Instituto Pádua** (clínica real). A campanha foi criada com essa empresa na 24G. Os dados do ensaio são sintéticos e nada é cobrado da clínica. Alvo inequívoco pela chave única e inativa.

## 9. Reversão

1. Restaurar `generated-artifacts/px-e1-24g/ponto-reversivel-pre-l10/` (HEAD 99e2198d; campanha-antes.json; cópias dos 3 arquivos).
2. Sem apagar dado: `UPDATE odonto_ia_campanhas SET teto_total_usd = 3, teto_maximo_usd = 3 WHERE chave = 'px-e1-24g-ensaio' AND pago_usd + reservado_usd <= 3;` (a trilha permanece).

## 10. Integridade

SHA256 de `.agents/skills/paxter-loop/CODIGO-PAXTER.md`: `742079026ff6f74822d38bad6384b3506c9e22e4a2542849fc572f9059673ffe`.
Estado final: tudo desligado, aguardando a prova de saldo.
