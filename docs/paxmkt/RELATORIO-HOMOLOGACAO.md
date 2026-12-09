# Relatório de homologação PAXMKT — 09/12/2026

| Ciclo | Commit | Resultado |
|---|---|---|
| 1 RLS | c80d6dd4 | RLS ligado e forçado nas 5 tabelas; papel paxmkt_app sem privilégio (SET LOCAL ROLE); 28 testes |
| 2 CORS | ver git log | 403 claro; prévia PAXMKT permitida; x-empresa-id liberado; 7 testes |
| 3 Contrato v1 | ver git log | session, organizations, organizations/:id, license reais; 4 recursos not_connected; 2 em 501; 37 testes |

Critério objetivo: 8 prioridades do pedido; concluídas integralmente: 1 (RLS) e 2 (CORS parcial: URL estável pendente); parciais: 3 (adaptador sem o contrato do Lovable). Não iniciadas: 4 a 8.
