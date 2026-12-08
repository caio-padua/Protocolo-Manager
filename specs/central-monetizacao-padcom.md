# Central de Monetização PADCOM — integração inicial

Estado: integração inicial implementada e verificada com dados sintéticos; NÃO HOMOLOGADA comercial ou financeiramente.

## Objetivo e fontes existentes

Integrar a administração PAXCARE à tela atual de liberação por papel, sem substituir a matriz existente. O catálogo PAXMED permanece em `/licenciado` e o editor PAXCARE em `/paxcare-planos`; os endereços e contratos existentes permanecem.

## Unidade inicial e fronteiras

- Na tela de Permissões e Acessos, o seletor superior diferencia PAXMED (clínicas) de PAXCARE (clientes). PAXMED preserva a matriz de permissões completa; PAXCARE reutiliza o editor real de planos. Há acesso explícito ao catálogo comercial PAXMED existente.
- Um papel poder usar uma ferramenta, uma licença comercial e a disponibilidade técnica são coisas distintas; a interface informa essa distinção. Selecionar um produto não altera permissões, licença, catálogo, contratos ou saldos.
- O editor PAXCARE continua usando exclusivamente os serviços existentes, cuja leitura e escrita exigem sessão de colaborador e autorização do titular no servidor. Não usar a permissividade da tela de governança como autorização comercial. Acesso recusado e erro de rede não são lista vazia.
- A comparação PAXCARE usa exclusivamente valores retornados pelo catálogo existente, sem preços, planos, franquias, custos, margens ou capacidades inventados. Não chamar custo desconhecido de zero. Mudanças e ativação continuam passando pelo contrato existente.
- O resumo administrativo de assinaturas usa os registros existentes, agrupados por plano e ambiente, sem expor dados pessoais, e é lido por rota protegida pela sessão e pela autorização do titular. Não soma unidades de serviços diferentes, não presume pagamento e não apresenta consumo simulado como receita. Caso a leitura falhe, mostra o erro e não informa zero.
- A consulta detalhada é opcional e paginada, começa no ambiente de teste, exige titular no servidor e mostra o nome do cliente, o plano conforme aceito, a data do aceite, o estado da assinatura e o estado da cobrança. Não mostra prontuário nem termos completos; não identifica cobrança pendente como paga. A troca de ambiente descarta a página e os resultados anteriores.
- O consumo existente de planos é exibido somente como quantidade registrada, por ambiente, período, plano e unidade guardada no aceite. Não mistura unidades, não apresenta esse registro como débito ou receita e informa que canal e serviço não estão disponíveis nesses registros. Leitura sob demanda, paginada e protegida pelo titular.
- A projeção administrativa é separada da contratação e não registra consumo nem pagamento. Usa o cálculo de franquia existente, somente planos ativos com unidade e período compatíveis e valores salvos; dado ausente ou excedente sem preço impede o cálculo. Uma tarifa de referência opcional, digitada pelo administrador, identifica a economia como hipotética. Não confundir essa projeção com margem líquida nem custo real do fornecedor.
- As partes não integradas, como carteira PAXCARE, matriz comercial por ferramenta, gestão de assinaturas, fornecedor de voz, faturamento e comparação de margem líquida, não serão apresentadas como disponíveis; manter registro de pendências. Não consultar carteiras de clínica para representar carteira de cliente.
- Não publicar, ativar cobrança nem enviar dados reais a fornecedores; não modificar o trabalho CAM e Credits em andamento.

## Falhas previstas e testes

Confirmar seleção, retorno à matriz intacta e edição do plano com sessão autorizada; testar ausência de sessão, acesso recusado, rede indisponível e recarga de dados após salvar. Conferir sessão do proprietário e de outro colaborador no servidor. Testar navegação, formatos e rótulos em computador e celular. Os testes de segurança usam dados sintéticos em ambiente isolado. A aparência sem sessão não comprova a tela administrativa autenticada.

## Evidências verificadas em 07/12/2026

| Requisito | Teste e evidência | Limite ou pendência |
|---|---|---|
| Alternar produtos e preservar edições | Onze testes de navegador passaram em `e2e/central-monetizacao-sintetica.spec.ts`; incluem computador, celular, simulação, paginação, erro de rede e sessão recusada. | As respostas do servidor são simuladas no navegador. Não comprovam sessão real nem operação financeira. |
| Catálogo, assinaturas e proteção administrativa | Três arquivos de testes com banco PostgreSQL descartável passaram: 54 testes, incluindo dados agregados, consulta paginada, recusa ao não titular, contrato e concorrência. | Os testes substituem a autenticação de colaborador e a verificação de titular; não equivalem a validação com sessão real. |
| Projeção de consumo | O serviço reaproveita o cálculo de franquia; testes cobrem plano inativo, unidade incompatível, preço ausente, economia negativa, acesso recusado e ausência de escrita. A interface invalida o resultado ao alterar o catálogo e foi exercitada em computador e celular com respostas sintéticas. | Não utiliza histórico real de consumo, não calcula margem líquida, não verifica custos nem substitui o simulador completo solicitado. |
| Acesso sem sessão | O servidor de desenvolvimento devolveu código 401 às consultas administrativas de planos e assinaturas sem sessão. | Ainda falta testar titular real e colaborador real sem privilégios em homologação autorizada. |
| Compilação | Compilação da interface concluída; verificação de tipos da interface passou; servidor compilou e reiniciou. | Não é evidência de que todos os produtos solicitados estão integrados. |
| Revisão independente | Revisão sequencial aprovou a unidade após correções de acessibilidade, precisão e proteção contra carga inválida; aprovou também o resumo de assinaturas. | A revisão não substitui homologação de ponta a ponta. |
| Tela autenticada | Navegador com respostas sintéticas verificou alternância e edição em dois tamanhos; a captura sem autenticação mostrou a tela de entrada. | Aparência com uma sessão real de titular não foi verificada. |
| Migração e cobrança | A unidade não precisou de alteração de esquema nem acionou pagamentos. | A migração anterior da carteira não está integrada a esta tela; falta a prova reversível da solução completa e o pagamento em ambiente de testes. |

O servidor iniciou com avisos de configuração de desenvolvimento e avisos de atualização da agenda; não foram investigados por não fazerem parte desta unidade. Após um reinício, um processo antigo manteve ocupada a porta da prévia; ele foi identificado e encerrado, e o fluxo voltou a iniciar na porta configurada.

## Pendências para a solicitação completa

Matriz plano por ferramenta, planos anuais e mensais simultâneos, histórico administrativo de versões, gestão e alteração de assinaturas, tarifas e custos por serviço, consumo por canal, margem e simulador completo, carteira individual, saldos, extrato, estornos, gráficos, recarga e conciliação em ambiente de testes, conta da entidade PAXCARE, autorização jurídica, licenciamento de voz, consentimento, limites de consumo, voz e testes reais autorizados ainda não estão entregues nesta central.

Nenhum preço foi ativado nesta unidade, nenhuma cobrança real foi acionada, nenhum dado pessoal foi enviado a fornecedor e não houve publicação nem criação de commit. As alterações coexistem com o trabalho anterior não consolidado no diretório.

## Arquivos desta unidade

- `artifacts/padcom/src/pages/governanca.tsx`: seletor de produtos e proteção contra gravação de matriz não confirmada.
- `artifacts/padcom/src/pages/paxcare-planos/index.tsx`: reuso do editor, comparação e resumo.
- `artifacts/padcom/src/pages/paxcare-planos/SimuladorPlanos.tsx`: projeção hipotética com valores do catálogo.
- `artifacts/padcom/src/pages/paxcare-planos/AssinaturasPlanos.tsx`: consulta restrita e paginada de clientes e assinaturas.
- `artifacts/padcom/src/index.css`: aparência selecionada acessível das abas.
- `artifacts/api-server/src/routes/paxcare-planos.ts`: resumo agregado, projeção e consulta detalhada protegidos.
- `artifacts/api-server/src/tests/paxcare-banco-isolado.test.ts`: testes de proteção e resumo.
- `e2e/central-monetizacao-sintetica.spec.ts`: testes de navegador com respostas sintéticas.
- `specs/central-monetizacao-padcom.md` e `specs/cam-paxcare-matriz-evidencias.md`: especificação, resultados e pendências.
- `.agents/memory/api-preview-startup-race.md`: lição sobre processo antigo ocupando a porta da prévia.
