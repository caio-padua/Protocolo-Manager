# Auditoria dirigida de segurança, consumo e homologação

## 1. Conclusão — 07/12/2026

| Frente | Estado comprovado |
|---|---|
| Validação interna do consumo | PASSOU nos testes; sem ativar cobrança ou alterar saldos reais |
| Verificações automatizadas | 247 testes de servidor e três testes da barreira de leitura aprovados |
| Compilação do servidor e inicialização | PASSOU; processo de desenvolvimento reiniciado e saúde respondendo 200 |
| Verificação estática global de tipos | FALHOU nos dois erros preexistentes documentados abaixo; nenhum erro nos arquivos financeiros modificados |
| WhatsApp e Telegram de homologação | Conexões e callbacks conferidos; os dois casos reais continuam BLOQUEADOS por ausência da pergunta correspondente e de presença do supervisor |
| Exposição pública | Metadados confirmados; contenção e saneamento BLOQUEADOS por exigirem autorização expressa |
| Publicação e operação financeira | NÃO executadas; nenhuma autorização presumida |

Não atesto percentual de conclusão nem aceite clínico com base na presença de código.

---

## 2. Revisão, escopo e integridade

| Item | Evidência |
|---|---|
| Linha de trabalho | `homologacao/paxmed-modelo-2b` |
| Revisão local de partida | `a0ba5426cdf4d895c82d7927b7bf578a168195c1` |
| Revisão citada na auditoria externa | `86564e29ec159045bf5a6207e5d42299d610bbdc` |
| Revisão final corrigida | Identificador fornecido no recibo da entrega e na exportação deste relatório |
| Banco dos testes de consumo | PostgreSQL temporário, criado pelo auxiliar de testes e removido ao terminar |
| Dados de teste | Clientes e contratos sintéticos; verificação de segregação entre empresas cinco e catorze |
| Dados reais consultados | Apenas diagnóstico de homologação restrito, em transação de leitura e com chamadas de consulta aos provedores |
| Alterações preservadas | Progresso preexistente de substâncias, insumos e fornecedores, fora deste registro de correção |

Nenhum documento original foi alterado ou migrado para um acervo paralelo.
Nenhuma instrução foi reenviada, aprovação registrada ou mensagem iniciada pela auditoria.
O funcionamento preexistente dos canais não foi convertido em teste aprovado.

---

## 3. Risco prioritário: material em repositório público

| Constatação | Classificação e limite |
|---|---|
| Consulta pública de metadados do repositório | Visibilidade pública confirmada, sem autenticação |
| Árvore da revisão auditada | 4.801 arquivos; resultado não truncado |
| Documentos em formato portátil | 22 arquivos, dois na raiz; 17.023.029 bytes nos metadados agregados |
| Classificação dos dois arquivos da raiz | Revisão prioritária de sensibilidade; a identificação pessoal foi reportada pelo titular, sem reprodução dos nomes |
| Classificação dos demais vinte arquivos | Pendente; localização e extensão não provam ausência nem presença de dados clínicos |
| Leitura dos documentos | Nenhum documento em formato portátil aberto, copiado, baixado ou divulgado pela auditoria |
| Histórico anterior | Não declarado saneado nem integralmente inspecionado |

A contagem não significa que os vinte e dois documentos sejam prontuários.
O conteúdo não foi examinado para concluir sua classificação.

### Plano de contenção e saneamento — não executado

| Ordem | Ação que depende de autorização explícita |
|---|---|
| A | O titular decidir a restrição de acesso ao repositório; preservar evidências e não publicar novos materiais sensíveis |
| B | Classificação autorizada e restrita dos artefatos, suas referências e revisões, sem divulgar nomes ou conteúdos em relatórios públicos |
| C | Definir retenção segura, acervo privado adequado e quais referências devem sair do histórico; não copiar documentos indiscriminadamente |
| D | Se houver credencial real exposta, o titular autorizar sua substituição e conferência das dependências |
| E | Somente após autorização escrita, executar saneamento coordenado de histórico, ramos e etiquetas, considerando cópias locais e referências remotas |
| F | Conferir novamente acesso público, referências antigas e padrões de segredo, mantendo a evidência redigida |

Apagar apenas a cópia atual não remove revisões anteriores.
Nenhum dos passos destrutivos, de privacidade ou de credenciais foi executado.

---

## 4. Varreduras de segurança e limites

| Verificação executada | Resultado | Tratamento |
|---|---|---|
| Auditoria de dependências | 170 alertas: 13 críticos, 70 altos, 70 moderados e 17 baixos | Alertas do analisador; não significam 170 pacotes distintos ou exploração comprovada |
| Análise estática de código | Dois alertas altos e três médios | Triagem direcionada ainda necessária, sem alteração de outras frentes |
| Análise de fluxo de dados sensíveis | Dois alertas críticos e quatro baixos | Indicações automatizadas; não comprovação de vazamento efetivo |
| Verificação textual inicial por padrões selecionados | Uma correspondência compatível com chave de Telegram em arquivo SQL; sem valor, nome do arquivo ou trecho divulgado | Não validada como credencial real; referência redigida `1e07dd959dd4f539`, linha 1.270 |
| Verificação auxiliar final com perímetro reduzido | 2.927 fontes; nenhuma correspondência nos padrões escolhidos | Não comprova ausência de segredos fora do perímetro ou no histórico |
| Exclusões do utilitário final | 22 documentos, 73 arquivos SQL e três configurações de ambiente tratados somente como metadados | Exportações, configurações, certificados e documentos não são abertos |

A passagem inicial incluía texto SQL; a revisão endureceu o perímetro para não repetir essa leitura.
Nenhum valor encontrado foi exibido ou usado para testar uma credencial.

### Fontes técnicas dos alertas de maior prioridade

| Fonte | Achado automatizado e limite |
|---|---|
| Dependências `cross-spawn` e `orval` | Entre os alertas críticos; conferir ocorrência, caminho de dependência, alcance e correção antes de atualização |
| `artifacts/api-server/src/routes/google-drive.ts:352` e `:398` | Regra de acesso a arquivos em aplicação Express; alcance e autorização não foram reavaliados nesta correção financeira |
| `artifacts/padcom/src/pages/agendar.tsx:1205` | Indicação de fluxo de autenticação/contato; não foi reproduzida divulgação real |
| `artifacts/api-server/src/lib/exam-extraction/__runner.ts:25` | Indicação de fluxo de autenticação; nenhum valor foi reproduzido |

Não houve atualização ampla de dependências, substituição de credenciais ou declaração de segurança global.

---

## 5. Correção financeira efetivamente executada

| Barreira | Evidência implementada |
|---|---|
| Quantidade | Inteira, estritamente positiva e dentro do tipo INTEGER existente |
| Uso acumulado | Inteiro seguro, não negativo e com soma segura |
| Franquia | Nula ou inteira não negativa; valores negativos e fracionários recusados |
| Dinheiro | Centavos inteiros não negativos, dentro da faixa técnica do armazenamento; preço base validado quando presente |
| Desconto | Nulo ou valor entre zero e cem, respeitando as duas casas existentes no NUMERIC(5,2); texto decimal do PostgreSQL permanece compatível |
| Precisão | Multiplicação e arredondamento em inteiros, sem erro intermediário de ponto flutuante |
| Persistência | Entradas inválidas recusadas antes da transação; snapshot e decomposição conferidos antes da inserção |
| Repetição | Trava por assinatura e chave única preservadas; quantidade histórica comparada com sua própria decomposição |
| Histórico inconsistente | Não devolvido como sucesso e não alterado automaticamente |
| Contrato e isenção | Snapshot preservado; ausência de franquia, preço zero, desconto integral e bloqueio de excedente sem preço mantidos |
| Resultado financeiro | Medição não equivale a captura de dinheiro; estado de pagamento não foi ativado |

Fonte: `artifacts/api-server/src/lib/paxcare-planos.ts`, funções `calcularConsumo`, `registrarConsumo` e validações auxiliares.
Não foram criadas migrações nem editados saldos reais.

### Revisão independente

| Momento | Resultado |
|---|---|
| Parecer inicial, somente leitura | REPROVOU o perímetro amplo do utilitário e a ausência de comparação com a quantidade histórica |
| Correção posterior | Ambas tratadas, com testes específicos de exclusão de leitura e de histórico inconsistente |
| Revalidação executada | 89 testes financeiros e três testes da barreira aprovados |
| Novo parecer independente | Não solicitado; não apresentar o parecer inicial como aprovação posterior |

---

## 6. Mapa de receita — relatório, não ativação

Negócios entre empresas são indicados como B2B, de “business to business”.
Negócios com o consumidor final são indicados como B2C, de “business to consumer”.
B2I é a classificação mencionada pelo titular; sua definição contratual não foi identificada nas fontes revisadas e não foi presumida.

Evento → medição → tarifa → contrato → cobrança → pagamento → conciliação → margem.

| Modelo e evento | Medição | Tarifa | Contrato | Cobrança | Pagamento | Conciliação | Margem | Estado |
|---|---|---|---|---|---|---|---|---|---|
| B2B: mensagens recebidas/enviadas, resolução e tempo | `registrarEvento`, carteira/extrato e chaves de repetição | Tarifas por empresa e ambiente | Catálogo possui contratos com snapshot; ligação efetiva por evento exige evidência | Débito de crédito interno existe; não prova captura externa | `confirmarRecarga` existe; recibo financeiro real não foi produzido nesta auditoria | Encadeamento com pagamento externo não comprovado aqui | Análise unitária condicionada a custo/tarifa; não é resultado conciliado | NO-GO financeiro integral |
| B2B: exames, inteligência artificial, voz, vídeo e assinatura externa | Componentes de medição existem em módulos; evento cobrável completo não comprovado | Marcados `cadastrado_nao_integrado` no catálogo | Condições propostas/versionadas não demonstram contratação e utilização pagas | Não demonstrada ponta a ponta | Não demonstrado | Não demonstrada | Referência/hipótese não comprova margem realizada | NO-GO |
| B2C: assinatura e excedente do aplicativo | Cálculo e registro interno agora validados | Oferta e snapshot preservados | Aceite/hash e assinatura existem | `sem_cobranca` ou `pendente_integracao` não são captura financeira | Não demonstrado para esse fluxo | Não demonstrada | Não atestada | NO-GO financeiro integral |
| B2I: classificação comercial do titular | Evento e unidade não formalizados nas fontes revisadas | Não atribuída por inferência | Não demonstrado | Não ativada | Não demonstrado | Não demonstrada | Não calculada | NO-GO |
| Royalties | Cálculo explicitamente desativado | Não ativada | Não presumido | Não ativada | Não aplicável como receita ativa comprovada | Não aplicável | Não calculada | DESATIVADO, preservado |

### Fontes do mapa

| Fonte | O que comprova e o que não comprova |
|---|---|
| `mensageria-credito.ts:20,197,315` | Tipos de evento, débito interno e confirmação idempotente de recarga; existência da função não comprova captura externa |
| `catalogo-comercial.ts:58,127–136` | Disponibilidade declarada; preço cadastrado não liga integração |
| `catalogo-comercial.ts`, tabela `cat_contratos` | Snapshot e condições do catálogo; não demonstra pagamento de cada utilização |
| `catalogo-comercial.ts:476`, `analiseMargem` | Calcula contribuição/margem unitárias condicionais; não substitui receitas e custos conciliados por evento |
| `paxcare-planos.ts:60–65` | Estados internos sem captura financeira integrada |
| `royalty.ts`, `calcularRoyalty` | Lança erro explícito de royalties desativados |

Não foram executadas funções de cobrança, recarga, alteração de tarifa, desconto comercial ou royalties.

---

## 7. Homologação dos dois canais — evidência atual, não simulada

| Critério | WhatsApp autorizado | Telegram autorizado |
|---|---|---|
| Conexão consultada no provedor | PASSOU | PASSOU |
| Callback do ambiente ativo | PASSOU; endereço, autenticação e eventos de mensagem/estado conferidos | PASSOU; endereço registrado, sem atualizações pendentes na consulta |
| Vínculo ativo cadastrado na empresa cinco | PASSOU na verificação cadastral | PASSOU na verificação cadastral |
| Primeira rodada já despachada | Preservada; não reenviada | Preservada; não reenviada |
| Pergunta real correspondente à rodada | BLOQUEADO: `aguardando_cliente` | BLOQUEADO: `aguardando_cliente` |
| Identidade conferida nessa nova entrada | BLOQUEADO: entrada da rodada ausente | BLOQUEADO: entrada da rodada ausente |
| Resposta/documento da rodada | BLOQUEADO; sem referência correlacionada | BLOQUEADO; sem referência correlacionada |
| Identificador de resposta/documento no provedor | Não há evidência dessa rodada | Não há evidência dessa rodada |
| Documento original autorizado e entregue | Não comprovado no teste real | Não comprovado no teste real |
| Entrega/leitura | Não inferida a partir de instrução aceita | Telegram não comprova leitura por identificador de envio |
| Isolamento e correlação | PASSOU nos testes sintéticos; não equivale a aceite real | PASSOU nos testes sintéticos; não equivale a aceite real |
| Supervisor autenticado presente | BLOQUEADO: presença não declarada | BLOQUEADO: presença não declarada |
| Aprovação | Não registrada | Não registrada |
| Decisão operacional | NO-GO para aceite final | NO-GO para aceite final |

Não confundir vínculo cadastrado com identidade comprovada de uma nova mensagem.
Uma entrada genérica anterior de WhatsApp teve resposta de encaminhamento aceita, mas não corresponde à pergunta salva e não conclui essa rodada.
A fila de Telegram mantém uma ocorrência histórica esgotada; não foi reenviada ou apagada.
As seis falhas históricas de saída foram preservadas; não declaro todas as causas identificadas ou resolvidas.
O catálogo original e as restrições entre cliente e empresa foram exercitados pelos testes isolados; recuperação e entrega de arquivo real continuam sem comprovação nessa rodada.
Contratos, notas fiscais e anexos reais não foram enviados para preencher artificialmente a prova.
Nenhuma frente de Zoho, correio eletrônico institucional, sistema de nomes de domínio ou aplicativo PAXCARE foi alterada.

---

## 8. Comandos e resultados reproduzíveis

| Comando ou chamada | Resultado efetivo |
|---|---|
| `pnpm --filter @workspace/api-server exec vitest run src/tests/paxcare-consumo-validacao.test.ts src/tests/paxcare-consumo-postgres.test.ts src/tests/paxcare-banco-isolado.test.ts --maxWorkers=1` | 89 testes aprovados, três arquivos |
| `python3 scripts/test_auditoria_metadados_segura.py -v` | Três testes sintéticos aprovados; barreira não abre documentos reais |
| `python3 scripts/auditoria-metadados-segura.py` | 2.927 fontes verificadas; documentos/configurações/exportações excluídos da leitura |
| `pnpm --filter @workspace/api-server run build` | PASSOU; repetido pelo reinício gerenciado após a última correção |
| `pnpm --filter @workspace/api-server run typecheck` | FALHOU, saída dois: erros preexistentes TS2322 e TS2345 em `area-paciente-medicacoes.ts:205,229` |
| Consulta local de saúde | Resposta 200 |
| Consultas locais sem autenticação: `/api/central-atendimento/homologacao`, `/homologacao/preflight`, `/homologacao/kaizen` | Respostas 401; acesso negado, como esperado |
| `pnpm --filter @workspace/api-server exec tsx scripts/cam-dois-canais-leitura.mts` | Consulta real de metadados e provedores, sem envio; rodadas ainda pendentes |
| `runDependencyAudit`, `runSastScan`, `runHoundDogScan` | Executados; resultados separados por severidade neste relatório |

Comando exato de regressão da Central de Atendimento Multitenant:

```sh
pnpm --filter @workspace/api-server exec vitest run src/tests/homologacao-supervisor.test.ts src/tests/homologacao-correlacao-estrita.test.ts src/tests/cam-catalogo-escopo-isolado.test.ts src/tests/atendimento-telegram-banco-descartavel.test.ts src/tests/atendimento-recuperacao-postgres.test.ts src/tests/clinical-document-delivery.test.ts src/tests/clinical-document-selection.test.ts src/tests/clinical-document-evolution.test.ts src/tests/evolution-client-identity.test.ts --maxWorkers=1
```

Resultado: 158 testes aprovados em nove arquivos.
Não somei a primeira passagem de 87 testes financeiros à passagem final de 89, para não duplicar a contagem.
Testes de transporte usam cenários sintéticos e não foram apresentados como mensagens reais.

### Limites visuais e de execução

| Nível | Obtido |
|---|---|
| Tela pública | Captura da rota da Curadoria apresentou o login, como esperado para navegador sem sessão |
| Tela autenticada nesta auditoria | Não verificada visualmente; não contornei autenticação |
| Alterações visuais | Nenhuma nesta correção |
| Processo de desenvolvimento | Iniciou, respondeu saúde e preservou negação sem sessão |
| Avisos de inicialização | Permanecem avisos de configuração de desenvolvimento e duas sincronizações de agenda; não declarar logs globalmente sem avisos |
| Produção | Não publicada, migrada, saneada ou configurada pela auditoria |

---

## 9. Checklist do que foi feito e do que permanece bloqueado

| Ação | Situação |
|---|---|
| Confirmar linha de trabalho e revisão sem descartar progresso | Executado |
| Inventariar documentos públicos somente por metadados | Executado |
| Executar varreduras sem exibir valores de segredo | Executado, com limites documentados |
| Validar fronteira interna de cálculo e gravação | Executado |
| Testar concorrência, repetição, entradas inválidas e snapshots em banco descartável | Executado |
| Realizar revisão independente e corrigir seus achados | Executado; sem alegar novo parecer posterior |
| Revalidar a Central com testes e diagnóstico real de leitura | Executado |
| Apagar documentos, limpar histórico ou mudar privacidade | Não autorizado; não executado |
| Alterar credenciais, saldos, cobranças ou royalties | Não autorizado; não executado |
| Gerar mensagens reais ou aprovações artificiais | Não executado |
| Receber perguntas reais dos dois casos e acompanhar com supervisor presente | BLOQUEADO, depende de participação efetiva |
| Autorizar publicação ou operação clínica final | BLOQUEADO, depende de comando futuro e evidência |

RESUMO EM 1 LINHA: validação financeira corrigida e testada; exposição pública exige contenção autorizada e os dois canais ainda dependem de respostas reais e supervisão para aceite.
