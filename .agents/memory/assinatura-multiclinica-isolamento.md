---
name: Assinatura multiclínica — isolamento e limites
description: empresa_id nas solicitações de assinatura, marca por clínica, e o que ainda falta (token por clínica, A1 por empresa, webhook por empresa)
---
Solicitação de assinatura grava empresa_id a partir do CADASTRO do cliente; rotas usam requireMessageClinic e devolvem 404 uniforme para outra clínica.
**Why:** o envio, a linha do tempo e o PDF eram globais; a ZapSign real da empresa 5 estava exposta a qualquer colaborador.
**How to apply:** nova rota de assinatura = requireMessageClinic + filtro empresaId; nunca confiar em empresaId do corpo. Modelos com empresa_id NULL são da plataforma.
Decisão do CEO: manter o fallback global de certificado com aviso no registro do servidor em cada assinatura PAdES que o utilizar; não interromper o fluxo nem afirmar que o titular pertence à clínica.
Direção comercial informada em 06/12/2026: a plataforma paga a conta central do provedor e os custos adicionais; cada envelope e documento ficam atribuídos à clínica licenciada, que não recebe acesso administrativo nem credencial do provedor. A cobrança da clínica combina licença/módulo e preço definido pela plataforma por emissão, com margem própria. Instituto Pádua usa a mesma conta central, mas é isento da cobrança comercial externa; seus custos continuam na operação central.
**Why:** o serviço jurídico é operado e financiado centralmente, mas o documento precisa identificar a clínica licenciada como sua origem.
**How to apply:** separar conta/credencial do provedor, atribuição do envelope à clínica, identidade do signatário e faturamento por clínica; nunca tratar metadado do provedor como prova isolada de titularidade jurídica.
Pendente: proteger todas as rotas de configuração central da ZapSign; registrar empresa e trilha de custo em eventos; webhook sem empresa própria; A1 por empresa e tela de administração por clínica.
Testes com Postgres descartável usam a mesma porta: rodar com --no-file-parallelism. ZAPSIGN_BASE_URL de produção no DEV bloqueia escrita (testes de reenvio precisam apontar o sandbox).
