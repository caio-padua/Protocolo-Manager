---
name: NFS-e própria São Paulo
description: Motor próprio de nota de serviço direto com a prefeitura de SP; o que foi descoberto no ambiente de teste
---
Motor próprio (sem Asaas), começando pela PADUMANN; só existe o método de TESTE (TesteEnvioLoteRPS); emissão real exige ordem expressa do Dr. Caio.

- SOAPAction do teste é `.../nfe/ws/testeenvio` (não `testeenvioLoteRPS`: dá HTTP 500 genérico).
- XML-DSig do lote: referência com URI vazia (`isEmptyUri`); senão a prefeitura recusa com "'Id' attribute is not declared".
- A prefeitura aceita o certificado e-CNPJ A1 da empresa na conexão TLS; o 403 do GET sem certificado é normal.
- Código de serviço de clínica em SP é 04030 (Medicina e biomedicina), conforme o comprovante do CCM; 05762 é instrução (erro antigo).
- Erro 1202 "Prestador não encontrado no CCM" logo após criar a inscrição: provável falta de credenciamento/habilitação para NFS-e no portal da prefeitura.
**Why:** descobertas feitas por tentativa contra o ambiente real de teste.
**How to apply:** ao retomar o envio, comece pela rota `/ceo/empresas/:id/nfse/testar-prefeitura`.
