# PM-MED-01 — PAX Member: identidade única, cadastro progressivo e autorização por campo (piloto PAX Med)

Escopo: SÓ desenvolvimento. Sem produção, sem envio, sem cobrança, sem Talents, sem aparência/pele/fotos.

## Decisões aprovadas
1. Contato extra em tabela filha (`pm_contatos`); `clients` não cresce. Contato extra não entra em login nem recuperação.
2. Autorização por campo (empresa + finalidade + ação + campo + versão do dado + versão do vínculo + prazo), com recibo e histórico. Não herda categoria.
3. Piloto: altura, peso, cintura para PAX Med (finalidade `med_acompanhamento_corporal`).
4. Aparência fora. Talents não é ligado.
5. Política (opções, unidades, faixas, finalidades, prazo máximo) mora em tabelas `pm_*`, não em componente.

## Regras de verificação no servidor (leitura pela clínica)
grant.empresa = empresa da sessão E grant.versao_vinculo = vínculo.versao E grant.versao_dado = dado atual E ativo E expira_em > agora E vínculo ativo E profissional ativo, médico e vinculado à empresa da sessão. Dado novo = "desatualizado", sem valor.

## Regressão corrigida
Revogar `paxcare_vinculos` deixava `cofre_liberacao` viva; reativar sem novo aceite devolvia a visão. Agora: revogação atômica (vínculo + autorizações + liberações + versão), reativação sobe versão e nunca restaura, e a visibilidade por categoria exige vínculo ativo (defesa em profundidade).

## Mudanças de banco (só aditivas)
`paxcare_vinculos.versao`; tabelas `pm_opcoes, pm_campos, pm_unidades, pm_finalidades, pm_contatos, pm_preferencias_atendimento, pm_rascunhos, pm_medidas, pm_recibos, pm_autorizacoes, pm_autorizacoes_hist, pm_leituras, pm_homologacao` (esta só em DEV). Nenhum dado existente apagado.

## Rollback
Ver `docs/auditoria/pm-med-01/RESULTADO.md` (seção Reversão).
