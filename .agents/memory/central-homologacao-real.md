---
name: Central — catálogo, ações e homologação real
description: Decisões do catálogo documental, menu de ações por camada e orquestrador de homologação por canal.
---
Homologação só envia INSTRUÇÃO pelo canal institucional a clientes vinculados e autorizados; nunca falsifica entrada. Envio sem aceite do provedor (mock Telegram incluso) = "não enviado".
**Why:** pedido do Dr. Caio: saída não prova entrada; evidência deve ser real.
**How to apply:** NFS-e só existe no catálogo via `notas_fiscais` (município só em teste, não persiste); ação de menu: global→segmento→clínica, código estável, WhatsApp numerado (sem botão nativo na Evolution).

Decisão do proprietário: a Central NÃO duplica dados de paciente. Catálogo leve (intenções, aliases, ações, apontamentos para módulos); documentos e substâncias são lidos na fonte; evidência guarda só ponteiro da mensagem. Biblioteca herda global→segmento→especialidade→clínica; clínica só vê segmentos habilitados (várias categorias). Nomes comerciais aprovados: "PAXCARE – Nutrição" (nutricionistas) e "PAXCARE Personal Trainer" (NUNCA "Nutrition" nem "Fit"); ids técnicos nutricao/personal_trainer/paxcare_nutrition/paxcare_fit não mudam, rótulo vem de ROTULO_SEGMENTO/ROTULO_MODULO. Ação tipo "modulo" vira encaminhamento humano até o módulo existir.

Dieta e treino: fonte = prescrições do Órgão Dieta/Treino; PDF determinístico (sem IA, sem assinatura digital) em dieta_planos_emitidos / treino_planos_emitidos, idempotente por prescrição; catálogo da Central lista como plano_alimentar/treino. Homologação: caso 8 treino (WhatsApp, Dayana) e caso 9 plano alimentar (Telegram, Carlúcia). Datas sempre via lib/brt (toISOString dá dia UTC errado à noite).
