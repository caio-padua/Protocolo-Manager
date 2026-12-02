/**
 * Orientações NOVAS (sempre rascunho) criadas a partir de perguntas simuladas de clientes.
 * Regras: nenhum fato inventado; assuntos clínicos só acolhem e encaminham ao médico; marcador [..] bloqueia aprovação
 * até a clínica preencher o dado real. Só o médico aprova na tela Dúvidas e Orientações.
 */
export interface OrientacaoNova { tema: string; categoria: string; subcategoria: string; exemplos: string; resposta: string; }

const nome = "Olá, [nome]!\n\nTudo bem?\n\n";

export const ORIENTACOES_NOVAS: OrientacaoNova[] = [
  { tema: "Convênios e planos de saúde", categoria: "gerais", subcategoria: "valores",
    exemplos: "aceita convênio, aceitam plano de saúde, atendem unimed, tem reembolso do plano",
    resposta: nome + "Sobre convênios e planos de saúde:\n\n[informação da clínica sobre convênios e reembolso].\n\nPosso ajudar com mais alguma dúvida?" },
  { tema: "Recibo e nota fiscal", categoria: "orcamento", subcategoria: "pagamento",
    exemplos: "recibo, nota fiscal, comprovante de pagamento, declaração para imposto de renda",
    resposta: nome + "Vou registrar o seu pedido de recibo ou nota fiscal para a equipe.\n\nPara agilizar, me informe:\n\n• Nome completo de quem fez o pagamento.\n• CPF.\n\nA equipe retorna por aqui." },
  { tema: "Link da consulta online", categoria: "agendamento", subcategoria: "modalidade",
    exemplos: "link da consulta online, como entro na videochamada, onde recebo o link, consulta por vídeo",
    resposta: nome + "Para consultas online, o link é enviado por aqui antes do horário.\n\nSe o horário estiver próximo e você ainda não recebeu, me avise.\n\nVou chamar a equipe para conferir com você." },
  { tema: "Atraso ou falta na consulta", categoria: "agendamento", subcategoria: "remarcacao",
    exemplos: "vou atrasar, estou atrasado, não consigo chegar a tempo, perdi a consulta, faltei",
    resposta: nome + "Obrigada por avisar.\n\nVou registrar o seu aviso para a equipe.\n\nSe preferir remarcar, me diga o melhor dia e se prefere manhã ou tarde." },
  { tema: "Lista de espera e encaixe", categoria: "agendamento", subcategoria: "horarios",
    exemplos: "lista de espera, encaixe, se abrir uma vaga, horário mais cedo, tem desistência",
    resposta: nome + "Entendi que você gostaria de um horário mais próximo.\n\nVou registrar o seu pedido de encaixe para a equipe.\n\nSe surgir uma vaga, avisamos por aqui." },
  { tema: "Dose esquecida ou aplicação atrasada", categoria: "clinicas", subcategoria: "encaminhamento",
    exemplos: "esqueci de tomar, esqueci a aplicação, atrasei a dose, tomei duas vezes, perdi a aplicação da semana",
    resposta: nome + "Obrigada por contar.\n\nNão oriento ajuste de dose por aqui.\n\nVou registrar a sua mensagem para a equipe e para o Dr. Caio, que vão orientar você.\n\nSe passar mal, procure um pronto-socorro ou ligue 192 (SAMU)." },
  { tema: "Gravidez e amamentação", categoria: "clinicas", subcategoria: "encaminhamento",
    exemplos: "estou grávida, posso engravidar, amamentando, tentando engravidar, gestante",
    resposta: nome + "Obrigada por avisar.\n\nGravidez, amamentação ou planos de engravidar precisam ser avaliados pelo médico.\n\nVou registrar a sua mensagem para o Dr. Caio e a equipe retorna por aqui.\n\nEnquanto isso, não inicie nem mude nenhum medicamento por conta própria." },
  { tema: "Álcool, alimentação e atividade física no tratamento", categoria: "clinicas", subcategoria: "encaminhamento",
    exemplos: "posso beber, bebida alcoólica, posso comer, o que não devo comer, posso treinar, academia durante o tratamento",
    resposta: nome + "Boa pergunta para o seu tratamento.\n\nA orientação sobre álcool, alimentação e exercícios depende do seu caso.\n\nVou registrar a sua pergunta para o Dr. Caio e a equipe responde por aqui." },
  { tema: "Jejum e preparo para exames", categoria: "documentos", subcategoria: "exames",
    exemplos: "preciso de jejum, quantas horas de jejum, preparo do exame, posso tomar água antes, exame de sangue",
    resposta: nome + "O preparo, como o jejum, depende do exame pedido.\n\nConfira a orientação do laboratório ou do pedido médico.\n\nSe tiver dúvida, me envie o nome do exame que a equipe confirma com você." },
  { tema: "Resultado de exame — prazo e avaliação", categoria: "documentos", subcategoria: "exames",
    exemplos: "meu exame ficou pronto, quando sai o resultado, o médico viu meu exame, interpretar o exame, resultado do exame",
    resposta: nome + "O prazo do resultado é informado pelo laboratório.\n\nQuando o resultado estiver com você, envie por aqui para entrar no seu prontuário.\n\nO Dr. Caio avalia os resultados com você, na consulta ou no retorno." },
  { tema: "Alterar dados de cadastro", categoria: "cadastro", subcategoria: "dados",
    exemplos: "mudar telefone, trocar e-mail, mudei de endereço, atualizar cadastro, corrigir meu nome",
    resposta: nome + "Para atualizar o seu cadastro, me diga o que mudou:\n\n• Telefone, e-mail ou endereço novo.\n• Ou o dado que precisa ser corrigido.\n\nVou registrar para a equipe conferir e atualizar." },
  { tema: "Esqueci a senha do aplicativo", categoria: "duvidas", subcategoria: "aplicativo",
    exemplos: "esqueci a senha, não consigo entrar, recuperar senha, código de acesso, não recebi o código, trocar senha",
    resposta: nome + "Para recuperar o acesso, use a opção de recuperar a senha na tela de entrada do aplicativo.\n\nVocê recebe um código de 6 dígitos por WhatsApp, Telegram ou e-mail cadastrado.\n\nSe o código não chegar, me avise que a equipe ajuda." },
  { tema: "Falar com uma pessoa da equipe", categoria: "clinicas", subcategoria: "acolhimento",
    exemplos: "quero falar com uma pessoa, atendente humano, falar com a secretária, me passa para alguém, quero falar com o doutor",
    resposta: nome + "Claro.\n\nVou registrar o seu pedido para a equipe do Instituto Pádua.\n\nUma pessoa retorna por aqui assim que possível." },
  { tema: "Elogio ou reclamação", categoria: "outros", subcategoria: "a_classificar",
    exemplos: "quero reclamar, tive um problema, elogiar, sugestão, não gostei do atendimento, muito satisfeito",
    resposta: nome + "Obrigada por compartilhar.\n\nSua mensagem é importante e vai direto para a equipe.\n\nSe quiser, conte com mais detalhes o que aconteceu." },
];
