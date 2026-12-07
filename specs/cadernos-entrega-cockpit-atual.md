# Cadernos da Entrega no Cockpit atual

## Objetivo
Confirmar que a entrega de um protocolo persistido produz cadernos consultáveis
para o mesmo cliente no Cockpit usado atualmente.

## Requisitos
1. Usar a emissão explícita `/protocols/:id/emit-document`, não reativar a rota
   histórica `/ras-fap/entregar-protocolo` (encerrada com 410).
2. Mostrar “Cadernos da Entrega” na aba Documentos do Cockpit atual, com título,
   status persistido e data de envio em Brasília (ou criação, se ainda não enviado).
3. Consultar o endpoint existente com o cliente selecionado; não misturar clientes
   nem clínicas. Não mostrar erro de consulta como lista vazia.
4. Atualizar ao reabrir a aba, por ação explícita e periodicamente enquanto aberta.
5. Comprovar emissão → persistência → listagem usando PostgreSQL descartável,
   cliente/protocolo sintéticos e provedores externos simulados.
6. Conferir a lista renderizada no computador e celular, nos dois temas.

## Impacto e limites
- Produtor atual: emissão em `routes/protocols.ts`, escopo por protocolo.
- Leitor: `GET /assinaturas/solicitacoes-entrega`, filtrado por cliente e clínica.
- Consumidor: novo painel pequeno na aba Documentos do Cockpit.
- Sem migração, sem mudança de prescrição, cobrança, assinatura médica ou reenvio.
- Sem mensagens externas reais nem alteração de prontuários compartilhados.
- Fechar/cadastrar um protocolo não autoriza automaticamente entrega; preservar
  a ação explícita “Emitir ao Paciente”.

## Falhas previstas
| Falha | Consequência | Barreira / teste |
|---|---|---|
| Painel apenas na tela antiga | Lista inacessível | Abrir rota atual do Cockpit |
| Cliente ou clínica diferente | Vazamento | Filtros e testes de leitura |
| Consulta falha | Falso vazio | Alerta com tentativa manual |
| Troca de cliente com consulta atrasada | Histórico errado | Chave de consulta por cliente |
| Emissão assíncrona / outra sessão | Lista desatualizada | Atualização periódica e manual |
| Navegador em outro fuso | Data incorreta | Formatar em America/Sao_Paulo |
| Provedor falha | Falso ENVIADO | Preservar status do serviço, sem fabricá-lo |

## Pronto
Emissão do protocolo sintético salvo cria ao menos um registro ENVIADO com
RAS_FAP_ENTREGA, retornado pela rota real e visível com título e data no Cockpit.
Evidência distingue provedor simulado de entrega externa real.
