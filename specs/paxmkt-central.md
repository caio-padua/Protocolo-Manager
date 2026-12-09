# Especificação: Central PAXMKT dentro do PAXMED (PAXTER Loop)

Estado de engenharia: EM ESPECIFICAÇÃO. Primeira etapa (estrutura de 11 seções) em EM TESTE.

## Objetivo
Central lateral PAXMKT no PAXMED, com todas as seções prontas no padrão da skill-layout-paxter, ligadas apenas a dados reais do servidor.

## Referências visuais
`pages/paxcare-planos/*` (painéis, placa de título, tabelas, alertas), `pages/pedidos-medicos/*` (tecido e painéis flutuantes). As "antepenúltimas telas" exatas: pendente de confirmação do Dr. Caio.

## Ondas (uma por vez, aprovação entre elas)
| Onda | Conteúdo | Dado real de origem | Estado |
|---|---|---|---|
| 1 | Estrutura de 11 seções, estados por licença | `/api/paxmkt/licenca`, `/entrada` | EM TESTE |
| 2 | Licenciamento + configuração da empresa | `/paxmkt/perfil`, `/paxmkt/acessos`, licença por módulo | PLANEJADO |
| 3 | Contratação de teste (empresas sintéticas autorizadas) | `paxmkt_licenca_modulo` | PLANEJADO |
| 4 | PAXMKT Credits: extrato, consumo, centros de resultado | livro novo com RLS; sem custódia de saldo | PLANEJADO |
| 5 | Fontes e conectores (Meta/Google delegados) | v1 `/sources` | BLOQUEADO até decisão sobre conexão |
| 6 | Tráfego, leads, CRM, marca, campanhas | v1.1 | PLANEJADO |
| 7 | CAM e agenda integrada | agenda e CAM existentes | PLANEJADO |

## Requisitos
1. Nenhum número, cliente ou valor inventado; dado ausente = travessão.
2. Todos os estados: carregando, vazio, bloqueado, indisponível, erro, sem licença, sem permissão.
3. Tema claro e escuro; desktop, tablet e celular; alvo de toque >= 44px.
4. Sem publicar anúncio, cobrar, enviar mensagem real nem usar dado clínico.
5. Isolamento por empresa (RLS) em toda tabela nova.

## Falhas previstas
| Falha | Gravidade | Barreira |
|---|---|---|
| Licença revogada com a tela aberta | Alta | Servidor responde 403; tela volta a bloquear |
| Dado de outra empresa | Crítica | RLS + teste com duas empresas |
| Fonte desconectada lida como zero | Média | Travessão, nunca zero |
| Saldo exibido sem livro auditável | Alta | Credits só após idempotência e reconciliação |

## Pronto
Testes verdes, screenshot desktop/tablet/celular nos dois temas, revisão independente sequencial, aprovação do Dr. Caio por onda.
