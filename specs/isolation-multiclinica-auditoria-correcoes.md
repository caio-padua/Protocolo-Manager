# Auditoria e correção do isolamento entre clínicas

Data: 29/11/2026
Status: EM ESPECIFICAÇÃO — autorização vigente para retomar isolamento completo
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

## Critérios de pronto

- Todos os módulos de rota foram inventariados e classificados; nenhuma exclusão clínica ficou sem justificativa.
- Cada rota clínica protegida e cada tabela acessada têm evidência de escopo ou defeito documentado.
- Todos os defeitos críticos e altos encontrados dentro deste escopo foram corrigidos e testados em ambiente isolado.
- Testes demonstram tanto o caminho permitido quanto a recusa de acesso entre clínicas para as operações aplicáveis.
- A verificação manual final revisa o diff contra esta especificação e os casos de falha.
- Nenhuma escrita em banco de produção, publicação, envio externo real ou alteração de cobrança ocorreu.
- A resposta final apresenta nível, esperado, obtido e passou, além da cobertura e dos limites.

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
