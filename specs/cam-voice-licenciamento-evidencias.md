# CAM Voice — evidências parciais de licenciamento e privacidade

Data: 07/12/2026.

**Estado: NÃO CONCLUÍDO E NÃO HOMOLOGADO.**

## O que foi feito nesta etapa

- Foi escrita a especificação `specs/cam-voice-licenciamento-plus.md`, baseada no catálogo, contrato, permissões e medição existentes.
- Foi construída uma avaliação **isolada**, ainda sem integração, para licença, período, clínica, cliente, ambiente, permissões, aprovação de privacidade e consentimentos por fornecedor e finalidade. Ambiente real é recusado nesta avaliação.
- Foi construído um filtro **isolado**, ainda sem integração, que extrai somente períodos e pausas estimados e descarta classificações e demais dados da resposta recebida. Ele não valida a identidade do locutor nem a qualidade do áudio.
- Os formatos de `received.audioDurationMs`, `utterances[].audioStartMs` e `utterances[].audioEndMs` foram conferidos nos tipos públicos do pacote oficial da Hume; não houve compilação contra esse pacote instalado nem resposta real.
- Revisão independente sequencial aprovou somente as regras isoladas e apontou que elas não constituem integração ou proteção em produção.
- Uma rodada conjunta passou em 215 testes distribuídos em sete arquivos, incluindo regressões selecionadas de atendimento textual, Telegram e WhatsApp.
- A verificação geral de tipos do servidor falha em `area-paciente-medicacoes.ts`, arquivo que não foi alterado nesta etapa. Não foram encontrados erros de tipo com os nomes dos novos arquivos no relatório.

## Importante

Os dois módulos novos são importados apenas por seus testes. Eles não alteram o comportamento atual do CAM e **não impedem uma chamada externa por si só**.

Não foi enviada voz a fornecedores. Nenhum custo ou cobrança real foi criado por esta etapa.

## Pendente para a entrega completa

1. Conectar licença, vigência, permissões, consentimentos e verificações atuais das fontes confiáveis existentes; validar novamente na execução e na fronteira externa.
2. Construir a integração de transcrição, processamento assíncrono, síntese e respostas nos dois canais, com falhas seguras e dados autorizados.
3. Validar disponibilidade, licença, identificadores, pronúncia, amostras reais e custos das nove vozes.
4. Integrar o catálogo comercial, mudanças de licença, franquias, simulação, medição, isolamento financeiro e conciliação, sem duplicar carteiras ou cobrança.
5. Construir controles administrativos e interface no CAM existente, mantendo o atendimento textual; habilitação e cobrança permanecem desligadas.
6. Revisar termos, retenção, finalidade e tratamento de dados sensíveis antes de usar informações reais com qualquer fornecedor.
7. Testar integração real autorizada nos dois canais, isolamento, revogação durante fila, custo mínimo dos fornecedores, concorrência e ausência de chamadas quando desligado.
8. Verificar a interface, registros e segurança; resolver ou documentar os bloqueios e obter aprovação antes de declarar homologação.
