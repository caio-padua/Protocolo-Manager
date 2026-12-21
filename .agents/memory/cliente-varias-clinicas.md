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

Diretório "Clínicas por categoria" (PAXCARE, aba PAXCARE, cartão do PAX Member): somente leitura, lista TODAS as clínicas ativas do banco por categoria/especialidade e marca onde a pessoa é cliente lendo as 3 fontes (cadastro original, vínculo adicional, vínculo PAX Member). Não existe opt-in da clínica para aparecer; a cópia oculta genesis_seed nunca aparece.
**Why:** o Dr. Caio pediu ver a rede inteira marcando onde já é atendido; a regra "cliente é ativo do PAX Member" não está escrita e conflita com a empresa protetora fixa, então nada foi alterado no banco.
**How to apply:** não inserir vínculo falso para povoar a tela (marcas extras só simuladas no teste). Testes e2e da área do cliente: o mock genérico `**/api/area-paciente/**` devolvendo `[]` derruba MeusMedicamentos (espera objeto) — deixar os GETs seguirem para a API real com `route.fallback()`; `route.fetch()` pelo endereço público dá "socket hang up", ler a API local direto. A guarda `area-cliente-contraste-escuro` usa o seletor `/PAXCARE/` que hoje bate em dois botões (PAXCARE e PAXCARE CREDITS) e quebra antes de medir.

Vitrine, recomendações e vínculo pedido pela recepção (PAX Member): a recepção digita CPF e nascimento de quem já é membro; o pedido fica pendente e SÓ o titular autenticado aceita (a recepção nunca aceita). Aceitar cria vínculo reconhecido que passa a contar como "cliente" e tira a clínica das recomendações. Recomendação exige módulo ligado pelo dono da plataforma + vitrine publicada; nota vem de avaliações de clientes (sem avaliação = "Sem avaliações", nunca zero).
**Why:** ordem do Dr. Caio: membro existente se vincula a outra clínica sem recadastro, por consentimento dele, e a clínica paga para aparecer.
**How to apply:** dados de teste ficam só em DEV, marcados `sintetico`, fila `NAO_ENVIADA_DEV`. Teste de tela com gravação (POST/PUT) precisa do endereço público (`PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN`): o servidor devolve 403 "Origem não permitida" para localhost e um teste de anti-enumeração pode passar pelo motivo errado, então confira o TEXTO da recusa. O servidor limita 200 chamadas por minuto por origem: teste com muitas chamadas precisa de amostra e pausa. Cliente sintético 5318 é o que o teste de fluxo grava (volta ao estado de partida; nada é apagado). Adesão do Dr. Caio (cliente 1924) bloqueada por CPF duplicado com o cadastro 44, aguardando decisão dele. Preço do módulo ainda não definido (só liga/desliga).
Armadilhas de teste da tela de empresas: ela só existe no tema claro (o escuro é das telas do cliente; gravar `paxter.theme=dark` ali não muda nada) e, ao abrir, dispara cerca de 280 chamadas (responsáveis + símbolo para cada uma das 141 empresas), acima do limite de 200 por minuto do servidor. Quem abrir uma aba nova nessa tela logo em seguida recebe "Muitas requisições". O teste desvia só essas duas famílias; o excesso de chamadas é anterior à vitrine e continua aberto.
**Why:** a aba da vitrine falhou com 429 sem culpa do código dela, e testes "escuros" da tela de empresas mediam o claro.
**How to apply:** em teste de tela de empresas, bloquear essas duas famílias e não declarar tema escuro para ela; o aviso fixo do endereço público de desenvolvimento (`#replit-dev-banner`) intercepta cliques e deve ser escondido só no teste.
