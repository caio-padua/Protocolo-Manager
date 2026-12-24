# Briefing para opinião independente (Claude, Gemini, GPT) — 24/12/2026

Sem dado de paciente, sem credencial, sem foto, sem STL. Só código e perguntas. Colar este texto inteiro na outra IA.

## 1. Onde está o código

| Item | Valor |
|---|---|
| Ramo | `homologacao/paxmed-modelo-2b` |
| Pasta da API | `artifacts/api-server/src` |
| Pasta da tela | `artifacts/padcom/src/pages/cockpit-cliente/odonto` |
| Relatórios | `docs/auditoria/px-e1-24g/` (`RESULTADO.md`, `LIMITE.md`, logs) |

## 2. Arquivos para ler, nesta ordem

| Ordem | Arquivo | Para quê |
|---|---|---|
| 1 | `lib/odonto/fotos-clinicas.ts` | upload privado de foto, deduplicação por clínica e cliente |
| 2 | `routes/odonto.ts` (rotas `fotos-clinicas`, `exames`, `ia/rodadas`) | entrada de arquivos e da rodada de IA |
| 3 | `lib/odonto-ia/rodada-e1.ts` | rodada de 3 IAs (visão, projeto, auditoria), reserva de custo |
| 4 | `lib/odonto-ia/contratos.ts` | contratos de entrada e saída (visão devolve só `caixa2d`) |
| 5 | `lib/odonto-ia/canal-visual-e1.ts` | pacote SINTÉTICO (`gerarPacoteSintetico`) |
| 6 | `lib/odonto-ia/campanha-e1.ts` | teto de custo por campanha (US$ 10 só para um ensaio) |
| 7 | `lib/odonto/segmentacao-arcada.ts` | segmentação da arcada (PCA, linha cervical); hoje sem uso no app e sem teste |
| 8 | `lib/protetico/servico.ts` (`avancarEtapa`) | corrida de avanço de etapa (1 para 3) |

## 3. Fatos já verificados

1. Foto e STL reais NÃO chegam à rodada de IA: só o pacote sintético.
2. A visão entrega caixa 2D, sem máscara rastreável.
3. A IA 2 devolve receita em vocabulário fechado; não há reconstrução de STL antes da auditoria.
4. Não existe importação em lote; há deduplicação por (clínica, cliente, SHA-256, nome).
5. Campanha de IA desligada, cota sem prova, custo gasto US$ 0,00.

## 4. Perguntas (responder em tópicos curtos, apontando arquivo e linha)

1. O candidato de estabilizar o sinal da PCA (assimetria m3 por eixo) é seguro? Como evitar quadro espelhado (esquerda e direita trocadas)?
2. Qual desenho mínimo leva a visão de caixa para máscara/contorno rastreável, sem baixar nenhum limiar?
3. Como corrigir o avanço de etapa com etapa esperada, `WHERE` preservado, 409 e chave idempotente?
4. Qual o melhor desenho para ligar foto e STL reais à rodada, com consentimento e sem misturar com prontuário?
5. O que está errado ou arriscado neste desenho? Liste os 5 maiores riscos.

## 5. Não enviar

Fotos, STL, ordem de serviço em PDF, nomes de pacientes, tokens, segredos, conteúdo de `.env`.
