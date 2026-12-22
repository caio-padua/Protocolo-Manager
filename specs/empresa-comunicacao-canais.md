# Cadastro da empresa: aba "Comunicação" (canais oficiais da empresa)

Estado de engenharia: EM CONSTRUCAO (segunda fase: menu lateral em 4 gavetas + tela editavel no menu). Ambiente: somente DEV. Ordem do Dr. Caio (21/12/2026): o canal oficial pertence à EMPRESA, nunca a um cliente.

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

## Segunda fase (ordem do Dr. Caio, 21/12/2026): menu lateral e edição pelo menu

11. O grupo lateral "Comunicação" (14 itens soltos) vira 4 gavetas, sem remover nem renomear nenhum item existente nem mudar nenhuma rota: "Comunicação: Canais da clínica", "Comunicação: Atendimento", "Comunicação: Automações", "Comunicação: Governança". Todas seguem o mesmo módulo contratado "comunicacao" e o mesmo cadeado.
12. Item novo no topo de "Canais da clínica": "Canais da clínica" (`/comunicacao/canais`). Abre a MESMA aba de canais do cadastro da empresa (mesmo componente, mesma rota de gravação), com seletor de empresa quando o usuário tem mais de uma.
13. O número de cada canal é EDITÁVEL nas duas portas (cadastro da empresa e menu), com o mesmo salvamento. Editar, salvar e recarregar mantém o valor.
14. `GET /api/empresa-comunicacao/minhas-empresas`: dono da plataforma vê as empresas clínicas ativas; os demais veem só as empresas vinculadas a eles. Nunca devolve segredo.
15. Credenciais técnicas (token) ficam só no cadastro da empresa; a tela do menu mostra link "Abrir cadastro da empresa" para elas.

### Falhas previstas (segunda fase)

| Falha | Barreira |
|---|---|
| Usuário de uma clínica editar outra | 403 no servidor (rota existente) e lista de empresas filtrada |
| Menu perder item | Teste conta os 14 itens antigos + 1 novo e confere que cada rota continua existindo |
| Gaveta nova escapar do cadeado do módulo | `GRUPO_MODULO` com as 4 gavetas |
| Duas telas editando o mesmo número em conflito | Mesma rota, servidor é a fonte da verdade, tela relê após salvar |
| Usuário sem empresa | Mensagem clara, sem tela vazia |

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
