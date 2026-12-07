# Histórico de planos nutricionais com PDF expirado

## Escopo
- Preservar o registro do plano após a limpeza dos PDFs com mais de 180 dias.
- Entregar `pdfExpirado: true` no histórico quando o PDF antigo já não tiver chave.
- Confirmar o badge existente e a ausência de baixar/reenviar no PADCOM.
- Confirmar que URLs diretas também recusam download e reenvio sem ler storage ou enviar e-mail.

## Impacto e limites
Somente complemento da resposta existente e testes. Sem alteração de tabela,
motor nutricional, layout ou dados reais. PostgreSQL descartável para escrita;
storage, Slack e e-mail substituídos por dublês nos testes.

## Falhas previstas
- PDF recente ausente deve permanecer “PDF indisponível”, não “PDF expirado”.
- PDF antigo ainda armazenado não deve ser anunciado como removido.
- Histórico de outra clínica/unidade não pode ser exposto.
- A limpeza repetida não deve excluir registros nem repetir remoções concluídas.

## Verificação
Teste real de limpeza em PostgreSQL descartável; testes HTTP do histórico e das
recusas; navegador desktop/celular nos temas claro/escuro com respostas sintéticas.

## Evidências executadas

| Nível | Esperado | Obtido | Resultado |
|---|---|---|---|
| DADO | Plano de 181 dias perde apenas a chave do PDF | PostgreSQL descartável: linha inteira preservada, exceto `pdf_storage_key = null`; PDF recente mantido; segunda limpeza retorna zero | Passou |
| DADO | Não expor outras clínicas/unidades | Histórico e busca por ID negam escopos diferentes | Passou |
| HTTP | Histórico distingue expirado de indisponível | GET autenticado retorna `pdfExpirado: true` para antigo sem chave e `false` para recente sem chave e arquivos presentes | Passou |
| HTTP | URLs diretas não contornam o bloqueio | Download 404 e reenvio 422; nenhuma leitura de storage, alteração de estado ou chamada de e-mail | Passou |
| VISUAL | Badge e ações corretos | Quatro casos Playwright: 1280×900 e 390×844, claro/escuro; expirado sem botões/links, disponível com baixar/reenviar e indisponível sem ações | Passou |
| LOG | Aplicação inicia com a correção | Build e inicialização da API e Vite concluídos; sem erro novo relacionado à dieta | Passou |
| TIPOS | Arquivos alterados sem diagnóstico | Typecheck da API falha somente em `area-paciente-medicacoes.ts:205,229`, campo `orientacao` opcional incompatível | Bloqueio preexistente fora do escopo |

Comandos reproduzíveis:

```sh
pnpm --filter @workspace/api-server exec vitest run \
  src/tests/dieta-pdfs-expirados-banco.test.ts \
  src/tests/dieta-pdf-security.test.ts \
  src/tests/dieta-pdfs-cleanup-slack.test.ts --maxWorkers=1
# 32 testes passaram

PADCOM_BASE_URL=http://localhost pnpm exec playwright test \
  e2e/dieta-pdf-expirado.spec.ts --workers=1 --timeout=45000
# 4 testes passaram
```

As capturas são geradas pelo teste em `generated-artifacts/dieta-pdf-expirado-*.png`
(saídas reproduzíveis não versionadas). Os quatro arquivos foram inspecionados.
O tema escuro foi aplicado explicitamente pela classe global `.dark`, pois essa
tela não tem seletor próprio de tema.

Limites: a limpeza usou PostgreSQL real descartável, com storage/Slack simulados;
os testes HTTP mantiveram a autenticação real com banco sintético; o navegador
usou respostas sintéticas. Nenhum envio externo ou exclusão de arquivo real foi
necessário. A captura de preview sem sessão retorna 401 nas consultas protegidas;
a validação do histórico foi feita no Playwright com sessão sintética.

Achados visuais fora do escopo: o cartão de PDF disponível comprime os dados no
celular, e os badges de status têm pouco contraste no tema escuro. A regra de
expiração não alterou esse layout ou suas cores.
