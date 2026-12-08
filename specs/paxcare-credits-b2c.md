# PAXCARE Credits — carteira do cliente

Estado: EM ESPECIFICAÇÃO. Não é homologação nem autorização de cobrança.

## Objetivo

Oferecer créditos pré-pagos individuais no PAXCARE, preservando a assistência essencial e separando o dinheiro do cliente das carteiras das clínicas.

## Fontes e integração existentes

- Identidade PAXCARE e vínculos: `paxcare_contas` e `paxcare_conta_clientes`; identificar a conta autenticada no servidor e verificar vínculos atuais.
- Planos, oferta integral, aceite, fotografia da oferta e medição: `paxcare-planos`; a assinatura existente é vinculada a `client_id`, logo a associação segura com a identidade PAXCARE precisa ser resolvida e testada sem presumir que identificadores sejam intercambiáveis.
- Carteira `mensageria-credito`: pertence a clínicas; reaproveitar critérios técnicos apropriados, nunca seu saldo ou suas tabelas como carteira do cliente.
- Asaas existente distingue ambiente de teste e produção. Uma conta de testes não comprova a titularidade nem a autorização jurídica para receber dinheiro.
- Trabalho do atendimento e do CAM Voice deve ser preservado; nenhuma cobrança será ligada a eles antes dos respectivos contratos, permissões e testes.
- **Bloqueio para integração de planos:** a medição existente não oferece reversão e a assinatura pertence a `client_id`, não à conta PAXCARE. Resolver e testar identidade, reversão e troca de plano antes de vincular a carteira ao consumo. Conflitos de quantidade na mesma chave e corrida com cancelamento receberam correção e exigem testes de regressão.
- A base de carteira e a cotação são isoladas, não possuem rotas nem creditação e ainda não constituem produto utilizável.

## Requisitos

1. Carteira segregada por identidade PAXCARE, entidade jurídica credora e ambiente; não por clínica prestadora. Identidade e acesso são derivados da sessão, não de identificadores enviados pelo cliente.
2. Separar saldo disponível e reservado, usando centavos inteiros, transações e registro histórico somente acrescentável. Não permitir saldo negativo.
3. Operações de reserva, liquidação, liberação e estorno devem ser atômicas, rastreáveis e protegidas contra repetição. Mesma chave com conteúdo divergente é conflito, não sucesso.
4. Manter a entidade recebedora, ambiente, conta do provedor e condições da transação como fotografia imutável; não transportar saldos entre entidades ou contas por simples mudança de configuração.
5. Reutilizar planos ativos e aceite completo existente; troca de plano exige nova oferta versionada, confirmação, vigência e aplicação prospectiva sem cobrança duplicada ou alteração retroativa.
6. Cotação deve registrar versão publicada da tarifa, unidades, franquia, desconto, impostos, custos de canal, transcrição de voz, síntese de voz, inteligência artificial, pagamento instantâneo e custos operacionais, quando aplicáveis. Nenhuma cobrança sem tarifa publicada e aceite aplicável. Margem mínima configurável deve bloquear condições que não a satisfaçam; valores desconhecidos não podem ser inventados.
7. Reserva antecede consumo opcional; sucesso validado liquida, falha libera ou estorna conforme estado. Resultado externo incerto não autoriza repetição automática de operação que possa duplicar efeitos.
8. Recarga por pagamento instantâneo brasileiro, conhecido como PIX: gerar cobrança e código reais no ambiente de testes, com confirmação exclusivamente por notificação autenticada e conciliação. Cobrança pendente, desconhecida, de valor divergente, de conta errada ou de ambiente errado nunca credita.
9. O roteamento para conta PAXMED é somente para homologação. Receber dinheiro real do PAXCARE naquela conta exige validação jurídico-contábil formal, identificação do credor e autorização expressa; a conta própria PAXCARE deve ter credenciais e conciliação separadas. Sem esses requisitos, produção permanece bloqueada.
10. Nenhuma recarga automática sem adesão explícita. Nenhuma cobrança real ou ativação automática. Acesso a documentos próprios e atendimento essencial não dependem de saldo.
11. Área do Cliente responsiva: botão destacado; saldo disponível e reservado, consumo mensal, economia efetiva, plano e extrato paginado com data e hora, canal, categoria, unidades, preço, franquia, desconto, débito, saldo posterior, estado, estorno e comprovante. Não mostrar conteúdo clínico por padrão.
12. Gráfico diário com dias sem consumo; alternância para barras verticais apenas nos dias com consumo; barras horizontais por serviço, quantidade e reais, filtros por período e canal, detalhe por seleção e exportação do extrato.
13. Simulador utiliza consumos reais quando disponíveis e compara todos os planos ativos com mensalidade, franquia e descontos. Previsão deve ser identificada; preços e nomes não podem ser inventados. Dados de demonstração ficam isolados e identificados.
14. Administração protegida: tarifas e custos versionados, margem por serviço e plano, receita por consumo separada das recargas antecipadas, trilha e conciliação. Descontos crescentes por nível somente após configuração e validação.
15. Isolamento e autorização em cada leitura e escrita; revalidar vínculos e revogações. Não duplicar prontuários nem encaminhar informações sensíveis desnecessárias.
16. Uma estimativa do custo do fornecedor pode usar valor explicitamente informado em milionésimos de real por pacote de unidades e mínimo faturável configurado. Não é lançamento financeiro, não autoriza débito e deve permanecer distinguível do custo efetivamente conciliado. Custo ausente ou resultado externo incerto permanece desconhecido; não vira zero. Preservar a fração em milionésimos, agregando antes de arredondar, pois arredondar cada chamada curta a um centavo distorce o custo.

## Matriz de falhas impeditivas

| Falha | Consequência | Barreira e teste obrigatório |
|---|---|---|
| Duas reservas concorrentes | Saldo negativo ou gasto duplicado | Trava transacional da carteira; teste com dois débitos simultâneos. |
| Repetição ou conflito de chave | Duplicação ou ocultação de cobrança diferente | Chave única por fato e comparação dos parâmetros dentro da transação. |
| Notificação repetida, falsa ou pendente | Crédito indevido | Autenticar, conferir conta, ambiente, valor e confirmação; testar repetição e divergência. |
| Provedor responde com atraso ou não responde | Cobrança dupla ou dinheiro perdido | Registrar operação incerta; reconciliar antes de repetir. |
| Troca de entidade ou ambiente | Mistura de dinheiro ou arrecadação indevida | Identidade da entidade e do recebedor imutáveis por transação; bloqueio de produção e teste de segregação. |
| Sessão ou vínculo revogado | Exposição de saldo ou extrato | Derivar identidade da sessão e revalidar acesso; testes entre clientes e empresas. |
| Preço ou custo ausente, aceite antigo | Cobrança sem base ou margem ilusória | Bloquear cobrança; teste de versão, aceite e dados incompletos. |
| Troca de plano concorrente | Dupla cobrança ou franquia incorreta | Serializar mudança e consumo; teste de vigência e ausência de retroatividade. |
| Saldo insuficiente | Restrição indevida à assistência | Bloquear somente operação opcional tarifada; testar acesso a documentos e atendimento essencial. |
| Pane na conciliação ou no extrato | Saldo ou situação enganosa | Exibir erro ou pendência, nunca confirmação fabricada; manter trilha para recuperação. |

## Critérios de pronto

- Todos os requisitos acima implementados e revisados independentemente em sequência, com testes de segurança, concorrência, repetição, estorno, mudança de plano e regressão do atendimento existente.
- Teste real de pagamento instantâneo no ambiente de testes, notificação autenticada e conciliação, com evidências verificáveis e sem dados reais não autorizados.
- Interface autenticada verificada em computador e celular; comprovantes e exportação conferidos.
- Relatório separa o que foi testado de limitações e pendências; sem evidência obrigatória, estado BLOQUEADO, não homologado.
- Nenhuma publicação, cobrança real, ativação automática ou alteração destrutiva autorizada por esta especificação.
