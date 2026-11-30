# PAXMED — acesso do médico e da clínica

## 1. Resultado esperado

Ao abrir “Área do Médico / Clínica” na vitrine pública, a pessoa deve ver no Manager a subvitrine original de acesso PAXMED do repositório `caio-padua/SITES-LOVABLE`, commit `b62dfbd71a9753c8ca664a0482942135f8570dfb`, sem a janela nativa de autenticação do navegador. O formulário deve chamar a autenticação real de colaborador do Manager, gravar a sessão reconhecida pelas rotas protegidas e encaminhar para a área adequada. “Sou Paciente” deve abrir a área atual do paciente em `/area`.

## 2. Escopo e linhas vermelhas

- Preservar a vitrine pública atual, inclusive os textos exatos “Área do Médico / Clínica” e “Portal do Paciente”.
- Preservar o destino do botão profissional em `/login` e o destino do Portal do Paciente em `/area`.
- Não trocar nem afrouxar a autenticação de colaborador, a autorização por perfil, o contexto de clínica ou as proteções de prontuários.
- Reproduzir a composição e as artes originais do commit informado, incluindo fundos próprios de computador e celular, marca PAXMED e marca PADCON; não usar imagem substituta sem avisar.
- Preservar recuperação de senha, acesso Google quando configurado e retorno seguro para a rota solicitada.
- O botão “Conheça a PADCON Platform” aponta exatamente para `https://padcon.com.br`.
- Não usar o endereço antigo do Railway encontrado no código original do Lovable; chamadas devem permanecer nas rotas relativas do Manager.
- Não incluir credenciais reais, não ler nem alterar dados de produção, não publicar e não reiniciar serviços.
- Não substituir configuração de destino antigo do Railway por uma nova URL presumida.
- Não alterar arquivos de trabalho simultâneo fora do escopo deste acesso.

## 3. Diagnóstico confirmado

- A tela profissional em `artifacts/padcom/src/pages/login/index.tsx` consulta `GET /api/collaborator/bootstrap-status` ao abrir, sem sessão.
- A rota correspondente responde somente `{ needsBootstrap: false, staff: [] }`; não lista profissionais nem permite criar credenciais.
- A solicitação que dispara a janela nativa é `GET /api/collaborator/bootstrap-status`: uma resposta `401` com `WWW-Authenticate: Basic realm="Padaxor"` faz o navegador pedir usuário e senha fora da tela do PAXMED.
- O código-fonte atual contém uma exceção somente para esse caminho, além dos caminhos exatos de recuperação; não libera o prefixo inteiro `/api/collaborator`.
- O teste integrado com o código-fonte atual confirma resposta `200` para a consulta de status e ausência de desafio durante a abertura de `/login`.
- A prévia que já estava em execução ainda devolve `401` JSON com `{"error":"Acesso restrito: faça login de colaborador"}` nessa consulta, mas sem `WWW-Authenticate`. O processo não foi reiniciado por instrução, então continua com código compilado anterior; a compilação e os testes usam o código-fonte atualizado.
- A ordem anterior de módulos permitia que uma proteção geral de outro módulo interceptasse caminhos posteriores. No código-fonte atual, as proteções gerais estão limitadas aos caminhos de cada módulo; o teste integrado verifica esse comportamento.
- O antigo endereço do serviço de API no Railway respondeu `404` (“Application not found”) na mesma leitura. Esse destino antigo não equivale ao serviço acessível pelo domínio público do PAXMED.
- A página `/login` e o envio de credenciais já usam as rotas de colaborador do Manager. A sessão é guardada pelo cliente e reapresentada como token nominal; a rota profissional continua protegida.
- A compilação da aplicação e os testes integrados usam o código-fonte atual, não o processo antigo que ainda atende à prévia.

## 4. Mudança delimitada

Manter a exceção somente para `/api/collaborator/bootstrap-status` e os dois caminhos exatos de recuperação. Restringir cada controle geral ao prefixo das rotas do próprio módulo, sem remover autenticação, perfil, autoridade administrativa ou vínculo de clínica. As rotas públicas do Portal do Paciente continuam com a validação própria de paciente.

Portar a subvitrine do commit Lovable fixado, com fundos e marcas locais. O formulário continua enviando ao Manager, armazenando a sessão profissional reconhecida e respeitando `returnTo`; “Sou Paciente” abre `/area`. Nenhum endereço do Railway foi copiado para o fluxo.

Manter a resposta de status atual, sem dados pessoais. Não liberar o prefixo `/api/collaborator`, o caminho de criação inicial de credenciais, rotas de clínica ou rotas de prontuário. A exceção do perímetro remove somente o desafio da consulta de status; os controles de cada módulo continuam ativos e limitados aos caminhos daquele módulo.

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

## 7. Referência original fixada

- A revisão do GitHub confirmou o commit `b62dfbd71a9753c8ca664a0482942135f8570dfb`, cujo arquivo de tela é `src/routes/login.tsx`.
- O código original aponta para imagens servidas pelo próprio Lovable, cujos metadados `.asset.json` estão versionados, mas cujos bytes não estão no repositório.
- As imagens foram recuperadas em modo somente leitura de `https://paxmed.lovable.app/__l5e/assets-v1/` usando os identificadores e nomes registrados nos metadados do commit.
- A implementação no Manager usará cópias locais dos arquivos recuperados, com verificação de tamanho e resumo criptográfico; a tela e a API não dependerão da hospedagem Lovable nem do Railway.
- O código Lovable usa um serviço de autenticação e um endereço antigo do Railway. Esses caminhos não serão copiados: somente a camada visual e as artes serão portadas; o fluxo funcional continuará no Manager.
- O tipo de letra serifada seguirá a lei tipográfica vigente do Manager, que proíbe reintroduzir Cormorant; o restante da composição e as imagens originais serão preservados.

## 8. Evidências registradas

Os resultados, capturas e limitações desta execução estão em `specs/evidencias-paxmed-subvitrine.md`. Os testes usaram somente contas e dados sintéticos, com banco descartável ou respostas de autenticação simuladas. Nenhuma credencial real foi usada ou registrada.

## 9. Critérios adicionais para esta revisão

1. A vitrine pública permanece byte a byte sem alterações de conteúdo, rótulos e destinos.
2. `/login` mostra as artes originais locais em computador e celular.
3. O acesso profissional usa `POST /api/collaborator/login`, valida a sessão em `/api/collaborator/me` e preserva `returnTo` dentro do Manager.
4. “Sou Paciente” navega para `/area`, sem reaproveitar a autenticação de cliente do Lovable.
5. Recuperação de senha e login Google permanecem ligados às rotas atuais do Manager.
6. Credencial inválida não produz cabeçalho `WWW-Authenticate`; rotas de prontuário e de outra clínica continuam protegidas.
7. Compilação e testes usam ambiente de teste; a prévia visual é conferida em computador e celular sem reiniciar o serviço ativo.
8. A vitrine inicial exibe o CTA da PADCON com o destino exato `https://padcon.com.br`.
9. Revisão independente, arquivos não recuperados, erros de console ou cenários sem prova bloqueiam a homologação e são descritos no relatório.

## 10. Estado desta homologação

A tela e os testes estão prontos no código-fonte; a compilação e os testes direcionados passaram. A prévia visual foi conferida sem reiniciar os serviços. A prévia atual ainda atende pelo processo antigo, que responde `401` JSON na consulta de status; por isso, a correção não foi ativada nesse processo. A revisão independente obrigatória também não pôde ser feita nesta sessão. Estado: BLOQUEADO para homologação; não publicar nem reiniciar continua sendo a instrução vigente.
