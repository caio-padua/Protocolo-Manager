# PAXMKT — Arquitetura Kaizen de mão dupla (registro prévio)

Data: 09/12/2026. Estado: PROJETO REGISTRADO, nada abaixo da seção 2 foi construído.
Regra-mãe: nada que o Lovable criou é removido. Só se completa campo e tela, com dados reais ligados ao contrato.

---

## 1. Princípios

| # | Princípio | Consequência |
|---|---|---|
| 1 | Preservar o Lovable | Telas, rotas e contrato v1 intocados; só acrescentar campos e endpoints v1.1 |
| 2 | Fonte única de verdade | Dados por empresa (RLS). Nenhuma segunda base |
| 3 | Mão dupla com freio humano | Ler da rede e escrever na rede, mas toda escrita de risco nasce como PROPOSTA aprovada por pessoa |
| 4 | Sem dado clínico para redes de anúncios | Só dado de marketing; filtro de saída obrigatório |
| 5 | Honestidade | Fonte desconectada = travessão, nunca zero; simulação sempre rotulada |
| 6 | Kaizen | Cada ciclo mede, propõe um ajuste pequeno, aprova, aplica, mede de novo |

---

## 2. Fluxo geral (mão dupla)

```
 REDES (Meta, Google, WhatsApp, Instagram, Search Console)
        |  ^
 LER    v  |  ESCREVER (somente proposta aprovada)
 ┌──────────────────────────────────────────────┐
 │ CONECTORES  (um por rede, token no cofre)     │
 │  ENTRADA (inbox)  <->  SAÍDA (outbox)         │
 │  idempotência + repetição com recuo + auditoria│
 └───────────────┬──────────────────────────────┘
                 v
 ┌──────────────────────────────────────────────┐
 │ NORMALIZAÇÃO  (esquema único por módulo)      │
 └───────────────┬──────────────────────────────┘
                 v
 ┌──────────────────────────────────────────────┐
 │ LAÇO KAIZEN: MEDIR -> DIAGNOSTICAR ->         │
 │ PROPOR -> APROVAR (humano) -> APLICAR -> MEDIR│
 └───────────────┬──────────────────────────────┘
                 v
 API v1/v1.1 (envelope data/origin/updatedAt) -> telas Lovable + telas PAXMED
```

---

## 3. Camadas

| Camada | Responsabilidade | Garantia |
|---|---|---|
| Conectores | Falar com cada rede em nome da empresa (conexão delegada) | Token no cofre, nunca na tela; escopo mínimo |
| Inbox | Receber eventos e coletas | Chave de idempotência (empresa, rede, id externo) |
| Outbox | Enviar alterações aprovadas | Um envio por chave; resultado incerto exige conferência, não repetição cega |
| Normalização | Converter para tabelas `paxmkt_*` | RLS por empresa em toda tabela |
| Motor Kaizen | Regras que geram propostas | Cada proposta traz evidência, impacto estimado e reversão |
| Aprovação | Fila humana | Quem aprovou, quando, o quê; sem aprovação, nada sai |
| Credits | Livro de reserva, consumo, estorno | Sem custódia de saldo; reconciliação com provedor |
| Auditoria | Trilha imutável | Toda leitura de dado pessoal e toda escrita |

---

## 4. Recursos de anúncios (Meta) — mapa de cobertura

Situação: lista de CATEGORIAS a confirmar na documentação oficial da Meta antes de construir. Nenhum campo abaixo foi verificado na API real. Nenhum acesso à Meta foi testado.

| Recurso | Leitura | Escrita proposta | Tela |
|---|---|---|---|
| Contas de anúncio | sim | não | Fontes e conectores |
| Campanhas, conjuntos, anúncios | sim | criar, pausar, ajustar orçamento (aprovado) | Campanhas, PAXTRAFFIC |
| Criativos e mídia | sim | enviar peça aprovada no PAXBRAND | PAXBRAND |
| Públicos e exclusões | sim | criar com dado de marketing consentido | PAXTRAFFIC |
| Pixel e eventos de conversão | sim | eventos sem dado clínico | PAXTRAFFIC |
| Formulários de captação (Lead Ads) | sim, entra no PAXLEAD | não | PAXLEAD |
| Instagram (perfil, publicações) | sim | agendar publicação aprovada | PAXBRAND, Presença digital |
| WhatsApp Business | conversas de marketing | modelos aprovados, com opt-in | PAXCRM |
| Relatórios e métricas | sim | não | Cockpit |

Restrição: políticas de publicidade para saúde limitam segmentação e conteúdo. Regra interna: nenhuma segmentação ou evento derivado de dado clínico.

---

## 5. Tabelas novas previstas (todas com `empresa_id` e RLS)

| Tabela | Função |
|---|---|
| `paxmkt_conexao` | Conexão delegada por empresa e rede, estado, escopos |
| `paxmkt_inbox` | Eventos recebidos, chave de idempotência |
| `paxmkt_outbox` | Alterações aprovadas a enviar, tentativas, resultado |
| `paxmkt_campanha`, `paxmkt_serie_trafego` | Campanhas e série diária |
| `paxmkt_landing`, `paxmkt_lead` | Páginas e interessados (com nota 0 a 100) |
| `paxmkt_negocio`, `paxmkt_estagio` | Quadro comercial |
| `paxmkt_criativo` | Peças e aprovação |
| `paxmkt_proposta_kaizen` | Sugestão, evidência, decisão humana, resultado medido |
| `paxmkt_credito_lancamento` | Livro de créditos |
| `paxmkt_auditoria` | Trilha |

---

## 6. Kaizen por tela do Lovable (apenas completar)

| Tela | Campo ou recurso a completar | Dado ligado |
|---|---|---|
| Visão Geral | Funil real, saídas e pendências, meta por etapa | `overview` (v1.1) |
| PAXTRAFFIC | Série diária, campanhas, CPL, sugestão de ajuste de orçamento | `series`, `campaigns` |
| PAXLEAD | Páginas, interessados, nota, origem, tempo até a primeira resposta | `landing-pages`, `leads` |
| PAXCRM | Quadro de negócios com mudança de estágio gravada | `deals` + PATCH |
| PAXBRAND | Galeria real, aprovação, download, envio à rede | `creatives` |
| Presença digital | Plano de crescimento com estado real | `growth-plan` |
| Assinatura | Faturas e consumo de créditos | `subscription` |
| Painel Master | Receita consolidada e fontes de todos os clientes | v1.1 |
| Contratação de teste | Empresas sintéticas autorizadas | licença por módulo |

---

## 7. Ondas de construção (uma por vez, com aprovação)

| Onda | Entrega | Estado |
|---|---|---|
| 1 | Estrutura de 11 seções na central do PAXMED | feito |
| 2 | Licenciamento e configuração com dados reais | planejada |
| 3 | Endpoints v1.1 de leitura (overview, series, campaigns, leads, deals, creatives) com dado sintético rotulado | planejada |
| 4 | PAXMKT Credits (livro) | planejada |
| 5 | Conectores de leitura (Meta, Google) | bloqueada: conexão delegada e aprovação da rede |
| 6 | Laço Kaizen com propostas e aprovação | planejada |
| 7 | Escrita na rede (outbox) | bloqueada até a onda 6 homologada |

---

## 8. Riscos

| Risco | Gravidade | Barreira |
|---|---|---|
| Escrita errada em conta de anúncio gasta dinheiro real | Crítica | Só proposta aprovada; limite de orçamento; modo teste |
| Dado pessoal de interessado vazar | Crítica | RLS, auditoria, sem dado clínico |
| Repetição de envio após resposta perdida | Alta | Idempotência, conferência antes de reenviar |
| Token da rede exposto | Crítica | Cofre, nunca na tela, revogação imediata |
| Política da rede rejeitar anúncio de saúde | Média | Revisão de conteúdo antes de enviar |

RESUMO EM 1 LINHA: arquitetura de mão dupla com freio humano registrada; construção segue por ondas, sem tirar nada do Lovable.
