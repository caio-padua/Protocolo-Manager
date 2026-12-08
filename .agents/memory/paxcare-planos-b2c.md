---
name: PaxCare planos B2C
description: Decisões duráveis dos planos do paciente
---
- Previa do administrador nunca acessa rotas do paciente no PaxCare (credencial distinta).
- Assinatura do app é separada do PAM da clínica.
- Plano nasce vazio: nenhum valor comercial inventado.
- Aceite vale para a oferta completa exibida; qualquer mudança de condição exige novo aceite.
- Medição de franquia existe como motor, mas não está ligada a nenhuma operação real do paciente; cobrança real não integrada.
**Why:** revisão apontou aceite sobre texto parcial e medição sem uso real.
**How to apply:** ao ligar uma operação opcional tarifada, verificar as condições antes da execução e usar chave de idempotência. Nunca condicionar atendimento essencial ou documentos próprios ao saldo.

## Entidades e recursos pré-pagos

PAXMED e PAXCARE são empresas distintas. A conta PAXMED pode ser preparada para testes, mas não deve receber dinheiro real do PAXCARE sem validação jurídico-contábil formal, identificação do credor e autorização expressa.

**Why:** o titular do dinheiro e o recebedor precisam ser identificados, sem misturar patrimônio ou conciliação entre empresas.

**How to apply:** registrar a entidade recebedora em cada transação, separar contas e ambientes e não transferir saldos apenas por alterar a configuração.
