---
name: PaxCare cofre e vínculos
description: Princípios do cofre do paciente e do compartilhamento por clínica
---
O cofre pertence ao paciente; a clínica lê só o que o paciente compartilhou com ELA, checado a cada leitura, e a revogação vale na leitura seguinte.
**Why:** isolamento multiclínica e consentimento do paciente.
**How to apply:** alteração de consentimento deve ser parcial por categoria (nunca substituir o objeto inteiro a partir de estado da tela) para que pedidos simultâneos não restaurem permissão retirada; tipo de arquivo por bytes; remoção lógica.

## Upload por ÁREA → NATUREZA → TIPO e liberação por clínica
Todo envio do cliente passa por uma porta única no servidor (catálogo válido + selo de conferência + termo assinado); a rota antiga de upload não aceita mais envio sem selo. A clínica só lê item do cliente se houver liberação ativa (clínica × área × natureza), conferida a cada leitura, sem cache; item enviado pela própria clínica é sempre dela. Padrão do envio: liberar só à clínica de origem; liberar a outra exige vínculo PaxCare ativo.
**Why:** o CEO exigiu que exame odontológico não apareça à equipe médica sem liberação do cliente, e que prescrição/atestado/pedido/comprovante nunca sejam "exame".
**How to apply:** nova rota que lista ou baixa item do cofre deve usar `visivelParaEmpresa`. Testes antigos de upload precisam mandar o selo. Specs e2e da Área do Cliente entram pela tela (`e2e/_apoio/entrar-area.ts`); a entrada por `preview_id` não existe mais e 8 specs antigos ainda a usam (quebrados antes deste trabalho). Liberação é por natureza, não por tipo.
