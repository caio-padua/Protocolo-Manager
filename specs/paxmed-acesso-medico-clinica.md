# PAXMED — acesso do médico e da clínica

## 1. Resultado esperado

Ao abrir a área profissional pela vitrine pública do PAXMED, a pessoa deve ver o formulário de acesso já existente no Manager, sem a janela nativa de autenticação do navegador. O formulário deve usar a autenticação real de colaborador do Manager e a sessão emitida deve ser reconhecida pelas telas e pelas rotas protegidas.

## 2. Escopo e linhas vermelhas

- Preservar a vitrine pública atual, inclusive os textos exatos “Área do Médico / Clínica” e “Portal do Paciente”.
- Preservar o destino do botão profissional em `/login` e o destino do Portal do Paciente em `/area`.
- Não trocar nem afrouxar a autenticação de colaborador, a autorização por perfil, o contexto de clínica ou as proteções de prontuários.
- Não incluir credenciais reais, não ler nem alterar dados de produção, não publicar e não reiniciar serviços.
- Não substituir configuração de destino antigo do Railway por uma nova URL presumida.
- Não alterar arquivos de trabalho simultâneo fora do escopo deste acesso.

## 3. Diagnóstico confirmado

- A tela profissional em `artifacts/padcom/src/pages/login/index.tsx` consulta `GET /api/collaborator/bootstrap-status` ao abrir, sem sessão.
- A rota correspondente responde somente `{ needsBootstrap: false, staff: [] }`; não lista profissionais nem permite criar credenciais.
- O middleware de perímetro não libera esse caminho exato. Sem credencial, responde `401` com `WWW-Authenticate: Basic realm="Padaxor"`, que faz o navegador abrir a caixa nativa de autenticação.
- A leitura pública de `https://paxmed.com.br/api/collaborator/bootstrap-status` confirmou esse `401` e o cabeçalho de desafio. A tela local também exibiu uma falha `401` ao carregar.
- O antigo endereço do serviço de API no Railway respondeu `404` (“Application not found”) na mesma leitura. Esse destino antigo não equivale ao serviço acessível pelo domínio público do PAXMED.
- A página `/login` e o envio de credenciais já usam as rotas de colaborador do Manager. A sessão é guardada pelo cliente e reapresentada como token nominal; a rota profissional continua protegida.
- Na aplicação completa, liberar o perímetro por si só não basta: um roteador administrativo montado antes do roteador de colaborador responde `401` (“Acesso restrito: faça login de colaborador”) antes de a rota de login ou de status ser alcançada.
- O primeiro bloqueio era o roteador do Trello: seu controle geral exigia colaborador para qualquer caminho, embora devesse valer somente para `/agentes-trello`.
- Outros roteadores repetiam o mesmo padrão. Eles também aplicavam controles de módulo ou perfil fora do próprio prefixo e podiam interceptar rotas seguintes.
- A suíte integrada com clínicas e contas sintéticas confirmou o login dos médicos, o isolamento entre clínicas e o funcionamento das rotas do Portal do Paciente depois de limitar cada controle ao módulo correto.

## 4. Mudança delimitada

Adicionar somente `/api/collaborator/bootstrap-status` à lista de caminhos exatos sem autenticação básica. Restringir cada controle geral ao prefixo das rotas do próprio módulo, sem remover autenticação, perfil, autoridade administrativa ou vínculo de clínica. As rotas públicas do Portal do Paciente continuam com a validação própria de paciente.

Manter a resposta de status atual, sem dados pessoais. Não liberar o prefixo `/api/collaborator`, o caminho de criação inicial de credenciais, rotas de clínica ou rotas de prontuário. A exceção do perímetro remove somente o desafio da consulta de status; os controles de cada módulo permanecem ativos e passam a valer somente nos caminhos daquele módulo.

## 5. Casos de falha previstos

| Situação | Resultado obrigatório |
|---|---|
| Abrir `/login` sem sessão | Tela profissional visível; nenhuma resposta com `WWW-Authenticate` nessa consulta inicial |
| Enviar credenciais inválidas | Resposta de credenciais inválidas em JSON; nenhuma caixa nativa do navegador |
| Enviar credenciais válidas sintéticas | Token emitido pelo fluxo real de teste; `/api/collaborator/me` reconhece a sessão |
| Acessar dados clínicos sem sessão | Acesso recusado |
| Enviar token inválido ou expirado | `401` limpo, sem desafio de autenticação básica |
| Acessar outra clínica sem autorização | Acesso recusado, sem revelar dados da outra clínica |
| Abrir a vitrine pública | Mesmo conteúdo, mesmos rótulos e mesmos destinos de antes |
| Abrir `/area` | Fluxo do Portal do Paciente continua disponível e sem alteração |

## 6. Verificação obrigatória

1. Gerar a compilação de produção do Manager e do servidor de API.
2. Executar os testes do perímetro PAXMED com servidor completo e PostgreSQL descartável.
3. Executar os testes de login, sessão, perfil e isolamento por clínica com dados sintéticos.
4. Conferir os testes existentes do Portal do Paciente e os rótulos e caminhos da vitrine.
5. Registrar capturas, resultados, comandos, limitações e a revisão independente sequencial.
6. Não reiniciar os serviços existentes durante esta entrega.

## 7. Limitação visual

O projeto informado no Lovable é privado e não permite conferir a tela de referência sem acesso concedido. Enquanto não houver captura ou exportação fornecida, esta entrega deve preservar o formulário PAXMED já existente no Manager e não afirmar correspondência visual pixel a pixel com a tela privada.

## 8. Evidências registradas

Os resultados, capturas e limitações desta execução estão em `specs/evidencias-paxmed-acesso.md`. Os testes usaram somente contas e dados sintéticos em banco descartável. Nenhuma credencial real foi usada ou registrada.

## 9. Estado de homologação

O código e os testes automatizados estão prontos para revisão, mas a homologação permanece bloqueada: a revisão independente obrigatória não pôde ser iniciada neste ambiente. O serviço já em execução não foi reiniciado, por instrução expressa; portanto, a correção ainda não foi carregada pelo processo ativo nem validada em produção. Não houve publicação nem alteração de dados de produção.
