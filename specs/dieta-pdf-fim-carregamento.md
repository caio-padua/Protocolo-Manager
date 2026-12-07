# Dieta — encerramento do estado de geração do PDF

## Objetivo
Confirmar que o aviso de geração e o spinner não permanecem após sucesso ou falha.

## Requisitos
1. Antes da geração, o aviso e o spinner do botão não existem.
2. Enquanto a resposta estiver pendente, o aviso aparece e o botão mostra spinner e fica desabilitado.
3. Após receber o PDF e abrir a nova aba em uma URL blob, ambos desaparecem e o botão volta ao texto normal.
4. Após erro HTTP 504 ou falha de rede, ambos desaparecem, o erro aparece e o botão volta a permitir ação.
5. Cobrir desktop e celular com respostas sintéticas e sem envio externo.

## Impacto e limites
Somente testes do fluxo existente em `e2e/dieta-pdf-preview.spec.ts`.
Sem alteração de tela, contratos, autenticação, banco, cálculo nutricional ou serviços externos.
O teste usa a página real, com autenticação e respostas de API simuladas somente no navegador.

## Falhas previstas
| Falha | Barreira e evidência |
|---|---|
| Resposta rápida demais esconde estado intermediário | Reter a resposta até verificar aviso e spinner |
| Spinner permanece após conclusão | Verificar ausência do SVG animado no botão restaurado |
| Aviso permanece após erro | Verificar remoção do painel e mensagem de erro |
| Sucesso simulado sem entrega à aba | Esperar navegação da nova aba para URL blob |
| Dependência de dados reais ou envio acidental | Reutilizar mocks e não acionar confirmação de e-mail |

## Pronto
Os três desfechos passam em desktop e celular. Registrar comando, resultados e limitações.
Banco, isolamento multiempresa e geração real com IA não se aplicam: nenhuma regra de autorização ou persistência é alterada.

## Evidência da execução

Comando: `pnpm exec playwright test e2e/dieta-pdf-preview.spec.ts --workers=1`

Resultado: **9 testes aprovados**, incluindo os seis cenários novos (sucesso, 504 e rede em desktop e celular)
e os três testes existentes de prévia, popup bloqueado e janela de jejum.

| Nível | Esperado | Obtido |
|---|---|---|
| Interface em execução | Aviso e spinner presentes apenas durante a requisição | Aprovado nos seis cenários |
| Entrega simulada | Nova aba navega para blob antes de verificar fim do carregamento | Aprovado em desktop e celular |
| Erros simulados | Mensagem de erro, aba em branco fechada e botão restaurado | Aprovado para 504 e rede |
| Regressão | Fluxos existentes continuam funcionando | Três testes aprovados |
| Visual estático | Página renderiza | Captura de `/dieta` conferida; estados dinâmicos verificados pelo Playwright |
| Logs | Frontend inicia | Vite iniciou; chamadas auxiliares sem mock falharam porque a API local estava parada |
| Dados e serviços externos | Nenhum dado clínico ou envio real | Emissão e confirmação interceptadas no navegador |

Não foi necessário alterar o componente: o estado `isPending` existente já encerra corretamente nos cenários exigidos.
A execução não homologa geração real com IA, disponibilidade da API, timeout local de 125 segundos
nem interrupção durante leitura do corpo binário. Temas não foram modificados nem comparados visualmente.
