---
name: PAXMKT painel v1.1 decisões
description: Decisões duráveis do painel PAXMKT no PAXMED (Credits, Kaizen, agenda, licença)
---
Credits do PAXMKT é livro próprio append-only (sem saldo, sem custódia), NÃO reutiliza paxcare_credits_*.
**Why:** a carteira PAXCARE é B2C por conta de cliente e bloqueia ambiente real; PAXMKT cobra clínicas. Misturar duplicaria semântica de saldo.
**How to apply:** lançar só pelo dono, com chave idempotente; estorno integral e único; nunca somar float.

Kaizen: propostas por regra determinística; aprovar só autoriza (sem conector, nada é executado); decisão imutável por gatilho no banco.
Agenda: leitura agregada por função SECURITY DEFINER (paxmkt_app não acessa sessions); sem atribuição a campanha.
Pedido de ativação do 1º módulo nunca revoga a licença do produto (bug achado em revisão).
Revisor independente já achou falhas reais em cada onda: sempre rodar antes de homologar.
