---
name: PAXMKT base — licença própria e guarda estrita
description: decisões do módulo PAXMKT (marketing) desacoplável dentro do PaxMed
---
PAXMKT usa tabela própria de licença (sem linha = bloqueado) e guarda própria sem atalho de dono da plataforma.
**Why:** moduloGuard legado libera tudo quando modulos_ativos está vazio (todas as 13 clínicas estão vazias) e o dono nunca é bloqueado.
**How to apply:** novo módulo comercial = tabelas `<modulo>_*` com empresa_id, guarda fail-closed (503), sem tocar tabelas existentes; no teste, requireCollaborator é simulado (tenantContext real não é provado).
Pendente: RLS, produção, cobrança real, consumo do acesso "cliente".
