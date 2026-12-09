# PAXMKT — Etapa 2: entrada na navegação e Central (09/12/2026)

Escopo: SOMENTE front-end. A API da etapa 1 (commit 1a8614c7) foi reaproveitada sem alteração.

## O que existe
- Menu lateral: grupo "PAXMKT" > "Central PAXMKT" (/paxmkt). Visível a quem está logado; é só navegação.
- Rota /paxmkt dentro de CollaboratorGate (sem login = tela de login).
- Tela `pages/paxmkt/index.tsx`: consulta GET /api/paxmkt/licenca; se contratado, consulta GET /api/paxmkt/entrada. Decisão em `lib/paxmkt-acesso.ts` (falha fechada).
- Estados: verificando, não contratado, bloqueado por erro (com "Tentar novamente"), licença ativa. Os quatro módulos sempre com selo "Em construção"; nenhum botão de abrir módulo.

## Autorização
Toda decisão é do servidor (login + licença da empresa selecionada + isolamento por empresa_id). O front só exibe. Erro, 401, 403, 5xx, rede ou corpo inválido = bloqueado.

## Limites
- Não verifiquei visualmente a tela logada (o navegador de captura não faz login); verifiquei a lógica por teste e o acesso direto sem login.
- Menu aparece para todos os logados (nome do produto não é dado sensível); o conteúdo só com licença.
- Sem RLS ainda.

## Próxima etapa proposta (não iniciada): RLS
Ativar RLS nas 5 tabelas paxmkt_* com política por empresa_id (variável de sessão por requisição), testar com papel de banco sem privilégio de dono, antes de qualquer dado real. Depois, em etapa separada: tela do dono para conceder licença.
