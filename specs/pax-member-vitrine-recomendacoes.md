# PAX Member: vínculo de clínicas, vitrine, recomendações e nota

Estado de engenharia: EM CONSTRUCAO. Ambiente: somente DEV. Ordem do Dr. Caio: construir tudo e só concluir testado.

## Objetivo

Uma clínica pede o vínculo a quem já é PAX Member pelo CPF; o titular aceita no PAXCARE; a clínica aparece sozinha no painel dele (por categoria e especialidade); clínicas que pagam o módulo de vitrine aparecem como indicação (com filtros e nota dos clientes) e abrem uma tela cheia com o diferencial.

## O que já existia (verificado no código e no banco, não refazer)

| Peça | Situação |
|---|---|
| Pedido de adesão por CPF, aceite do titular, vínculo por empresa | Existe (`pax_member_pedidos`, `decidir`, `pax_member_vinculos`), mas a clínica comum só pede para cliente da própria casa |
| Reconhecimento por unidade PAX (marcas) | Existe (`pax_member_unidade_vinculos`), serve a marcas como PAXLAB, NÃO a clínicas; não há tela do titular para aceitar |
| Diretório "Clínicas por categoria" no PAXCARE | Existe (entrega anterior, somente leitura) |
| Vitrine, nota, avaliação, módulo pago, tabela UF para região | NÃO existem |

## Requisitos

1. Recepção: `POST /pax-member/recepcao/vinculo-clinica` com CPF, nascimento e finalidade opcional. Usa a mesma prova do reconhecimento (CPF válido + nascimento + adesão ativa + reconhecimento na rede aceito). Toda recusa tem a MESMA mensagem. Limite de tentativas por operador e por identidade. Auditoria sem gravar o CPF.
2. Quem opera: o dono da plataforma pode agir em nome de qualquer clínica ativa (informa `empresaId`); colaborador comum só pela própria clínica.
3. O pedido nasce `pendente`, vence em 7 dias, 1 pendente por (identidade, clínica). Repetir o pedido não duplica. A recepção pode cancelar.
4. O cliente do CPF precisa ser UM cadastro (CPF repetido em dois cadastros = 409, nunca escolhe um sozinho).
5. Só o titular autenticado decide (`SIM` ou `NAO`). O aceite, numa única transação, marca o pedido, cria ou reativa o vínculo em `pax_member_vinculos` e grava a decisão (`pax_member_decisoes`) e o evento. Duplo clique ou duas abas: só um vence.
6. O vínculo aparece no painel do titular sem nenhuma ação de cadastro: o painel recarrega ao aceitar. A recusa não cria vínculo.
7. O painel "Onde sou cliente" passa a agrupar por categoria e mostrar as especialidades de cada clínica.
8. Tabela `brasil_ufs` (UF, nome, região) no banco. Nenhuma lista de UF ou região escrita no código da tela.
9. Vitrine por clínica (`empresa_vitrine`): chamada, diferencial, sobre, destaques, publicada. Módulo pago = flag `modulo_ativo`, só o dono da plataforma liga ou desliga. Despublicar e desligar NÃO apagam nada.
10. Submenu "Vitrine PAX Member" no cadastro da empresa (aba nova, só em empresa já salva). A clínica edita o conteúdo da própria casa; a aba do módulo pago só aparece editável ao dono da plataforma.
11. Recomendações (`GET /area-paciente/pax-member/recomendacoes`): entram só clínicas ativas, do tipo clínica, com módulo ativo, vitrine publicada e chamada + diferencial preenchidos, e onde o titular NÃO é cliente (cadastro, vínculo adicional ou PAX Member ativo). Ordem: nota maior, mais avaliações, nome. Cada uma traz categorias, especialidades, cidade, UF, região, nota.
12. Filtros combináveis: categoria, especialidade, região, estado, cidade (sem diferença de acento ou maiúscula). As opções de cada filtro vêm do banco. Filtro sem resultado mostra mensagem, nunca erro.
13. Clicar numa recomendação abre TELA CHEIA da vitrine (`GET /area-paciente/pax-member/vitrine/:empresaId`): diferencial, sobre, destaques, nota geral, nota de atendimento, nota de qualidade, total de avaliações, distribuição de 1 a 5 e avaliações recentes (sem nome do cliente). Vitrine despublicada ou módulo desligado = 404.
14. A nota aparece também no cartão da recomendação.
15. Avaliação (`PUT /area-paciente/pax-member/clinicas/:empresaId/avaliacao`): só quem é cliente da clínica. Atendimento e qualidade de 1 a 5 (inteiros); comentário até 500 caracteres. Uma avaliação ATIVA por cliente e clínica: a nova desativa a anterior (histórico preservado). Nota geral = média dos dois quesitos de todas as avaliações ativas, uma casa decimal.
16. Avaliar é possível em qualquer clínica onde sou cliente, tenha ou não vitrine. A nota só fica pública na recomendação das clínicas com módulo ativo.
17. Dados de demonstração gravados com `sintetico = true` (vitrines e avaliações), sem avisos na tela. Nenhuma avaliação demonstrativa é atribuída a cliente real (`client_id` nulo).
18. Vínculos reais em DEV: Dayana (cliente 12) e Carlúcia (cliente 11) em Instituto Pádua (5), Instituto Padumann (14) e Odontologia Esteves/Dr. Esteves (15), pelo fluxo real: adesão e aceite pelo PAXCARE, Padumann e Esteves por pedido da recepção + aceite do titular.
19. Dr. Caio (cliente 1924): o cadastro 1924 e o cadastro 44 ("Instituto Pádua 11977154000") têm o MESMO CPF e a mesma data de nascimento (4 protocolos validados no 44). A regra de segurança existente recusa a adesão. Não mexer em nenhum dos dois: decisão do Dr. Caio.
20. Nenhuma mensagem real é enviada. O convite vai para `pax_member_outbox` como `NAO_ENVIADA_DEV`.

## Casos extremos

| Caso | Resposta esperada |
|---|---|
| CPF inválido, sem adesão, revogada, não reconhece na rede ou nascimento errado | Mesma mensagem de recusa (anti-enumeração) |
| Já existe vínculo ativo com a clínica | 409 `ja_vinculado` |
| Pedido vencido ou já respondido | 409 `ja_decidido` |
| Titular tenta decidir pedido de outro | 409 `ja_decidido`, a MESMA resposta de pedido inexistente, vencido ou respondido (não revela que existe) |
| Pedido vencido e a recepção pede de novo | O vencido vira `expirado` (guardado) e nasce um pedido novo; o vencido nunca trava a clínica |
| Dois envios ao mesmo tempo da mesma avaliação | Os dois terminam sem erro; fica uma única ativa |
| Clínica inativa, de outro tipo ou inexistente | 404 |
| Colaborador comum pede em nome de outra clínica | 403 |
| Avaliar sem ser cliente | 403 |
| Nota fora de 1 a 5, decimal ou texto; comentário acima de 500 | 400 |
| Comentário só com espaços | Aceito como "sem comentário" (aparado para vazio); a nota vale. Decisão: o comentário é opcional |
| Clínica sem nenhuma avaliação | Nota "sem avaliações", nunca 0,0 |
| UF fora da tabela | Região em branco, clínica não some da lista |
| Cidade com acento ("São Paulo" digitada "sao paulo") | Acha |
| Duas categorias na mesma clínica | Aparece uma vez na lista, com as duas categorias |
| Vitrine publicada sem módulo ativo | Não aparece e a tela cheia dá 404 |
| Cliente vinculado depois | Sai das recomendações dele sem ação manual |

## Matriz de falhas

| # | Falha | Gravidade | Barreira | Teste |
|---|---|---|---|---|
| F1 | Descobrir quem é membro tentando CPFs | Alta | Mesma mensagem, limite por operador e por identidade, auditoria sem CPF | Determinístico |
| F2 | Recepção aceitar pelo titular | Alta | Rota de decisão só com sessão do titular | Determinístico |
| F3 | Aceite duplo cria dois vínculos | Média | `UPDATE ... WHERE estado='pendente'` e unicidade (identidade, empresa) | Determinístico |
| F4 | Clínica ver cliente de outra | Alta | Recepção só da própria empresa; recomendações expõem só dado público | Determinístico |
| F5 | Avaliação falsa de quem nunca foi cliente | Alta | Exige origem de cliente ativa | Determinístico |
| F6 | Nota inflada por várias avaliações do mesmo cliente | Média | Índice único parcial (empresa, cliente) para avaliações ativas | Determinístico |
| F7 | Clínica sem módulo aparecer como indicação | Média | Filtro no servidor, não só na tela | Determinístico |
| F8 | Nota 0,0 mostrada como se fosse real | Média | Sem avaliações = texto próprio | Determinístico |
| F9 | Dado demonstrativo atribuído a cliente real | Alta | `client_id` nulo + `sintetico` | Conferência no banco |
| F10 | Tela cheia travada no celular ou ilegível no escuro | Média | Rolagem própria, botão Voltar fixo, contraste claro e escuro | e2e |
| F11 | Texto do diferencial com HTML | Média | Texto puro, renderizado como texto | Determinístico |
| F12 | Linguagem de promessa clínica na vitrine | Baixa | Conteúdo é da clínica; tela só exibe | Revisão |

## Definição de PRONTO

1. Todos os requisitos 1 a 18 e 20 cumpridos e conferidos com PASS real; o 19 devolvido ao Dr. Caio com opções.
2. Teste determinístico (regras, filtros, nota, isolamento) e teste semântico (texto em português do fluxo, sem alucinação) com log PASS/FAIL.
3. Servidor e tela vistos em execução, claro e escuro, celular e computador.
4. Tipos (tsc) sem erro novo; vitest dos arquivos novos verde; guardas existentes sem regressão.
5. Revisão independente feita ou registrada como BLOQUEADO.
6. Nenhuma linha vermelha violada.

## Linhas vermelhas

Nunca: tocar no motor DRESTEVES; operar produção; enviar mensagem real ou chamar ZapSign; gravar pagamento falso ou preço; apagar dado, arquivo ou menu; alterar ou mesclar os cadastros 44 e 1924; mudar tabela clínica existente; criar tarefa; paralelizar agentes.
