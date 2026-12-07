---
name: Cliente em várias clínicas
description: vínculo adicional cliente x clínica sem mudar a empresa protetora; regra de entrega por emissora
---
Cliente tem UMA empresa protetora (clients.empresa_id, nunca muda) e pode ter clínicas adicionais em tabela própria aditiva (revogar marca data, nunca apaga).
**Why:** a mesma pessoa é atendida em clínicas distintas (Pádua e Padumann); o isolamento entre clínicas não pode enfraquecer.
**How to apply:** o vínculo só faz a clínica vinculada RECONHECER o cliente (hoje só no e-mail); documento sai só pela clínica que o emitiu (nota fiscal filtra por empresa emissora). Só o dono da plataforma acrescenta/revoga. WhatsApp e Telegram ainda NÃO usam o vínculo (chat é preso a um cliente de uma empresa).

Decisão do Dr. Caio: quando a própria cliente seleciona uma clínica onde é atendida, essa seleção também autoriza documentos pelo e-mail cadastrado.
**Why:** a escolha da clínica deve valer para o atendimento por e-mail.
**How to apply:** distinguir a seleção comprovada da cliente de um vínculo criado administrativamente; a regra ainda não foi implementada nem substitui a confirmação técnica existente.

O atendimento deve reconhecer que a pessoa pode frequentar duas ou mais clínicas e identificar, ou perguntar quando necessário, a qual clínica se refere o pedido.
**Why:** o Dr. Caio quer que o sistema considere todas as clínicas atendentes, sem presumir o contexto de uma solicitação ambígua.
**How to apply:** preservar a regra de entrega pela clínica emissora e pedir esclarecimento quando o contexto não determinar a clínica; capacidade ainda não comprovada nos canais.

O atendimento PaxCare é um canal único voltado diretamente à pessoa, para todas as suas clínicas.
**Why:** decisão expressa do Dr. Caio: PaxCare é voltado ao consumidor, não um atendimento separado para cada clínica.
**How to apply:** resolver o contexto da clínica em cada pedido e preservar as permissões e a origem do documento; não presumir que o canal único já esteja implementado.

Para evitar perguntas repetidas, o Dr. Caio solicitou manter o contexto da clínica por até trinta minutos de inatividade, contados da última mensagem da pessoa ou resposta do sistema, e confirmá-lo no início da conversa.
**Why:** uma sequência de pedidos da mesma clínica não deve desgastar a pessoa com a mesma pergunta.
**How to apply:** cada mensagem ou resposta reinicia a contagem; vencido o prazo, voltar a perguntar a clínica. O organograma foi aprovado; o comportamento ainda não foi implementado.

O prazo deve ser editável por cliente; trinta minutos é o padrão aprovado. No cadastro, cada clínica tem um interruptor para participar do atendimento, com ordem primária, secundária, terciária e seguintes.
**Why:** a pessoa pode preferir atendimento de apenas uma das clínicas ou de várias, com prazo apropriado para ela.
**How to apply:** uma clínica selecionada dispensa a pergunta; duas ou mais exigem identificação; nenhuma nunca autoriza escolher silenciosamente. A ordem não altera a empresa protetora. A configuração ainda não foi implementada.
