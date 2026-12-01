# Pacote para o Lovable: entrada do paciente PAXMED

Como usar:
1. Abra o Lovable no projeto PAXMED.
2. Cole o conteúdo de 01-REGRAS-COMUNS.md e envie.
3. Depois cole UM arquivo de tela por mensagem (02 a 09), na ordem.
4. A cada tela, o Lovable deve informar o commit e os arquivos alterados. Guarde esses nomes e envie ao Dr. Replit.

Atenção: o Lovable faz somente o VISUAL. Autenticação, banco, e-mail e texto jurídico final são ligados depois no Manager.
O arquivo 10-TEXTO-JURIDICO-RASCUNHO.md é rascunho para o advogado; não publicar sem revisão dele.
Vamos criar telas de entrada do paciente do PAXMED. Regras para todas as telas:
- Usar exatamente o estilo visual dourado da rota /login (fundo, painel translúcido, campos, botão dourado, rodapé PADCON).
- Fazer somente o visual e os estados da tela. Não criar autenticação, backend, banco de dados nem chamadas de rede reais; o Manager liga depois.
- Não alterar a vitrine principal nem a rota /login.
- Textos em português do Brasil, sem emoji. Funcionar em computador e celular.
- Ao terminar cada tela, informar o commit e os arquivos alterados.
Crie a rota /paciente, título "Portal do Paciente".
Passo 1: campo "CPF ou e-mail" e botão dourado "Continuar".
Passo 2: nome do cliente discreto e UM campo conforme a variável metodoAcesso:
 (a) "senha": campo "Senha" com mostrar/ocultar e link "Esqueci minha senha";
 (b) "nascimento": campo "Data de nascimento" com máscara dd/mm/aaaa.
Botão dourado "Entrar". Links: "Primeiro acesso? Criar meu cadastro" e "Voltar à página inicial".
Mensagem de erro única: "Dados não conferem."
Crie a rota /paciente/cadastro, título "Primeiro acesso".
Campos: Nome completo; CPF (máscara); Data de nascimento (dd/mm/aaaa); E-mail; Telefone com DDD (máscara); Sexo biológico (Feminino / Masculino); Senha; Confirmar senha.
Texto de regra da senha: "Mínimo de caracteres, com a primeira letra maiúscula e um caractere especial."
Seção "Como você prefere entrar na sua área?" com dois cartões selecionáveis:
 - "Senha" (marcado por padrão, selo "Mais seguro");
 - "Data de nascimento" (selo "Mais prático, menos seguro").
Ao tocar em "Data de nascimento", abrir imediatamente o pop-up da TELA 09 (Termo de opção). O cartão só fica marcado se o cliente aceitar no pop-up.
Seção "Receber o código de confirmação por": três cartões, E-mail, WhatsApp e Telegram.
Caixa de aceite: "Li e aceito o tratamento dos meus dados conforme a Lei Geral de Proteção de Dados".
Botão dourado "Enviar código". Link "Já tenho cadastro".
Crie a rota /paciente/confirmar, título "Confirme seu acesso".
Texto: "Enviamos um código de 6 dígitos por [canal escolhido]."
Seis caixas de dígitos, avanço automático e suporte a colar. Botão dourado "Confirmar".
Link "Reenviar código" com contagem de 60 segundos e link "Trocar canal de envio" (E-mail, WhatsApp, Telegram).
Estados: normal, erro ("Código inválido ou expirado") e sucesso.
Crie a rota /paciente/nova-senha, título "Crie sua senha".
Texto: "Por segurança, troque a senha provisória antes de continuar."
Campos: Nova senha e Confirmar nova senha, com mostrar/ocultar, e lista visual da regra da senha com cada item marcado ao ser cumprido.
Botão dourado "Salvar senha".
Crie a rota /paciente/recuperar, título "Recuperar acesso".
Campo "CPF ou e-mail". Escolha do canal do código: E-mail, WhatsApp ou Telegram. Botão dourado "Enviar código".
Mensagem após enviar, sempre igual: "Se houver um cadastro, enviaremos as instruções." Link "Voltar".
Crie a rota /paciente/anamnese, título "Sua anamnese".
Mostra "Olá, [nome]" e o resumo: "Responder leva cerca de [x] minutos. Você pode parar e continuar depois." Barra de progresso.
Dois estados: "Começar anamnese" (primeira vez) e "Continuar de onde parou" (rascunho).
Botão dourado de ação principal e link "Ir para minha área". Aviso curto de privacidade.
Crie a rota /paciente/meu-acesso, título "Meu acesso".
Dois cartões selecionáveis: "Entrar com senha" e "Entrar com data de nascimento", com aviso no segundo: "Mais prático, porém menos seguro."
Ao trocar para data de nascimento, abrir o pop-up da TELA 09. Ao trocar de volta para senha, não precisa de termo.
Antes de concluir qualquer troca, etapa "Confirme com o código enviado por e-mail, WhatsApp ou Telegram": seis caixas e botão dourado "Confirmar troca".
Bloco fixo no final da tela, sempre visível, com o título "Termo de opção de acesso" e botão "Ler o termo completo" (abre o texto em uma janela). Mostrar também a linha de situação: "Opção atual: [Senha | Data de nascimento]" e, se for data de nascimento, "Termo aceito em [data e hora]".
Botão "Voltar à minha área".
Crie um componente de pop-up (janela modal) reutilizável chamado TermoOpcaoNascimento, no estilo dourado.
Título: "Entrar apenas com a data de nascimento".
Corpo rolável com o texto que o Dr. Replit enviará depois (por ora use o texto de exemplo: "Texto jurídico será inserido aqui").
Rodapé: caixa obrigatória "Li e concordo com este termo" (desmarcada), botão dourado "Aceitar e ativar" (desabilitado até marcar a caixa) e botão secundário "Cancelar, continuar com senha".
Aviso abaixo: "Enviaremos uma cópia deste termo para o seu e-mail."
Fechar o pop-up sem aceitar mantém a opção "Senha". Usar o componente nas telas /paciente/cadastro e /paciente/meu-acesso.
# TERMO DE OPÇÃO DE ACESSO POR DATA DE NASCIMENTO
Versão 0.1 — RASCUNHO PARA REVISÃO DO ADVOGADO. Não publicar sem revisão jurídica.

1. Objeto. Este termo registra a escolha do titular dos dados de acessar a Área do Cliente informando apenas o CPF ou e-mail e a data de nascimento, em vez de senha.
2. Ciência do risco. O titular declara ciente de que a data de nascimento é informação conhecida por terceiros e que esse método oferece menos proteção que a senha.
3. Autorização. O titular autoriza que as ações realizadas na Área do Cliente após acesso por esse método sejam consideradas por ele realizadas, em suas próprias solicitações e alterações cadastrais.
4. Guarda e uso. O titular se compromete a não divulgar o acesso e a trocar para senha se suspeitar de uso indevido.
5. Limites. Este termo não afasta a responsabilidade da clínica por falha de segurança própria, dolo ou culpa, nem direitos do titular previstos em lei.
6. Registro. Serão guardados data, hora, endereço de rede, aparelho e versão deste termo.
7. Revogação. O titular pode voltar para senha a qualquer momento em "Meu acesso".
8. Dados de saúde. O tratamento segue a Lei Geral de Proteção de Dados para dados sensíveis.
9. Cópia. Uma cópia deste termo é enviada ao e-mail do titular no aceite e na revogação.

## Base legal a CONFIRMAR pelo advogado (não verificada por mim)
- Lei 13.709/2018 (LGPD): art. 7º I, art. 8º (consentimento e ônus da prova), art. 11 (dados sensíveis), art. 46 (segurança).
- Lei 12.965/2014 (Marco Civil da Internet): guarda de registros de acesso.
- MP 2.200-2/2001, art. 10, §2º, e Lei 14.063/2020: meios eletrônicos de comprovação de autoria aceitos entre as partes.
- Lei 8.078/1990 (Código de Defesa do Consumidor), arts. 14 e 51: cláusula que transfere TODA a responsabilidade ao consumidor tende a ser considerada abusiva; por isso o item 5 limita o alcance.
- Jurisprudência: NÃO incluí números de processos para não inventar. Sugestão ao advogado: pesquisar nos tribunais "consentimento eletrônico", "autenticação por dados pessoais" e "responsabilidade por fraude em autoatendimento".
