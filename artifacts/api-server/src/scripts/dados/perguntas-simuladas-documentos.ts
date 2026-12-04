/**
 * Perguntas simuladas sobre TODOS os documentos emitidos para o cliente (receita, pedido de exames, atestado,
 * encaminhamento, protocolo, RAS FAP, carta de tratamento, documento assinado) e sobre a entrega deles.
 * Cada lista mistura jeito formal, informal, fala por voz, erro de digitação e pedido indireto.
 * As 2 últimas de cada lista são reservadas: não ensinam apelido, só medem se o sistema generaliza.
 * Só dados de treino: nunca altera resposta nem aprova orientação.
 */
export const PERGUNTAS_SIMULADAS_DOCUMENTOS: Record<string, string[]> = {
  "Entrega — como receber qualquer documento emitido": [
    "Quais documentos meus vocês podem me enviar?", "Quero receber todos os meus documentos", "Me manda meus documentos", "Posso receber de novo um documento que já emitiram?",
    "Perdi um documento, podem reenviar?", "Preciso da segunda via de um documento", "Vocês reenviam documento que já foi emitido?", "como faço pra receber um documento meu que perdi",
    "mandem de novo o documento da consulta", "Preciso de uma cópia do que o médico emitiu para mim", "Pode me reenviar o documento emitido?", "Reenvie o que foi emitido para mim",
    "Envie novamente o documento emitido", "Pode me reenviar o que o doutor emitiu?", "Quero a segunda via do documento do meu atendimento",
  ],
  "Entrega — mais de um documento do mesmo tipo": [
    "Tenho várias receitas, como escolho qual receber?", "Quero o último documento emitido", "Pode me mandar o documento do dia 10?", "Como sei qual documento é qual?",
    "Quero o documento mais recente", "Tenho dois documentos, quero o mais novo", "Pode listar meus documentos com as datas?", "Quero o documento número 45",
    "Mande o último que o médico emitiu", "Qual a data de cada documento que tenho?", "Quero o documento de ontem", "Prefiro o documento de ontem ou o de hoje",
    "Mande o documento da data de ontem", "Prefiro o documento de ontem", "Quero escolher qual documento receber",
  ],
  "Entrega — confirmação com sim antes do envio": [
    "Por que preciso responder sim?", "Como autorizo o envio?", "Posso desistir do envio?", "Responder pode enviar basta?",
    "Preciso confirmar para vocês mandarem?", "Se eu responder sim, vocês enviam na hora?", "Como cancelo o envio do documento?", "Mudei de ideia, não mande o documento",
    "Tenho que escrever pode enviar?", "Por que pedem minha autorização para enviar o documento?", "O que acontece se eu disser não ao envio?", "É necessário autorizar o reenvio?",
    "Preciso autorizar para receber?", "O que acontece se eu disser não?", "É preciso eu autorizar o reenvio?",
  ],
  "Entrega — cobrança ou taxa de segunda via": [
    "Reenviar documento tem custo?", "Quanto custa a segunda via?", "Vão me cobrar para mandar a receita de novo?", "A segunda via é gratuita?",
    "Tem taxa para reenviar documento?", "Reenvio de documento é pago?", "Vocês cobram pela segunda via do documento?", "Quanto é o valor da segunda via?",
    "Pago alguma coisa para receber o documento de novo?", "Segunda via de receita tem cobrança?", "Existe taxa de reemissão do documento?", "Tem custo reenviar o atestado?",
    "Há cobrança de reemissão?", "Vai ter custo para reenviar o atestado?", "Existe taxa de reemissão?",
  ],
  "Entrega — documento não encontrado": [
    "Não achei meu documento no app", "Vocês não encontraram minha receita?", "Fui atendido mas não tenho o documento", "Não aparece nada para mim",
    "Sumiu meu documento do sistema", "Meu documento não está aparecendo", "Disseram que emitiram mas não recebi nada", "Não localizo o documento que o médico fez",
    "Não consta documento no meu cadastro", "O documento não chegou", "Cadê o documento emitido pelo doutor?", "Não tem documento meu aí?",
    "Nenhum documento meu aparece aí?", "Cadê o documento que o doutor emitiu?", "Não tem nenhum documento meu aí?",
  ],
  "Entrega — confirmação de identidade": [
    "Por que pedem meus dados para mandar documento?", "Posso pedir o documento da minha esposa?", "Meu filho pode receber o documento dele?", "É seguro receber por aqui?",
    "Por que vocês pedem confirmação de identidade?", "Posso receber o documento do meu marido?", "Quero buscar o documento da minha mãe", "Meu pai pode pedir o documento por mim?",
    "Preciso provar quem sou para receber o documento?", "Vocês entregam documento para outra pessoa?", "Minha filha pode receber o documento por mim?", "Outra pessoa pode receber meu documento?",
    "Pessoa da família pode receber o documento?", "Minha filha pode receber o documento no meu lugar?", "A entrega de documento é segura?",
  ],
  "Entrega — prazo e link de acesso": [
    "O link do documento expirou", "Quanto tempo o link fica ativo?", "Como baixo o documento?", "Não consigo abrir o PDF",
    "O link do documento não abre", "Link venceu, podem mandar outro?", "Por quanto tempo posso baixar o documento?", "Como salvo o documento no celular?",
    "O arquivo do documento não abre", "Preciso de um link novo do documento", "O PDF não baixa no meu celular", "Quando vence o link do documento?",
    "Qual o prazo de validade do link?", "O PDF não baixa", "Quando o link do documento vence?",
  ],
  "Receita — enviar a receita mais recente": [
    "Me manda minha receita", "Preciso da receita de novo", "Onde está minha receita?", "Quero a receita atual",
    "Pode enviar o receituário?", "manda a receita pra mim por favor", "Envia a minha última receita", "Cadê minha receita?",
    "Quero receber a receita novamente", "Mande a cópia da minha receita", "Me reenvia a receita", "Reenvia a receita de hoje",
    "Preciso da receita para comprar o remédio na farmácia", "Preciso da receita para comprar o remédio", "Me reenvia a receita de hoje",
  ],
  "Receita — quais itens constam": [
    "O que tem na minha receita?", "Quais fórmulas estou usando?", "Quais itens estão no receituário?", "Liste minhas fórmulas",
    "Quais são os itens da minha receita?", "Me diz o que o médico receitou", "Quais nomes constam na receita?", "O que foi prescrito para mim?",
    "Quero saber o que está na minha prescrição", "Quais produtos estão na minha receita atual?", "Que fórmulas o médico passou?", "Que fórmulas foram passadas?",
    "Quais fórmulas o doutor passou para mim?", "Me fala os itens da receita", "Que fórmulas o doutor passou?",
  ],
  "Receita — validade e uso": [
    "Minha receita vence quando?", "Posso usar a receita antiga?", "Receita vale por quanto tempo?", "Até quando posso comprar com essa receita?",
    "Qual a validade da receita?", "A receita ainda está valendo?", "Minha receita está vencida?", "Por quanto tempo vale a prescrição?",
    "Posso manipular com a receita do mês passado?", "A farmácia aceita receita de seis meses atrás?", "Quando expira a receita?", "Quando a receita expira?",
    "Quando minha prescrição expira?", "Quando expira minha receita?", "Receita antiga ainda serve?",
  ],
  "Receita — nova receita ou alteração exige médico": [
    "Preciso de uma receita nova", "Quero aumentar a dose", "Pode trocar minha fórmula?", "Quero renovar a receita",
    "Posso retirar um item da receita?", "Quero incluir um item na receita", "Quero uma prescrição nova", "Preciso mudar o que está na receita",
    "Posso diminuir a dose da fórmula?", "Quero trocar de medicação", "Peça ao médico uma receita nova", "Gostaria de renovar a prescrição",
    "Gostaria de uma receita nova", "Pede ao doutor uma receita nova para mim", "Gostaria de renovar minha prescrição",
  ],
  "Receita — enviada por e-mail ou aplicativo": [
    "Recebi a receita por e-mail?", "Está no aplicativo?", "Não chegou a receita no meu email", "A receita vem por WhatsApp?",
    "Vocês mandam a receita por e-mail?", "A receita fica no app?", "Onde recebo minha receita?", "Receita chega pelo Telegram?",
    "Procurei no meu email e não achei a receita", "A receita é enviada para qual canal?", "Por onde vocês enviam a receita?", "Por qual meio enviam a prescrição?",
    "Mandaram a receita pelo app?", "Mandaram a receita pelo aplicativo?", "Por onde vocês enviam a prescrição?",
  ],
  "Pedido de exames — receber o pedido": [
    "Me manda meu pedido de exames", "Perdi o pedido do laboratório", "Quero a solicitação de exames", "Qual foi o último pedido de exames?",
    "Preciso do pedido de exame novamente", "Pode reenviar a requisição dos exames?", "Cadê o pedido de exames que o doutor fez?", "manda o pedido dos exames pra mim",
    "Quero a lista de exames que o médico pediu", "Perdi a guia de exames", "Preciso do papel dos exames", "Preciso do papel do pedido de exames para o laboratório",
    "Reenvie o pedido dos exames", "Reenvia a solicitação do laboratório", "Preciso do papel dos exames para levar ao laboratório",
  ],
  "Pedido de exames — onde fazer e preparo": [
    "Preciso de jejum para os exames?", "Posso fazer em qualquer laboratório?", "Como me preparo para o exame?", "Tem laboratório indicado?",
    "Quantas horas de jejum para o exame de sangue?", "Qual laboratório vocês recomendam?", "Posso tomar água antes do exame?", "Preciso de preparo para esses exames?",
    "Onde faço os exames que o doutor pediu?", "Pode ser em outro laboratório?", "Tem que ir em jejum para coletar?", "Qual é o preparo para exame de sangue?",
    "Preciso de jejum para coletar sangue?", "Tem que ir em jejum coletar?", "Qual o preparo do exame de sangue?",
  ],
  "Resultado de exame — não é entregue por pedido de documento": [
    "Quero meu resultado de exame", "Vocês têm meu laudo?", "Posso mandar o resultado por aqui?", "Quando o médico vê meus exames?",
    "Cadê o resultado dos meus exames?", "Vocês receberam meu exame?", "O doutor já viu meus resultados?", "Quero o laudo do exame que fiz",
    "Enviei o resultado, chegou?", "O médico analisou meus exames?", "Os resultados já foram avaliados pelo médico?", "Posso enviar o PDF do resultado ao doutor?",
    "Mandar o PDF do meu resultado para o médico", "Os resultados já foram avaliados?", "Posso mandar o PDF do resultado para o doutor?",
  ],
  "Atestado — receber atestado emitido": [
    "Me manda meu atestado", "Perdi meu atestado", "Preciso do atestado de novo", "Quero a cópia do atestado",
    "Reenvia o atestado médico", "Cadê o atestado que o doutor fez?", "manda o atestado pra mim", "Preciso do atestado para o trabalho, já emitiram?",
    "Pode me enviar o atestado de ontem?", "Perdi o atestado da consulta", "Quero o atestado novamente por favor", "Envie o atestado emitido para mim",
    "Reenvie o atestado emitido", "Quero o atestado novamente", "Envie meu atestado emitido",
  ],
  "Atestado — pedir um novo": [
    "Preciso de um atestado novo", "Pode fazer um atestado para o trabalho?", "Quero atestado de comparecimento", "Como peço declaração de consulta?",
    "Quero um atestado médico", "Vocês emitem atestado para faltar no trabalho?", "Preciso de atestado para a escola", "Pode fazer atestado de hoje?",
    "Como solicito atestado?", "Quero que o médico faça um atestado", "Preciso justificar falta no trabalho, tem atestado?", "Pedido de um novo atestado",
    "Preciso de atestado para justificar falta", "Preciso justificar falta, tem atestado?", "Pedido de atestado novo",
  ],
  "Atestados e declarações": [
    "Preciso de declaração de comparecimento", "Posso ter um comprovante da consulta?", "Vocês emitem declaração?", "Não recebi a declaração",
    "Quero uma declaração de que fui à consulta", "Preciso comprovar que estive na clínica", "Como peço declaração de acompanhamento?", "Comprovante de presença na consulta",
    "Preciso de um papel dizendo que consultei", "Declaração de horário da consulta", "Quero declaração para o trabalho", "Emitem declaração de comparecimento à consulta?",
    "Declaração de comparecimento para o trabalho", "Quero declaração para o meu trabalho", "Emitem declaração de comparecimento?",
  ],
  "Encaminhamento — receber encaminhamento emitido": [
    "Me manda meu encaminhamento", "Perdi o encaminhamento", "Preciso do encaminhamento de novo", "Quero a guia para o especialista",
    "Reenvia o encaminhamento do médico", "Cadê o encaminhamento que o doutor fez?", "manda o encaminhamento pra mim", "Preciso do encaminhamento para levar ao especialista",
    "Pode reenviar minha guia de encaminhamento?", "Perdi o papel do encaminhamento", "Quero receber o encaminhamento de novo", "Envie o encaminhamento que foi emitido",
    "Reenvie o encaminhamento emitido", "Quero receber o encaminhamento novamente", "Envie o encaminhamento emitido",
  ],
  "Encaminhamento — pedir um novo": [
    "Preciso de um encaminhamento para cardiologista", "Posso pedir encaminhamento novo?", "Quero ser encaminhado a outro profissional", "Quero um encaminhamento para nutricionista",
    "Como peço um encaminhamento?", "O doutor pode me encaminhar para um especialista?", "Preciso ser encaminhado para outro médico", "Quero encaminhamento para ginecologista",
    "Pedido de encaminhamento novo", "Pode fazer encaminhamento para psicólogo?", "Preciso de encaminhamento para fisioterapia", "Solicito um encaminhamento para fisioterapeuta",
    "Preciso de encaminhamento para endocrinologista", "Preciso de um encaminhamento para endocrinologista de outra cidade", "Solicito encaminhamento para fisioterapia",
  ],
  "Protocolo — receber o documento do protocolo": [
    "Me manda meu protocolo", "Quero o documento do meu protocolo", "Qual é o meu plano de tratamento?", "Pode reenviar meu protocolo?",
    "Preciso do protocolo de novo", "Perdi o protocolo do meu tratamento", "Cadê o documento do meu protocolo?", "manda meu plano de tratamento por favor",
    "Quero receber o protocolo novamente", "Reenvia o protocolo que o doutor montou", "Envie o protocolo emitido para mim", "Quero o PDF do protocolo",
    "Reenvie o protocolo emitido", "Envie meu protocolo emitido", "Quero o PDF do meu protocolo",
  ],
  "Protocolo — quais protocolos tenho": [
    "Quais protocolos eu tenho?", "Meu protocolo está ativo?", "O que está no meu protocolo?", "Qual o nome do meu protocolo?",
    "Tenho algum protocolo em andamento?", "Quais são meus protocolos ativos?", "Meu protocolo foi validado?", "Quantos protocolos tenho?",
    "Lista meus protocolos", "Qual protocolo estou seguindo?", "Existe protocolo ativo para mim?", "Que protocolo o médico definiu?",
    "Qual protocolo o doutor definiu para mim?", "Existe protocolo ativo no meu cadastro?", "Que protocolo o médico definiu para mim?",
  ],
  "Protocolo — mudança ou dúvida clínica": [
    "Quero trocar meu protocolo", "Posso pausar o protocolo?", "Preciso mudar meu tratamento", "Estou com dúvida no protocolo",
    "Quero alterar meu protocolo", "Posso interromper o protocolo?", "Quero parar o protocolo por uns dias", "Dúvida sobre as etapas do protocolo",
    "Posso adiantar uma sessão do protocolo?", "Quero cancelar o protocolo", "Pode mudar o protocolo que faço?", "Posso mudar o protocolo que estou fazendo?",
    "Quero que mudem meu protocolo", "Pode mudar o protocolo que estou fazendo?", "Tenho dúvida sobre o meu tratamento do protocolo",
  ],
  "Relatório RAS FAP — receber": [
    "Quero meu relatório RAS FAP", "Me manda o relatório do meu acompanhamento", "O que é o RAS FAP?", "Pode reenviar meu relatório?",
    "Preciso do RAS FAP de novo", "Reenvia meu relatório de acompanhamento", "Cadê o relatório que o doutor fez?", "manda o ras fap pra mim",
    "Quero receber o relatório novamente", "Perdi o relatório do acompanhamento", "Envie o relatório emitido para mim", "Quero o PDF do relatório RAS FAP",
    "Reenvie o relatório emitido", "Envie o relatório emitido", "Quero o PDF do relatório",
  ],
  "Relatório RAS FAP — dúvida sobre o conteúdo": [
    "Não entendi o relatório", "Pode explicar meu RAS FAP?", "O que significa esse resultado?", "Quero tirar dúvida do relatório",
    "Como leio o relatório de acompanhamento?", "O que quer dizer esse item do relatório?", "Tem alguém para me explicar o relatório?", "Fiquei com dúvida no RAS FAP",
    "Pode me explicar o que está no relatório?", "Não compreendi o que o relatório diz", "Quero conversar sobre o meu relatório", "Quero falar sobre o relatório com alguém",
    "Preciso conversar sobre o RAS FAP", "Quero conversar sobre o relatório", "O relatório está difícil de entender",
  ],
  "Carta de tratamento — receber": [
    "Quero minha carta de tratamento", "Me manda a carta do tratamento", "Perdi a carta", "Pode reenviar a carta?",
    "Preciso da carta de tratamento de novo", "Reenvia minha carta", "Cadê a carta que o doutor fez?", "manda a carta de tratamento pra mim",
    "Quero receber a carta novamente", "Envie minha carta de tratamento emitida", "Perdi a carta do meu tratamento", "Quero o PDF da carta de tratamento",
  ],
  "Carta de tratamento — para que serve": [
    "Para que serve a carta de tratamento?", "Posso mostrar a carta a outro médico?", "A carta vale como receita?", "Preciso guardar a carta?",
    "O que é a carta de tratamento?", "A carta de tratamento tem validade?", "Para que eu uso essa carta?", "A carta substitui a receita?",
    "Posso levar a carta para outra clínica?", "Qual a função da carta do tratamento?", "Devo apresentar a carta de tratamento em algum lugar?", "Preciso apresentar a carta em algum lugar?",
    "Onde devo apresentar a carta?", "A carta serve como comprovante?", "Devo apresentar a carta em algum lugar?",
  ],
  "Documento assinado — receber": [
    "Quero cópia do termo que assinei", "Me manda o consentimento assinado", "Preciso do meu contrato", "Pode reenviar o documento assinado?",
    "Perdi o termo de consentimento", "Reenvia o documento que eu assinei", "Cadê meu termo assinado?", "manda o termo assinado pra mim",
    "Quero a via do consentimento", "Preciso da cópia do contrato que assinei", "Envie o documento assinado novamente", "Reenvie o documento assinado",
    "Quero o documento assinado novamente", "Envie o documento assinado novamente", "Quero ver o que assinei",
  ],
  "Documento assinado — pendente de assinatura": [
    "Tenho documento para assinar?", "O link de assinatura não abre", "Como assino o termo?", "Quando assinei o documento?",
    "Tem algum termo pendente de assinatura?", "Não consigo assinar o documento", "Preciso assinar alguma coisa?", "O link para assinar venceu",
    "Mandem outro link de assinatura", "Onde assino o consentimento?", "A assinatura do documento deu erro", "Deu erro ao assinar o documento",
    "Erro na assinatura do termo", "Falta eu assinar algum termo?", "A assinatura do documento deu erro",
  ],
  "Documentos — pacote completo do cadastro": [
    "Quero todos os meus documentos", "Quais documentos já foram emitidos para mim?", "Me manda tudo", "Histórico completo de documentos",
    "Quero tudo que o médico já emitiu", "Liste todos os meus documentos emitidos", "Preciso do conjunto de documentos do meu cadastro", "Pode me mandar todos os documentos de uma vez?",
    "Quais documentos existem no meu prontuário?", "Quero a lista geral dos meus documentos", "Todos os documentos que já recebi", "Todos os documentos que já foram emitidos",
    "Quero todos os documentos que já recebi", "Mande tudo que está no meu cadastro", "Todos os documentos que já recebi",
  ],
};
