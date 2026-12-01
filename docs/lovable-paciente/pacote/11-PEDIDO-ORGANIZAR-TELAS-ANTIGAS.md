TAREFA DE ORGANIZAÇÃO: telas antigas de acesso (fazer ANTES de criar as telas novas)

Contexto: o PAXMED tem hoje a rota /login (e rotas relacionadas) com abas "Clínica / Colaborador" e "Cliente". A vitrine principal já faz essa escolha, então as abas se repetem. Estamos separando em duas entradas: profissional (/login) e paciente (/paciente...).

1. INVENTÁRIO PRIMEIRO. Antes de mudar qualquer coisa, entregue uma lista completa de tudo que existe hoje na rota /login: cada texto (pt e en), cada estado (carregando, erro, sessão expirada, bloqueio, esqueci senha, Google, convite), cada imagem, cada componente e cada cartão clicável. Porquê: nada pode se perder; essa lista é o contrato.

2. PRESERVAR INTEGRALMENTE os quatro cartões clicáveis de "Credenciais de segurança" (OAuth 2.1, HIBP, TLS 1.3, LGPD · RLS): título, selo, texto completo em português e em inglês, comportamento ao tocar, botão "Fechar", frase de ajuda "Toque em cada selo..." e a faixa de rodapé "Sessão protegida · HIBP · TLS 1.3 · OAuth 2.1". Mover para um componente próprio (CartoesSegurancaPaxmed.tsx) que receba os textos por props. Não encurtar nenhuma palavra. Porquê: o cliente e a clínica leem esses cartões para confiar no acesso.

3. REMOVER de /login somente as abas "Clínica / Colaborador" e "Cliente" e o necessário para deixar a tela exclusivamente profissional. Tudo o mais permanece igual (campos, botão "Acessar PAXMED", Esqueci minha senha, Google, textos, rodapé PADCON).

4. REUTILIZAR o componente dos cartões de segurança na entrada do paciente (/paciente), exatamente igual.

5. ORGANIZAR em componentes neutros (regra C das regras comuns) o que for da tela profissional também: LoginProfissional.tsx recebendo textos e ações por props, sem Supabase dentro.

6. SE A ADAPTAÇÃO PERDER ALGO, DIGA. Ao final entregue uma tabela "Antes x Depois" com cada item do inventário e a situação: mantido, movido ou removido (com o motivo). Nada pode estar "removido" sem que eu tenha pedido.

7. NÃO alterar a vitrine principal, o botão "Conheça a PADCON Platform" nem a lógica de autenticação.
