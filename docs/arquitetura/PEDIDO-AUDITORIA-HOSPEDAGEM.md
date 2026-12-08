# Pedido de auditoria independente: parada da API e escolha de hospedagem

Data: 08/12/2026. Solicitante: Dr. Caio (CEO). Preparado pelo Dr. Replit.

## 1. O que pedimos ao auditor (ChatGPT ou Claude)

1. Auditar a causa provável da parada da API (secao 3).
2. Avaliar a recomendacao de hospedagem (secao 6) contra os requisitos (secao 4).
3. Apontar o que esta errado, faltando ou nao verificado.
4. Verificar precos e limites atuais nos sites oficiais. Nao confiar em memoria.
5. Responder com: concorda / concorda com ressalvas / discorda, e por que.

## 2. Contexto do sistema

| Item | Descricao |
|---|---|
| Produto | PaxMed: sistema clinico licenciado (SaaS multiclinica), Brasil |
| Fase | Homologacao; testes reais com clinicas parceiras licenciadas vao comecar |
| Dados | Dados de saude (LGPD, dado sensivel): prontuario, receitas, exames |
| Monorepo | pnpm, Node.js 24, TypeScript 5.9 |
| API | Express 5, porta 8080, rotas sob /api |
| Worker | Processo separado (api-worker) com tarefas agendadas: repasse Telegram a cada 1 minuto, conciliacao Asaas a cada 3 minutos, calendario a cada 15 minutos |
| Frontend | React + Vite (admin, Area do Cliente, sites institucionais) |
| Banco | PostgreSQL com Drizzle ORM |
| PDF | pdf-lib, pdfkit e Chromium headless (Puppeteer), assinatura digital A1 ICP-Brasil |
| Integracoes | Asaas (Pix e cobranca, webhook), Twilio e WhatsApp, Telegram (webhook), Gmail, Google Calendar e Drive, ZapSign, Clerk, provedores de IA |
| Armazenamento | Objetos privados (anexos, PDFs) |

## 3. Problema observado: a API para

Fatos verificados em 08/12/2026:

| Fato | Evidencia |
|---|---|
| O painel da API aparecia como "falhou" | Registro: `listen EADDRINUSE: address already in use 0.0.0.0:8080` |
| Dois sites tambem falharam | Mesmo erro de porta em uso |
| A API respondia 200 em /api/health mesmo assim | Um processo antigo, de antes do religamento, segurava a porta |
| O ambiente registrou desligamento de processos | Registro: "received signal, shutting down artifact processes" seguido de religamento |

Hipotese (nao provada): o ambiente de desenvolvimento do Replit hiberna quando fica sem uso.
Ao religar, o processo antigo e o novo disputam a porta.

Correcao aplicada: script que libera a porta antes de subir, so em desenvolvimento.
Isso reduz o sintoma. Nao impede a hibernacao.

Perguntas ao auditor:
1. A hipotese e plausivel? Que outras causas devem ser testadas?
2. Um "gatilho" que chame o sistema a cada 30 minutos mantem o ambiente de desenvolvimento acordado? A documentacao do Replit nao diz. Gatilho interno nao pode acordar o proprio ambiente.

## 4. Requisitos da hospedagem

| Requisito | Por que |
|---|---|
| Sempre ligada, sem hibernar | Webhooks (Asaas, Telegram, WhatsApp) e tarefas agendadas nao podem perder eventos |
| Dois processos: API e worker | Worker roda tarefas a cada 1, 3 e 15 minutos |
| PostgreSQL gerenciado com backup e restauracao | Dado clinico; perda e inaceitavel |
| Regiao no Brasil ou latencia baixa para o Brasil, e posicao clara sobre LGPD | Dado de saude |
| Chromium headless funcionando | Geracao de PDF |
| Variaveis secretas e certificado A1 fora do codigo | Seguranca |
| Dominio proprio com HTTPS | paxmed.com.br e paxcare.com.br |
| Ambiente de homologacao separado da producao | Clinicas parceiras vao testar |
| Custo previsivel nesta fase | Poucas clinicas no inicio |
| Registro de logs consultavel e alerta de queda | Detectar parada antes do cliente |
| Saida facil (sem prisao tecnica) | Poder trocar de fornecedor |

## 5. Opcoes a comparar

| Opcao | Observacao inicial (a verificar) |
|---|---|
| Railway | Ja usado no projeto (carga de banco por tunel SSH). Servicos sempre ligados, Postgres gerenciado, varios servicos no mesmo projeto. Verificar regiao, backup, preco |
| Replit Reserved VM | Servidor dedicado que nao hiberna (confirmado na documentacao do Replit). Custo fixo mensal. Verificar banco e regiao |
| Render | Servicos e Postgres gerenciados. Verificar regiao e plano sem hibernacao |
| Fly.io | Controle maior, regiao em Sao Paulo. Mais trabalho operacional |
| Provedor no Brasil (ex.: Locaweb, UOL Host, Magalu Cloud) | Dados no pais. Verificar maturidade para Node e Postgres gerenciado |

## 6. Recomendacao do Dr. Replit (a ser auditada)

Recomendacao: **Railway**, em dois ambientes (homologacao e producao), com API e worker como servicos separados e Postgres gerenciado.

Motivos:
1. Ja existe conta e uso no projeto; evita migracao e reaprendizado.
2. Servicos ficam ligados continuamente, o que resolve a hibernacao na producao.
3. Suporta API e worker no mesmo projeto.
4. Custo por uso, adequado para poucas clinicas no inicio.

Riscos e pendencias a verificar:
1. Regiao: confirmar se ha regiao proxima do Brasil e como fica a LGPD.
2. Backup do Postgres: confirmar frequencia, retencao e teste de restauracao.
3. Chromium headless: testar geracao de PDF no ambiente.
4. Custo real com API, worker e banco ligados 24 horas.
5. Plano de saida: manter o esquema e a carga reproduziveis.

Alternativa de segundo lugar: Replit Reserved VM, se o objetivo for ficar tudo em um unico lugar.

## 7. O que o auditor deve devolver

| Item | Formato |
|---|---|
| Veredito | Concorda / concorda com ressalvas / discorda |
| Causa da parada | Avaliacao da hipotese da secao 3 e testes sugeridos |
| Comparativo | Tabela com preco mensal estimado, regiao, backup, hibernacao, nota de 1 a 5, com links oficiais |
| Riscos | Lista priorizada |
| Plano de migracao | Passos em ordem, com rollback |

Regra: nao inventar preco nem limite; citar a fonte e a data da consulta.
