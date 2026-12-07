# Dieta: cancelamento da confirmação na troca de cliente

## Resultado

Verificação em Chromium, em desenvolvimento, com quatro cenários aprovados:

| Tela | Abertura do PDF | Resultado |
| --- | --- | --- |
| Desktop 1280 × 900 | Nova aba | Aprovado |
| Desktop 1280 × 900 | Popup bloqueado / download | Aprovado |
| Celular 390 × 844 | Nova aba | Aprovado |
| Celular 390 × 844 | Popup bloqueado / download | Aprovado |

Em todos os cenários:

1. Selecionado o cliente sintético A, preenchidas as medidas e marcada a opção de e-mail.
2. Solicitado o PDF e comprovada a presença da confirmação para A.
3. Selecionado B pelo seletor real da tela.
4. No próximo frame, o painel e o botão de confirmação já não existiam.
5. O aviso **Envio pendente cancelado** apareceu e fechou automaticamente, sem interação com o aviso.
6. O botão de geração voltou a ficar habilitado.
7. Houve apenas uma solicitação de geração, para A, com `enviarEmail: false`; nenhuma outra escrita ou envio.
8. Nenhum erro JavaScript não tratado foi registrado.

## Reprodução

Com o serviço web do PADCOM ativo:

```sh
pnpm exec playwright test e2e/dieta-pdf-troca-cliente.spec.ts --workers=1 --timeout=30000
```

Resultado da execução: **4 passed (34.2s)**.
O teste salva capturas antes e depois da troca no diretório temporário de resultados do Playwright.
As capturas após a troca foram inspecionadas em desktop e celular.

## Escopo e limitações

Teste automatizado no navegador com a página e seus componentes reais. Sessão,
clientes, respostas da API e bytes do PDF são sintéticos. Todas as chamadas à API
são interceptadas; nenhuma mensagem é enviada e nenhum plano é gravado no banco.
Não valida geração clínica do conteúdo, autenticação real nem entrega de e-mail.
O código funcional não precisou ser alterado: a limpeza já acontece no handler
síncrono de troca de cliente, não no efeito mencionado no planejamento antigo.

A captura pública sem sessão/API não foi usada como prova do fluxo; as verificações
e capturas relevantes vieram do navegador com os dados sintéticos.
