# CAM Voice — licenciamento e proteção do módulo Plus

Estado: EM CONSTRUÇÃO. Esta especificação complementa a solicitação de CAM Voice e a especificação de PAXCARE Credits; não declara nenhuma delas pronta.

## Objetivo e integração

Adicionar três níveis comerciais por clínica no CAM existente, preservando o atendimento textual, os canais e o trabalho em andamento.

- O catálogo comercial existente já mantém itens, versões, contratos e custos; não criar catálogo comercial concorrente.
- O saldo de mensageria pertence à clínica. A carteira PAXCARE Credits em construção pertence à identidade PAXCARE e à entidade jurídica; não misturar os saldos.
- O protetor genérico `moduleGuard` permite acesso legado sem configuração e excepciona o dono da plataforma. O controle de processamento de voz premium precisa ser explicitamente fechado por padrão, inclusive para o dono, e funcionar na execução assíncrona, não só em páginas.
- O medidor de avatar existente ignora falhas de registro e pode liberar acesso após falha de consulta. Não tratá-lo isoladamente como prova de autorização ou cobrança.
- O CAM Voice e o catálogo de nove vozes ainda não estão demonstrados como funcionando nesta revisão; não presumir que existem ou inventar vozes, identificadores, preços ou aprovações.

## Requisitos

1. Os níveis configuráveis são CAM Texto, CAM Voice e CAM Voice Plus. Voice Plus inclui Voice. Texto preserva funções e permissões já existentes.
2. Voice e Plus nascem desligados, com permissão administrativa distinta e verificação no servidor; licença ausente, suspensa, expirada, não vigente, de outra clínica ou não verificável nunca libera processamento.
3. Para a análise Plus, exigir também consentimento individual específico, ativo, válido, rastreável e correspondente ao cliente e à clínica. Revalidar na execução e imediatamente antes de cada chamada externa; ao revogar, cancelar o que for possível e descartar retornos não autorizados.
4. Exigir permissão para transcrição e tratamento por terceiros conforme finalidade e fornecedor, com validação jurídico-privacidade antes de dados reais. Minimizar dados, áudio e retenção; nunca enviar prontuário e nunca usar voz para autenticação.
5. Escolha comercial inicial para simulação: upgrade **substitutivo**, com preço total do Plus e diferença explícita sobre Voice; não cobrar dois preços de base. Condições, vigência e eventuais ajustes são versionados e exigem autorização, sem valores inventados ou cobrança real.
6. O catálogo deve permitir mensalidade, franquia por período, excedente e margem mínima considerando custos confirmados de transcrição, síntese, expressividade, canal, tributos e despesas aplicáveis. Falta de custo ou tarifa é estado desconhecido, não zero.
7. Medir fornecedor, serviço, clínica, responsável pelo custo, unidades cobradas, ambiente, idempotência e conciliação. Patrocínio da clínica e pagamento individual do cliente são fontes distintas; uma operação não gera débito duplicado.
8. Integração com PAXCARE Credits e PAX Finance reaproveita as estruturas existentes, sem usar carteira de clínica como carteira do cliente; nenhum bloqueio ao atendimento essencial ou a documentos próprios.
9. Groq Whisper é a opção de transcrição econômica solicitada, com modelo configurável e alternativa de texto quando indisponível. Síntese usa fornecedor e modelo atuais verificados e as nove vozes previamente solicitadas, sem inventar identificadores ou demonstrar amostras fictícias.
10. Hume Expression Measurement é opcional e só pode ser chamada após todas as travas. O resultado do fornecedor inclui classificações de expressão; elas não são diagnóstico ou verdade sobre o estado interno. Não persistir nem usar essas classificações para rotular pessoas. Usar apenas sinais necessários, com filtragem explícita, e validar se o serviço de fato fornece os sinais solicitados.
11. Pausas, ritmo, intensidade e variação de frequência devem ser calculados ou validados como sinais observáveis; uma classificação qualitativa do fornecedor não é automaticamente uma medição física. Não afirmar emoção, diagnosticar, inferir sexualidade, criar rótulo emocional permanente ou clonar voz sem consentimento.
12. Respostas acolhedoras usam perguntas abertas; acatam correções, não insistem e encaminham à equipe humana quando solicitado ou necessário.
13. Painel comercial utiliza o padrão visual existente; simula nível, mensalidade, franquia, uso, descontos e margem com preços reais cadastrados e dados identificados. Não publicar nem habilitar cobrança real.
14. Identificadores estáveis propostos: `CAM.TEXT`, `CAM.VOICE`, `CAM.VOICE.PLUS` e `PAXCARE.CREDITS`. Os níveis de clínica são substitutivos, nunca cumulativos; não alterar identificadores existentes automaticamente.
15. Proposta comercial ainda **não aprovada**: implantação de R$ 197,00 / R$ 497,00 / R$ 997,00 e mensalidade de R$ 97,00 / R$ 197,00 / R$ 397,00 para Texto / Voice / Voice Plus, respectivamente. Manter em rascunho, sem publicar, ativar ou contratar automaticamente.
16. Eventos propostos: `STT.SECONDS`, `TTS.CHARS`, `LLM.INPUT_TOKENS`, `LLM.OUTPUT_TOKENS`, `PROSODY.SECONDS`, `CHANNEL.MESSAGE` e `DOCUMENT.PROCESS`. Medir uso efetivo e prazo de faturamento do fornecedor separadamente de unidade comercial e de saldo.
17. Transcrição: candidato principal `whisper-large-v3-turbo`, alternativa `whisper-large-v3` ou Azure Speech. Síntese: Azure Speech neural em português brasileiro como candidato padrão; `eleven_flash_v2_5` ou `eleven_v4_turbo` como candidato premium. A seleção definitiva depende de amostras reais, disponibilidade, licença, custo e avaliação de pronúncia. Se não houver fornecedor aprovado ou autorização, responder em texto.
18. Evitar `gpt-4o-mini-tts` e `tts-1` como dependências novas. Sua retirada em 06/01/2027 consta da documentação oficial. Não alterar automaticamente usos legados fora deste escopo.
19. Preservar o motor textual existente e o modelo Anthropic configurável; não substituir processamento textual apenas para implementar voz.
20. Registrar matriz verificável requisito × teste × evidência × pendência, incluindo construção, tipos, migração reversível, isolamento, consentimento, cobrança e jornadas reais autorizadas. Evidência simulada não comprova integração real.

### Cuidado com o catálogo existente

O cadastro comercial atual permite criar contrato de piloto a partir de um plano sem checar seu estado de aprovação. Inserir a proposta nova nesse catálogo antes de corrigir e testar esta fronteira poderia ativar condições não aprovadas. Portanto, a proposta acima é documental: ainda não é oferta disponível nem contrato.

Enquanto não existir o fluxo de aprovação específico e comprovado, a criação de contrato genérico do catálogo deve recusar os quatro identificadores propostos, inclusive variantes em minúsculas e com sublinhado. A criação genérica também recusa planos marcados como rascunho ou inativos, preservando os planos legados já classificados como proposta. Isso não comprova consentimento nem cria licença CAM.

O cadastro existente deve reconhecer os quatro identificadores canônicos com ponto, além de preservar o comportamento dos códigos antigos. Os novos produtos não podem ser marcados como ativos nem gerar contratos pelo fluxo genérico até existir aprovação versionada e integração próprias. Não converter silenciosamente dados existentes.

Os valores solicitados podem ser cadastrados apenas como itens do catálogo existente, com estado `rascunho` e disponibilidade `cadastrado_nao_integrado`: uma mensalidade por nível e uma implantação separada. PAXCARE Credits é item informativo sem preço, não carteira de clínica. Os sete tipos de consumo são tarifas do catálogo existente sem preço e inativas. Uma carga identificada e transacional roda somente uma vez, não sobrescreve itens existentes nem reativa itens removidos; só opera no catálogo de homologação. Nenhuma dessas linhas é licença, aceite, carteira ou cobrança.

Enquanto faltarem aprovação e integração, os itens especiais e as sete tarifas novas não podem ser ativados pelo serviço de catálogo. O código deve recusar essa ativação; rascunho não significa gratuito ou disponível.

## Fontes externas consultadas em 07/12/2026

| Fonte | Fato verificado | Consequência |
|---|---|---|
| [Hume — áudio](https://dev.hume.ai/expression-measurement/docs/audio) e [envio de arquivo](https://dev.hume.ai/expression-measurement/docs/audio/upload) | Recebe áudio de um interlocutor em formato específico e retorna expressões e atributos de voz como pontuações; não são emoções comprovadas. | Converter de forma segura; não registrar ou expor os rótulos emocionais. Não presumir que todos os atributos são grandezas físicas. |
| [Hume — cobrança](https://dev.hume.ai/expression-measurement/docs/billing) | Mídia faturada por duração, incluindo silêncio; execução faturável tem mínimo de dez segundos. | Medir a duração faturável real e não presumir custo por duração útil da fala. |
| [Hume — biblioteca oficial para Node.js](https://dev.hume.ai/expression-measurement/docs/quickstart/nodejs) | O pacote oficial documentado é `@humeai/expression-measurement-node`; o serviço pode exigir autorização de acesso. | Validar acesso e contrato antes de uso real; não inventar resposta ou disponibilidade. |
| [Groq — transcrição](https://console.groq.com/docs/speech-to-text) e [retiradas](https://console.groq.com/docs/deprecations) | Whisper Large V3 Turbo consta como multilíngue; documento consultado informa 0,04 dólar por hora e mínimo faturável de dez segundos. | Usar só como referência datada, reconfirmar contrato e tarifas antes de ativar; custo não é zero. |
| [ElevenLabs — modelos](https://elevenlabs.io/docs/overview/models) | O modelo usado no código existente, `eleven_multilingual_v2`, está listado com português; existem modelos mais recentes. | Não presumir as nove vozes, a licença ou o melhor modelo; validar amostras, disponibilidade e condições reais. |
| [OpenAI — modelos descontinuados](https://platform.openai.com/docs/deprecations) | `tts-1` e `gpt-4o-mini-tts` têm encerramento previsto para 06/01/2027. | Não criar nova dependência nesses modelos. |
| [ElevenLabs — modelos](https://elevenlabs.io/docs/overview/models) | Flash v2.5 e v4 Turbo constam na documentação. Flash v2.5 desativa por padrão a normalização de números, datas e valores. | Validar pronúncia de informações médicas e fiscais, configurar ou bloquear conforme testes; não alterar o significado. |
| [Microsoft — idiomas do Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts) | Português brasileiro consta como idioma suportado. | A existência do idioma não comprova acesso, custo contratado ou adequação das vozes ao uso clínico. |

Valores e disponibilidade externos podem mudar; não são preços comerciais aprovados.

## Falhas previstas e testes necessários

| Falha | Barreira e evidência |
|---|---|
| Licença ausente, vencida, suspensa ou da clínica errada | Recusa antes do fornecedor; testes em servidor e fila para cada estado. |
| Toggle desligado ou consentimento revogado | Zero chamadas Hume e zero cobrança Plus; teste inclusive durante espera e reprocessamento. |
| Inferência apresentada como emoção real | Descartar e não registrar expressões; testar ausência em saída, logs e persistência. |
| Arquivo encaminhado, ruído, outra pessoa ou baixa qualidade | Não presumir identidade nem comparar perfil; fallback de texto e validação de qualidade. |
| Repetição ou resposta externa perdida | Chaves por fato, reservas e reconciliação; não repetir efeitos e não cobrar duas vezes. |
| Troca de nível | Uma licença vigente para a mesma cobertura e período; teste de upgrade e downgrade sem dupla mensalidade. |
| Custo ou preço ausente | Não calcular margem ou acionar cobrança como se fosse gratuito. |
| Outro cliente ou clínica | Derivar identidade e empresa do contexto autenticado; testar isolamento completo. |

## Pronto

Somente após implementação integrada, revisão independente sequencial, testes de segurança e regressão, verificações visuais, testes reais autorizados de voz nos dois canais, custos e privacidade validados e relatório verificável. Sem esses elementos, não declarar homologação.
