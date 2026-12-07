# Contexto da clínica no atendimento PaxCare

## Objetivo

Identificar a clínica a que cada pedido se refere no atendimento único do PaxCare.
Se não houver identificação inequívoca, perguntar à pessoa antes de consultar ou entregar documentos.

## Requisitos

1. Obter as clínicas autorizadas da conta e verificar os vínculos vigentes no servidor.
2. Reconhecer o nome ou apelido cadastrado quando ele identificar apenas uma clínica.
3. Quando houver duas ou mais clínicas e o pedido não identificar uma única clínica, perguntar qual delas é desejada.
4. Guardar o pedido e a pergunta pendentes por conversa e canal, sem misturar clientes ou mensagens.
5. Ao receber uma escolha inequívoca, revalidar identidade, vínculo e permissões e continuar o pedido original.
6. Nunca presumir a clínica se os nomes coincidirem, a escolha for inválida ou o vínculo tiver sido revogado.
7. Manter a origem e as permissões de cada documento; não transferir registros entre clínicas.
8. Aplicar o comportamento aos canais de e-mail, WhatsApp e Telegram, com aprovação humana antes de envio no teste autorizado.
9. Distinguir aceitação pelo provedor de comprovação de entrega.
10. Preservar a mensagem original, o histórico e os endereços de departamento; restituir a configuração temporária ao final da jornada autorizada.

## Dependências e riscos encontrados

- O atendimento por e-mail usa a clínica da caixa para reconhecer identidade, resolver perguntas e revalidar documentos no envio.
- O atendimento do PaxCare usa vínculos e associações próprios, distintos dos vínculos adicionais do cadastro.
- WhatsApp e Telegram verificam identidade e documentos com a clínica da conversa.
- O vínculo criado no cadastro por um operador não demonstra, por si só, uma seleção feita pela cliente.
- A escolha da clínica pela cliente foi definida pelo Dr. Caio como autorização para receber documentos no e-mail cadastrado.
  A implementação precisa registrar a escolha de forma verificável e respeitar eventual revogação.
- Uma exceção de leitura ou falha de vínculo deve bloquear a entrega, não escolher automaticamente outra clínica.
- Nomes semelhantes, mensagens simultâneas, respostas atrasadas e revogações podem induzir escolha incorreta.
- Nunca consultar ou enviar documento de uma clínica sem autorização e verificação da sua origem.

## Critérios de conclusão

- Testes isolados com dados sintéticos cobrem clínica única, múltiplas, nomes ambíguos, escolha inválida e revogação.
- Testes de integração demonstram a pergunta, a resposta da pessoa e a retomada do pedido em cada canal.
- Um teste da jornada da Dayana usa dados reais apenas com autorização supervisionada e não envia antes do “pode enviar”.
- Evidências distinguem resposta preparada, aceite pelo provedor e entrega comprovada.
- Revisão independente e testes de isolamento passam antes da homologação.
