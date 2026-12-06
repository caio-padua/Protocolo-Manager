---
name: Assinatura multiclínica — isolamento e limites
description: empresa_id nas solicitações de assinatura, marca por clínica, e o que ainda falta (token por clínica, A1 por empresa, webhook por empresa)
---
Solicitação de assinatura grava empresa_id a partir do CADASTRO do cliente; rotas usam requireMessageClinic e devolvem 404 uniforme para outra clínica.
**Why:** o envio, a linha do tempo e o PDF eram globais; a ZapSign real da empresa 5 estava exposta a qualquer colaborador.
**How to apply:** nova rota de assinatura = requireMessageClinic + filtro empresaId; nunca confiar em empresaId do corpo. Modelos com empresa_id NULL são da plataforma.
Decisão do CEO: manter o fallback global de certificado com aviso no registro do servidor em cada assinatura PAdES que o utilizar; não interromper o fluxo nem afirmar que o titular pertence à clínica.
Pendente: token ZapSign ainda global (cofre zapsign.token, atribuir à empresa 5), webhook sem empresa própria, A1 por empresa e tela por empresa.
Testes com Postgres descartável usam a mesma porta: rodar com --no-file-parallelism. ZAPSIGN_BASE_URL de produção no DEV bloqueia escrita (testes de reenvio precisam apontar o sandbox).
