# PX-E1-24F — Resultado (somente DEV privado, parada na Etapa 1)

Data: 24/12/2026. Ponto de reversão anterior: `generated-artifacts/px-e1-24f/ponto-reversivel-pre-24f/` (cópias dos arquivos alterados + SHA256.txt + HEAD.txt = `11bd911d`).
Nada foi publicado, enviado ao repositório remoto, mesclado, aplicado em produção. Nada libera fabricação nem envia ao laboratório.

## 1. Conclusão

| Item | Estado |
|---|---|
| Rodada de 3 inferências por rota autenticada (visão, projeto, auditoria) | CONSTRUÍDA e testada contra servidor LOCAL de IA |
| Chamada REAL aos provedores | NÃO EXECUTADA. Motivo: nenhum limite de custo AUTORIZADO cadastrado no Manager (`odonto_ia_limites` vazia, padrão = bloqueado) e cota dos provedores NÃO verificada |
| Teste cego com Gemini real | NÃO EXECUTADO (mesmo motivo). Executado só contra servidor local: valida a tubulação, NÃO prova capacidade de nenhum modelo |
| Regressão "10/25" | PRECISO VERIFICAR: não foi identificada no repositório |
| Recibos | Nenhum recibo de provedor real existe. Os recibos dos testes são de servidor local e vivem só em banco descartável |

## 2. O que foi construído

| Arquivo | Função |
|---|---|
| `lib/odonto-ia/transportes.ts` | Transportes Anthropic, Gemini, OpenAI e OpenRouter pelas integrações do ambiente; erro definitivo x incerto; recibo = id, modelo resolvido, tokens |
| `lib/odonto-ia/rodada-e1.ts` | Rodada: escopo do servidor, reserva antes da rede, limite atômico, recibo parcial, incerta, reconciliação, reaproveitamento, consolidação atômica, comparação por dente |
| `lib/odonto-ia/canal-visual-e1.ts` | Fixture sintética gerada no servidor: fotos PNG, 4 STL + 4 GLB por dente (gravados e REABERTOS), reprojeções, pose validada, lastro, parâmetros versionados, métricas por dente |
| `lib/odonto/integridade-malha.ts`, `pose-rigida.ts` | STL1 bordas abertas catalogadas, STL4 fechado; escala m/mm uma vez; pose rígida det +1; lastro; recusa de `confirmed` autodeclarado |
| `lib/odonto/glb-leitura.ts` | Perfil estrito só nas camadas de superfície declaradas (guias fora da prova); recusa byteOffset/byteStride nulos, modo diferente de triângulos, camada ou cena sem triângulos, área nula |
| `lib/odonto/distancia-superficies.ts` | Orçamento de tempo e memória ("não medido"); borda x interior; cota por triângulo; distância de pontos ao alvo |
| `lib/odonto/manifesto.ts`, `manifesto-exp.ts` | Papéis lidos da RODADA consolidada (empresa, ordem, dente); verificações novas de malha, escala e interior |
| `routes/odonto.ts` | `POST /odonto/ia/rodadas`, `GET /odonto/ia/rodadas/:id`, `POST /odonto/ia/chamadas/:id/reconciliar` |
| `scripts/migrations/pax-e1-24f-rodadas.sql` | 4 tabelas novas + 2 colunas em `odonto_ia_saidas`. Aditiva e repetível. APLICADA SÓ NO BANCO DE DESENVOLVIMENTO |

Configuração por papel (editável em `odonto_ia_config`, sem mexer no código): visão = Gemini `gemini-4-neon`; projeto = Anthropic `claude-sonnet-5-6`; auditoria = OpenAI `gpt-6.1-sol`.
Os três usam serviços DIFERENTES: a auditoria é independente do projeto. Modelo compartilhado entre papéis é informado em cada resposta (`compartilhaModelo`). Preços por milhão de tokens ficam em branco na semente (custo "não informado", nunca inventado).

## 3. Garantias e onde estão provadas

| Garantia | Prova (teste) |
|---|---|
| Sem limite autorizado: bloqueia antes da rede, sem dublê no lugar, sem recibo | "SEM limite autorizado..." |
| 3 chamadas e 3 recibos separados; pixels reais chegam à visão e ao auditor; auditor recebe originais, reprojeções e medidas SEM a justificativa | "com limite: 3 chamadas SEPARADAS..." |
| Duplicidade e duas abas: uma só chamada por papel | "repetir o mesmo pedido", "duas abas AO MESMO TEMPO" |
| Timeout incerto: não reenvia; só reconciliação explícita libera; reserva de custo permanece | "timeout depois do envio = INCERTA" |
| Falha definitiva: recibo parcial gravado, reserva devolvida, sem dublê; concluídos não são refeitos | "falha DEFINITIVA do serviço (400)" |
| Limite por custo e por número de chamadas | "limite de custo atingido..." |
| Escopo do servidor: `empresaId` do corpo ignorado; dente 48 em ordem com 11 e 21 recusado (400); outra clínica recebe 404; sem sessão 401 | "o escopo é do SERVIDOR" |
| Banco recusa chamada de uma clínica ligada à rodada de outra | "banco recusa chamada..." |
| Teste cego: instruções idênticas, só pixels mudam; defeito 11 para 21 apontado; ruído gera abstenção; oclusão; projeto reaproveitado | "teste cego..." (contra servidor local) |
| Edição só invalida dependentes; peça com vértice interior alterado muda o envelope; dente que piora preserva a revisão anterior (dente 11) e aceita o outro (dente 21) | "edição só invalida dependentes..." |
| Dublê só por injeção, declarado `duble=true`, `real=false`, sem custo | "dublê offline é DECLARADO" |
| Integração ausente: bloqueia, sem trocar por dublê | "integração ausente..." |
| Manifesto EXP lê os papéis da rodada; saída solta posterior não substitui | "fluxo integrado..." |

## 4. Logs sanitizados (execução de 24/12/2026)

| Verificação | Resultado |
|---|---|
| Suítes `odonto*` + `protetico*` (vitest) | PASS: 29 arquivos, 583 testes, 0 falhas |
| Novos testes 24F: superfícies 18, comparador 8, malha e pose 10, rodada 15 | PASS (51) |
| Regressão R3/E1 (perfil EXP 47, GLB 60, superfície 14, manifesto 44, IA 19, STL 37, elo-aceite 27, kaizen 41) | PASS |
| `tsc --noEmit` do api-server | PASS: 0 erros |
| `typecheck:libs` | NÃO EXECUTADO (nenhuma biblioteca em `lib/` foi alterada) |
| API reiniciada em DEV; `/api/healthz` | 200; `POST /api/odonto/ia/rodadas` sem sessão = 401 |
| Migração em DEV, aplicada e reaplicada | PASS (repetível) |
| Visual desktop e mobile | NÃO EXECUTADO: não há tela nova nesta entrega |
| Varredura de reserva abandonada (`reservada` velha vira `falhou`; `enviada` velha vira `incerta`) | NÃO EXECUTADO em teste; o caminho de timeout em tempo real está testado |
| Concorrência massiva (mais de 2 abas) | NÃO EXECUTADO; só 2 abas simultâneas |

Classificação: determinísticos (limites, hashes, escopo, geometria, estados) = PASS; semânticos (teste cego) = PASS só contra servidor local, NÃO EXECUTADO com modelo real; segurança (escopo, chave composta, sem sessão) = PASS; regressão = PASS.

## 5. Contagem real de STL e GLB gerados e reabertos

| Etapa | STL gerados | STL reabertos | GLB gerados | GLB reabertos |
|---|---|---|---|---|
| Fixture, por dente (perfil EXP, 4 + 4) | 4 | 4 | 4 | 4 |
| Fixture de uma rodada (2 dentes: 11 e 21) | 8 | 8 | 8 | 8 |
| Fluxo integrado (teste "fluxo integrado"): gravados por `registrarExame` e `registrarResultado3d` | 8 | 8 | 8 | 8 (reaberto pelo manifesto: 4 + 4 do dente 11) |
| Perfil legado (4 + 2) | não gerado por esta entrega; preservado, coberto pelos testes R3 existentes (passam) | | | |

Os valores da fixture vêm do contador do próprio código (`contagem`), conferido em execução. Cada rodada de teste gerou uma fixture de 8 + 8.

## 6. Por papel: serviço, recibo, uso, duração, custo, teste cego

| Papel | Serviço e modelo configurado | Rodada real | Recibo | Uso | Duração | Custo | Teste cego real |
|---|---|---|---|---|---|---|---|
| Visão | Gemini `gemini-4-neon` | BLOQUEADA: sem limite autorizado e cota não verificada | nenhum | nenhum | nenhuma | zero | NÃO EXECUTADO |
| Projeto | Anthropic `claude-sonnet-5-6` | BLOQUEADA, mesmo motivo | nenhum | nenhum | nenhuma | zero | NÃO EXECUTADO |
| Auditoria | OpenAI `gpt-6.1-sol` | BLOQUEADA, mesmo motivo | nenhum | nenhum | nenhuma | zero | NÃO EXECUTADO |

Integrações presentes no ambiente (apenas presença, sem ler valores): Anthropic, Gemini, OpenAI e OpenRouter, com chave e endereço. Presença não prova cota nem saldo.
Resposta ao teste cego contra o servidor local (tubulação, não modelo): defeito no 11 apontado como 11; defeito movido para o 21 apontado como 21; ruído alto gerou abstenção; oclusão manteve o 11.

## 7. Para liberar a rodada real (decisão do Dr. Caio)

1. Cadastrar em `odonto_ia_limites` a linha da clínica com `teto_custo_usd`, `custo_max_chamada_usd`, `teto_chamadas`, `autorizado_por` e `ativo = true`.
2. Informar preços por milhão de tokens em `odonto_ia_config` (sem preço, o custo fica "não informado" e o limite usa o máximo por chamada).
3. Conferir a cota de cada serviço. O código não compra crédito.
4. Disparar `POST /odonto/ia/rodadas` com `casoChave` e `fdi` de uma ordem sintética.

## 8. Limites conhecidos (declarados)

1. Servidor local de IA decide o que "vê" com código meu: não é evidência de capacidade de modelo.
2. A reconciliação só oferece "descartar" (libera nova tentativa); a reserva de custo da chamada incerta permanece, por cautela.
3. Dente da fixture do teste cego restrito a 11 e 21 (regiões da foto sintética).
4. O manifesto EXP lê os papéis da rodada; ambiente sem a migração continua no caminho legado (tolerante).
5. Regressão "10/25": PRECISO VERIFICAR.

## 9. Reversão

```
UPDATE odonto_ia_limites SET ativo = false;   -- bloqueia toda chamada real (sem linha ativa já é o padrão)
UPDATE odonto_ia_config SET ativo = false;    -- nenhum papel com serviço
```
Código: restaurar os arquivos de `generated-artifacts/px-e1-24f/ponto-reversivel-pre-24f/` (SHA256.txt confere) e remover os arquivos novos listados na seção 2. Nada foi apagado do banco; tabelas novas podem ficar sem uso.
