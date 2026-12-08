# PAXCARE Credits — evidências e pendências

Data: 07/12/2026.

## Estado

**EM CONSTRUÇÃO. Não é produto pronto nem homologado.**

O código novo da carteira não está ligado às rotas, à tela, ao Asaas ou à mensageria. A migração existe como arquivo, mas não foi aplicada à base da aplicação. O bloqueio de operações no ambiente real é explícito. Nenhuma cobrança real ou publicação foi realizada.

## O que foi construído

| Item | Evidência | Limite |
|---|---|---|
| Especificação | `specs/paxcare-credits-b2c.md` | Necessita evolução durante a integração. |
| Cotação isolada | `artifacts/api-server/src/lib/paxcare-credits-cotacao.ts` | Não comprova publicação da tarifa, aceite, margem do plano nem autorização; nenhum consumidor ligado. |
| Reservas isoladas | `artifacts/api-server/src/lib/paxcare-credits-carteira.ts` | Sem criação ou recarga de carteira, rotas, integração e autenticação; não é carteira funcional para clientes. |
| Estrutura aditiva | `scripts/migrations/20261207_paxcare_credits_carteira_base.sql` | Aplicada somente em banco descartável de teste. |
| Segurança do plano existente | `artifacts/api-server/src/lib/paxcare-planos.ts` | Detecta chave repetida com quantidade diferente e serializa consumo contra cancelamento; não resolve identidade global e reversão da franquia. |

## Verificações

| Nível | Esperado | Obtido |
|---|---|---|
| Testes de cálculo, carteira e planos | Sem erros em dados sintéticos e banco descartável | 112 testes passaram em cinco arquivos. |
| Concorrência | Reserva concorrente não gasta saldo duas vezes; disputa de liquidação e liberação resulta em uma transição | Testado no banco descartável. |
| Isolamento | Identidade, entidade e ambiente distintos não compartilham reserva | Testado no nível da biblioteca e do banco descartável; rotas autenticadas ainda não existem. |
| Histórico | Alteração, exclusão e truncamento de movimentos recusados | Testado no banco descartável. |
| Operação real | Não movimentar carteira real | A biblioteca recusa ambiente real; sem rotas ou recarga implementadas. |
| Revisão independente | Revisão da base e das correções, com falhas corrigidas | Aprovada apenas para os componentes isolados examinados; não é aprovação do produto. |
| Verificação de tipos do servidor | Sem erros | Não passou por erros em `area-paciente-medicacoes.ts`; sem erros reportados para os arquivos novos e `paxcare-planos.ts`. |
| Servidor de desenvolvimento | Reiniciar após alterar o plano existente | Iniciado e escutando; avisos de desenvolvimento presentes nos registros. |
| Visual | Interface de créditos em computador e celular | Não existe ainda. Captura da Área do Cliente mostrou somente a tela de identificação, sem acesso autenticado. |

Comando executado:

```text
pnpm --filter @workspace/api-server exec vitest run src/tests/paxcare-credits-carteira-postgres.test.ts src/tests/paxcare-credits-cotacao.test.ts src/tests/paxcare-consumo-validacao.test.ts src/tests/paxcare-consumo-postgres.test.ts src/tests/paxcare-banco-isolado.test.ts --maxWorkers=1
```

## Pendências impeditivas

1. Identidade global PAXCARE: demonstrar a associação segura entre os cadastros locais e a conta, inclusive revogação, antes de acessar saldo ou contratar por canais diferentes.
2. Entidade jurídica e conta recebedora: configurar e comprovar o vínculo do ambiente de testes; não presumir que uma clínica é a entidade credora PAXCARE.
3. Integração transacional com assinatura, franquia e reversão; troca de plano segura e aceite versionado.
4. Tarifas, custos, margem, orçamento, reservas vinculadas ao serviço e conciliação.
5. Cobrança de teste Asaas, código PIX, confirmação autenticada, conciliação e testes reais no ambiente de testes. PIX significa pagamento instantâneo brasileiro.
6. Rotas protegidas, Área do Cliente, extrato, filtros, exportação, gráficos, simulador e administração.
7. Integração e regressão do atendimento e CAM Voice sem impedir assistência essencial ou acesso a documentos próprios.
8. Revisão independente da solução completa, testes de ponta a ponta, isolamento por cliente e entidade, testes visuais em computador e celular e relatório final de evidências.
9. Dinheiro real continua proibido até validação jurídico-contábil formal, identificação do credor e autorização expressa; aprovação da etapa técnica não substitui esses requisitos.
