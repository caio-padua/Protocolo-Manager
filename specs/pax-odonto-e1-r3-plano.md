# PX-ODONTO-08-R3 — aditivo da ETAPA 1 (perfil EXP 4+4, GLB verificado, Kaizen preparado)

Escopo: só a ETAPA 1 (E1), só DEV, só dados sintéticos. Nada de E2 nem E3. Nada de produção, publicação, gasto, crédito, alteração de acesso ou dado real.
Estado: R3 entregue para homologação do Dr. Caio. Fabricação e saída clínica continuam NÃO autorizadas.

---

## 1. O que foi pedido e onde está

| Item | Pedido do Dr. Caio | Situação | Onde |
|---|---|---|---|
| 1 | Perfil EXP 4 STL + 4 GLB, legado preservado | FEITO e testado | `lib/odonto/manifesto.ts`, `manifesto-exp.ts`, `manifesto-tipos.ts` |
| 2 | Bug do GLB: limites mínimo e máximo falsos eram aceitos | CORRIGIDO e testado | `lib/odonto/glb-leitura.ts` |
| 3 | Kaizen: documentar tudo e preparar contratos, testes e métricas sem ativar fases | Documentado aqui; 6 módulos puros preparados, NÃO ativados | `lib/odonto/kaizen/` |
| extra | Defeito do E1 achado pelo teste de duas abas: aceite simultâneo gravava dois registros | CORRIGIDO (índice único + trava otimista) | `scripts/migrations/pax-odonto-e1-r3-aceite-serial.sql`, `lib/protetico/aceite.ts` |

---

## 2. Item 1 — perfil EXP (como funciona)

| Regra | Como é garantida |
|---|---|
| `perfil` omitido = legado (E1). Perfil desconhecido = 400. Nunca se adivinha o perfil pelo número de posições | `entradaValida` |
| Legado = 6 posições (STL1 a STL4, GLB1, GLB2). EXP = 8 posições (acrescenta GLB3 e GLB4). Nem uma a mais, nem uma a menos | lista fechada por perfil |
| EXP só funciona com interruptor global `perfil_exp_habilitado` = 1 E autorização da clínica em `odonto_manifesto_perfil_empresa`. Senão, 403 e nada é calculado | `exigirPerfilExp` |
| Sem downgrade: dente que já tem manifesto EXP não volta ao legado removendo posições (409) | `montarManifesto` |
| GLB1 leve vem do STL1. GLB2 superfícies vem do STL2. GLB3 projeto, margens e implantes vem do STL3. GLB4 apresentação vem do STL4 | `PAI_DO_GLB`; GLB gravado com `finalidade` + `origem_sha256` calculados pelo servidor |
| Só o STL4 é peça de fabricação. GLB nunca é peça | `peca_ativa` compara só o hash do STL4 |
| Mudança só visual (só GLB mudou) é distinguida de troca da peça (STL4 ou peça ativa do laboratório) | `classificarMudanca` |
| Cada IA fica ligada ao hash da própria entrada, à versão do contrato, ao modelo e, no projeto e na auditoria, ao hash da saída da IA anterior | `registrarSaidaIA`; verificações `papel_entrada_*` e `papel_cadeia_*` (só no EXP) |
| Superfície do GLB é comparada com a do STL de origem nos dois sentidos, não só a caixa | `distancia-superficies.ts` |
| Laboratório com vínculo desativado bloqueia a saída | verificação `laboratorio_ativo` (só EXP) |
| Aceite e avanço de etapa revalidam o arquivo na rota real, sem duplicar sob concorrência | `lib/protetico/aceite.ts`, `servico.ts` |

Fixado do E1 e não mexido: o selo do perfil legado tem exatamente as chaves do E1; registro do E1 e registro novo se reconhecem como repetidos nos dois sentidos (teste com cópia congelada do E1).

---

## 3. Item 3 — Kaizen: tudo o que existe, o que é só plano e o que falta

Regra desta seção: o que aparece como "preparado" é código puro e testado que NINGUÉM chama ainda. Nenhuma rota, nenhuma tela, nenhum job, nenhuma tabela. Ativar cada um exige ordem escrita do Dr. Caio.

### 3.1 Quadro geral

| # | Proposta do Kaizen | Estado | Arquivo | Para ativar falta |
|---|---|---|---|---|
| K1 | Três IAs com discordância por região e mapa de incerteza | PREPARADO (contrato + conta) | `kaizen/incerteza-regioes.ts` | Chamar as 3 IAs de visão em paralelo (custo real); tela de revisão só do trecho incerto; limites no banco |
| K2 | Revisão humana só do trecho incerto | PREPARADO (`fracaoParaRevisar`, regiões ordenadas) | idem | Tela |
| K3 | Recaptura parcial | PREPARADO (`recapturaParcial`: dente não visto pela maioria, ou confiança baixa unânime) | idem | Fluxo de captura que aceite pedido parcial |
| K4 | Crista e base da papila por contorno, linha editável, desfazer | PREPARADO (proposta + aplicação como UM passo do histórico da Linha Única) | `kaizen/papila-contorno.ts` | Contorno gengival vindo de segmentação real; botão na tela da Linha Única |
| K5 | Meta de -30% de edições no 11 e no 21 | MÉTRICA preparada; META NÃO MEDIDA | idem (`reducaoDeEdicoes`) | Casos reais antes e depois (mínimo de 20 casos por lado no valor de partida) |
| K6 | Checar espessura, raio da broca, acesso e material antes de fresar | PREPARADO (4 verificações; medida ausente bloqueia) | `kaizen/viabilidade-fresagem.ts` | Perfil de máquina em tabela; medir o menor raio côncavo e a folga de acesso no projeto; E2 chamar antes de fresar |
| K7 | Gêmeo digital de máquina, forno e retração por perfil | SÓ PLANO (seção 3.3) | — | Dados físicos medidos por máquina e por forno |
| K8 | Regressão geométrica independente da margem (distância nos dois sentidos + mapa de desvios com limites do perfil) | PREPARADO | `kaizen/regressao-geometrica.ts` (usa `compararSuperficies`) | Limites por perfil em tabela; peça aprovada anterior como referência |
| K9 | Desfechos acerto, ajuste e refação ligados à versão e à causa, sem "desconhecido" | PREPARADO (validação + resumo); TABELA NÃO CRIADA | `kaizen/desfechos.ts` | Criar a tabela (DDL em 3.4); tela de registro |
| K10 | Separar máquina de desenho | PREPARADO: a origem sai da causa do catálogo (desenho, máquina, material, clínica, captura) e o resumo conta cada uma à parte | idem | Tela |
| K11 | Aprendizado isolado por clínica; global só anonimizado e autorizado; consentimento revogável; calibração versionada sem retreino automático | PREPARADO como CONTRATO (funções puras). Nenhum treino, nenhuma gravação | `kaizen/aprendizado.ts` | Tabelas de consentimento e de calibração; decisão sobre base legal e termo de consentimento |

### 3.2 Valores de partida que hoje estão no código como argumento padrão (Zero Hardcode: precisam ir para o banco antes de ativar)

| Módulo | Valor de partida sintético | Observação |
|---|---|---|
| Incerteza | interseção sobre união mínima 0,5; dispersão de confiança 0,25; confiança mínima 0,5; mapa 8x8; 3 IAs | Limites são ARGUMENTO da função: o chamador futuro lê do banco |
| Papila | mínimo de 7 pontos na janela; altura mínima 0,2 mm | idem |
| Meta de edições | alvo 30%; amostra mínima 20 por lado; dentes 11 e 21 | idem |
| Fresagem | nenhum valor de máquina no código; perfil é argumento | idem |
| Regressão | limites por perfil são argumento | idem |
| Desfechos | catálogo de causas fechado e a origem de cada uma | Vira tabela com tela administrativa e botão de exclusão real (cadeado) em fase futura |
| Aprendizado | k mínimo 5; amostra mínima de calibração é argumento | idem |

Nenhum desses valores foi confirmado por laboratório ou por clínica. São de estudo sintético.

### 3.3 Só plano: gêmeo digital (máquina, forno, retração)

| Tema | Plano | Não construído porque |
|---|---|---|
| Máquina | Perfil por máquina com raio da menor broca, folgas e espessura mínima por material (já é o argumento de K6). Desvio medido entre peça fresada e peça projetada por máquina | Sem peça devolvida e escaneada não há medida |
| Forno e retração | Fator de retração por material, lote e forno, calibrado pela diferença entre a peça sinterizada escaneada e o projeto | Idem; retração é dado físico, não se inventa |
| Gêmeo digital | Simulação que prevê desvio antes de fresar usando os dois itens acima | Depende dos dois itens acima e de E2 |
| Regra | Nenhum gêmeo libera peça sozinho; resultado vira verificação do manifesto como as outras, e medida ausente bloqueia | — |

### 3.4 DDL planejada (NÃO APLICADA em nenhum banco)

```sql
-- PLANEJADO. Aplicar só com ordem escrita. Só acrescenta (gatilho), como protetico_caso_aceites.
CREATE TABLE odonto_peca_desfechos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  ordem_ref text NOT NULL, fdi integer NOT NULL,
  peca_versao integer NOT NULL CHECK (peca_versao >= 1),
  peca_sha256 text NOT NULL CHECK (peca_sha256 ~ '^[0-9a-f]{64}$'),
  selo_manifesto text NOT NULL CHECK (selo_manifesto ~ '^[0-9a-f]{64}$'),
  desfecho text NOT NULL CHECK (desfecho IN ('acerto','ajuste','refacao')),
  causa text, origem text CHECK (origem IN ('desenho','maquina','material','clinica','captura')), descricao text,
  registrado_por integer NOT NULL, criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((desfecho = 'acerto' AND causa IS NULL) OR (desfecho <> 'acerto' AND causa IS NOT NULL AND origem IS NOT NULL)),
  CHECK (causa IS NULL OR lower(causa) NOT IN ('desconhecido','desconhecida'))
);
CREATE INDEX ON odonto_peca_desfechos (empresa_id, ordem_ref, fdi, peca_versao);
-- + gatilho que bloqueia UPDATE e DELETE (só acrescenta) e isolamento por empresa_id em toda consulta.
```

Aprendizado: tabelas `odonto_aprendizado_consentimento` (empresa_id, concedido_em, revogado_em, quem) e `odonto_calibracoes` (versão, escopo, empresa_id nulo no global, estado, aprovada_por). Também planejadas, não criadas.

### 3.5 Não confundir

| Afirmação | Verdade |
|---|---|
| "O Kaizen está ativo" | NÃO. Nada chama os módulos |
| "A meta de -30% foi atingida" | NÃO medida. Só a conta existe |
| "As 3 IAs foram comparadas" | NÃO. A conta existe e foi testada com saídas sintéticas; nenhuma IA real foi chamada |
| "Há aprendizado global" | NÃO. Só as regras que ele teria de obedecer |

---

## 4. Limitações declaradas do R3

| # | Limitação |
|---|---|
| 1 | Tolerâncias do EXP (GLB1 0,5 mm e GLB2 0,2 mm de superfície; GLB3 e GLB4 cobertura 0,2 mm; excesso de caixa 10 e 60 mm) são valores sintéticos a confirmar com o laboratório. Ficam em `odonto_manifesto_parametros` |
| 2 | Tela administrativa desses parâmetros NÃO existe. Mudança hoje é por SQL |
| 3 | As IAs são registradas por ORDEM (caso_chave = ordemRef), não por dente. Executar de novo uma IA da ordem muda o selo de todos os dentes da ordem. A independência do dente 46 em relação a uma V2 do 11 vale quando a IA não é reexecutada |
| 4 | Comparação de superfície testada em malhas sintéticas pequenas. Desempenho em escaneamento real grande NÃO foi medido; o orçamento de triângulos e amostras é parâmetro e, acima dele, o resultado é "não medido" e bloqueia |
| 5 | A meta comercial de economizar 7 dias até o aceite clínico continua sem cronômetro definido |
| 6 | Nenhuma prova visual (tela com login) foi feita para o aceite; a prova do aceite é por rota real com banco isolado |
| 7 | `conferirSaida` continua não ligado à fabricação. Isso é a E2 |

---

## 4.1 Defeito do E1 achado pelo R3 (aceite simultâneo) e a lição

| Passo | O que aconteceu |
|---|---|
| Achado | Dois cliques iguais no mesmo instante gravavam DOIS registros de aceite do mesmo dente. A conferência "essa decisão já vale?" e a gravação eram duas instruções separadas |
| Primeira correção | Índice único em (caso, dente, id do registro anterior). Reduziu, mas o teste ainda gravou 4 e 5 registros |
| Causa da falha da primeira correção | O "id do anterior" era calculado DENTRO da instrução de gravação, quando o clique rápido já enxergava o registro do outro. Os dois ficavam com anteriores diferentes e o índice não os barrava |
| Correção final | O "id do anterior" é lido ANTES da conferência de vigência e gravado junto. Quem decidiu olhando o mesmo estado que outro clique já mudou falha no índice e recebe o registro do primeiro (mesma decisão) ou 409 `decisao_simultanea` (decisão diferente) |
| Prova | Teste com barreira no limite do banco: 8 pedidos iguais só gravam juntos depois que todos passaram pelas conferências; resultado 1 registro (um 201 e sete 200 repetido). Aceita contra recusa no mesmo instante: um 201 e um 409. Mutação que anula o id do anterior derruba o teste |
| Lacuna achada na própria prova | Uma mutação (id do anterior sempre 0) sobreviveu: nenhum teste fazia decisões EM SEQUÊNCIA no mesmo dente pela rota real. Teste acrescentado (aceita, recusa, aceita de novo = 3 registros em cadeia) e a mutação passou a morrer |

---

## 4.2 Provas executadas (logs reais em `docs/auditoria/px-odonto-08-r3/logs/`)

| Prova | Resultado |
|---|---|
| Suíte api-server `odonto` + `protetico` (25 arquivos) | 533 de 533 PASS |
| `odonto-r3-glb` (leitor de GLB) | 60 PASS; ANTES da correção (leitor antigo): 23 PASS e 37 FAIL |
| `odonto-r3-superficie` | 14 PASS |
| `odonto-r3-perfil-exp` | 47 PASS; ANTES da correção do aceite: 44 de 45 (a falha era o aceite simultâneo gravando 2 registros) |
| `odonto-r3-kaizen` | 41 PASS |
| E1 congelado (`odonto-e1-manifesto`, `-elo-aceite`, `-ia`, `-stl`) | PASS (dentro das 533 acima) |
| tsc api-server, tsc padcom, `typecheck:libs` | os três saem com código 0 |
| Padcom, pasta `odonto` | 133 PASS, 4 ignorados, 2 FAIL em `matrix.test.ts` (já vermelhos antes do R3, arquivo não tocado) |
| API reiniciada | `/api/healthz` 200; rotas protegidas sem sessão respondem 401 |
| Teste de mutação | 19 quebras propositais; log em `logs/mutacao.txt` |

Não executado: revisão independente por outro agente (não acionada, só com pedido do Dr. Caio; houve auto-revisão e teste de mutação); prova visual com login; teste com malha de escaneamento real; qualquer IA real; produção.

---

## 5. Reversão

| O quê | Como |
|---|---|
| Desligar o perfil EXP para todos | `UPDATE odonto_manifesto_parametros SET valor = 0 WHERE chave = 'perfil_exp_habilitado'` (já nasce em 0) |
| Desligar o EXP de uma clínica | `UPDATE odonto_manifesto_perfil_empresa SET ativo = false WHERE empresa_id = <id>` |
| Voltar a aceitar GLB inválido no envio | `UPDATE odonto_manifesto_parametros SET valor = 0 WHERE chave = 'glb_recusar_invalido_no_envio'` |
| Desligar a trava do aceite simultâneo | `DROP INDEX protetico_aceite_fdi_cadeia_uq` (a coluna `anterior_id` pode ficar) |
| Voltar o código | Ponto reversível em `generated-artifacts/px-odonto-08-r3/ponto-reversivel-pre-r3/` (patch, arquivos novos do E1, SHA256) |
| Kaizen | Nada a reverter: nenhum código o chama |

Nada foi apagado. Colunas e parâmetros novos são aditivos e repetíveis.

RESUMO EM 1 LINHA: o R3 entrega o perfil EXP 4+4 com legado intacto, o GLB verificado e um Kaizen preparado e desligado, e deixa claro o que é plano, o que é código parado e o que ainda precisa de medida real.
