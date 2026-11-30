# Evidências — acesso do médico e da clínica no PAXMED

> Registro histórico. O resultado desta implementação, as capturas atuais e o estado do processo de API estão em `specs/evidencias-paxmed-subvitrine.md`; as limitações abaixo retratam somente a revisão anterior.

**Data:** 29/11/2026, horário de São Paulo  
**Estado:** código e testes prontos; homologação bloqueada pela revisão independente indisponível  
**Escopo:** autenticação do Manager, proteção por perfil e clínica, vitrine pública e Portal do Paciente

## 1. Causa encontrada

1. A consulta `GET /api/collaborator/bootstrap-status`, chamada ao abrir `/login` sem sessão, recebia `401` com `WWW-Authenticate: Basic realm="Padaxor"`. Esse cabeçalho solicita ao navegador a janela nativa de autenticação.
2. A mesma janela não era o único bloqueio. Um roteador de administração do Trello aplicava uma exigência geral de colaborador a caminhos que não pertenciam ao módulo e interceptava o login antes da rota correta.
3. Outros roteadores tinham controles gerais de colaborador, perfil ou módulo sem prefixo próprio e também podiam interceptar chamadas destinadas a outros módulos.
4. O endereço antigo do serviço de API no Railway respondeu `404`. Ele não foi adotado como destino novo nem alterado.

## 2. Correção delimitada

1. A lista de exceções da autenticação básica libera somente o caminho exato de status inicial.
2. Os controles gerais de cada roteador agora ficam limitados aos prefixos das rotas daquele módulo.
3. Nenhum controle de colaborador, perfil, autoridade administrativa, clínica ou prontuário foi removido.
4. O login continua chamando a autenticação real de colaborador do Manager e guarda a sessão retornada.
5. O destino do botão profissional permanece `/login`; o Portal do Paciente permanece em `/area`.
6. O teste de navegador adapta apenas a origem HTTP local de teste para a origem HTTPS pública permitida, sem alterar a configuração de origem da aplicação.

## 3. Testes e compilação

| Verificação | Resultado | O que demonstra |
|---|---|---|
| `pnpm --filter @workspace/api-server run build` | Passou | O servidor de API compila com os controles limitados por caminho |
| `pnpm --filter @workspace/padcom run build` | Passou | O Manager compila; nenhuma tela ou rótulo foi alterado nesta correção |
| `pnpm --filter @workspace/api-server exec vitest run src/tests/vitrine-publica-perimetro.test.ts` | 4 de 4 passaram | Vitrine, destino profissional, Portal do Paciente e rotas protegidas |
| `pnpm --filter @workspace/api-server exec vitest run src/tests/servidor-completo-clinicas-ab.test.ts` | 12 de 12 passaram | Login, recusa de credencial inválida, isolamento entre duas clínicas e limites entre médico e cliente |
| `pnpm exec vitest run artifacts/padcom/src/pages/login/login-request.test.ts artifacts/padcom/src/lib/host-vitrine.test.ts` | 8 de 8 passaram | Envio único do login após confirmação de disponibilidade e destinos por domínio |
| `pnpm --filter @workspace/api-server exec vitest run src/tests/collaborator-google-auth.test.ts` | 60 de 60 passaram | Testes existentes de autenticação de colaborador e sessão |
| `git diff --check` | Passou | Nenhum erro de espaços ou formatação no diff |

Os testes de servidor completo criam banco descartável, profissionais, clientes e clínicas sintéticos. Eles verificam que:

- credencial profissional inválida retorna erro em JSON, sem o cabeçalho de desafio do navegador;
- cada profissional recebe sessão reconhecida pelas rotas protegidas e enxerga somente sua clínica;
- sessão ausente continua sem acesso às rotas de colaborador e do Portal do Paciente;
- credenciais de médico e cliente não são intercambiáveis;
- um cliente não abre nem altera o cofre de outra clínica;
- um médico de outra clínica não acessa convite destinado ao médico correto;
- o perfil médico não recebe acesso de autoridade executiva.

## 4. Capturas e referências

| Arquivo | Evidência |
|---|---|
| `screenshots/paxmed-public-before.png` | Captura anterior da vitrine pública; nenhuma tela da vitrine foi editada |
| `screenshots/paxmed-login-current-desktop.jpg` | Tela de acesso atual do Manager em computador |
| `screenshots/paxmed-login-current-mobile.jpg` | Tela de acesso atual do Manager em celular |
| `screenshots/paxmed-lovable-login-reference.png` | O endereço de prévia do Lovable abre a tela genérica de acesso da plataforma, não o projeto PAXMED |

As capturas locais confirmam que o formulário PAXMED atual aparece em computador e celular. O console da prévia registrou uma resposta `401`; como o serviço em execução não foi reiniciado, essa captura não é prova de que o novo código já está ativo no processo.

## 5. Limitações e segurança operacional

1. O projeto do Lovable informado está privado. Não foi possível comparar visualmente a tela atual com o desenho original, nem afirmar correspondência exata.
2. A revisão independente exigida pelo Código Paxter não pôde ser iniciada neste ambiente. A revisão própria e os testes não substituem essa etapa; por isso, esta entrega não está homologada.
3. O serviço existente não foi reiniciado, publicado ou alterado. A correção está no código e foi testada em processo e banco descartáveis; ela não está ativa no serviço em execução.
4. Nenhum dado de produção foi alterado. Nenhuma credencial real ou segredo foi usado, exibido ou removido.
5. O endereço antigo do Railway continua sem ser tratado como destino válido, pois respondeu `404`.

## 6. Definição honesta do estado

**Resultado:** o código-fonte compila e as suítes direcionadas passaram. A vitrine e o Portal do Paciente passaram nos testes. O acesso real no serviço ativo, a comparação visual exata com o Lovable e a homologação independente continuam pendentes pelas limitações registradas acima.
