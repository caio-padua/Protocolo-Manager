# Contrato PAXMKT v1 (adaptador para o Lovable) — versão 1, 09/12/2026

Sem segredos. Base de homologação PROVISÓRIA (HTTPS, exige login): endereço de desenvolvimento do Replit + `/api/paxmkt/v1`.
Não é ambiente estável: o endereço muda e dorme. Ambiente estável exige implantação separada (decisão do proprietário).

## Autenticação
`Authorization: Bearer <token do colaborador>`, obtido pelo login existente em tempo de execução (nunca embutido no front).
`x-empresa-id: <id>` seleciona a organização; o servidor valida o vínculo. Sem login = 401.

## CORS
Lista fechada, sem curinga. Origem não listada = 403 `{"error":"Origem não permitida."}` (inclui preflight).
Permitidas para este contrato: prévia `https://id-preview--dd5c69b0-eb7e-410a-bc05-525f1847a2a4.lovable.app`. A origem publicada só entra após confirmação (variável `ALLOWED_ORIGINS`).

## Rotas
| Rota | Estado | Resposta |
|---|---|---|
| GET /session | real | version, authenticated, role=corporate, professionalId, organizationId, permissions{manageLicense, manageAccess}, license{state, modules} |
| GET /organizations | real | items[{id, name, license{state, modules}}]; só vinculadas (dono: todas ativas) |
| GET /organizations/:id | real | idem; sem vínculo, inativa ou inexistente = 404 |
| GET /license | real | organizationId, state, modules[{id,name,included,status=under_construction}] |
| GET /sources, /growth-plan, /metrics, /subscription | licença exigida (403 sem) | state=not_connected, sem dado inventado |
| ANY /activation-requests, /plan-requests | 501 | code=not_implemented |

`license.state`: `active` | `blocked` (nunca contratada) | `revoked`.
Papéis: `corporate` (profissional logado). `cliente` final usa a sessão da Área do Cliente e NÃO é atendido por este login (pendente).
Rotas anteriores (`/api/paxmkt/licenca`, `/entrada`, `/perfil`, `/acessos`, `/categorias`) permanecem.

## IMPEDIMENTO
O contrato v1 do projeto Lovable (dd5c69b0) não está no repositório nem nos repositórios GitHub acessíveis. Os formatos acima são de autoria do servidor, não cópia do Lovable. Falta receber o contrato do Lovable para harmonizar nomes e campos.
