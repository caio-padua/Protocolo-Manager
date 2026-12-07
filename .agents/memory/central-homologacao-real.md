---
name: Central — catálogo, ações e homologação real
description: Decisões do catálogo documental, menu de ações por camada e orquestrador de homologação por canal.
---
Homologação só envia INSTRUÇÃO pelo canal institucional a clientes vinculados e autorizados; nunca falsifica entrada. Envio sem aceite do provedor (mock Telegram incluso) = "não enviado".
**Why:** pedido do Dr. Caio: saída não prova entrada; evidência deve ser real.
**How to apply:** NFS-e só existe no catálogo via `notas_fiscais` (município só em teste, não persiste); ação de menu: global→segmento→clínica, código estável, WhatsApp numerado (sem botão nativo na Evolution).

Decisão do proprietário: a Central NÃO duplica dados de paciente. Catálogo leve (intenções, aliases, ações, apontamentos para módulos); documentos e substâncias são lidos na fonte; evidência guarda só ponteiro da mensagem. Biblioteca herda global→segmento→especialidade→clínica; clínica só vê segmentos habilitados (várias categorias). Nomes comerciais aprovados: "PAXCARE – Nutrição" (nutricionistas) e "PAXCARE Personal Trainer" (NUNCA "Nutrition" nem "Fit"); ids técnicos nutricao/personal_trainer/paxcare_nutrition/paxcare_fit não mudam, rótulo vem de ROTULO_SEGMENTO/ROTULO_MODULO. Ação tipo "modulo" vira encaminhamento humano até o módulo existir.

Documentos da Central são referências ao acervo original emitido, inclusive planos, treinos, assinaturas e fontes fiscais; nunca justificam criar um segundo acervo.
**Why:** o proprietário determinou buscar o documento da pessoa na fonte já existente, sem migração ou cópia indiscriminada.
**How to apply:** integrar transportes por referência e conferir novamente identidade, clínica, consentimento e origem antes da entrega.

Associação da conta ao cadastro permite reconhecer a pessoa, mas não substitui vínculo documental ativo e inequívoco com a clínica; revogação conflitante bloqueia.
**Why:** identidade global e autorização para compartilhar documentos clínicos são decisões diferentes.
**How to apply:** bloquear consulta e download documental quando o vínculo estiver ausente, revogado ou ambíguo, sem inventar aprovação.

O escopo fiscal exigido é empresa e cliente da fonte original; não inventar uma unidade fiscal com base na unidade atual do cadastro.
**Why:** atribuir procedência que a fonte fiscal não comprova falseia o documento e pode ocultar notas legítimas do próprio cliente.
**How to apply:** informar a delimitação fiscal explicitamente; uma futura exigência por unidade precisa de procedência real na fonte.

Aceite do provedor exige identificador válido; não equivale a entrega ou leitura.
**Why:** resposta incompleta ou perdida pode ocorrer depois do envio e repetir automaticamente pode duplicá-lo; negar sucesso não autoriza esconder uma tentativa fracassada como se ainda não tivesse começado.
**How to apply:** resultado indeterminado fica bloqueado para repetição automática; preservar tentativa e motivo mesmo sem identificador; evidência de resposta deve apontar à entrada exata, nunca apenas ao mesmo horário.

Instrução de homologação aceita pelo provedor não é reenviada porque a participante ainda não respondeu.
**Why:** o proprietário determinou preservar a rodada despachada e pedir a resposta verdadeira no aplicativo; recriar a instrução não comprova entrada e pode duplicar o contato.
**How to apply:** mostrar pergunta salva, data e identificador existentes; copiar e atualizar não enviam mensagens; aprovação exige presença real declarada por supervisor autenticado e evidência conferida.
