# Entregas de protocolo no Cartório

## Objetivo
Identificar os cadernos enviados e permitir o reenvio elegível no Cartório por cliente.

## Requisitos
1. A seleção de cliente já existente filtra a linha do tempo, inclusive o acesso por `pacienteId`.
2. Oferecer filtro Todos os documentos / Entregas de Protocolo.
3. Identificar escopos iniciados por `RAS_FAP_ENTREGA` com “Entrega de Protocolo”.
4. Mostrar Reenviar somente nesses documentos com status REJEITADO ou EXPIRADO.
5. Reusar listarSolicitacoesEntrega e reenviarCaderno; sinalizar envio simulado, sucesso e falha.
6. Bloquear clique repetido durante reenvio e atualizar listas após sucesso.
7. Respostas atrasadas não podem misturar clientes. Erros de leitura não parecem lista vazia.

## Impacto e limites
Somente apresentação e chamadas existentes no Cartório. Sem migração, mudança de
permissões, assinatura, cobrança, seletor ou motor clínico. Preservar editor e modelos.
Testes usam respostas sintéticas; nenhum envio externo real é autorizado.

## Falhas previstas
| Falha | Consequência | Barreira e teste |
|---|---|---|
| Troca de cliente com leitura pendente | Documento do cliente anterior visível | Chave por cliente no cache; testar resposta atrasada |
| Sessão vencida ou rede falha | Falsa lista vazia | Mensagem de erro e recarregar |
| Clique repetido | Envios repetidos | Bloqueio síncrono durante operação; teste com POST atrasado |
| Provedor simulado | Falsa afirmação de entrega real | Aviso explícito de modo teste |
| Reenvio seguido de falha na leitura | Lista desatualizada parece atual | Mostrar falha de atualização e permitir recarregar |

## Pronto
Requisitos demonstrados em testes de navegador com dados sintéticos, conferência
desktop/celular e claro/escuro, conferência de tipos dos arquivos tocados e logs.
Persistência e isolamento de servidor não são modificados por esta entrega.

## Dependência impeditiva encontrada
No navegador, a sincronização do editor tentava ler uma instância destruída durante
o ciclo de efeitos do React e derrubava a tela inteira. Proteger essa leitura com
`isDestroyed`, sem alterar o conteúdo ou o comportamento do editor ativo.

## Evidências de desenvolvimento — 07/12/2026
| Nível | Esperado | Obtido |
|---|---|---|
| Navegador | Cliente, escopo, badge, elegibilidade, bloqueio, atualização, erro e resposta atrasada | 7 testes aprovados: `pnpm exec playwright test e2e/cartorio-entregas.spec.ts --workers=1` |
| Tipos | Frontend sem erros | `pnpm --filter @workspace/padcom run typecheck` aprovado |
| Visual | Desktop e celular nos dois temas | Capturas sintéticas feitas pelos quatro testes de layout; controles verificados |
| Logs | Frontend reiniciado sem novo erro | Vite pronto; logs limpos após a rodada final |
| Dados reais | Nenhuma alteração | Somente respostas HTTP simuladas; banco e provedores não exercitados |

A captura pública abre o Cartório, mas a API de desenvolvimento não estava iniciada
e retornou 502. Não foi utilizada como prova de integração real. Os testes de
navegador exercitam a tela completa com contratos sintéticos das rotas existentes.
Nenhuma publicação ou mensagem real realizada.
