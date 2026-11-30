# Evidências atuais — subvitrine PAXMED e acesso profissional

**Data:** 30/11/2026, horário de São Paulo  
**Estado:** código pronto e testes direcionados aprovados; homologação bloqueada pela revisão independente indisponível e pela ordem de não reiniciar o serviço  
**Fonte visual fixada:** `caio-padua/SITES-LOVABLE`, commit `b62dfbd71a9753c8ca664a0482942135f8570dfb`

## 1. O que foi implementado

1. `/login` agora apresenta a subvitrine escura e dourada baseada na tela original do Lovable.
2. O fundo próprio para computador, o fundo próprio para celular, o símbolo e o nome visual PAXMED e a marca PADCON estão salvos localmente no Manager.
3. O formulário continua usando `POST /api/collaborator/login`, guarda a sessão nominal do Manager e respeita o destino interno `returnTo`.
4. O botão “Sou Paciente” abre a área existente em `/area`.
5. Recuperação de senha e entrada pelo Google permanecem vinculadas aos fluxos atuais do Manager.
6. A página pública inicial, seus textos, botões e destinos não foram editados.
7. Nenhum endereço do Railway antigo foi colocado na subvitrine ou no fluxo de autenticação.
8. As afirmações de segurança não verificadas do Lovable foram substituídas por descrições restritas ao que o Manager faz: sessão profissional, perfil, vínculo de clínica e separação do Portal do Paciente.
9. A fonte serifada continua sendo a EB Garamond do Manager; a Cormorant do projeto Lovable não foi reintroduzida.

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
6. A prévia que já estava executando antes do trabalho ainda devolve `401` JSON nessa chamada, com a mensagem “Acesso restrito: faça login de colaborador”, mas sem `WWW-Authenticate`. Isso indica que o processo de API em execução ainda carrega uma compilação anterior à correção dos controles por módulo.
7. O processo de API não foi reiniciado, conforme a instrução. A correção está compilada e aprovada nos testes com processo novo, mas ainda não está ativa no processo antigo que atende à prévia.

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

## 6. Limitações e bloqueios restantes

1. Os arquivos binários não estão dentro do GitHub no commit fixado; a origem foi confirmada pelos identificadores e tamanhos dos manifestos. Não existe resumo criptográfico original versionado no GitHub para comparação independente dos bytes.
2. A página ao vivo do Lovable pode mudar depois do commit. A composição foi portada da fonte fixada; a prévia ao vivo não é prova da versão específica do commit.
3. O processo de API em execução ainda responde `401` JSON na consulta inicial. Não foi reiniciado, pois isso foi proibido expressamente; essa etapa aguarda autorização.
4. A entrada Google não foi executada contra uma conta real. Foram conferidos o botão disponível e os testes automatizados com identidade sintética.
5. O fluxo profissional foi validado em contas sintéticas e banco descartável; nenhuma credencial real foi usada.
6. O serviço não foi publicado, nenhum dado de produção foi alterado e nenhum segredo foi lido, alterado, removido ou exibido.
7. O endereço antigo do Railway não foi usado nem configurado.
8. A revisão independente obrigatória do projeto não pôde ser iniciada nesta sessão. A revisão do autor e os testes não a substituem.

## 7. Veredito

O código-fonte, a interface e os testes direcionados estão prontos. A correção do login está comprovada em um servidor construído a partir do código atual, mas a prévia ainda está ligada a um processo anterior. A ativação aguarda autorização explícita para reiniciar o serviço; a homologação também aguarda a revisão independente.
