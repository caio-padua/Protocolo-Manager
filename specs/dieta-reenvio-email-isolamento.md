# Reenvio de dieta: isolamento do endereço alternativo

## Objetivo
Comprovar que reenviar um plano para outro endereço não modifica o cadastro do cliente.

## Requisitos e definição de pronto
1. Executar a rota real de reenvio com sessão sintética válida e endereço diferente do cadastro.
2. Executar os UPDATEs reais via Drizzle em PostgreSQL descartável.
3. Consultar o banco após a resposta e comprovar que `clients.email` ficou intacto e
   `dieta_planos_emitidos.email_destino` contém o endereço alternativo, com estado `sent`.
4. Confirmar que o provedor recebeu o destino alternativo e o arquivo esperado.
5. Preservar o cadastro inteiro e os planos de controle de outro cliente e outra clínica.

## Impacto e limites
Somente teste de regressão e esta especificação; sem alteração de rota, contrato,
esquema de produção ou interface. Nenhum envio externo ou acesso a banco configurado.
Autenticação e resolução clínica reais continuam executadas com leituras sintéticas
da suíte existente. Apenas as escritas usam o PostgreSQL descartável; portanto este
teste comprova persistência e isolamento das escritas, não integração completa da autenticação.

## Falhas previstas
| Risco | Barreira e evidência |
|---|---|
| UPDATE acidental em clients | Comparação da linha completa antes/depois e da tabela passada ao UPDATE |
| Destino alternativo não persistido | SELECT após reenvio e conferência do destinatário do provedor |
| UPDATE sem filtro atinge outros planos | Linhas de controle comparadas antes/depois |
| E-mail real ou alteração de dados reais | Provedor simulado, PostgreSQL próprio sem escuta de rede e limpeza em finally |

## Verificação
Executar `pnpm --filter @workspace/api-server exec vitest run src/tests/dieta-pdf-security.test.ts --maxWorkers=1`.
Captura visual e reinício da aplicação não se aplicam: nenhuma tela nem código de execução foi alterado.

## Evidência obtida
Comando acima executado: **24 testes passaram**, incluindo o novo cenário com
PostgreSQL descartável (1 arquivo aprovado).

| Nível | Esperado | Obtido |
|---|---|---|
| Requisição | Reenvio aceito | Resposta 200 com destino alternativo |
| Dado | Cadastro preservado | Todas as linhas de clients idênticas antes/depois |
| Dado | Plano registra novo destino | Destino alternativo, estado sent, profissional e data gravados |
| Isolamento | Outros planos preservados | Linhas de outro cliente e outra clínica idênticas antes/depois |
| Provedor simulado | Um envio ao destino alternativo | Uma chamada com destinatário e anexo esperados |
| Execução | Sem falha inesperada | Suíte encerrada com sucesso |

Não houve envio externo; esta evidência não comprova entrega real pelo Gmail.
