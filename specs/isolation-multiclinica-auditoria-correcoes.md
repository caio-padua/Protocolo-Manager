# Auditoria e correção do isolamento entre clínicas

Data: 29/11/2026
Status: EM CONSTRUÇÃO — autorização vigente para retomar isolamento completo
Autoridade: decisão do CEO de 30/10/2026, reiterada ao iniciar a Task #850

## Objetivo

Demonstrar e corrigir, com testes sintéticos isolados, que uma identidade autenticada só lê ou altera dados da clínica à qual tem vínculo autorizado no servidor.

## Escopo exato

1. Inventariar os módulos de rotas da interface de programação de aplicações (API), suas rotas, tabelas e efeitos; classificar cada um como clínico, administrativo, público, webhook ou saúde, justificando exclusões.
2. Conferir a identidade autenticada, o estado ativo do profissional, a versão da credencial, os vínculos empresariais e de unidades, a seleção de clínica e a autoridade global, sem inferir privilégio por categoria clínica nem aceitar empresa informada pelo navegador como concessão.
3. Nas operações clínicas protegidas, comprovar o escopo da clínica em listas, consultas por identificador, criações, alterações, exclusões, junções de tabelas, arquivos e chamadas a serviços externos.
4. Conferir que caminhos públicos e integrações externas expõem somente o conteúdo estritamente previsto e validam seu próprio token ou assinatura; falhas de autenticação, vínculo ou banco devem negar acesso.
5. Corrigir apenas lacunas comprovadas, preservando dados e comportamento legítimo; não fazer operações destrutivas nem reescrever domínios fora da autorização.
6. Validar em banco descartável e com serviços externos simulados: identidade sem vínculo, vínculo a clínica errada, clínica inativa, seleção adulterada, identidade global explicitamente autorizada, duas clínicas autorizadas, falha de banco e ausência de autenticação.
7. Relatar cobertura por rota e tabela, testes executados, limitações e itens que permaneçam sem certificação.

## Casos de falha previstos

| Gravidade | Falha possível | Barreira e prova exigida |
|---|---|---|
| Crítica | Dados de uma clínica retornam para identidade de outra | Consultas por lista e identificador devem negar a clínica errada; banco sintético confirma que nenhum registro cruzado foi alterado |
| Crítica | Identificador de clínica enviado pelo navegador concede acesso | Servidor confere vínculo atual em banco; seleções sem vínculo retornam recusa |
| Crítica | Categoria clínica ou marcador de médico principal vira autoridade global | Privilégio global depende de atribuição explícita e sessão autenticada; teste negativo para marcador clínico isolado |
| Crítica | Rotas administrativas de Drive e Planilhas passam antes do portão de colaborador e não declaram guarda própria | Exigir identidade de colaborador e autoridade global explícita antes de qualquer leitura, gravação ou chamada externa; provar recusa antes de executar efeitos |
| Alta | Rota pública ou webhook revela dados clínicos sem prova própria | Inventário de rotas públicas; prova de token/assinatura e teste sem credencial |
| Alta | Junção, arquivo ou serviço externo perde o escopo da clínica | Seguir o identificador até a origem; testar acesso permitido e negado sem disparo externo real |
| Alta | Falha de banco ou vínculo incompleto libera acesso por fallback | Teste de falha deve resultar em negação, sem contexto privilegiado substituto |
| Média | Requisição simultânea troca a clínica selecionada entre operações | Contexto isolado por requisição e teste concorrente com duas identidades |

## Descoberta confirmada durante a auditoria

O encadeamento em `artifacts/api-server/src/app.ts` aceita um token válido de colaborador no portão geral. No roteador principal, `admin-drive` e `admin-sheets` são montados antes de `collaboratorGuard`; esse guard protege apenas escritas em `site-content` e `cadastros`, e as regras de papel não cobrem `/admin/drive` nem `/admin/gerar-planilha-menus`. Os manipuladores encontrados nessas rotas não declaram guarda local. Portanto, o estado atual não demonstra proteção de proprietário para essas ações administrativas; `admin-drive` contém gravações no banco e operações de Google Drive. Isso é um defeito crítico de autorização e deve ser corrigido antes de qualquer homologação da tarefa.

Correção delimitada: exigir token nominal de colaborador e autoridade `platform_owner` autenticada no próprio roteador antes de qualquer rota administrativa de Drive ou Planilhas. Os testes devem provar 401 para ausência de token, 403 para colaborador sem autoridade global e ausência de chamadas externas ou gravações nesses dois caminhos negados. Não executar a chamada real de Drive ou Planilhas como teste.

Outras rotas administrativas encontradas na mesma revisão também dependiam apenas de `requireCeoInstance`, que valida configuração da instância, mas não a identidade nominal de quem fez a chamada: `/admin/planilha/*` e `/padaxor/*`. Elas serão mantidas atrás da trava da instância e receberão, antes dela, as guardas de colaborador e proprietário global.

Os roteadores `/agentes*` também estavam sem guarda nominal própria. A porta geral aceita tokens de colaborador, então essa ausência permitia chegar a funções de inteligência artificial, configurações globais e integrações sem comprovar autoridade global. A regra corrigida será colaborador autenticado mais proprietário global nesses módulos centrais.

Os callbacks Trello são exceções públicas necessárias para o provedor externo. A documentação oficial da Atlassian confirma assinatura `X-Trello-Webhook` baseada em `HMAC-SHA1` do JSON do pedido concatenado com a URL de callback. Eles devem validar essa assinatura antes de ler o banco, chamar inteligência artificial ou publicar comentários; sem o segredo configurado, devem falhar fechados. As chamadas `HEAD` de validação do Trello continuam públicas e sem efeitos.

Mais rotas globais sem autenticação nominal foram confirmadas: `/empresas/*` pode ler ou alterar cadastro empresarial e integrações; `/agenda-calendars/*` altera agendas da conta Google compartilhada; `/prova-de-valor/*` agrega métricas de várias clínicas; `/admin/preview-client/:id` cria um token de pré-visualização para qualquer cliente. Essas superfícies passam a exigir colaborador autenticado e proprietário global.

`/google-drive/*` também permitia operações globais e leituras de clientes por identificador sem provar a clínica. A correção exige colaborador em todo o roteador, limita configuração e envio de arquivos ao cliente pertencente à clínica resolvida no servidor e exige proprietário global para manutenção em lote e upload para pastas arbitrárias. As duas telas clínicas que acionam a configuração do Drive passarão o token nominal.

O módulo de avatares permitia gerar áudio e vídeo, enviar campanhas e alterar configuração sem autenticação nominal; parte das consultas ainda usava empresa padrão da sessão ou não filtrava por clínica. As ações de gestão e envio passam a exigir proprietário global, os clientes e avatares são conferidos pela clínica ativa e somente a URL do áudio temporário permanece pública com chave aleatória de validade curta, necessária ao provedor de mensagens.

Os cartões de tarefas e códigos de validação de sessão exibiam ou alteravam registros por identificador sem conferir a clínica. Agora exigem colaborador autenticado e escopam a clínica no banco; a conclusão do cartão registra o profissional autenticado, e o código de presença usa sorteio criptográfico e consumo atômico para não aceitar reutilização concorrente.

O fluxo comercial de domínios permitia listar propostas, gerar cobranças no Asaas e ativar domínio sem autoridade nominal; o callback de pagamento não validava a origem. As operações internas passam a exigir proprietário global; o callback público valida `asaas-access-token` contra o segredo cadastrado e ativa pelo mesmo serviço interno, sem chamar uma rota local desprotegida. A galeria de demonstração que envia mensagens reais fica limitada ao proprietário e à clínica do cliente, mesmo em desenvolvimento.

O cadastro de domínios, os dados de acesso do registrador, os comandos de compra, os aliases de e-mail e a ativação do Zoho também estavam expostos sem guarda local. O roteador de domínios passa a exigir colaborador e proprietário global em todas as rotas; as telas de administração enviam o token nominal.

Os cadastros compartilhados de exames, atributos e relações clínicas eram protegidos apenas por validação na tela. As leituras permanecem disponíveis para o trabalho clínico, mas qualquer escrita passa a exigir proprietário global autenticado; as telas administrativas já enviam o token nominal.

O painel global expunha agenda, identificadores de clientes, pagamentos e estoque sem autenticação; agora exige colaborador e proprietário global. A emissão em lote de documentos jurídicos também fica restrita ao proprietário. Endereços de atendimento agora exigem sessão e são conferidos pela clínica do cliente em leitura, criação, alteração e exclusão.

As listas compartilhadas de substâncias e os modelos documentais também só podem ser alterados pelo proprietário autenticado. A simulação do motor clínico exige sessão; a edição de pesos de regras exige proprietário.

As indicações e prescrições de treino não conferiam a clínica do cliente informado. Agora exigem colaborador autenticado, filtram os registros pela clínica ativa e não aceitam que o corpo da requisição escolha o profissional responsável; catálogos globais de treino só podem ser alterados pelo proprietário.

O catálogo de mensagens, o envio de amostras por e-mail ou WhatsApp e a consulta de status das mensagens externas agora exigem autoridade do proprietário; a tela de edição envia o token autenticado.

O envio de links de cadastro e foto agora exige sessão de colaborador e só localiza clientes da clínica ativa; as telas enviam a credencial da sessão.

As rotas internas de simulação e consulta do motor clínico passaram a exigir sessão profissional; a alteração de pesos continua limitada ao proprietário. O importador permanece protegido pelo token administrativo próprio.

As avaliações de enfermagem não filtravam os registros por clínica e aceitavam o profissional enviado pelo navegador. Agora as consultas e gravações verificam a empresa do cliente pela sessão e registram o profissional autenticado.

As faixas e saldos de receituários controlados estavam expostos entre profissionais, e o cadastro aceitava informar outro profissional. As rotas agora exigem sessão e usam apenas a identidade autenticada.

## Critérios de pronto

- Todos os módulos de rota foram inventariados e classificados; nenhuma exclusão clínica ficou sem justificativa.
- Cada rota clínica protegida e cada tabela acessada têm evidência de escopo ou defeito documentado.
- Todos os defeitos críticos e altos encontrados dentro deste escopo foram corrigidos e testados em ambiente isolado.
- Testes demonstram tanto o caminho permitido quanto a recusa de acesso entre clínicas para as operações aplicáveis.
- Rotas globais administrativas e de agentes negam sessões sem colaborador e colaboradores sem autoridade global.
- Empresas, agendas Google compartilhadas, métricas globais, pré-visualização de cliente e manutenção do Drive exigem autoridade global autenticada.
- Operações do Drive por cliente aceitam somente clientes da clínica selecionada e recusam identificadores de outra clínica antes de chamar o Google.
- Avatares e campanhas só leem ou enviam para a clínica ativa; o áudio de curta validade continua acessível ao provedor externo.
- Cartões clínicos e códigos de sessão respeitam a clínica; códigos são imprevisíveis e aceitos uma única vez.
- Cobranças e ativações de domínio exigem proprietário global; webhook sem segredo ou com token inválido não toca nas propostas.
- Gestão de domínios, credenciais do registrador, compras e aliases de e-mail exigem proprietário global autenticado.
- Catálogos compartilhados continuam disponíveis para leitura, mas só o proprietário global pode alterá-los.
- Painéis globais e emissão de documentos jurídicos exigem colaborador autenticado e proprietário global.
- Endereços de atendimento são limitados à empresa ativa do colaborador; identificadores de outras empresas não permitem leitura nem alteração.
- Listas compartilhadas, modelos documentais e pesos de regras clínicas não podem ser alterados por chamadas sem autoridade.
- Indicações e prescrições de treino só podem ler ou alterar dados de clientes da clínica ativa.
- Mensagens globais só são editadas pelo proprietário; envio de teste e consulta de status de provedor ficam protegidos.
- Links pessoais de cadastro e foto só podem ser enviados por colaborador para clientes da própria clínica.
- O motor clínico não é consultável sem sessão profissional; mudanças estruturais exigem proprietário ou o token administrativo específico.
- Avaliações de enfermagem exigem sessão, respeitam a clínica do cliente e usam a identidade do profissional autenticado.
- Faixas e saldos SNCR são privados por profissional; o identificador do responsável vem da sessão autenticada.
- A galeria de demonstração não pode ler ou enviar mensagens de clientes de outra clínica.
- Callbacks Trello rejeitam assinatura ausente, inválida ou sem segredo configurado; a assinatura sintética válida passa sem chamar serviços externos.
- A verificação manual final revisa o diff contra esta especificação e os casos de falha.
- Nenhuma escrita em banco de produção, publicação, envio externo real ou alteração de cobrança ocorreu.
- A resposta final apresenta nível, esperado, obtido e passou, além da cobertura e dos limites.

## Evidências atuais — 30/11/2026

- Onze arquivos de teste focados passaram, totalizando 183 testes; há também prova de isolamento de enfermagem e faixas SNCR em banco descartável com dados sintéticos.
- A verificação de tipos da API e da interface Padcom passou; `git diff --check` não encontrou erro de formatação.
- Os serviços de desenvolvimento da API e da interface reiniciaram; a tela pública de pré-visualização abre, mas o navegador de captura não tem sessão autenticada. Os pedidos protegidos retornam 401 e a interface após login permanece sem validação visual.
- O ambiente de desenvolvimento informou que `APP_ENCRYPTION_KEY` está ausente e usa fallback derivado de `SESSION_SECRET`, explicitamente impróprio para produção. O segredo do callback Trello também não está configurado; o callback permanece fechado e indisponível até configuração segura.
- A auditoria ainda não completou o inventário de todas as rotas, tabelas e integrações; esta evidência não certifica o sistema inteiro nem libera as fases de desempenho e peso de imagens.

## Retomada executiva — 06/12/2026 — Fase 1

- Base local conferida: `d57ca3534759809deb7fe281b965441eba53c6f9`, descendente dos três commits ZapSign citados pelo responsável.
- Executar somente isolamento nesta unidade; demais fases permanecem dependentes do relatório e aceite da fase bloqueante.
- Falha alta comprovada: `agendaWriteGuard` foi montado em `/agenda`, mas compara `req.path` com `/agenda/...`; Express remove o prefixo no middleware montado e a guarda não reconhece as operações.
- Impacto: a guarda de autorização local de agenda é contornada; a existência de portões externos não dispensa corrigir e testar a proteção do próprio roteador.
- Correção mínima: registrar a guarda sem remover o prefixo que ela verifica, preservando seus critérios e os contratos existentes.
- Provas obrigatórias: recusa sem autenticação, recusa de alteração global por administrador local, recusa de recurso/local/cliente da outra empresa, funcionamento legítimo e nenhuma gravação na recusa.
- Usar empresas 5 e 14 exclusivamente sintéticas em PostgreSQL descartável, sem copiar cadastros reais.
- Acrescentar prova da montagem do middleware no roteador; testar a função isolada não detectou esta falha.
- Não homologar a Fase 1 inteira enquanto o inventário e a conferência de todas as rotas e serviços não estiverem completos.
- As vinte e seis solicitações existentes, os históricos e todas as migrações devem permanecer intocados.
- Revisão independente confirmou o reparo de montagem e apontou duas falhas altas adicionais, anteriores ao reparo: variantes de maiúsculas/barra final da agenda contornavam comparações; o perímetro bloqueava downloads públicos de exames antes de validar seu token.
- Correções complementares: normalizar somente o caminho usado pela guarda da agenda; liberar no perímetro apenas GET/HEAD dos dois formatos exatos de download, mantendo validação criptográfica, vínculo cliente/documento, vencimento e revogação no manipulador real.
- Não liberar o prefixo inteiro de exames nem alterar as políticas de token, autenticação, emissão, revogação ou retenção.
- Nova prova usa perímetro ativo com senha sintética, contexto de empresa e autorização por papel na ordem real, sem importar a inicialização de serviços de `app.ts`.

### Evidência executada nesta retomada

| Verificação | Resultado real | Limite |
|---|---|---|
| Rodada inicial selecionada | 243 aprovados e 2 falhados, em 22 arquivos | Não representa a suíte inteira |
| Rodada ampliada da agenda | 218 aprovados e 19 falhados, em 27 arquivos | Categoria: 14 falhas; diagnóstico de vínculo: 4; ciclo Google: 1; origem ainda não comparada com a base |
| Rodada final dos reparos | 147 aprovados, zero falhas, em 9 arquivos | Banco descartável; serviços externos simulados; não somar às rodadas sobrepostas |
| Consulta avulsa sintética | Empresas 5 e 14 criam somente suas sessões; cliente/agenda cruzados e empresa adulterada recusados | Contexto de sessão injetado no teste; não certifica login global |
| Download de exame sintético | Token correto abre; ausente, inválido, vencido ou de cliente divergente recusa; escrita permanece no perímetro | Não comprova jornada real do cliente |
| Bibliotecas TypeScript | Compilação de referências aprovada | Separada da verificação do servidor |
| Tipagem do servidor | Dois erros em `area-paciente-medicacoes.ts`, linhas 205 e 229 | Campo `orientacao` opcional não atende contrato; ainda bloqueia verificação geral |
| Compilação e reinício do servidor de desenvolvimento | Compilou e iniciou após o conjunto de reparos | Não houve publicação |
| Saúde de desenvolvimento | HTTP 200, banco conectado, ZapSign conectada | Estado de saúde não confirma as solicitações individualmente |
| Saúde de produção | HTTP 200, estado parcial, banco conectado, ZapSign não configurada | Revisão implantada não identificada pelo serviço de saúde |
| Logs de produção | `APP_ENCRYPTION_KEY` ausente impede decifrar credenciais de ZapSign, Telegram e segredo do webhook Asaas | Não alterar chave nem cifrados sem recuperação validada; nenhuma correção em produção autorizada |
| Conferência visual sem sessão | Estrutura do painel carrega; chamadas protegidas recusam com 401 | Área autenticada e jornada clínica não verificadas |

Revisão independente: aprovou o reparo inicial de montagem e a dependência de banco do teste de assinatura, reprovando a homologação integral da fase.
As duas falhas adicionais apontadas foram corrigidas e cobertas pela rodada final; não houve uma segunda revisão independente desse complemento.

**Estado de aceite: FASE 1 PARCIAL E BLOQUEADA.**
Os 198 arquivos de rotas foram contados, não individualmente certificados.
Não há percentual fundamentado de conclusão do produto ou da fase.
As fases seguintes não foram executadas como entregas de homologação nesta unidade.

## Fora do escopo e linhas vermelhas

- Construir telas de governança, novo centro de comando, licenciamento, cobrança ou tarifa.
- Fazer limpeza de cadastros, vínculos ou hierarquia empresarial; excluir ou truncar qualquer dado.
- Alterar o motor de cálculo de orçamento ou a rota `/api/budgets/calculate`.
- Promover automaticamente profissional, categoria ou clínica a proprietário da plataforma.
- Usar prontuários, clientes ou credenciais reais em testes.
- Operar ou gravar em produção, publicar ou enviar mensagens reais.
- Declarar o sistema inteiro certificado se houver rota, tabela ou integração sem evidência.

## Especificação anterior

`specs/governanca-multiclinica-PENDENTE.md` preserva decisões históricas mais amplas e a pausa original de 20/06/2026. Para esta tarefa, a autorização posterior de 30/10/2026 retoma somente o isolamento entre clínicas. O restante da governança continua fora do escopo e não é reativado por esta especificação.
