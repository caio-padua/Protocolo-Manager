# Central de Atendimento — encadeamento real e seguro

Data: 07/12/2026.
Estado: CORREÇÕES EM DESENVOLVIMENTO; operação real e publicação BLOQUEADAS.

## Prioridade executiva vigente — dois canais
### Evidências desta entrega em desenvolvimento

- Passaram 158 testes distintos de servidor: execução focada em nove arquivos e revalidação dos dezoito testes do supervisor após corrigir a preparação isolada dos dados.
- Passaram cinco testes de interface no navegador, incluindo computador, celular, copiar sem enviar e bloqueio de aprovação; transporte inteiramente sintético.
- Compilaram servidor e worker; saúde do servidor retornou 200; a verificação de tipos da interface passou.
- A verificação global de tipos do servidor continua com dois erros anteriores em `area-paciente-medicacoes.ts`, fora do escopo desta alteração.
- Consultas reais, sem envio de instruções: Evolution conectada, endereço completo e autenticação do webhook conferidos, eventos de entrada e estados de entrega habilitados; Telegram registrado no ambiente ativo e sem atualizações pendentes no provedor.
- As duas primeiras instruções continuam despachadas e não foram repetidas; não há presença de supervisor nem resposta correlacionada ao texto dos casos.
- Houve uma entrada real fora do caso no WhatsApp e resposta automática de encaminhamento pelo motor existente; aceite dessa resposta não comprova entrega de documento nem aprova o caso.
- A fila histórica do participante Telegram possui uma ocorrência esgotada por autorização alterada; nenhuma retentativa foi executada.
- As seis falhas históricas de saída do atendimento foram preservadas, sem reenvio; a causa raiz de cinco registros não foi estabelecida com evidência inequívoca.
- A captura anônima da rota real permaneceu no acesso protegido; a interface autenticada com dados reais não foi homologada nesta sessão.
- Resultado de aceite real: **BLOQUEADO nos dois canais**; não houve publicação, aprovação fictícia ou declaração de prontidão de 98%.


1. A ordem atual do titular concentra esta execução no WhatsApp e Telegram da empresa 5, com os dois participantes já vinculados e autorizados.
2. Preservar a primeira rodada: consultar texto, data, identificadores e evidências reais, sem novo disparo.
3. Não alterar Zoho, correio eletrônico, domínio, PAXCARE ou assinatura nesta execução.
4. Curadoria precisa permitir copiar a pergunta salva, acompanhar atualização sem enviar, ver estado dos provedores e aprovar somente com presença autenticada válida e evidência correlacionada.
5. Investigar as falhas históricas sem reenviar ou alterar seu histórico; distinguir aceite, envio, entrega, leitura, falha e resultado incerto.
6. Preservar alterações locais e a branch atual; confirmar revisões sem atualizar, substituir ou reescrever o trabalho.
7. Impeditivos: aprovação pelo painel sem presença, resposta sem origem ou identificador, mudança de participante, vínculo ambíguo, destino divergente ou uso de resposta de outra clínica.
8. Testar correções com dados sintéticos e banco descartável; a etapa ponta a ponta real exige participação efetiva das duas pessoas e supervisor verdadeiro.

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
