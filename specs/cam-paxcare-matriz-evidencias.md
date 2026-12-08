# CAM e PAXCARE Credits — matriz de requisitos e evidências

Data da revisão: 07/12/2026.

**Estado: EM CONSTRUÇÃO. NÃO HOMOLOGADO.**

Esta matriz descreve o que foi efetivamente visto no projeto e separa componentes isolados da jornada integrada. Não é aprovação comercial, autorização de dados reais ou publicação.

| Requisito | Teste ou verificação | Evidência disponível | Pendência |
|---|---|---|---|
| Central de Monetização PADCOM — integração inicial PAXCARE | Seleção entre produtos, comparação, edição, assinaturas, projeção hipotética e proteção | `central-monetizacao-padcom.md`: onze testes de navegador com dados sintéticos; 54 testes de servidor em banco descartável; compilação da interface e revisão independente. | Sessão real, matriz comercial, carteira integrada, simulador completo de consumo e margem, licenças de voz, pagamentos e homologação completos. |
| Preservar CAM Texto | Testes selecionados do atendimento determinístico, WhatsApp, Telegram e aprendiz textual | Rodada de treze arquivos; 335 testes passaram. | Validar também a jornada completa depois da integração e nas telas autenticadas. |
| CAM Voice nos dois canais | Transcrever e responder notas reais em homologação | Não há jornada integrada comprovada. | Integração, consentimento, fallbacks e testes reais autorizados com as pessoas designadas. |
| Fornecedores de voz e nove amostras | Comparar disponibilidade, licença, pronúncia, latência e preço com amostras reais | Documentação oficial consultada; nomes e candidatos registrados na especificação. | Nove identificadores licenciados, amostras funcionais, preferências persistentes e comparação real ainda não comprovados. |
| Modelos OpenAI retirados | Conferência da documentação oficial | Retirada anunciada para 06/01/2027. | Não introduzir os modelos retirados; revisar usos legados apenas no escopo autorizado. |
| CAM Voice Plus | Recusar licença, empresa, consentimento, fornecedor ou ambiente inválidos | `cam-voice-politica.test.ts`: política isolada testada e revisada. | Política não está conectada à fila nem protege chamadas reais. |
| Hume e privacidade | Não propagar classificações ou conteúdo não necessário | `cam-hume-filtrar.test.ts`: projeção mínima testada isoladamente; formato conferido em tipos públicos. | Integração com biblioteca oficial, análise de privacidade, testes reais autorizados e zero chamadas no básico. |
| Preços e níveis | Verificar proposta não publicada e substituição de nível sem dupla cobrança | Sete itens em rascunho foram gravados e conferidos no banco de desenvolvimento: três mensalidades, três implantações e Credits sem preço. As sete tarifas de evento estão sem preço e inativas. Testes em banco descartável recusam sua ativação e contratação genérica, inclusive variantes com sublinhado e inclusão como módulo de outro plano. | Aceite e mudança de nível não estão implementados. Contratos legados ainda aceitam planos em estado de proposta; variantes de código podem coexistir como rascunhos e exigem conciliação antes da oferta definitiva. |
| Uso e custos de fornecedor | Unidade, mínimo faturável, precisão subcentavo e incerteza | `cam-custo-fornecedor.test.ts`: estimativa isolada, com frações e sem criar cobrança. | Integrar custos versionados, câmbio, impostos, canais, conciliação e margem real. |
| PAXCARE Credits e reservas | Concorrência, identidade, estorno e histórico em banco descartável | Evidência anterior em `paxcare-credits-evidencias.md`; componentes isolados. | A identidade autenticada, rotas, recarga, plano e carteira não constituem jornada integrada. |
| Separação financeira e jurídica | Credor, ambiente, conta e responsável pelo pagamento | Especificação e testes isolados de carteira. | Integrar e provar isolamento completo; conta de testes não autoriza recebimento real. |
| Pagamento instantâneo em ambiente de testes | Cobrança, notificação autenticada e conciliação | Ainda não demonstrados para a nova carteira. | Teste real no ambiente de testes, sem crédito por pagamento pendente ou notificação duplicada. |
| Painel, extrato, gráficos e simulador | Verificação autenticada em computador e celular | Ainda não há interface integrada comprovada para Credits. | Construir e verificar a interface e a persistência, preservando a linguagem visual existente. |
| Compilação e tipos | Construção e verificação do servidor | Bibliotecas passaram na verificação de tipos. O servidor de desenvolvimento recompilou e iniciou após a mudança, com avisos de configuração e atualização de agendas. A verificação geral de tipos falha em `area-paciente-medicacoes.ts`. | Resolver a falha de tipos e comprovar construção da solução integrada. |
| Migração reversível | Aplicar e reverter sem apagar dados existentes | Estrutura da carteira foi testada em banco descartável, conforme relatório anterior. | Plano reversível seguro para dados potencialmente preenchidos e prova de ida/volta da solução completa. |

## Custos e credenciais

- Groq documentava, na consulta de 07/12/2026, US$ 0,04 por hora para `whisper-large-v3-turbo`, com mínimo por solicitação. Referência: [transcrição Groq](https://console.groq.com/docs/speech-to-text). Isso não é preço comercial ao cliente.
- O custo contratado e os limites de Azure Speech, ElevenLabs e Hume não foram comprovados para as contas deste projeto. Não estimar margem real com valores ausentes.
- A inspeção de existência dos segredos de desenvolvimento não encontrou as chaves convencionais `GROQ_API_KEY`, `HUME_API_KEY`, `AZURE_SPEECH_KEY`, `ELEVENLABS_API_KEY` e `ASAAS_SANDBOX_API_KEY`. Isto **não prova** ausência no cofre interno do aplicativo, nem ausência de credenciais com outros nomes, nem validade das contas; a disponibilidade real continua pendente de verificação segura.
- O registro existente prevê credencial ElevenLabs no cofre interno. Sua configuração e a licença das vozes não foram verificadas nesta etapa.
- Os registros disponíveis de uma execução publicada anterior mostraram falha ao abrir algumas credenciais do cofre por ausência de configuração de criptografia; isso não foi investigado nem alterado nesta etapa e não comprova o estado atual da publicação.
- A página inicial carregou na prévia, mas pedidos protegidos retornaram 401 sem sessão autenticada; a tela administrativa autenticada não foi validada visualmente.
- O PADUA BRAIN foi consultado após a implementação desta etapa: notas de cobrança, isolamento entre empresas, idempotência e proteção de dados. A consulta deveria ter ocorrido antes da implementação; nenhuma divergência foi identificada nos rascunhos comerciais. As próximas capacidades dependem de nova conferência prévia da nota correspondente.
- Nenhum áudio foi enviado a fornecedores, nenhuma cobrança real foi ativada e nenhum dado de credencial foi exibido.

## Comando da rodada selecionada

```text
pnpm --filter @workspace/api-server exec vitest run src/tests/catalogo-comercial-banco-isolado.test.ts src/tests/cam-custo-fornecedor.test.ts src/tests/paxcare-credits-carteira-postgres.test.ts src/tests/paxcare-credits-cotacao.test.ts src/tests/paxcare-consumo-validacao.test.ts src/tests/paxcare-consumo-postgres.test.ts src/tests/paxcare-banco-isolado.test.ts src/tests/cam-voice-politica.test.ts src/tests/cam-hume-filtrar.test.ts src/tests/atendimento-deterministico.test.ts src/tests/atendimento-telegram.test.ts src/tests/atendimento-whatsapp.test.ts src/tests/telegram-aprendiz.test.ts --maxWorkers=1
```
