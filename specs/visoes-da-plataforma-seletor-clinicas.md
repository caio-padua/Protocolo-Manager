## Objetivo

Reorganizar o seletor visual exclusivo do CEO para localizar clínicas e perfis com rapidez, sem apresentar a seleção de referência como troca de identidade, autorização ou contexto operacional.

## Requisitos

1. Renomear a ferramenta como “Visões da Plataforma” e alinhar seu acionador à busca de menus na barra lateral.
2. Abrir uma experiência pesquisável com categorias, especialidades, clínicas e perfis em painéis paralelos no notebook e empilhados no celular.
3. Buscar por nome da clínica, categoria, especialidade e perfil, sem acentos e sem diferenciar maiúsculas.
4. Usar exclusivamente a classificação oficial da empresa, com múltiplas categorias/especialidades e clínica contada uma vez nos resultados.
5. Apresentar “Todas as clínicas”; ordenar clínicas ativas primeiro e inativas depois, com aviso explícito de consulta somente.
6. Manter o perfil visual separado da referência de clínica. A simulação de perfil continua visual e o servidor continua sendo a fonte de autorização.
7. Selecionar uma clínica apenas como referência visual temporária; não alterar `tenantContext`, dados operacionais, filtros de outros módulos ou permissões.
8. Exigir rota de leitura exclusiva ao CEO, com apenas identificador, nome, situação e classificação oficial; nunca carregar dados de profissionais nessa rota.
9. Não manter seleção de clínica após fechar/reabrir sessão; não usar cache antigo e tratar carregamento, erro, nova tentativa e resposta atrasada sem exibir clínica anterior.
10. Preservar a navegação existente, a lista atual de perfis, atalhos de teclado e o comportamento do menu quando a ferramenta estiver fechada.

## Falhas previstas e barreiras

| Falha | Gravidade | Barreira | Prova |
|---|---|---|---|
| Pessoa sem autoridade lê clínicas globais | Crítica | `requirePlatformOwner` no endpoint composto | Requisição sem sessão e sessão não proprietária são recusadas |
| Seleção aparenta alterar o tenant ativo | Crítica | Rotular como referência visual; não persistir nem enviar identificador de clínica a módulos | Verificar chamadas e `tenantContext` inalterados |
| Clínica inativa parece operacional | Alta | Grupo separado, status explícito e aviso de consulta | Teste de seleção e captura |
| Clínica multicategoria duplica contagem | Alta | Deduplicar por identificador nos totais; repetir apenas entre grupos de categorias | Teste sintético |
| Resposta antiga aparece após mudança de sessão | Alta | `cache: no-store`, cancelamento/guarda da requisição e limpar ao desmontar | Teste de sessão/resposta atrasada |
| Catálogo fixo diverge dos dados reais | Alta | Usar `empresa_segmentos` e catálogo oficial no servidor | Contrato da rota e teste |
| Teclado ou leitor de tela não consegue navegar | Média | Diálogo acessível, botões semânticos, foco visível e Escape | Teste de teclado |

## Definição de pronto

1. O acionador tem a mesma largura útil e altura da busca de menu, alinhado às mesmas margens.
2. Desktop mostra painéis paralelos; celular empilha os painéis sem rolagem horizontal.
3. Busca e combinações categoria > especialidade > clínica retornam dados reais autorizados, incluindo múltiplas categorias sem duplicação final.
4. Ativas aparecem antes; inativas aparecem abaixo como consulta, sem efeito operacional.
5. Perfis visuais e clínicas de referência têm controles e rótulos independentes.
6. O seletor não modifica a clínica da sessão, autorização do servidor, dados clínicos, nem contexto financeiro.
7. Testes de endpoint cobrem CEO, acesso negado e escopo mínimo; testes de interface cobrem busca, combinação, teclado, sessão, loading/erro e celular.
8. Capturas atuais mostram notebook e celular; revisão visual registra o que foi ou não conferido.
9. Não há publicação, migração, alteração de dados empresariais, nem ação externa.

## Linhas vermelhas

- Não conceder nem simular autorização operacional pela escolha da clínica.
- Não alterar dados de clínica, profissionais, vínculos ou permissões.
- Não tratar categoria/especialidade da empresa como profissão ou habilitação do profissional.
- Não expor nomes de profissionais, documentos, dados fiscais ou informações clínicas neste seletor.
- Não publicar em produção nem sincronizar com GitHub.

## Revisão de desenho — vitrine em organograma (10/12/2026, pedido do Dr. Caio)

1. Os quatro painéis paralelos foram substituídos por uma subtela interna (vitrine) com fundo côncavo simples, dentro do mesmo diálogo.
2. A vitrine é um organograma horizontal: categorias em linha; um clique abre embaixo, ligado por uma chave lateral, as especialidades e depois as clínicas; novo clique fecha.
3. Passar o mouse levanta o retângulo; o selecionado fica com contorno. No celular as linhas quebram em vez de rolar de lado.
4. O Perfil visual continua como segunda subtela, independente da clínica de referência. Regras de segurança e de referência apenas visual permanecem inalteradas.
