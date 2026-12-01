# Histórico: recuperação automática com a mesma instância entre médicos

## Objetivo
Estender a matriz de recuperação após erro 500 ao harness existente, sem remontar o painel.

## Requisitos
1. Reutilizar os cenários de recuperação automática do médico, parametrizando cockpit e mesma instância, sem repetir envio ou consulta manual.
2. No harness, trocar somente professionalId pelo botão existente; manter cliente, escopo da clínica e demais propriedades do painel.
3. Carregar documento e pendência anteriores, provocar 500, avançar dez segundos com relógio controlado e reter o GET iniciado pelo intervalo.
4. Estabilizar sucesso ou 401 do médico atual antes de liberar sucesso ou 401 antigo, cobrindo as quatro combinações.
5. Comprovar identidade do elemento do painel antes e depois da troca e após a resposta atrasada.
6. Comprovar processamento do JSON antigo sem cancelamento, ausência de documentos, pendências e erros antigos, e preservação de seleção, canais e consentimento atuais.
7. Interceptar integralmente a API com dados sintéticos; exigir somente GET, uma navegação e offsets exatos.

## Impacto e falhas previstas
Somente testes e especificação mudam. O harness renderiza o componente real e mantém seu escopo de clínica inalterado; não testa autorização do servidor.

| Risco | Causa | Consequência | Barreira e teste |
|---|---|---|---|
| Alto | Remontagem mascara estado antigo | Falso positivo de isolamento | Identidade do elemento e harness sem key |
| Alto | Sucesso ou 401 anterior altera o médico atual | Exposição de dados ou perda de consentimento | Matriz 2×2, observador e comparação integral |
| Alto | Cancelamento evita chegada antiga | Falso positivo | Remover sinal e contar JSON processado |
| Alto | Intervalo dispara envio | Mensagem clínica duplicada | Bloquear escritas e exigir somente GET |
| Médio | Troca altera cliente ou clínica | Cobertura de cenário diferente | Botão muda só professionalId; conferir identidade sintética e URL |

## Pronto
Oito combinações (quatro existentes e quatro no harness) aprovadas no Chromium, sem POST, vazamento ou mudança de consentimento atual.

## Linhas vermelhas
Não alterar aplicação, harness, autenticação, contratos, dados reais ou provedores. Não publicar. Revisão independente pelo encerramento da tarefa.

## Estado
Os oito cenários passaram no Chromium antes de o painel ExamRequestHistoryPanel ser removido do projeto. Como o painel atual (ExamDocumentHistoryPanel) não tem professionalId, envio nem recarga automática, a parametrização "mesma-instancia" não foi mantida no spec principal; a refação sobre o painel atual está em tarefa separada.
