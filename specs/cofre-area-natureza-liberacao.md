# Cofre de exames: ÁREA, NATUREZA, TIPO e liberação por clínica (Paxter Loop)

## Objetivo
Todo envio ao cofre do cliente (PaxCare) escolhe ÁREA, NATUREZA (EXAME, LAUDO, DOCUMENTO) e TIPO, passa pela mesma conferência de identidade e termo assinado, e só aparece para a clínica que o cliente liberou, por área e natureza.

## Requisitos
1. Catálogo único no servidor (13 áreas = segmentos já cadastrados). Psicologia bloqueada até existir sigilo absoluto.
2. EXAME, LAUDO e DOCUMENTO nunca se misturam; prescrição, atestado, pedido e comprovante são DOCUMENTO.
3. Perfil de rigor: área odontologia = "odontologico"; demais áreas = "medico".
4. Envio médico/outras áreas: conferência no servidor + selo + termo assinado, como no odontológico. Sem selo = recusado.
5. Liberação: tabela cliente x clínica x área x natureza; consultada a CADA leitura; revogar vale na leitura seguinte.
6. A clínica enxerga: o que ela mesma enviou; ou o que o cliente liberou a ela (clínica de origem do cadastro ou vínculo PaxCare ativo).
7. Nada some: itens que a clínica de origem já via antes recebem liberação inicial (preservar).
8. Cliente vê e altera a matriz de liberação na aba UPLOAD EXAMES; escolhe no envio quem vê.
9. Aba EXAMES do cadastro filtra por área e natureza.

## Falhas previstas
| Falha | Barreira |
|---|---|
| Enviar sem passar pela conferência | selo HMAC obrigatório no servidor |
| Clínica lê item não liberado | filtro em lista E em download, mesma função |
| Liberação para clínica sem vínculo | servidor valida origem ou vínculo ativo |
| Item antigo some | liberação inicial na migração |
| Área/tipo inventado | servidor valida contra o catálogo |
| Revogação demorada | sem cache, checagem a cada leitura |
