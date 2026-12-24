# PX-E1-24G — Resultado (24/12/2026)

Escopo: Manager, DEV privado, somente E1. Sem push, merge, publicação, E2, E3, fabricação, laboratório ou dado real. O trabalho 24F foi preservado (ver seção 7).

## 1. Conclusão

| Item | Situação |
|---|---|
| Correções de identidade, origem, custo, geometria e canal visual | Integradas e testadas (offline) |
| Campanha de inferências reais (até US$ 3,00) | NÃO executada: cota de créditos não verificável |
| Inferências reais, recibos de provedor | ZERO |
| Custo total desta autorização | US$ 0,00 |
| Campanha `px-e1-24g-ensaio` | `ativo = false`, pago 0, reservado 0, bloqueio gravado |

Motivo do bloqueio: os créditos de IA do Replit não têm consulta programática de saldo (só a página Usage). Credencial presente não é saldo. Preços oficiais foram conferidos e gravados (gemini-4-neon 3/15, claude-sonnet-5-6 2/10, gpt-6.1-sol 2/10 US$ por milhão de tokens), mas sem cota verificável nenhuma chamada a provedor foi feita.

## 2. Mapa de integração (arquivos em `artifacts/api-server/src`)

| Complemento recebido | Onde ficou |
|---|---|
| Partição exata do GLB2 (`conferirParticao`) | `lib/odonto/particao-glb2.ts`, chamada pelo manifesto (`glb2_particao`) |
| Casca única do STL4 (`cascaUnica`) | `lib/odonto/peca-unica.ts` |
| Cache exato de distância + cotas/memória | `lib/odonto/distancia-superficies.ts` (`planejarCotasInterior`) |
| Canal visual (máscara 200/200, semente, GLB4 em duas camadas, métricas válidas) | `lib/odonto-ia/canal-visual-e1.ts` |
| Gravador `duasCamadas` | `lib/odonto-ia/duas-camadas.ts` (agora com `generator` no cabeçalho) |
| Papéis de camada declarados no envio | coluna `camadas_papeis` em `odonto_resultados_3d`; `odonto-servico.ts`, `manifesto*.ts`, rota `papeis` |
| Identidade da rodada (modo, contrato, instruções, configuração, destino) | `lib/odonto-ia/rodada-e1.ts` |
| Origem oficial por serviço e ambiente | `lib/odonto-ia/transportes.ts` (`ORIGENS_OFICIAIS`, `classificarOrigem`) |
| Pior custo e reserva atômica | `orcamento-e1.ts`, `campanha-e1.ts`, `rodada-e1.ts` |
| Migração (aditiva, repetível, só DEV) | `scripts/migrations/pax-e1-24g-identidade-orcamento.sql` |

## 3. Testes

| Tipo | Arquivo / prova | Resultado |
|---|---|---|
| Determinísticos (geometria, custo, origem, identidade, teto) | `odonto-24g-geometria-canal.test.ts` | 26 de 26 PASS |
| Funcionais e isolamento entre clínicas (rodada, campanha, concorrência de abas, reserva abandonada, incerta) | `odonto-24f-rodada.test.ts` (ampliado com casos 24G) | 26 de 26 PASS |
| Semânticos (texto que o modelo recebe sem hash; mensagens de bloqueio) | casos no arquivo 24G e em `odonto-r3-perfil-exp.test.ts` | PASS |
| Visuais (imagens sintéticas, máscara 200/200, reprojeção) | bytes das imagens conferidos nos testes 24G; nenhuma tela alterada | PASS |
| Regressão completa `odonto` + `protetico` | `log-regressao.txt` | 30 arquivos, 620 de 620 PASS |
| Regressão "limite máximo 10, vértice real 25" | `odonto-r3-glb.test.ts` | PASS (leitor atual preservado) |
| Verificação de tipos | `log-tsc.txt` | 0 erros |
| Saúde da API após reinício | `/api/healthz` | 200 |

Controles positivos: GLB2 6+6 por centroide passa; erro reproduzido: GLB2 com as mesmas 12 faces nas duas camadas é reprovado. Cache: resultado idêntico com e sem cache nos dois sentidos. 235 mil triângulos: cotas parametrizadas e memória conferida antes do interior; sem memória = "não medido", nunca aprovado.

### Testes do 24F e do R3 alterados (só para refletir regra mais estrita, nunca afrouxados)

| Arquivo | Mudança | Por quê |
|---|---|---|
| `odonto-24f-rodada.test.ts` | servidor local passa a ser `local_declarado`, `real=false`; oclusão faz 11 e 21 gerarem a mesma imagem | origem local nunca é inferência real; máscara 200/200 |
| `odonto-r3-perfil-exp.test.ts` | GLB2 de teste agora é partição real (6+6), GLB4 tem duas camadas com papéis; dois casos passam a esperar também `glb2_particao` | o 24F usava duas etiquetas sobre a mesma malha, que a regra 24G reprova |

## 4. Evidências reais x simuladas

| Categoria | Quantidade |
|---|---|
| Inferências reais de provedor | 0 |
| Recibos de provedor | nenhum |
| Chamadas contra servidor local de teste (stub) | gravadas como `local_declarado`, nunca como real |
| Dados de paciente | nenhum (tudo sintético); clientes 44 e 1924 não tocados |

## 5. Custo e campanha

Custo total: US$ 0,00 (teto autorizado: US$ 3,00 cumulativos, incluindo teste cego). Campanha encerrada (`ativo = false`), sem saldo reservado. Nenhum crédito comprado. Limites das demais clínicas intocados.

## 6. Não executado

| Item | Motivo |
|---|---|
| 3 inferências reais (visão, projeto, auditoria) na fixture 11/21 | cota não verificável |
| Teste cego real (11 e 21, ruído, oclusão com abstenção) | idem; a versão com stub local roda e passa, mas não vale como prova de modelo real |
| Deploy, push, E2, E3 | fora do escopo |

Para liberar: o Dr. Caio confere o saldo na página Usage dos créditos Replit; com isso, o roteiro roda numa única campanha de até US$ 3,00, sem retries.

## 7. Reversão

1. Restaurar o checkpoint `generated-artifacts/px-e1-24g/ponto-reversivel-pre-24g/` (HEAD 0a0c2e00).
2. Sem apagar dado: `UPDATE odonto_ia_campanhas SET ativo = false; UPDATE odonto_ia_config SET ativo = false;` (a migração é aditiva).
3. 24F permanece: nenhuma tabela ou coluna do 24F foi removida ou renomeada.

## 8. Logs sanitizados (esta pasta)

`log-tsc.txt`, `log-regressao.txt` (30 arquivos, 620 testes), `log-24g-verbose.txt` (112 testes, lista por caso). Nenhum contém credencial (verificado por busca).
