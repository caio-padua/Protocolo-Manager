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
- Não incluir credenciais reais, não ler nem alterar dados de produção e não publicar. Reiniciar somente workflows de desenvolvimento quando houver pedido explícito; nunca reiniciar produção nesta tarefa.
- Não substituir configuração de destino antigo do Railway por uma nova URL presumida.
- Não alterar arquivos de trabalho simultâneo fora do escopo deste acesso.

## 3. Diagnóstico confirmado

- A tela profissional em `artifacts/padcom/src/pages/login/index.tsx` consulta `GET /api/collaborator/bootstrap-status` ao abrir, sem sessão.
- A rota correspondente responde somente `{ needsBootstrap: false, staff: [] }`; não lista profissionais nem permite criar credenciais.
- A solicitação que dispara a janela nativa é `GET /api/collaborator/bootstrap-status`: uma resposta `401` com `WWW-Authenticate: Basic realm="Padaxor"` faz o navegador pedir usuário e senha fora da tela do PAXMED.
- O código-fonte atual contém uma exceção somente para esse caminho, além dos caminhos exatos de recuperação; não libera o prefixo inteiro `/api/collaborator`.
- O teste integrado com o código-fonte atual confirma resposta `200` para a consulta de status e ausência de desafio durante a abertura de `/login`.
- Antes do reinício solicitado, a consulta de status da prévia antiga devolvia `401` JSON; depois do reinício, `/api/healthz` e `/api/collaborator/bootstrap-status` responderam `200` sem `WWW-Authenticate`.
- O envio sintético pelo navegador da prévia reiniciada chegou a `POST /api/collaborator/login`, mas recebeu `500` porque o proxy encaminhou `Origin: http://127.0.0.1`, origem de prévia não permitida pela lista CORS atual. O log confirmou a recusa em `securityConfig.ts`; a causa não era senha nem autenticação de colaborador.
- A ordem anterior de módulos permitia que uma proteção geral de outro módulo interceptasse caminhos posteriores. No código-fonte atual, as proteções gerais estão limitadas aos caminhos de cada módulo; o teste integrado verifica esse comportamento.
- O antigo endereço do serviço de API no Railway respondeu `404` (“Application not found”) na mesma leitura. Esse destino antigo não equivale ao serviço acessível pelo domínio público do PAXMED.
- A página `/login` e o envio de credenciais já usam as rotas de colaborador do Manager. A sessão é guardada pelo cliente e reapresentada como token nominal; a rota profissional continua protegida.
- A compilação da aplicação e os testes integrados usam o código-fonte atual, não o processo antigo que ainda atende à prévia.

## 4. Mudança delimitada

Manter a exceção somente para `/api/collaborator/bootstrap-status` e os dois caminhos exatos de recuperação. Restringir cada controle geral ao prefixo das rotas do próprio módulo, sem remover autenticação, perfil, autoridade administrativa ou vínculo de clínica. Em desenvolvimento, aceitar somente a origem exata `http://127.0.0.1` usada pela prévia do Replit; não permitir origem local em produção nem adicionar curingas. As rotas públicas do Portal do Paciente continuam com a validação própria de paciente.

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
| Enviar o formulário pela prévia local de desenvolvimento | A origem exata `http://127.0.0.1` é aceita somente em desenvolvimento; origens desconhecidas e a origem local em produção continuam recusadas |
| Abrir a vitrine pública | Mesmo conteúdo, mesmos rótulos e mesmos destinos de antes |
| Abrir `/area` | Fluxo do Portal do Paciente continua disponível e sem alteração |

## 6. Verificação obrigatória

1. Gerar a compilação de produção do Manager e do servidor de API.
2. Executar os testes do perímetro PAXMED com servidor completo e PostgreSQL descartável.
3. Executar os testes de login, sessão, perfil e isolamento por clínica com dados sintéticos.
4. Conferir os testes existentes do Portal do Paciente e os rótulos e caminhos da vitrine.
5. Registrar capturas, resultados, comandos, limitações e a revisão independente sequencial.
6. Reiniciar somente os workflows de desenvolvimento explicitamente solicitados; não reiniciar produção.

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
7. Compilação e testes usam ambiente de teste; a prévia visual é conferida em computador e celular após o reinício explicitamente solicitado dos workflows de desenvolvimento.
8. A vitrine inicial exibe o CTA da PADCON com o destino exato `https://padcon.com.br`.
9. O teste da origem local confirma permissão somente em desenvolvimento e mantém a recusa em produção para a mesma origem e para origens desconhecidas.
10. Revisão independente, arquivos não recuperados, erros de console ou cenários sem prova bloqueiam a homologação e são descritos no relatório.

## 10. Estado desta homologação

A tela e os testes anteriores estavam prontos no código-fonte, mas o envio real pela prévia revelou uma recusa CORS da origem interna do proxy. Nesta execução, a origem exata foi liberada somente em desenvolvimento; os workflows de desenvolvimento do Manager e do servidor foram reiniciados a pedido do CEO. O envio sintético inválido agora chega à autenticação e recebe `401` JSON, sem desafio nativo. A revisão independente obrigatória e um login válido na prévia continuam sem prova. Estado: BLOQUEADO para homologação; não publicar nem reiniciar produção.

## 11. Preservação das estruturas na republicação

1. `acesso_primeiro_registro`, `vitrine_contatos.consentimento` e `vitrine_contatos.consentimento_em` são estruturas usadas pelo código atual, mas o banco de desenvolvimento não as contém no início desta correção.
2. A comparação de publicação indicou que a produção tem dois registros na tabela de acesso e três registros na tabela de contatos; esses objetos e seus dados não podem ser removidos nem substituídos pela cópia do banco de desenvolvimento.
3. Registrar as estruturas ausentes em uma migração central aditiva e idempotente, aplicada somente pelo fluxo de desenvolvimento do projeto.
4. Não adicionar essas tabelas ao conjunto administrado pelo Drizzle: elas são mantidas por SQL direto e o filtro atual exclui tabelas fora do esquema Drizzle.
5. A validação final deve confirmar que a migração de publicação não propõe excluir a tabela nem as duas colunas, sem aplicar nenhuma instrução à produção.
6. A cópia integral do banco de desenvolvimento para produção permanece proibida para esta correção.
7. A migração central foi aplicada pelo fluxo de pós-mesclagem somente no banco de desenvolvimento; o retropreenchimento existente vinculou zero registros. A tabela de acesso, as duas colunas de consentimento e os índices foram confirmados no desenvolvimento.
8. Testes sintéticos isolados confirmaram criação de estruturas ausentes, repetição segura da migração e preservação de dois registros de acesso e três contatos com seus valores de consentimento.
9. A nova comparação de publicação não propõe remover tabelas nem colunas e informa `hasStructuralDataLoss=false`. Restam somente duas substituições de restrições de verificação em tabelas fora deste escopo; a ferramenta informa zero linhas existentes e ainda marca `maybeNonBackwardsCompatible=true`. Nenhuma instrução foi aplicada à produção.
10. Na prévia, o acesso de teste com credencial inválida retorna `401` em JSON, sem cabeçalho `WWW-Authenticate` e sem janela nativa; uma chamada sem sessão a `/api/clients` continua recusada com `401`. O botão `Sou Paciente` abre `/area`.
11. A vitrine pública e o botão `Área do Médico / Clínica` foram verificados por teste de navegador; o botão institucional aponta para `https://padcon.com.br`. A recuperação foi verificada com respostas simuladas, sem envio de mensagem real. As capturas de desktop e celular mostram a subvitrine escura e dourada do Lovable.
12. A compilação do Manager e da interface de programação passou; a verificação de tipos do servidor passou; 101 testes totais em seis arquivos passaram, incluindo três testes isolados da migração. Um teste de clique que falhou sob inicialização paralela passou na repetição sequencial.
13. Não foi usado login real nem credencial real. O login válido e a gravação de sessão foram comprovados somente em banco isolado com contas sintéticas. A revisão independente sequencial ainda não foi realizada; portanto, a homologação e a republicação permanecem bloqueadas.
14. Após o fluxo de pós-mesclagem, dois workflows de sites não relacionados foram marcados como falhos por porta ocupada. As portas ainda respondem `302` em consulta somente de leitura; nenhum processo foi reiniciado ou encerrado manualmente.
