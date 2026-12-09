---
name: PAXMKT licença canônica
description: regra única de acesso do PAXMKT (geral + módulo) e armadilhas numéricas corrigidas
---
Acesso efetivo = licença geral ativa E submódulo listado E estado do módulo "ativo", lido na mesma transação sob cadeado consultivo por empresa (leitura compartilhada, alteração exclusiva).
**Why:** a v1 só olhava o módulo e o painel só a licença geral; revogar uma deixava a outra aberta.
**How to apply:** toda rota de dados usa comProduto/exigirModuloAtivo; mudança de módulo nunca reativa revogação do dono (coluna revogada_pelo_dono). IDs bigint trafegam como texto; valores em reais só com centavos inteiros; janela de agenda de N dias é inclusiva (N=1 = hoje).
