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
