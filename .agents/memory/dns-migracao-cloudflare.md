---
name: Migração de DNS para Cloudflare (domínio clínico)
description: regras da troca do provedor DNS autoritativo mantendo o registro no Registro.br
---
Só domínio vinculado a empresa e não tecnológico entra; token do Cloudflare só do cofre (tela Domínios > credenciais > Cloudflare: api_token e account_id).
Domínio .br com DNSSEC: remover o DS no Registro.br ANTES de trocar os servidores de nomes; NS e DS são ação humana (sem API).
MX/SPF do Zoho só se aplicam com região do Zoho confirmada e autorização por grupo (mx, spf); DKIM e verificação só vêm do Zoho.
**Why:** o CEO exigiu escopo estrito, nada inventado e nenhum registro sobrescrito sem auditoria.
**How to apply:** preparação não depende de chaves; criação real de zona e registros espera token válido.
