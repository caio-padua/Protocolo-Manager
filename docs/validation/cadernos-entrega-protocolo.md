# Verificação de CINC e CIMP na entrega de protocolo

## Resultado atual: emissão real executada; entrega dos cadernos bloqueada

Após autorização expressa do responsável, foram feitas três chamadas reais ao
servidor de desenvolvimento, com login normal do operador e corpo `{}`.
Nenhum `procedureType` foi enviado. Os contatos e tratamentos vieram dos
cadastros existentes, sem alteração de doses, unidades ou destinatários.

| Protocolo | Resposta | Resultado |
|---|---|---|
| 75, Coenzima Q10 isolada | 409 `protocol_clinic_unit_mismatch` | Bloqueado antes da emissão; não comprova o caso negativo |
| 30, homologação com Tirzepatida e implante | 409 `dose_clinica_revisao` | Dose de implante exige revisão; nenhum envio realizado |
| 32, Tirzepatida e implantes persistidos | 200 | E-mail aceito pelo Gmail, cópia salva no Drive e dois documentos arquivados |

Chamadas: `POST /api/protocols/{id}/emit-document`, uma por protocolo, sem
repetição automática. O banco registra uma emissão do protocolo 32:
`email_sent=true`, `drive_uploaded=true`, `cadernos_count=15`.

### Falha descoberta na entrega dos cadernos

Os logs reais contêm “Caderno CIMP despachado” e “Caderno CINC despachado”.
Entretanto, os quinze registros criados possuem `metadata.mock=true`,
`metadata.fallback=true` e envelope simulado.

No serviço de assinatura, esse fallback é acionado especificamente pela recusa
`ZapSign create failed 402`. Não é prova de envio externo: o serviço preserva
o documento, mas não distribui links quando `mock=true`.

Os registros CIMP e CINC foram persistidos com identificadores 221 e 230,
respectivamente. Ambos estão com status `ENVIADO`, apesar do fallback.
Não interpretar esse status nem a contagem quinze como quinze entregas reais.
Não houve confirmação de recebimento ou leitura pela destinatária.

O log também informa ausência da configuração de identificação do médico
signatário. Essa pendência não foi contornada nem corrigida com dados inventados.

### Causa do 402 (conferida no cofre de memória do projeto)

A ZapSign só aceita criar documentos por API em produção com Plano de API
contratado. Sem o plano, responde 402. Em ambiente de desenvolvimento a
chamada vai ao sandbox (gratuito), que exige token de sandbox; o token de
produção recebe 403 ali. Portanto o 402 é decisão comercial do Dr. Caio
(contratar o plano ou fornecer token de sandbox), não defeito de código.

### Diagnóstico do 403 com o token de sandbox

Endereço (`https://sandbox.api.zapsign.com.br`) e formato (`Authorization: Bearer`)
conferem com a documentação oficial. O segredo tem formato UUID, sem espaço,
aspas ou quebra de linha, e difere do token de produção do cofre. Mesmo assim o
sandbox responde 403 “API token not found”. Causa não determinada: token de outro
campo/conta, ativação pendente ou restrição de plano. Emissão e assinatura
seguem não comprovadas.

### Prova no sandbox (token da organização, dados fictícios)

O token da organização foi aceito (leitura de documentos: HTTP 200, lista vazia).
Com PDF fictício, signatário fictício sem e-mail nem telefone e envio automático
desligado: CIMP e CINC criaram envelope real no sandbox, cada um com um link de
assinatura, status lido “ENVIADO”, signatário ainda não assinou. Seleção:
Tirzepatida sem tipo → CINC; item com tipo implante → CIMP; Coenzima Q10 → nenhum.
Não provado: assinatura concluída (exige o participante abrir o link) e entrega
de um protocolo persistido pelo servidor (envia a pacientes reais).

### Correção do status e prova pelo serviço (sandbox, cliente fictício)

Defeito corrigido: simulação (recusa 402 ou provedor sem credencial) agora grava
`SIMULADO`, nunca `ENVIADO`; a recuperação de cadernos aceita `ENVIADO` (histórico)
e `SIMULADO` e promove a `ENVIADO` só com recibo real. Testes: simulação, envio
real e erro (nenhum registro). Histórico: `src/scripts/auditar-cadernos-simulados.ts`
(somente leitura por padrão). Achado: 15 registros comprovados (ids 218 a 232) e
3 ambíguos preservados (ids 1, 201, 203); nada foi reclassificado.
Prova pelo serviço real: solicitações 233 (CIMP) e 234 (CINC), cliente fictício 5302,
sem e-mail e sem WhatsApp: status ENVIADO, mock=false, link de assinatura do sandbox.
Assinatura (leitura direta no sandbox): 233 e 234 com status `signed`, signatário assinado, arquivo assinado disponível.
Retorno no Manager: o webhook real não alcança o desenvolvimento; o evento foi injetado localmente no código real (`receberWebhook`) e o PDF assinado foi baixado de verdade do sandbox. Resultado: 233 e 234 `CONCLUIDO`, com PDF no armazenamento, hash e data, ligados ao cliente fictício 5302 (empresa 5). Drive: não arquivado porque o cliente de teste não tem pasta (esperado).
Isolamento: a leitura do PDF assinado é limitada à empresa do cliente (`obterPdfAssinado(id, empresaId)`), coberta por teste de duas empresas.

### Conclusão atual

Seleção, emissão no sandbox, assinatura e retorno no Manager estão comprovados (ver acima). Leitura em produção (HTTP 200) não comprova emissão em produção.

Pendências fora desta confirmação:

1. Criação de documentos em produção: exige emissão autorizada com destinatário indicado.
2. Registros históricos 218 a 232 (comprovados) e 1, 201, 203 (ambíguos): sem reclassificação até ordem expressa.
3. Protocolo 30 (dose do implante) e 75 (unidade): validação médica, nenhuma alteração automática.
4. Não repetir a emissão do protocolo 32.

## Investigação inicial, anterior à autorização de envio real

A confirmação de despacho solicitada não foi obtida. A rota
`POST /api/ras-fap/entregar-protocolo` está encerrada: responde HTTP 410,
com código `rota_legada_desativada`, orientando a emissão de um protocolo
persistido. Não foi reativada.

## Evidência executada

```sh
pnpm --filter @workspace/api-server exec vitest run \
  src/tests/ras-fap-email-isolation.test.ts \
  src/tests/cadernos-resolver-proceduretype.test.ts --maxWorkers=1
```

Resultado: 2 arquivos aprovados, 43 testes aprovados.

| Nível | Esperado na tarefa | Obtido | Confirma o despacho? |
|---|---|---|---|
| HTTP | Entrega pela rota indicada | Testes HTTP existentes confirmam 410 e ausência de geração/envio | Não |
| Seleção | Tirzepatida seleciona CINC sem tipo de procedimento | Teste unitário aprovado com tipo nulo | Não; seleção apenas |
| Seleção | Testosterona pellet seleciona CIMP pelo tipo do cadastro | Teste unitário aprovado ao fornecer `implant` ao resolvedor | Não; não consulta cadastro |
| Negativo | Coenzima Q10 não recebe cadernos extras indevidos | Teste unitário confirma ausência de CINC | Não comprova entrega nem ausência de todos os extras |
| Log | “Caderno CINC despachado” e “Caderno CIMP despachado” | Não produzidos: implementação histórica está dentro de `if (false)` | Não |

## Limites e próximo passo

- Foram executados testes existentes com dependências simuladas, sem envio externo
  e sem alteração de prontuários ou do banco da aplicação.
- Não houve requisição com substâncias do cadastro real nem comprovação de aceite
  por provedor ou recebimento pelo paciente.
- O teste unitário de implante não comprova o fallback de banco. O código histórico
  atualmente consulta apenas nome e categoria, não `procedureType`.
- O fluxo ativo encontrado é `POST /api/protocols/:id/emit-document`, em
  `artifacts/api-server/src/routes/protocols.ts`. Ele usa substâncias persistidas
  e o mesmo resolvedor para os cadernos.
- É necessária definição de escopo: validar a emissão persistida, sem reativar
  a rota encerrada. Se for exigida entrega externa real, será necessária também
  autorização específica para o destinatário e para os documentos.
- Captura visual não aplicável: esta investigação não modificou telas.

Referências examinadas: `artifacts/api-server/src/routes/ras.ts`,
`artifacts/api-server/src/routes/protocols.ts`,
`artifacts/api-server/src/lib/cadernos-resolver.ts` e as duas suítes acima.
