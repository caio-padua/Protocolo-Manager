# Contrato PAXMKT v1 — implementado conforme o pacote do Lovable (09/12/2026)

Fonte: `PAXMKT_Pacote_Replit` (02-contrato-api-v1.md, openapi-paxmkt-v1.yaml, exemplos-json). Sem segredos neste documento.

## Endereço
`PAXMKT_MANAGER_URL` = `https://<origem-de-homologação>/api` (o PAXMKT acrescenta `/paxmkt/v1`). Não pode ser paxmed.com.br.
Base provisória HOJE: domínio de desenvolvimento do Replit (muda e dorme). URL estável exige implantação separada (pendente de ordem).

## Credencial
Segredo `PAXMKT_SERVICE_KEY` (16+ caracteres) no cofre do Replit; o mesmo valor vai em `PAXMKT_MANAGER_SERVICE_KEY` no Lovable. Chave ausente/curta = 503 (falha fechada).

## Ordem de checagem em toda chamada
chave de serviço (403) -> `X-Paxmkt-Contract: v1` (400) -> sessão relida no banco (401) -> vínculo com a empresa (403/404) -> papel (403).

## Rotas (todas sob /api/paxmkt/v1) — todas implementadas
| Chamada | Estado |
|---|---|
| POST /session (login), DELETE /session (204), GET /session | real; login reaproveita o login oficial (bloqueio por tentativas e auditoria) |
| GET /organizations, GET /organizations/:id | real |
| POST /organizations/:id/modules/:module/activation-requests | real; 201 "solicitado"; repetição 409 |
| PUT /organizations/:id/modules/:module/license | real; só equipe PAXMKT |
| GET .../sources | catálogo; TODAS "desconectada" (nenhum conector simulado) |
| GET .../growth-plan | lista vazia (não há plano real cadastrado) |
| GET .../modules/:module/metrics | `{figures: []}` (sem fonte conectada) |
| GET .../subscription | módulos que cobram, mensalidade calculada no servidor (10% para 2 ou 3; 18% para 4), faturas vazias |
Envelope `{data, origin:"manager", updatedAt}`; o login responde `{token, expiresAt}` sem envelope.

## Suposições a confirmar pelo Dr. Caio (o pacote também as lista como pendentes)
- Papéis de cliente: administrativo = titular na empresa de origem e gestor nas vinculadas; demais = colaborador.
- Papel corporate: só o dono da plataforma (proprietario). Comercial, operações, financeiro e leitura ainda sem usuários.
- ids de empresa são os números reais, em texto ("1", "2"...).
- Origem Lovable: prévia `id-preview--dd5c69b0-...lovable.app` já liberada no CORS; a publicada (paxmkt.lovable.app) só entra após confirmação.
  (As chamadas do PAXMKT são servidor a servidor, sem Origin; o CORS não as afeta.)
- Preços e desconto ficam em tabela versionada (`paxmkt_precos`, `paxmkt_descontos`, versão 2026-12-v1).

## Rotas anteriores
`/api/paxmkt/licenca`, `/entrada`, `/perfil`, `/acessos`, `/categorias` permanecem. A licença por módulo (5 estados) é a fonte única; a tabela anterior é mantida em sincronia.
