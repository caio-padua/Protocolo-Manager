# PM-MED-01 + PM-MED-01B — RESULTADO (somente desenvolvimento; nada publicado, nada enviado a produção)

**Conclusão:** itens 1 a 6 do pedido implementados e testados em desenvolvimento, com dados sintéticos. A regressão do cofre foi reproduzida (FALHOU antes) e corrigida (PASSA depois). Itens do pedido 7 aparecem só como proposta.

## 1. Testes (log real nos arquivos desta pasta)
| Teste | Tipo | Resultado | Evidência |
|---|---|---|---|
| Regressão cofre: revogar zera, reativar sem aceite = zero | determinístico | ANTES: FAIL; DEPOIS: PASS | log-regressao-ANTES-da-correcao.txt; log-testes-pm-med-01-DEPOIS.txt |
| Conversão de unidades, faixas, data futura, versões, corrida de 8 gravações | determinístico/corrida | PASS | log-testes-pm-med-01-DEPOIS.txt |
| Contatos: duplicidade, e-mail principal, telefone inválido, WhatsApp mesmo número | determinístico | PASS | idem |
| Contato extra não vira login (clients intacto; nenhuma rota de login lê pm_contatos) | segurança | PASS | idem + busca no código |
| Aceite, leitura só do consentido, dado novo invalida, revogar vínculo, reativar = zero | funcional | PASS | idem |
| Versão antiga do vínculo = 409; idempotência; campo/prazo fora da finalidade = 422 | determinístico | PASS | idem |
| Entre empresas: clínica sem vínculo, não médico, inativo, sessão trocada = 403 | segurança | PASS | idem |
| Expirada não lê | determinístico | PASS | idem |
| Corrida concessão x revogação (5 rodadas) | corrida | PASS | idem |
| Revogar um vínculo preserva os outros | regressão | PASS | idem |
| Tela real em desktop (1280) e mobile (390): salvar, recarregar, recusar, negar clínica 2, revogar, zero campos, nada pré-marcado, alvo de toque >= 43 px, sem rolagem horizontal | visual/funcional | 6 de 6 PASS | log-e2e-visual.txt; evidencias/*.png |
| Login profissional/senha | regressão | 3 de 3 PASS | execução local |
| Odontologia (fotos clínicas e consentimento) e cofre | regressão | PASS (41 de 41) após ajuste de fixture, ver Ressalvas | log-regressao-existentes.txt |
| Verificação de tipos (api-server e padcom) | estática | PASS | execução local |

**Semântico:** conferido nos textos da tela e nas mensagens de erro (texto fixo, sem IA, sem alucinação possível). Não há teste semântico com modelo de linguagem porque nenhuma parte nova usa IA.

## 2. Não executado / pendente
| Item | Situação |
|---|---|
| Verificação real do contato (envio de código) | NÃO executado: exige envio real. Contato nasce "não verificado". |
| Leitor de acessibilidade automatizado (axe) | NÃO executado: pacote indisponível. Feito só: nomes nos controles, alvo de toque, sem rolagem horizontal. Foco por teclado e contraste não medidos. |
| Suítes paxcare-consumo-postgres, paxcare-banco-isolado (franquia) e paxcare-chat | JÁ FALHAVAM antes das minhas mudanças (17 falhas idênticas; coluna `estornado_em` ausente e `initdb` ausente no ambiente). Não tocadas. |
| Produção | NADA aplicado. A coluna `versao` e as tabelas `pm_*` nascem no boot do servidor (ensure aditivo): ao publicar, serão criadas sozinhas. |

## 3. Ressalvas honestas
1. Dois testes antigos (odonto fotos e consentimento) criavam um banco sem `paxcare_vinculos`; como a visibilidade agora exige vínculo ativo, acrescentei essa tabela mínima ao banco de teste deles. A regra de produção não foi afrouxada.
2. Liberação do cofre para clínica sem vínculo ativo agora é recusada (409) em vez de gravar. É consequência direta da correção.
3. O "vínculo" do piloto é `paxcare_vinculos`. O vínculo `pax_member_vinculos` não foi alterado.
4. Contas sintéticas (3 clientes, 2 clínicas, 2 profissionais) foram criadas no banco de DESENVOLVIMENTO, marcadas "SINTÉTICA PM-MED-01" e listadas em `pm_homologacao`. O botão "Recomeçar os 3 perfis" mexe só nelas.
5. O HEAD do Git mudou durante o trabalho (e6295ca5 para 7cdc15ed) por salvamento automático do ambiente; nada foi commitado nem enviado por mim.

## 4. Como acessar a prévia (privada)
- Tela: abrir `/pax-member-homologacao` na prévia do Replit do artefato padcom (só existe em desenvolvimento; a rota não é registrada em produção e a API devolve 404 com NODE_ENV=production).
- Botões: "Marina Alves Duarte", "Rafael Lima", "Elisa Costa", "Recomeçar os 3 perfis", "Ler como esta clínica".
- Dentro do app real: aba PAXCARE da Área do Cliente, cartão "Seu cadastro, uma etapa por vez" (com login real).
- Prévia estática: `previa-pm-med-01.html` (3 KB, sem script, sem recurso externo). Capturas: pasta `evidencias/` (10 PNG, locais, sem link público).

## 5. Arquivos
Alterados: `ensure-paxcare.ts`, `exames-cofre/liberacao.ts`, `exames-cofre/visibilidade.ts`, `routes/exames-cofre.ts`, `routes/paxcare.ts`, `routes/index.ts`, `App.tsx`, `pages/area.tsx`, 2 testes odonto (fixture).
Novos: `lib/pax-member/cadastro-progressivo.ts`, `lib/pax-member/homologacao-pm.ts`, `routes/pax-member-cadastro.ts`, `PaxMemberCadastroProgressivo.tsx`, `pages/pax-member-homologacao.tsx`, 2 testes `pm-med-01-*`, `e2e/pm-med-01-homologacao.spec.ts`, `scripts/pm-med-01-gerar-previa.mjs`, `specs/pm-med-01.md`, esta pasta.

## 6. Reversão
- Código: ponto de reversão = Git HEAD 7cdc15ed (arquivos acima são a única diferença; `git checkout 7cdc15ed -- <arquivos alterados>` e apagar os novos).
- Banco: mudanças só aditivas. Reverter o código basta; coluna e tabelas ficam inertes. Nada foi excluído. Remover tabelas `pm_*` só com ordem escrita.

## 7. Proposta futura (NÃO implementada)
| Ideia | Observação |
|---|---|
| Portal de créditos PAX Care (`paxcare-credits`) | Reusar recibo/idempotência desta onda. |
| PAX Finance: controle de custos, revisão humana de OCR | Fila de revisão humana antes de gravar. |
| Assinatura por documento com provedor seguro | Chave privada nunca no Member. |
| Kaizen de adesão | Medir onde o titular abandona cada etapa (sem coletar dado clínico novo). |

## O que entendi (minhas palavras)
O titular tem uma identidade só; completa o cadastro aos poucos; autoriza cada clínica campo por campo com prazo; revogar o vínculo derruba tudo na hora e reativar nunca devolve acesso sem novo aceite.

RESUMO EM 1 LINHA: o piloto funciona em desenvolvimento, a regressão do cofre foi provada e corrigida, e nada foi publicado.

---

# PM-MED-01B — revisão complementar (somente desenvolvimento; nada publicado)

**Conclusão: os 6 itens foram corrigidos e testados.** Detalhe do ambiente e limitações: `AMBIENTE-E-LIMITACOES.md`.

## B1. Itens e prova
| Item | Correção | Teste (PASS) |
|---|---|---|
| 1 Recusa explícita | Na mesma transação do recibo, recusa encerra a autorização ativa (titular+empresa+finalidade+ação+campo) com histórico `recusa_explicita`. Omissão não toca. Negar todos permitido. Outras clínicas intactas. Lista de recusas mostra só o que segue sem autorização ativa. | `pm-med-01b-autorizacao` (2 testes) |
| 2 Versão do dado visto | `versoesDados` obrigatório por campo aprovado, enviado pela tela a partir do valor mostrado; ausente ou diferente = 409 sem gravar; nunca MAX automático; travas por campo em ordem alfabética, mesma chave da gravação. Tela em conflito recarrega, descarta decisões e exige nova confirmação. | `pm-med-01b-autorizacao` (2 testes, incluindo corrida medida x concessão) + e2e conflito |
| 3 Chave de repetição | Trava por chave, impressão digital normalizada (empresa, titular, finalidade, ação, prazo, versões do vínculo e dos dados, campos e recusas). Mesma chave com pedido diferente = 409; repetição idêntica (até com campos em outra ordem) = mesmo recibo sem reaplicar; 6 chamadas simultâneas = 1 recibo. | `pm-med-01b-autorizacao` |
| 4 Data | Validação por ida e volta de calendário: 2025-02-30, 2025-02-29, 2025-04-31, 2025-13-01 = 400; 2024-02-29 aceita. | `pm-med-01b-autorizacao` |
| 5 Homologação | Falha fechada (ver ambiente). Sem empresa 15: valores explícitos; GET perfis = 200 em banco vazio. Contato principal nunca é marcado verificado só por existir (API e tela dizem "verificação ainda não foi feita"). | `pm-med-01b-homologacao` (4 testes) |
| 6 Tela | Leitura do profissional é descartada ao trocar clínica/perfil e após qualquer alteração; resposta atrasada é ignorada; valor+unidade+data visíveis; prazo editável (padrão e máximo vêm do catálogo no banco, coluna aditiva `validade_padrao_dias`); decisão por campo em três estados, nada decidido por padrão; resultado curto por campo; sem rótulos "sintético/fictício" na tela; sem apontar para cartão inexistente na homologação. | e2e 8 de 8 |

## B2. Logs reais
| Arquivo | Conteúdo |
|---|---|
| `log-testes-pm-med-01B.txt` | 108 PASS; 17 FAIL, todos já existentes (ver B3) |
| `log-e2e-visual-1B.txt` | Tela real, desktop e celular: 8 de 8 PASS |
| `evidencias/*-6-conflito-versao.png` | Conflito de versão |

## B3. Não executado / pendente
| Item | Situação |
|---|---|
| Testes novos rodando contra o código ANTIGO | Não executado: os testes 1B foram escritos junto da correção; não provei a falha prévia de cada item (só a do cofre, na etapa 01). |
| 17 falhas (16 consumo + 1 franquia) e `paxcare-chat` | Pendência externa documentada; não alterada (finanças fora de escopo). |
| Verificação de contato real, axe | Não executados. |

## B4. Arquivos (B)
Alterados: `lib/pax-member/cadastro-progressivo.ts`, `lib/pax-member/homologacao-pm.ts`, `routes/pax-member-cadastro.ts`, `PaxMemberCadastroProgressivo.tsx`, `pages/pax-member-homologacao.tsx`, `pm-med-01-autorizacao.test.ts`, `e2e/pm-med-01-homologacao.spec.ts`.
Novos: `pm-med-01b-autorizacao.test.ts`, `pm-med-01b-homologacao.test.ts`, `AMBIENTE-E-LIMITACOES.md`.
Banco (aditivo): `pm_recibos.pedido_hash`, `pm_finalidades.validade_padrao_dias`. Variável de desenvolvimento: `PM_HOMOLOGACAO_ATIVA=1`.
Os nomes das clínicas de teste no banco de desenvolvimento foram trocados (de "(SINTÉTICA PM-MED-01)" para "Clínica Horizonte", "Clínica Aurora", "Clínica Origem PM-MED"), só nas linhas do registro `pm_homologacao`.

## B5. Rota e reversão
- Rota: `/pax-member-homologacao` na prévia do padcom (desenvolvimento).
- Reversão: mesmas instruções da seção 6; acrescentar remover a variável `PM_HOMOLOGACAO_ATIVA`. Colunas novas são inertes. Nada apagado.

---

# PM-MED-01C — isolamento da homologação e legibilidade (somente desenvolvimento; nada publicado)

**Conclusão: os 2 pontos foram corrigidos e testados.**

| Item | Correção | Prova |
|---|---|---|
| 1 Nome não é identidade | `homologacao-pm.ts` não procura mais empresa por nome. Reutiliza só a referência já registrada em `pm_homologacao`. Sem registro, cria empresa própria (`INSERT ... RETURNING id`) e registra a referência na mesma transação, sob trava de concorrência (`pg_advisory_xact_lock`); se o registro conflitar, falha fechada (409) e a transação desfaz a empresa. Nenhuma empresa preexistente é renomeada ou migrada. Semeadura simultânea é serializada no processo (a corrida expôs uma duplicação de cliente na primeira abertura, também corrigida). | `pm-med-01b-homologacao` teste 01C: 3 homônimas prévias (ids 25, 26, 27); `perfis` chamado 2 vezes em paralelo; ids registrados distintos e fora de 25-27; homônimas idênticas antes e depois; total de empresas = 6; reabrir não duplica; nenhum cliente em 25-27. PASS |
| 2 Contraste do rótulo PAX MEMBER | Usa a classe existente `.rotulo-ouro` (#7A5A1E no claro; no escuro volta ao ouro de marca). Tema global e ouro decorativo intactos; só esse componente mudou. Contraste calculado: #B5914F era 2,71:1 sobre #FAF5EA; #7A5A1E dá 5,84:1 (#FAF5EA), 6,24:1 (#FFFDF8), 5,49:1 (#F5EEDD), 4,84:1 (#EBE0C8). Referência #78541C daria 6,26:1. | e2e confere a cor computada rgb(122, 90, 30). PASS |

## C1. Logs
- `log-testes-pm-med-01C.txt`: pm-med-01 (4 arquivos, 30 testes) PASS, mais regressão odonto/cofre/login.
- `log-e2e-visual-1C.txt`: tela real, desktop e celular.

## C2. Não executado
- Contraste no tema escuro não medido (a classe devolve o ouro de marca, que já era o comportamento anterior).
- Falhas antigas do PaxCare (consumo, franquia, chat) seguem como na seção B3.

## C3. Arquivos
`lib/pax-member/homologacao-pm.ts`, `PaxMemberCadastroProgressivo.tsx`, `pm-med-01b-homologacao.test.ts`, `e2e/pm-med-01-homologacao.spec.ts`. Sem mudança de banco nesta etapa. Reversão: desfazer esses 4 arquivos.

## C4. Onde a prévia privada está acessível
- Somente no domínio de desenvolvimento do workspace, na rota `/pax-member-homologacao`, e só para quem abre esse endereço com sessão de desenvolvimento. Exige `PM_HOMOLOGACAO_ATIVA=1` (hoje ligada só em development) e a rota de tela só existe em modo de desenvolvimento.
- NÃO está publicada. Nenhum titular real a alcança. A prévia estática `previa-pm-med-01.html` é arquivo local do projeto.
- O componente também está ligado à Área do Cliente (`pages/area.tsx`) no código de desenvolvimento, sem publicação.
