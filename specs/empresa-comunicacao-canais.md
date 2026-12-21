# Cadastro da empresa: aba "Comunicação" (canais oficiais da empresa)

Estado de engenharia: EM CONSTRUCAO. Ambiente: somente DEV. Ordem do Dr. Caio (21/12/2026): o canal oficial pertence à EMPRESA, nunca a um cliente.

## Objetivo

Cada empresa cadastra, numa aba própria "Comunicação" do cadastro da empresa, o nome e o número/identificador de cada canal oficial (WhatsApp verificado pela Meta, WhatsApp por API, Telegram, Instagram e Telefone/ligações), com o estado de conexão à vista, sem usar cadastro de cliente.

## O que já existia (verificado, não refazer)

| Peça | Situação |
|---|---|
| Campos de credencial por empresa (`wa_*`, `twilio_*`, `telegram_*`) | Existem em `empresas` e na aba Integrações; nenhuma empresa os preencheu |
| Conexão WhatsApp por API (Evolution) | `evolution_instancias` por empresa; tela `/comunicacao/whatsapp-qr` |
| Instagram | `instagram_contas` por empresa; tela do funil |
| "Celular oficial" via toggle no cliente | Coluna `clients.numero_oficial_empresa`; só trava edição e mostra CNPJ; nenhum envio a consulta |

## Requisitos

1. Tabela `empresa_canais_comunicacao` (empresa, canal, nome de exibição, identificador, ativo, observação, auditoria). Uma linha por (empresa, canal). Canais: `whatsapp_meta`, `whatsapp_api`, `telegram`, `instagram`, `telefone_voz`. Nunca DROP.
2. `GET /api/empresas/:id/comunicacao` devolve os 5 canais SEMPRE (linha ainda não gravada vem vazia), cada um com: nome de exibição (vazio = nome da empresa, marcado como automático), identificador, ativo, observação e `conexao` (estado calculado no servidor).
3. `PUT /api/empresas/:id/comunicacao/:canal` grava nome, identificador, ativo e observação. Só o dono da plataforma ou colaborador da própria empresa (403 caso contrário).
4. Validação por canal: WhatsApp e telefone = 10 a 13 dígitos, guardado em formato internacional só com dígitos (prefixo 55 se faltar); Telegram e Instagram = `@usuario` (letras, números, ponto, sublinhado; 3 a 32). Entrada inválida = 400 com texto em português.
5. Um número de WhatsApp/telefone pertence a UMA empresa ativa (índice único parcial). Repetir em outra empresa = 409 com texto claro, nunca sobrescreve.
6. Estados de conexão (calculados, nunca presumidos): `conectado` (Instagram com conta conectada), `configurado` (credenciais gravadas; conexão real não é testada aqui), `pendente`, `em_preparacao` (telefone/ligações: Twilio Voz ainda não implementado). Nunca inventar "conectado" sem prova.
7. Aba "Comunicação" no cadastro da empresa, antes de Integrações: um cartão por canal com LED, nome, número, ativo, salvar. WhatsApp dividido em dois cartões (verificado pela Meta / por API). Telefone/ligações já presente como "em preparação".
8. As credenciais técnicas de WhatsApp Meta, Twilio e Telegram MUDAM DE LUGAR (mesmos campos do formulário, mesmos nomes, mesmo salvamento) da aba Integrações para o cartão do canal correspondente. Nada é apagado nem renomeado. Integrações mantém ZapSign, Zoho e Google e um aviso apontando para a aba Comunicação.
9. Migração idempotente: o cadastro de cliente marcado como celular oficial da empresa tem o telefone copiado para `whatsapp_api` da empresa dele (se ainda não existir linha). O cadastro do cliente NÃO é alterado.
10. Nenhuma mensagem real é enviada; nenhum segredo é devolvido pela rota (credenciais seguem nas rotas atuais da empresa).

## Fora de escopo (decisão pendente do Dr. Caio)

Arquivar o cliente 44; vários telefones por cliente; ligação por Twilio Voz; ligar o envio real pelos novos cadastros.

## Casos extremos

| Caso | Resposta esperada |
|---|---|
| Empresa inexistente | 404 |
| Colaborador de outra empresa | 403 |
| Canal desconhecido | 400 |
| Número com letras ou curto | 400 |
| Mesmo número em duas empresas | 409 na segunda |
| Número igual na MESMA empresa em outro canal de WhatsApp | Permitido (Meta e API podem usar o mesmo aparelho) apenas se for o mesmo canal lógico: índice único é por (canal, identificador) |
| Salvar vazio | Limpa identificador; linha preservada |
| Empresa sem linhas | GET devolve 5 canais vazios, nome automático |

## Definição de PRONTO

1. Requisitos 1 a 10 com PASS real (determinístico no servidor + tela).
2. Teste semântico dos textos da tela (português, sem promessa falsa de conexão).
3. Tela vista em computador e celular, claro (aba de empresas só existe no tema claro).
4. tsc sem erro novo; testes existentes das empresas sem regressão.
5. Linhas vermelhas: não tocar motor DRESTEVES; não apagar dado; não alterar clientes 44 e 1924; não operar produção; sem mensagem real.
