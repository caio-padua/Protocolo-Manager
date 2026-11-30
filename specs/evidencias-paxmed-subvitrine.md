# Evidências atuais — subvitrine PAXMED e acesso profissional

**Data:** 30/11/2026, horário de São Paulo  
**Estado:** verificação funcional atual aprovada no escopo testado; homologação formal bloqueada pela revisão independente ainda não realizada
**Fonte visual fixada:** `caio-padua/SITES-LOVABLE`, commit `b62dfbd71a9753c8ca664a0482942135f8570dfb`

## 1. O que foi implementado

1. `/login` agora apresenta a subvitrine escura e dourada baseada na tela original do Lovable.
2. O fundo próprio para computador, o fundo próprio para celular, o símbolo e o nome visual PAXMED e a marca PADCON estão salvos localmente no Manager.
3. O formulário continua usando `POST /api/collaborator/login`, guarda a sessão nominal do Manager e respeita o destino interno `returnTo`.
4. O botão “Sou Paciente” abre a área existente em `/area`.
5. Recuperação de senha e entrada pelo Google permanecem vinculadas aos fluxos atuais do Manager.
6. A página pública inicial e os rótulos dos botões foram preservados; os destinos de acesso profissional e do Portal do Paciente continuam `/login` e `/area`.
7. O botão “Conheça a PADCON Platform” aponta para `https://padcon.com.br`.
8. Nenhum endereço do Railway antigo foi colocado na subvitrine ou no fluxo de autenticação.
9. As afirmações de segurança não verificadas do Lovable foram substituídas por descrições restritas ao que o Manager faz: sessão profissional, perfil, vínculo de clínica e separação do Portal do Paciente.
10. A fonte serifada continua sendo a EB Garamond do Manager; a Cormorant do projeto Lovable não foi reintroduzida.

## 2. Imagens originais e integridade

O repositório de origem guarda os manifestos das imagens, mas não os arquivos binários. As imagens foram recuperadas por leitura dos identificadores presentes no commit fixado. Os sete arquivos locais têm tamanho e resumo criptográfico SHA-256 iguais aos registrados em `artifacts/padcom/public/vitrines/paxmed/lovable-login/README.md`.

| Evidência | Resultado |
|---|---|
| Fundo refinado para computador e celular, usado pela tela de login original | Recuperado; ambos os tamanhos e resumos conferidos |
| Fundo geral da vitrine para computador e celular | Recuperado; incluído como arquivo original, sem substituir o fundo da tela de login |
| Símbolo PAXMED, nome visual PAXMED e marca PADCON | Recuperados; tamanhos e resumos conferidos |
| Chamada de imagem durante a navegação | Arquivos servidos pelo Manager; não dependem do Lovable |

## 3. Diagnóstico da janela de autenticação do navegador

1. A solicitação que abria a janela nativa era `GET /api/collaborator/bootstrap-status`, disparada ao carregar `/login` sem sessão.
2. Quando essa chamada recebe `401` com o cabeçalho `WWW-Authenticate: Basic realm="Padaxor"`, o navegador abre a própria janela de usuário e senha.
3. O código-fonte atual libera somente esse caminho exato para a consulta de status, cuja resposta é fixa e não contém dados pessoais. Os caminhos exatos de recuperação também estão liberados.
4. O código-fonte preserva a proteção Basic (autenticação básica) nas demais APIs sem sessão e conserva a recusa de tokens inválidos sem emitir esse cabeçalho. Os controles por perfil, clínica e prontuário continuam ativos.
5. Os testes com o servidor completo e o código-fonte atual confirmam que abrir `/login` não gera desafio nem resposta `401`; credenciais de teste inválidas recebem uma recusa em formato JSON.
6. A captura direta da rota `/` da prévia genérica mostra o painel interno, porque o endereço local não usa o domínio `paxmed.com.br`; a vitrine foi capturada pelo teste de navegador com o domínio de homologação mapeado.
7. Na verificação anterior, o processo não foi reiniciado. A execução solicitada em 30/11/2026 reiniciou somente os workflows de desenvolvimento do Manager e do servidor de API.

## 4. Verificações realizadas

| Verificação | Resultado | Ambiente |
|---|---|---|
| `pnpm --filter @workspace/padcom run build` | Aprovado | Compilação do Manager |
| `pnpm --filter @workspace/padcom run typecheck` | Aprovado | Verificação de tipos do Manager |
| `pnpm --filter @workspace/api-server run build` | Aprovado | Compilação do servidor de API |
| `pnpm exec vitest run artifacts/padcom/src/pages/login/login-request.test.ts artifacts/padcom/src/lib/host-vitrine.test.ts` | 8 testes aprovados | Testes do cliente e roteamento por domínio |
| `pnpm exec playwright test e2e/paxmed-login-subvitrine.spec.ts` | 2 testes aprovados | Navegador; autenticação substituída por respostas sintéticas |
| `pnpm --filter @workspace/api-server exec vitest run --no-file-parallelism src/tests/vitrine-publica-perimetro.test.ts` | 4 testes aprovados | Servidor completo e navegador; origem, vitrine, login e limites de acesso |
| Suíte de clínicas e autenticação Google do colaborador | 76 testes aprovados | Contas sintéticas e banco descartável |
| Verificação dos arquivos originais | 7 de 7 tamanhos e resumos conferidos | Arquivos recuperados localmente |
| Captura da subvitrine | Computador e celular conferidos | Prévia do Manager; não houve reinício |

### 4.1 Casos cobertos por dados sintéticos

1. Acesso sem sessão continua recusado nas rotas protegidas.
2. Credenciais profissionais inválidas são recusadas sem janela nativa.
3. Login de médicos de teste em clínicas distintas gera sessão reconhecida pelo Manager.
4. Um médico não vê dados da clínica não autorizada.
5. As rotas do Portal do Paciente continuam usando a autenticação própria.
6. Recuperação de senha continua aceitando e recusando os casos definidos nos testes do servidor.
7. O vínculo Google exige identidade confirmada e sessão profissional, segundo os testes existentes.
8. O botão “Sou Paciente” navega para `/area`; o formulário e a mensagem de recuperação foram exercitados com respostas simuladas.

## 5. Capturas

| Arquivo | Conteúdo |
|---|---|
| `screenshots/paxmed-login-subvitrine-desktop.jpg` | Tela em computador |
| `screenshots/paxmed-login-subvitrine-mobile.jpg` | Tela inteira em celular |
| `screenshots/paxmed-vitrine-publica-2026-11-30-desktop.jpg` | Vitrine pública no domínio de homologação, em computador |
| `screenshots/paxmed-vitrine-publica-2026-11-30-mobile.jpg` | Vitrine pública no domínio de homologação, em celular |
| `screenshots/paxmed-cta-padcon-2026-11-30-desktop.jpg` | Seção do botão PADCON e seu endereço, em computador |
| `screenshots/paxmed-cta-padcon-2026-11-30-mobile.jpg` | Seção do botão PADCON e seu endereço, em celular |
| `screenshots/paxmed-login-subvitrine-2026-11-30-desktop.jpg` | Subvitrine profissional atual, em computador |
| `screenshots/paxmed-login-subvitrine-2026-11-30-mobile.jpg` | Subvitrine profissional atual, em celular |

## 6. Limitações e bloqueios restantes

1. Os arquivos binários não estão dentro do GitHub no commit fixado; a origem foi confirmada pelos identificadores e tamanhos dos manifestos. Não existe resumo criptográfico original versionado no GitHub para comparação independente dos bytes.
2. A página ao vivo do Lovable pode mudar depois do commit. A composição foi portada da fonte fixada; a prévia ao vivo não é prova da versão específica do commit.
3. O serviço ativo respondeu `200` nas consultas de prontidão e de status inicial do login; esse resultado é registrado na seção 8.
4. A entrada Google não foi executada contra uma conta real. Foram conferidos o botão disponível e os testes automatizados com identidade sintética.
5. O fluxo profissional foi validado em contas sintéticas e banco descartável; nenhuma credencial real foi usada.
6. O serviço não foi publicado, nenhum dado de produção foi alterado e nenhum segredo foi lido, alterado, removido ou exibido.
7. O endereço antigo do Railway não foi usado nem configurado.
8. A revisão independente obrigatória do projeto não pôde ser iniciada nesta sessão. A revisão do autor e os testes não a substituem.

## 7. Veredito

O código-fonte e as verificações direcionadas estão prontos. A execução solicitada a seguir reiniciou os workflows de desenvolvimento, identificou e corrigiu a recusa CORS da prévia local e confirmou a resposta esperada para credenciais sintéticas inválidas. A homologação formal permanece bloqueada pela revisão independente não realizada; produção não foi reiniciada nem publicada.

## 8. Verificação adicional — 30/11/2026

### 8.1 Observação direta no processo ativo

Consultas de leitura enviadas ao serviço local ativo:

| Solicitação | Resultado observado | Cabeçalho de desafio |
|---|---|---|
| `GET /api/healthz` | `200`, `{ "status": "ok" }` | Ausente |
| `GET /api/collaborator/bootstrap-status` | `200`, `{ "needsBootstrap": false, "staff": [] }` | Ausente |
| `GET /api/clients` sem sessão | `401`, acesso restrito a colaborador | Ausente no ambiente de desenvolvimento |

A consulta de prontidão e a consulta inicial do login já não devolvem `401` no processo ativo. As rotas clínicas continuam recusando acesso sem sessão.

### 8.2 Diagnóstico do desafio do navegador

1. O Manager consulta `/api/healthz` para confirmar que a interface de programação de aplicações está pronta antes de enviar a senha.
2. A tela também lê `/api/collaborator/bootstrap-status`; essa resposta é fixa e não revela dados pessoais.
3. O código atual libera somente esses caminhos de leitura e os caminhos exatos de recuperação; o login profissional é uma rota própria que valida credenciais.
4. A resposta `401` histórica não foi reproduzida no processo ativo desta execução. A verificação anterior registrava uma compilação antiga em execução; nenhuma regra de autorização foi enfraquecida para contornar o problema.
5. As rotas de clientes e demais dados clínicos continuam protegidas. Os testes do servidor completo verificaram tokens inválidos, autenticação básica e isolamento entre clínicas.
6. O navegador não abriu uma janela nativa durante o teste de credenciais inválidas; a recusa apareceu dentro da tela de login.

### 8.3 Mudança do botão PADCON

1. O texto “Conheça a PADCON Platform” foi mantido.
2. O destino agora é exatamente `https://padcon.com.br`.
3. O teste integrado conferiu o endereço, o texto, “Área do Médico / Clínica” e “Portal do Paciente”.
4. Os destinos do acesso profissional e do Portal do Paciente continuam `/login` e `/area`.

### 8.4 Testes desta execução

| Comando ou verificação | Resultado |
|---|---|
| Compilação e verificação de tipos do Manager | Aprovadas |
| Compilação e verificação de tipos do servidor de API | Aprovadas |
| Testes de prontidão, login, clínicas, Google simulado e perímetro — primeira execução | 85 aprovados; 1 falhou apenas pela comparação de maiúsculas no novo teste do texto |
| Teste integrado da vitrine e do perímetro após corrigir a comparação | 4 aprovados |
| Testes de prontidão, clínicas e login Google na primeira execução | Aprovados; ambiente PostgreSQL descartável |
| Testes do cliente de login e roteamento por domínio | 8 aprovados |
| Testes no navegador: “Sou Paciente”, credencial inválida sem desafio e recuperação | 2 aprovados |
| Capturas da vitrine e da seção PADCON em computador e celular | Conferidas visualmente; arquivos listados na seção 5 |
| Capturas da subvitrine de login em computador e celular | Conferidas visualmente na prévia |

A primeira falha foi somente o texto renderizado em letras maiúsculas. A comparação foi ajustada para ignorar caixa, e os quatro testes integrados passaram na repetição.

### 8.5 Limites e segurança

1. Os testes de autenticação e isolamento usaram médicos e clientes sintéticos em banco PostgreSQL descartável. O auxiliar do teste remove credenciais de serviços externos do ambiente e impede chamadas externas.
2. A recuperação de senha foi validada na interface com resposta simulada. Nenhuma mensagem real foi enviada.
3. O Google foi coberto por testes de identidade simulada; nenhuma conta real foi usada.
4. Nenhuma credencial real foi enviada; nenhuma chave ou segredo foi consultado ou alterado.
5. Nenhum dado de cliente em produção foi lido ou alterado; nenhum serviço de produção foi reiniciado; nenhuma publicação foi feita.
6. A nota do PADUA BRAIN sobre acesso e permissões respondeu `404` na tentativa pública de leitura e não pôde ser consultada.
7. A revisão independente sequencial exigida pelo Código Paxter não foi realizada; os testes e a revisão do executor não a substituem. Estado formal: BLOQUEADO para homologação.

### 8.6 Arquivos que entrariam numa publicação

| Arquivo | Entraria na publicação? | Motivo |
|---|---|---|
| `artifacts/padcom/src/vitrines/paxmed/pages/Home.tsx` | Sim | Muda apenas o endereço do botão PADCON |
| `artifacts/api-server/src/middleware/securityConfig.ts` | Sim | Adiciona uma única origem de prévia local, apenas quando `NODE_ENV=development`; a lista de produção não ganha essa origem |
| `artifacts/api-server/src/tests/vitrine-publica-perimetro.test.ts` | Não é executado na publicação | Confere destino, navegação, perímetro e capturas de evidência |
| `artifacts/api-server/src/tests/security-config-preview-origin.test.ts` | Não | Prova a origem local apenas em desenvolvimento e a recusa em produção |
| `specs/paxmed-acesso-medico-clinica.md` | Não | Registra o requisito do novo destino |
| `specs/evidencias-paxmed-subvitrine.md` | Não | Registra resultados, limites e evidências |
| Seis imagens em `screenshots/` | Não são servidas pela aplicação | Capturas de teste |

Nenhuma publicação foi iniciada. A alteração simultânea em `artifacts/mockup-sandbox/src/.generated/mockup-components.ts` não foi editada e permanece fora deste escopo.

## 9. Reinício e reteste solicitados — 30/11/2026

| Verificação | Resultado observado | Conclusão |
|---|---|---|
| Reinício de `artifacts/padcom: web` | O servidor de prévia iniciou e respondeu; a tela servida foi atualizada | Aprovado |
| Reinício de `artifacts/api-server: API Server` | A compilação do servidor concluiu e a porta de desenvolvimento abriu | Aprovado |
| `GET /api/healthz` pela prévia | `200`, sem `WWW-Authenticate` | Aprovado |
| `GET /api/collaborator/bootstrap-status` pela prévia | `200`, sem `WWW-Authenticate` | Aprovado |
| `POST /api/collaborator/login` pela tela, com identificador sintético inválido | `401` JSON “Usuário ou e-mail errado.”; sem `WWW-Authenticate` | Aprovado |
| Caixa nativa do navegador | Não abriu; o erro permaneceu dentro da tela PAXMED | Aprovado |
| Botão “Sou Paciente” | Navegou para `/area` | Aprovado |
| `GET /api/clients` sem sessão | `401`; acesso protegido continua recusado | Aprovado |
| Origem interna `http://127.0.0.1` | Permitida somente em desenvolvimento; recusada em produção | Aprovado |
| Origem desconhecida | Continua recusada | Aprovado |
| Domínio oficial `https://paxmed.com.br` | Continua permitido em produção | Aprovado |

### 9.1 Causa e correção

1. A prévia encaminha ao servidor a origem exata `http://127.0.0.1`.
2. A lista CORS não continha essa origem; o middleware recusava o pedido do formulário e a resposta aparecia como `500`.
3. A recusa CORS não continha o cabeçalho `WWW-Authenticate`; portanto, esse `500` não era a janela branca, embora impedisse o envio.
4. A correção libera somente essa origem literal quando `NODE_ENV` é `development`; não há curinga nem exceção local em produção.
5. A exceção de leitura de status continua limitada ao caminho exato; rotas de cliente, perfil, clínica e prontuário mantêm suas próprias proteções.

### 9.2 Comandos e limites

| Comando ou teste | Resultado |
|---|---|
| `pnpm --filter @workspace/api-server run typecheck` | Aprovado |
| Compilação do servidor ao reiniciar o workflow | Aprovada |
| `pnpm --filter @workspace/api-server exec vitest run src/tests/security-config-preview-origin.test.ts` | Dois testes aprovados |
| Suíte de vitrine, saúde, clínicas e autenticação Google | Quatro arquivos; 86 testes aprovados |
| `pnpm exec playwright test e2e/paxmed-login-subvitrine.spec.ts` | Dois testes aprovados; recuperação simulada |
| Envio pela prévia atual | Identidade sintética inválida; recusa `401` JSON, sem desafio |

O envio pela prévia comprovou o caminho até a autenticação, não uma entrada bem-sucedida. Nenhuma credencial válida real foi usada. Os testes isolados continuam sendo a prova de sessão sintética reconhecida e isolamento entre clínicas. A revisão independente continua pendente. Os avisos recorrentes de atualização da agenda nos registros do servidor são de outro fluxo e não foram alterados.
