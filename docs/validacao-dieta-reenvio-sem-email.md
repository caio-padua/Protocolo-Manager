# Verificação do reenvio de plano sem e-mail

## Escopo

Confirmar o caminho: plano com PDF e `emailDestino = null` → abrir
“Reenviar” → confirmar vazio → receber aviso, sem envio → informar endereço
válido → confirmar → atualizar destino e badge no histórico.

Não alterar a aplicação, dados reais, cadastro de pacientes, esquema do banco
ou regras de emissão. Não publicar nem enviar documentos a destinatários reais.

## Método e limites

- A tela React real foi exercitada no Chromium com Playwright. As chamadas
  de rede foram interceptadas com dados exclusivamente sintéticos, inclusive
  sessão, cliente, histórico e resposta de envio.
- O cliente sintético e o plano começaram sem endereço. A resposta simulada
  do reenvio atualizou o histórico sintético, que foi consultado novamente pela tela.
- A rota Express real foi exercitada separadamente com Supertest, mantendo
  autenticação e resolução de identidade reais, com consultas e efeitos externos
  substituídos por fixtures. As verificações conferiram o PDF anexado, uma única
  chamada ao envio e os valores de atualização do histórico.
- Não houve validação manual com operador real, autenticação real no navegador,
  entrega pelo Gmail ou persistência em PostgreSQL. Não interpretar o badge do
  cenário sintético como prova de entrega externa.

## Resultados

| Nível | Esperado | Obtido |
| --- | --- | --- |
| Tela | “Reenviar” disponível mesmo sem destino | Passou; painel abriu com valor vazio |
| Tela/rede | Vazio mostra aviso e não envia | Passou; aviso “Informe um e-mail válido antes de confirmar o envio.” e nenhuma chamada de reenvio |
| Tela/rede | Endereço válido permite confirmar | Passou; uma chamada POST com cliente, endereço e cabeçalho de autenticação esperados |
| Tela | Histórico é consultado novamente | Passou; destino informado, badge “E-mail enviado”, painel fechado e confirmação de sucesso |
| Rota | Sem destino em plano e cliente não produz efeitos | Passou; HTTP 422, sem leitura do PDF, atualização ou envio |
| Rota | Destino informado permite enviar plano antes sem endereço | Passou; HTTP 200, PDF armazenado anexado e uma chamada ao adaptador de envio |
| Dados simulados | Histórico registra destinatário e sucesso | Passou; atualizações `sending` → `sent`, `emailEnviado = true`, endereço, profissional e data |
| Visual | Computador/celular, claro/escuro | Passou nas quatro combinações; capturas dos estados de aviso e sucesso geradas |
| Logs dos testes | Nenhuma exceção JavaScript no fluxo | Passou nas quatro combinações |

O servidor de tela iniciou normalmente. A captura adicional da prévia sem fixtures
carregou a página, mas registrou respostas 502 para consultas: o serviço de API
não estava iniciado nesse ambiente. Essa captura não foi usada como prova do
reenvio; o cenário interativo acima usa fronteiras interceptadas deliberadamente.

## Execução reproduzível

Com o workflow `artifacts/padcom: web` iniciado:

```sh
pnpm exec playwright test e2e/dieta-reenvio-sem-email.spec.ts --workers=1
pnpm --filter @workspace/api-server exec vitest run src/tests/dieta-pdf-security.test.ts --maxWorkers=1
```

Resultado observado: **4 testes de navegador e 24 testes de rota aprovados**.

Fontes versionadas:

- `e2e/dieta-reenvio-sem-email.spec.ts`
- `artifacts/api-server/src/tests/dieta-pdf-security.test.ts`

As capturas são saídas locais reproduzíveis em
`generated-artifacts/dieta-reenvio-{vazio,enviado}-{desktop,celular}-{light,dark}.png`,
não fazem parte do código da aplicação e não são versionadas.
