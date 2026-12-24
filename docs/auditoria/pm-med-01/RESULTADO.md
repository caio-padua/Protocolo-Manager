# PM-MED-01 — RESULTADO (somente desenvolvimento; nada publicado, nada enviado a produção)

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
