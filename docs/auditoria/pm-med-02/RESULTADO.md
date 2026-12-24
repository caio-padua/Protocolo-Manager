# PM-MED-02 — Resultado (somente DEV privado; nada publicado, nenhum commit/push)

## O que entendi
Fechar o cadastro progressivo do PAX Member (uma identidade, pedir só o que falta, retomar depois), criar contratos mínimos e testáveis para Care, Finance e Invest (Finance e Invest bloqueados), e ampliar a página PAX Organograma do menu esquerdo com o Mapa PAX estratégico, restrito ao titular. Sem dinheiro, sem mensagens reais, sem dados reais.

## Rotas privadas (DEV)
- Cadastro: `/pax-member-homologacao` (perfis fictícios Marina Alves Duarte, Rafael Lima, Elisa Costa).
- Mapa: `/pax-organograma` (menu esquerdo "Mapa PAX (PAX Organograma)"); API `GET /api/ceo/pax-mapa`.
- Interoperabilidade: `GET/PUT /api/area-paciente/pax-member/cadastro-progressivo/interop[/:destino]`, `/interop/:destino/simulacao`. Contato: `PATCH .../contatos/:id`.

## Arquivos principais
Backend: `lib/pax-member/cadastro-progressivo.ts`, `lib/pax-member/interop.ts`, `lib/pax-mapa/fonte.ts`, `routes/pax-member-cadastro.ts`, `routes/pax-mapa.ts`, `routes/index.ts`. Frontend: `components/pax-member/PaxMemberCadastroProgressivo.tsx`, `components/pax-mapa/PaxMapaEstrategico.tsx`, `components/SomenteTitular.tsx`, `pages/pax-organograma.tsx`, `App.tsx`, `components/layout/Layout.tsx`. Testes: `pm-med-02-cadastro-interop.test.ts`, `pm-med-02-mapa.test.ts`, `e2e/pm-med-02-cadastro-mapa.spec.ts`. Docs: `docs/arquitetura/MAPA-PAX.md`, `pax-mapa.v1.json`. Scripts: `scripts/pm-med-02-exportar-mapa.mjs`, `artifacts/api-server/scripts/pm-med-02-tokens-dev.ts` (recusa produção).

## Provas (logs nesta pasta)
| Frente | Resultado | Log |
|---|---|---|
| Testes de API (PM-MED-01/02/02A, Odonto fotos/consentimento, cofre, login) | PASS 110/110 | log-testes-pm-med-02.txt |
| Determinístico: contratos, bloqueio 423, paxId distinto por destino, revogação imediata, consumidor simulado recusa campo/versão/chave proibida | PASS | idem |
| Funcional: forma de aprender, editar/remover contato, retomada, conclusão, isolamento por titular (duas clínicas/titulares) | PASS | idem |
| Segurança: usuário comum 403 na API e bloqueado no acesso direto; sem item no menu | PASS | log-e2e-visual.txt |
| Visual desktop 1280 e celular 390, PM-MED-02 e 02A (12 testes) | PASS 12/12 | log-e2e-visual.txt |
| Regressão visual PM-MED-01 (8 testes) | PASS 8/8 | log-e2e-regressao-pm-med-01.txt |
| Fonte do mapa sincronizada com o JSON | PASS | log-mapa-fonte.txt |
| tsc api-server e padcom | PASS | log-tsc.txt |
| Regressão PaxCare | 17 falhas PREEXISTENTES (16 consumo-postgres + 1 banco isolado, colunas de estorno ausentes no banco de teste); nada novo | log-regressao-paxcare.txt |
| Semântico (linguagem natural/IA) | NÃO EXECUTADO: esta etapa não usa IA | — |

## PM-MED-02A (adendo de QA)
**Interoperabilidade.** `escolhaAtual` olhava só `ativo`. Agora vale somente o ÚLTIMO evento e só se ele aceitou a versão E a finalidade vigentes; contrato mudado exige novo aceite e a lista mostra "O contrato mudou desde o seu aceite". O PUT para ativar exige `versaoContrato` e `finalidade` do contrato que a pessoa viu: ausentes = 400; diferentes = 409 `contrato_mudou` (aba velha não aceita termos novos), sem gravar nada. Revogar é sempre permitido, inclusive destino bloqueado. Sem ressurreição: aceite antigo, revogação posterior e retorno ao texto anterior continuam fechados.
**Edição concorrente.** Preferências e contatos ganharam coluna `versao` (aditiva). Salvar/editar exige a versão vista; versão diferente = 409 `conflito_edicao` e nada é sobrescrito; sem versão em registro existente = 428; duas primeiras gravações simultâneas: uma vence, a outra 409; remover contato também confere a versão. A tela avisa "alterado em outra aba", recarrega e descarta o rascunho local.
**Organograma no celular (390 px).** Abaixo de 640 px a árvore vira lista vertical recuada: PADCOM no topo, dentro da tela, itens de 44 px, detalhe abre logo abaixo do item tocado. Desktop mantido.
**Testes novos (API, PG sintético):** aceite care.v0; finalidade antiga; último evento manda; aba velha 409/400 sem gravar; contrato muda depois do aceite; revogar com destino bloqueado; preferências em duas abas; primeira gravação simultânea; contatos editar/remover com versão. **Novas telas/capturas:** `mobile-7-mapa-topo-arvore-vertical`, `mobile-8-mapa-detalhe-finance`, `desktop/mobile-9-conflito-duas-abas`; teste de duas abas no e2e.
**Observação:** rodar os dois arquivos e2e juntos no mesmo minuto aciona o limite de requisições da API (429) nos últimos testes; por isso foram rodados separados, sem afrouxar a segurança.
**Alteração em teste antigo:** `pm-med-01-autorizacao` passou a esperar `versao: 0` nas preferências.

## PM-MED-02B (revisão do Codex)
| Item | Situação | Prova |
|---|---|---|
| Troca de e-mail entre cadastros sem CPF (`alterarCadastroTitular`) | CORRIGIDO NESTA ETAPA. Antes, CPF vazio dos dois contava como "mesmo titular". Agora só há exceção à duplicidade com o MESMO CPF preenchido nos dois. Faltando identificador: 409 com mensagem neutra ("Não foi possível usar este e-mail. Use outro ou procure o atendimento."), sem revelar dados e sem mudar registros. | `pm-med-02b-cadastro-titular.test.ts` (5): ambos sem CPF; só um com CPF (nos dois sentidos); CPFs distintos; mesmo CPF com máscara diferente (permitido); e-mail livre e regravar o próprio. |
| Prévia Care ao revogar | CORRIGIDO. A prévia só aparece se o destino estiver ativo e liberado; revogar, trocar escolha ou trocar de sessão invalida prévia e resposta atrasada (contador de pedido). | e2e `02B`: autorizar, ver, revogar = prévia some; resposta atrasada 1,5 s chega depois da revogação e não aparece. |
| Contato longo a 390 px | CORRIGIDO. Campo e ações empilhados, campo em largura total, Salvar e Cancelar visíveis, sem rolagem lateral. | e2e `02B` mede campo e botões (≥ 44 px, dentro da tela) + captura `mobile-10-editar-contato-longo`. |
| Teste antigo de preferências | JÁ ESTAVA CORRIGIDO NA 02A (`aprender: ""` e `versao: 0` na comparação estrita, nenhuma asserção retirada). | `pm-med-01-autorizacao.test.ts` linha 87. |
| 02A (aceite vigente, duas abas, árvore vertical) | Preservada, sem refazer. | idem acima. |
| JPEG do mapa completo | Regenerado (8 imagens, `MANIFESTO-JPEG.json`). | — |

### Regressão PaxCare: preparo incompleto de banco x falha de produto
- Preparo incompleto do banco de teste (ambiente): 16 falhas de `paxcare-consumo-postgres` + 1 de `paxcare-banco-isolado` com `column "estornado_em" does not exist` (o banco descartável não recebe as colunas de estorno) e `paxcare-chat` sem `initdb` no ambiente.
- Falha de produto: nenhuma. As 17 são as mesmas de antes da 02 e não tocam arquivos desta frente. Não corrigi (financeiro fora do escopo). Log: `log-regressao-paxcare.txt`.

## Limites honestos
- Contato principal nunca é marcado como verificado (não existe verificação real).
- Catálogo de opções é administrável pelo banco; ainda sem tela de administração.
- No desktop a árvore ainda rola para os lados quando não cabe; no celular é vertical.
- Teste local isolado do mapa: `cd artifacts/api-server && pnpm exec vitest run pm-med-02-mapa`.

## Evidências
PNGs em `evidencias/`. JPEGs legíveis em base64 (pedaços ≤ 24000 caracteres) nos arquivos `jpeg-*.b64.txt`; ordem e sha256 em `MANIFESTO-JPEG.json`.

## Rollback
Ponto de recuperação inicial: commit 6ace7581 (nada foi commitado). Reverter os arquivos acima. Banco: só mudanças aditivas (coluna `forma_aprender`, tabela `pm_interop_escolhas`, opções do grupo "aprender"); não precisam ser removidas.

## Próxima prioridade registrada
Voltar ao PAX Odonto: gengiva, cervical, papila 11/21, 3 IAs, 4 STL + 4 GLB, DentalWorks.
