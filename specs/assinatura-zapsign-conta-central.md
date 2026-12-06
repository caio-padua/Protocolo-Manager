# Especificação — ZapSign central com atribuição por clínica

## Objetivo

Operar a assinatura eletrônica pela conta central da plataforma, atribuindo cada documento à clínica licenciada e impedindo que a clínica administre a conta do provedor.

## Decisões comerciais confirmadas

1. A plataforma contrata e paga a conta central do provedor, incluindo custos adicionais e recursos de expansão.
2. A clínica licenciada é identificada no documento e no registro interno conforme seus dados e licenças vigentes; PaxMed, o produto, não substitui a clínica como origem do documento.
3. A clínica paga licença/módulo recorrente e preço definido pela plataforma por documento emitido, com margem própria.
4. Instituto Pádua usa a mesma conta central e é isento da cobrança comercial externa; seus custos são assumidos pela operação central.
5. Valores, margens, entidade jurídica contratante e compatibilidade contratual com o provedor ainda exigem confirmação. Não implementar cobrança automática nem alegar validade jurídica sem essas confirmações.
6. A assinatura eletrônica remota do provedor e a assinatura digital incorporada ao PDF por certificado A1 são fluxos distintos e não devem ser confundidos.

## Escopo desta unidade

1. Proteger a configuração central da ZapSign para que somente o proprietário autenticado da plataforma possa consultar metadados do segredo, gravar, revelar, alternar ou remover credenciais.
2. Proteger a ativação global e a manutenção de modelos e cláusulas jurídicas, pois são controles centrais do serviço.
3. Preservar o acesso clínico autorizado para solicitar a assinatura e consultar documentos da própria clínica, sem conceder acesso à conta do provedor.
4. Manter as demais integrações disponíveis conforme suas permissões atuais.
5. Não enviar, cancelar, revogar, assinar ou reenviar envelopes reais; não ler arquivos de certificado nem acessar valores de segredos.

## Requisitos de implementação

1. As rotas `/settings/esignature` e todas as rotas `/integrations` para `zapsign` exigem colaborador autenticado e `requirePlatformOwner`.
2. A listagem genérica de integrações não revela metadados da ZapSign para colaboradores que não sejam proprietários da plataforma.
3. As rotas globais de ativação, alteração de modelos e alteração de cláusulas de assinatura exigem `requirePlatformOwner`; leitura somente expõe o necessário à jornada clínica.
4. Tentativas de acesso sem autenticação retornam o estado de autenticação existente; colaborador comum recebe `403`. Nenhum valor de segredo aparece em resposta ou log.
5. Solicitações, documentos e webhooks continuam derivados do vínculo real do cliente com a empresa; campos enviados pelo navegador não concedem empresa nem autoridade.

## Falhas previstas e barreiras

| Falha | Consequência | Barreira | Evidência |
|---|---|---|---|
| Clínica altera ou revela token central | Uso indevido da conta e custo central não autorizado | Guard de proprietário em cada rota de leitura e escrita | Teste de `403` para colaborador comum e sucesso do proprietário |
| Listagem genérica deixa escapar estado/máscara do token | Exposição de metadados da integração central | Omitir ZapSign da listagem para não proprietários | Teste de resposta sem a entrada ZapSign |
| Guard é aplicado só à tela, não à interface de programação | Chamada direta contorna a tela | Guard no servidor, incluindo gravação, revelação, alternância e remoção | Testes HTTP das rotas protegidas |
| Restrição quebra outras integrações | Configurações não relacionadas deixam de funcionar | Aplicar a restrição somente ao provedor ZapSign | Testes de regressão da listagem e das rotas alheias |
| Custo ou preço comercial inventado | Cobrança incorreta | Não calcular nem cobrar até taxas e preços serem aprovados e documentados | Ausência de efeitos financeiros nesta unidade |
| Documento exibe entidade errada | Risco legal e de atribuição | Não inferir a pessoa jurídica contratante; exigir validação antes de operação real | Revisão do snapshot de clínica antes de homologação |

## Critérios de pronto desta unidade

1. Toda rota de configuração central da ZapSign rejeita colaborador comum e aceita proprietário autenticado.
2. A listagem de integrações não revela a entrada ZapSign a colaboradores comuns; outras integrações mantêm comportamento anterior.
3. Os testes cobrem leitura, gravação, revelação, ativação e remoção de campos personalizados sem acessar ou imprimir segredos reais.
4. As suítes de assinatura e configuração afetadas passam; a aplicação inicia sem erro de rota.
5. Nenhum envelope real é alterado e nenhum custo ou cobrança é lançado.
6. A revisão independente confirma a matriz de rotas e testes antes da homologação.

## Próximas lacunas fora desta unidade

1. Atribuição empresarial persistida nos eventos de webhook e diagnóstico por clínica.
2. Livro-caixa de custo real por emissão, com idempotência e conciliação contra cobrança real do provedor.
3. Painel do proprietário para saúde central e visão segregada por clínica.
4. Modelo de cobrança de licença e emissão, somente depois de definidos valores, regras fiscais e contrato.
5. Revisão da entidade contratante e dos termos jurídicos/comerciais do provedor.

## Linhas vermelhas

1. Preservar as solicitações e os vinte e seis documentos históricos já existentes.
2. Não migrar, apagar ou reclassificar dados reais nesta unidade.
3. Não expor credenciais, certificados, dados pessoais ou payloads integrais de webhook em logs ou telas não autorizadas.
4. Não efetuar chamadas de escrita ao provedor durante testes; usar ambiente isolado e serviços simulados.
