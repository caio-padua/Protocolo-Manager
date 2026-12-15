# PAXMED Odonto — inventario do back-end de origem e estado da importacao

Origem: `caio-padua/DRESTEVES`, branch `main`, clone raso e somente leitura.
**Hash exato clonado: `17f0e42d779799b712feb70b2790b70e47a3ed18`** (14/12/2026, "Separa marcas flutuantes da mensagem na cena do consultorio").
Clone local descartavel em `generated-artifacts/DRESTEVES` (fora do Git). Nada foi enviado para a origem.

## 1. O que a origem realmente tem de servidor
A origem e um aplicativo TanStack Start com Supabase (Lovable Cloud). O "back-end" real sao 6 arquivos `*.functions.ts`, 1 `.server.ts`, 3 migracoes SQL e o gateway de IA da Lovable. Todo o resto (cerca de 100 modulos em `src/lib`, 3D, odontograma, orcamento, PDF) roda no navegador.

| Modulo de origem | Natureza | Destino no Manager | Situacao |
|---|---|---|---|
| exams.functions.ts + exam-workspace.server.ts | servidor, acesso por token de capacidade de 30 dias, URL assinada do Supabase | `lib/odonto/odonto-servico.ts` + `routes/odonto.ts`, empresa e cliente vindos da sessao do Manager, armazenamento privado do Replit | IMPORTADO e testado |
| exam-catalog.ts (categorias, validacao, STL binario, par superior/inferior) | logica pura | `lib/odonto/exam-catalog.ts` (copia, zod/v4) | IMPORTADO e testado |
| periodontal-measures.ts, treatment-plan.ts, cpf.ts | logica pura | `lib/odonto/` (copia) | IMPORTADO e testado (testes de origem passam) |
| migracoes 0000 e 0002 (workspaces, exames, creditos) | SQL Supabase | `scripts/migrations/20261214_odonto_motor.sql` + `lib/db/src/schema/odonto.ts` (tabelas `odonto_*` com `empresa_id`) | ESCRITO e testado em banco descartavel; NAO aplicado no banco de desenvolvimento |
| exam-credits.ts + ledger de creditos (10 por exame) | servidor, saldo e bloqueio | `odonto_consumo`: so MEDE unidades, com chave de idempotencia; sem saldo, sem tarifa, sem limite | ADAPTADO por ordem (sem tarifa) |
| scan-simulation.functions (loadPaintedViews, loadPaintCameras) | leitura de WebP/JSON no storage | resultados 3D e vistas: `odonto_resultados_3d` | PARCIAL: armazena e le resultado; formato de vistas pintadas nao replicado |
| smile/gum/scan-simulation/tooth-render.functions | servidor, IA paga via `@lovable.dev/ai-gateway` (modelo de imagem) | nada | NAO MIGRADO: depende do Lovable. Exige provedor de IA do Manager, decisao do Dr. Caio e creditos; prompts em `smile-simulation.ts`, `gum-simulation.ts`, `scan-simulation-form.ts`, `tooth-render.ts` |
| smile-pricing.ts, veneer-pricing.ts, pricing-config.ts | precos e cambio embutidos; configuracao em localStorage | nada | NAO IMPORTADO: seria definir tarifa; pendente de decisao |
| treatment-quote.ts, treatment-catalog.ts | calculo de orcamento no NAVEGADOR; dependem de veneer-reform, que puxa three.js | nada | NAVEGADOR: precisa separar a parte pura da geometria antes de rodar no servidor |
| quote-pdf.ts (jsPDF) | PDF no NAVEGADOR | nada | NAVEGADOR: adaptar para pdf-lib do Manager |
| odontograma 3D, implantes, lentes (veneer-*), segmentacao de dentes, tomografia, stl-solid, workers | three.js e Web Workers no navegador | nada | NAVEGADOR: sem pipeline de servidor na origem. A "IA 3D" descrita em `docs/paxmed-replit-ia-3d.md` e especificacao, nao codigo |
| auth-middleware, client.server, cron-auth (Supabase) | autenticacao Supabase | nao replicado, por ordem | O Manager fornece sessao e empresa |

## 2. Comparacao com o Manager antes da copia
Nenhum codigo odontologico existia no `api-server` nem no `lib/db` (so a classificacao de empresa por segmento). Nenhum arquivo existente foi sobrescrito: dois arquivos receberam uma linha (`routes/index.ts` monta o roteador; `lib/db/src/schema/index.ts` exporta o esquema).

## 3. Rotas novas (prefixo /api, sessao obrigatoria)
GET/POST `/odonto/clientes/:id/exames`, GET `/odonto/clientes/:id/arcada`, GET `/odonto/exames/:id/arquivo`, GET/POST `/odonto/exames/:id/resultados-3d`, GET `/odonto/resultados-3d/:id/arquivo`, GET `/odonto/consumo`, POST `/odonto/planejamento/periodontal`.

## 4. Ainda falta ligar
1. Aplicar a migracao no banco de desenvolvimento (nao feito) e depois no de producao, com ordem escrita.
2. Contrato OpenAPI e cliente gerado (nao feito).
3. Telas do Cockpit (janela Odontograma 3D, Plano de Tratamento) hoje mostram "indisponivel nesta etapa"; ligar a estas rotas.
4. Governanca por camada (matriz Ferramenta x Papel) e permissao clinica por papel nas rotas.
5. IA, orcamento, PDF e geometria 3D: ver tabela acima.

## 6. Atualizacao por hash (15/12/2026)
Remoto DRESTEVES main = 74d411dc; espelho local = 45f11ac; diferenca = 1 documento. Detalhe e Etapa 0 em `INVENTARIO-DELTA-ETAPA0.md`. Esta secao apenas acrescenta; nada acima foi alterado.
