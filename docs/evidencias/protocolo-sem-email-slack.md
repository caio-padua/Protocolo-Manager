# Evidência — alerta de protocolo sem e-mail

## Resultado

Em 07/12/2026, a requisição HTTP à rota real
`POST /api/protocols/942425/emit-document`, com cliente sintético sem e-mail,
retornou 200. O relator e o conector Slack reais publicaram o aviso, relido no
histórico do canal `C0BLW5S7GQL` (`#padaxor-projeto`), configurado em
`PADAXOR_SLACK_CHANNEL_ID`.

[Abrir mensagem confirmada no Slack](https://padua-01.slack.com/archives/C0BLW5S7GQL/p1796617332583769)

Timestamp: `1796617332.583769`.

Texto retornado pelo Slack:

```text
:warning: *Protocolo #942425 sendo emitido, mas o e-mail NÃO será enviado.*
Paciente *TESTE SINTÉTICO SEM EMAIL dee72864-b7d5-4df9-aca6-68866b15841f* não possui e-mail cadastrado.
Cadastre o e-mail do paciente e reenvie manualmente se necessário.
```

O Slack converte o símbolo Unicode de aviso para `:warning:` no histórico.
A primeira execução publicou corretamente, mas a comparação literal do símbolo
falhou. A leitura independente confirmou a entrega; o teste foi ajustado para
essa representação canônica. A segunda execução passou. São duas mensagens
sintéticas distintas, não repetição de um protocolo clínico real.

## Verificação

| Nível | Esperado | Obtido | Resultado |
|---|---|---|---|
| HTTP | Emissão sem e-mail retorna 200 | 200, `ok=true`, `emailSent=false` | Passou |
| Conteúdo | Canal configurado, aviso, nome e número | Texto integral conferido no histórico | Passou |
| Dado sintético | Auditoria registra falta de e-mail | Uma gravação capturada por emissão, `emailSent=false` | Passou |
| Envio indevido | Nenhum e-mail para cliente sem endereço | Serviço de e-mail não chamado | Passou |
| Regressão | E-mail nulo/vazio; com endereço; canal ausente | Quatro casos locais aprovados | Passou |
| Integração externa | Rota → relator → conector → Slack | Caso opt-in aprovado; mensagem relida também por conexão independente | Passou |
| Visual | Não há alteração de tela | Não capturado; símbolo comprovado pela representação do Slack, não por screenshot | Não aplicável |
| Tipos | Sem erros no arquivo novo | Nenhum; dois erros existentes em área de medicações | Global não passou |

Comando completo aprovado (5 testes):

```sh
PAXMED_SLACK_LIVE=1 pnpm --filter @workspace/api-server exec vitest run src/tests/protocol-no-email-slack.test.ts --maxWorkers=1
```

Comando seguro para regressão normal, sem publicação externa:

```sh
pnpm --filter @workspace/api-server exec vitest run src/tests/protocol-no-email-slack.test.ts --maxWorkers=1
```

A execução normal inicial passou com 4 testes e 1 caso externo ignorado.
A checagem `pnpm --filter @workspace/api-server run typecheck` encontrou somente
erros TS2322/TS2345 preexistentes em `src/routes/area-paciente-medicacoes.ts`,
linhas 205 e 229. Não foram alterados por esta entrega.

## Limites

- Rota, relator, envio Slack, leitura do histórico e obtenção do link foram reais.
- Identidade, banco, certificado, PDF, arquivo clínico, Gmail, Drive e assinaturas
  foram simulados: isto **não** certifica emissão clínica completa contra banco real.
- O número 942425 é uma fixture, não um registro criado no banco da clínica.
- Não houve publicação do aplicativo, alteração de produção, envio de documento
  clínico ou uso de dados de clientes reais.
- Não houve mudança de código executado pelo aplicativo; por isso não foi
  necessário reiniciar seus serviços. Logs da execução vieram do teste isolado.
