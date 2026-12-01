=================== 01-REGRAS-COMUNS.md (enviar em mensagem separada) ===================
REGRAS PARA TODAS AS TELAS (leia inteiro antes de começar; cada regra tem o porquê)

A. ESTILO. Usar exatamente o estilo dourado da rota /login atual (fundo, painel translúcido, campos, botão dourado, rodapé PADCON).
   Porquê: o cliente precisa reconhecer a mesma marca da vitrine; qualquer variação parece outro sistema.

B. SOMENTE VISUAL. Não criar autenticação, backend, banco nem chamadas de rede reais.
   Porquê: o login real fica no sistema Manager (outro servidor). Se a tela trouxer um login do Lovable, a sessão não é reconhecida lá e o cliente fica "logado" em um lugar e "deslogado" no outro.

C. COMPONENTES NEUTROS. Cada tela é um componente React independente em src/components/paciente/, recebendo tudo por props (propriedades): textos de erro, nome, canal, método de acesso, estado de carregamento e funções de ação (onContinuar, onVoltar, onEnviarCodigo, onAceitarTermo...). Não importar TanStack Router nem Supabase dentro desses componentes.
   Porquê: o Manager usa outro sistema de rotas (wouter) e outro login. Componentes neutros são copiados sem reescrever; assim NENHUM detalhe visual se perde na adaptação.

D. ESTILOS. Um único arquivo paciente.css com classes começando por "pax-pac-". Imagens em src/assets/paciente/ com nome claro.
   Porquê: evita colisão de classes com o Manager e permite conferir arquivo por arquivo.

E. IDIOMAS. Manter o seletor Português/Inglês e o par de textos pt/en de TODA frase, como já existe em /login. Textos em um arquivo único (paciente.textos.ts) com chaves nomeadas.
   Porquê: o /login atual é bilíngue; perder o inglês seria perder funcionalidade. Texto separado permite o advogado trocar a redação sem mexer no desenho.

F. ROTA DE DEMONSTRAÇÃO. Criar /paciente-demo que monta cada componente em cada estado (normal, erro, carregando, sucesso, bloqueado) com dados de exemplo.
   Porquê: eu confiro tudo de uma vez e comparo com o original.

G. SEM BIBLIOTECAS NOVAS. Somente Radix, lucide e Tailwind já presentes.
   Porquê: cada biblioteca nova precisa ser instalada e testada no Manager.

H. NÃO SER PREGUIÇOSO. Proibido: resumir texto, trocar texto por "lorem ipsum", deixar "TODO", encurtar frases, esconder estados, pular a versão de celular ou o modo de teclado/acessibilidade. Se não souber algo, PERGUNTE em vez de inventar.
   Porquê: texto de segurança e termo jurídico são conteúdo com valor legal; qualquer encurtamento muda o significado.

I. ENTREGA. Ao terminar cada tela: informar o commit, listar os arquivos criados/alterados e dizer, em uma lista, o que NÃO conseguiu fazer e por quê.
   Porquê: eu preciso saber de antemão o que falta, para não descobrir só ao testar.

=================== 11-PEDIDO-ORGANIZAR-TELAS-ANTIGAS.md (enviar em mensagem separada) ===================
TAREFA DE ORGANIZAÇÃO: telas antigas de acesso (fazer ANTES de criar as telas novas)

Contexto: o PAXMED tem hoje a rota /login (e rotas relacionadas) com abas "Clínica / Colaborador" e "Cliente". A vitrine principal já faz essa escolha, então as abas se repetem. Estamos separando em duas entradas: profissional (/login) e paciente (/paciente...).

1. INVENTÁRIO PRIMEIRO. Antes de mudar qualquer coisa, entregue uma lista completa de tudo que existe hoje na rota /login: cada texto (pt e en), cada estado (carregando, erro, sessão expirada, bloqueio, esqueci senha, Google, convite), cada imagem, cada componente e cada cartão clicável. Porquê: nada pode se perder; essa lista é o contrato.

2. PRESERVAR INTEGRALMENTE os quatro cartões clicáveis de "Credenciais de segurança" (OAuth 2.1, HIBP, TLS 1.3, LGPD · RLS): título, selo, texto completo em português e em inglês, comportamento ao tocar, botão "Fechar", frase de ajuda "Toque em cada selo..." e a faixa de rodapé "Sessão protegida · HIBP · TLS 1.3 · OAuth 2.1". Mover para um componente próprio (CartoesSegurancaPaxmed.tsx) que receba os textos por props. Não encurtar nenhuma palavra. Porquê: o cliente e a clínica leem esses cartões para confiar no acesso.

3. REMOVER de /login somente as abas "Clínica / Colaborador" e "Cliente" e o necessário para deixar a tela exclusivamente profissional. Tudo o mais permanece igual (campos, botão "Acessar PAXMED", Esqueci minha senha, Google, textos, rodapé PADCON).

4. REUTILIZAR o componente dos cartões de segurança na entrada do paciente (/paciente), exatamente igual.

5. ORGANIZAR em componentes neutros (regra C das regras comuns) o que for da tela profissional também: LoginProfissional.tsx recebendo textos e ações por props, sem Supabase dentro.

6. SE A ADAPTAÇÃO PERDER ALGO, DIGA. Ao final entregue uma tabela "Antes x Depois" com cada item do inventário e a situação: mantido, movido ou removido (com o motivo). Nada pode estar "removido" sem que eu tenha pedido.

7. NÃO alterar a vitrine principal, o botão "Conheça a PADCON Platform" nem a lógica de autenticação.

=================== 02-TELA-ENTRADA.md (enviar em mensagem separada) ===================
Crie a rota /paciente, título "Portal do Paciente".
Passo 1: campo "CPF ou e-mail" e botão dourado "Continuar".
Passo 2: nome do cliente discreto e UM campo conforme a variável metodoAcesso:
 (a) "senha": campo "Senha" com mostrar/ocultar e link "Esqueci minha senha";
 (b) "nascimento": campo "Data de nascimento" com máscara dd/mm/aaaa.
Botão dourado "Entrar". Links: "Primeiro acesso? Criar meu cadastro" e "Voltar à página inicial".
Mensagem de erro única: "Dados não conferem."

=================== 03-TELA-PRIMEIRO-ACESSO.md (enviar em mensagem separada) ===================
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

=================== 04-TELA-CONFIRMAR-CODIGO.md (enviar em mensagem separada) ===================
Crie a rota /paciente/confirmar, título "Confirme seu acesso".
Texto: "Enviamos um código de 6 dígitos por [canal escolhido]."
Seis caixas de dígitos, avanço automático e suporte a colar. Botão dourado "Confirmar".
Link "Reenviar código" com contagem de 60 segundos e link "Trocar canal de envio" (E-mail, WhatsApp, Telegram).
Estados: normal, erro ("Código inválido ou expirado") e sucesso.

=================== 05-TELA-NOVA-SENHA.md (enviar em mensagem separada) ===================
Crie a rota /paciente/nova-senha, título "Crie sua senha".
Texto: "Por segurança, troque a senha provisória antes de continuar."
Campos: Nova senha e Confirmar nova senha, com mostrar/ocultar, e lista visual da regra da senha com cada item marcado ao ser cumprido.
Botão dourado "Salvar senha".

=================== 06-TELA-RECUPERAR.md (enviar em mensagem separada) ===================
Crie a rota /paciente/recuperar, título "Recuperar acesso".
Campo "CPF ou e-mail". Escolha do canal do código: E-mail, WhatsApp ou Telegram. Botão dourado "Enviar código".
Mensagem após enviar, sempre igual: "Se houver um cadastro, enviaremos as instruções." Link "Voltar".

=================== 07-TELA-INICIO-ANAMNESE.md (enviar em mensagem separada) ===================
Crie a rota /paciente/anamnese, título "Sua anamnese".
Mostra "Olá, [nome]" e o resumo: "Responder leva cerca de [x] minutos. Você pode parar e continuar depois." Barra de progresso.
Dois estados: "Começar anamnese" (primeira vez) e "Continuar de onde parou" (rascunho).
Botão dourado de ação principal e link "Ir para minha área". Aviso curto de privacidade.

=================== 08-TELA-MEU-ACESSO.md (enviar em mensagem separada) ===================
Crie a rota /paciente/meu-acesso, título "Meu acesso".
Dois cartões selecionáveis: "Entrar com senha" e "Entrar com data de nascimento", com aviso no segundo: "Mais prático, porém menos seguro."
Ao trocar para data de nascimento, abrir o pop-up da TELA 09. Ao trocar de volta para senha, não precisa de termo.
Antes de concluir qualquer troca, etapa "Confirme com o código enviado por e-mail, WhatsApp ou Telegram": seis caixas e botão dourado "Confirmar troca".
Bloco fixo no final da tela, sempre visível, com o título "Termo de opção de acesso" e botão "Ler o termo completo" (abre o texto em uma janela). Mostrar também a linha de situação: "Opção atual: [Senha | Data de nascimento]" e, se for data de nascimento, "Termo aceito em [data e hora]".
Botão "Voltar à minha área".

=================== 09-TELA-POPUP-TERMO.md (enviar em mensagem separada) ===================
Crie um componente de pop-up (janela modal) reutilizável chamado TermoOpcaoNascimento, no estilo dourado.
Título: "Entrar apenas com a data de nascimento".
Corpo rolável com o texto que o Dr. Replit enviará depois (por ora use o texto de exemplo: "Texto jurídico será inserido aqui").
Rodapé: caixa obrigatória "Li e concordo com este termo" (desmarcada), botão dourado "Aceitar e ativar" (desabilitado até marcar a caixa) e botão secundário "Cancelar, continuar com senha".
Aviso abaixo: "Enviaremos uma cópia deste termo para o seu e-mail."
Fechar o pop-up sem aceitar mantém a opção "Senha". Usar o componente nas telas /paciente/cadastro e /paciente/meu-acesso.

