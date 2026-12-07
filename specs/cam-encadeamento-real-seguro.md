# Central de Atendimento — encadeamento real e seguro

Data: 07/12/2026.
Estado: CORREÇÕES EM DESENVOLVIMENTO; operação real e publicação BLOQUEADAS.

## Objetivo

Comprovar o encadeamento da entrada à entrega autorizada pelo mesmo canal, consultando os documentos originais por cliente e clínica, sem reconstruir o motor nem duplicar o acervo.

## Requisitos

1. Preservar catálogo, integrações, documento original e identidade da clínica.
2. Selecionar prescrições, pedidos de exames, atestados, encaminhamentos, arquivos clínicos e assinaturas com restrição de cliente, empresa e unidade antes de carregar o arquivo; manter a revalidação posterior.
3. Contratos são referências à assinatura original; nenhuma importação indiscriminada de arquivos.
4. Notas fiscais exigem autorização, empresa e cliente da fonte fiscal original; endereço de correio eletrônico não prova identidade nem consentimento.
   A consulta fiscal atual não comprova unidade clínica: não inventar essa atribuição usando o cadastro atual do cliente.
   A exigência de unidade para arquivos clínicos não transforma a nota da empresa em documento de uma unidade presumida.
5. Preservar os controles humano, assistido e automático, autenticação da origem, correlação única, consentimento, idempotência e registro honesto do provedor.
6. Não reenviar a primeira rodada despachada; não declarar presença, aceite ou entrega sem evidência.
7. Na Curadoria existente, mostrar instrução exata da rodada pendente, recebimento, resposta, documento e status comprovado, distinguindo ausência de evidência e falha.
8. Reutilizar o cadastro Zoho e os seis departamentos; preservar Gmail como provedor diferente; falta de organização, domínio, registros de correio, caixa, permissões ou autenticação bloqueia operação.
9. PAXCARE usa o catálogo original sob a identidade da clínica, sem acesso cruzado.
10. Executar testes sintéticos em banco descartável com empresas 5 e 14, cobrindo ausência, ambiguidade, troca de identidade, isolamento, repetição, concorrência e falhas dos provedores.
11. Teste real somente com os participantes expressamente autorizados, sem documentos de terceiros, sem reenviar rodada já enviada e com supervisor real.
12. Relatório por canal com PASSOU, BLOQUEADO ou FALHOU, distinguindo testes sintéticos, identificadores reais, confirmação de entrega e revisão examinada.

## Impacto e falhas previstas

| Risco | Consequência | Barreira e teste |
|---|---|---|
| Seleção inicial sem clínica | Carregamento de origem de outra clínica antes da recusa | Filtrar na consulta e manter validação final; duas clínicas no banco descartável |
| Item obrigatório não verificado tratado como positivo | Aprovação sem prova | Liberação somente com todos os itens obrigatórios verificados |
| Identidade deduzida do remetente | Entrega clínica indevida | Autenticação e consentimento antes de disponibilizar documento |
| Resposta ou envio perdido | Duplicação de rodada ou documento | Preservar reserva, identificador do provedor e resultado incerto |
| Zoho cadastrado confundido com operacional | Declaração falsa de correio funcional | Verificar organização, domínio, caixas e permissões reais, sem ativação automática |
| Mudança em consulta compartilhada | Regressão em emissão e segunda via | Preservar assinatura pública e executar testes dos consumidores |
| Provedor simulado aceito como real | Homologação fictícia | Evidências e relatório separam explicitamente simulação de operação |

## Fonte e limites

- PADUA BRAIN consultado pela integração GitHub: o mapa informa comunicação e documentos como capacidades ainda por extrair; notas específicas retornaram inexistentes.
- Reutilizar o material local e os motores existentes; não criar motor paralelo nem tabela de arquivos.
- Não alterar produção, registros de domínio, cobrança, dados clínicos reais, permissões globais ou disparar mensagens fora da jornada autorizada.
- Não tocar no cálculo de orçamento, no desmembramento nem apagar clientes.
- Estado permanece BLOQUEADO quando faltar evidência real, resposta do participante, supervisão ou revisão independente.
- A porcentagem desejada não substitui critérios de segurança nem autoriza declarar aceite inexistente.

## Revisão independente e correções impeditivas

- A revisão independente encontrou associação implícita e conflito ativo/revogado no acesso documental PAXCARE.
- Exigir vínculo documental explicitamente ativo e inequívoco, inclusive antes de consultar documentos na conversa; revogação prevalece sobre estado ativo conflitante.
- A revisão também encontrou aceite Telegram sem identificador no caminho geral, além do reenvio clínico.
- Sem identificador válido: estado indeterminado, sem saída aceita, sem callback de sucesso e sem repetição automática; a ficha também não marca enviado.
- Observação fiscal da revisão: a consulta fiscal não comprova unidade; o escopo solicitado é empresa+cliente e será informado como tal, sem fabricar unidade nem copiar notas.
- Entrega direta de notas, dietas e treinos por WhatsApp/Telegram continua encaminhada à equipe; não homologar essa capacidade como concluída.
- Contrato específico e transporte Zoho real continuam sem evidência operacional; não marcar como homologados por testes sintéticos.
