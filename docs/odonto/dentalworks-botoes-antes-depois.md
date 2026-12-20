# PAX DentalWorks: botões do cockpit, antes e depois, por categoria

Data: 20/12/2026. Fonte da prova (atualizada na ampliação): `generated-artifacts/botoes-por-categoria-computador.json` e `botoes-por-categoria-celular.json`, geradas pelo teste de ponta a ponta `e2e/pax-protetico.spec.ts` (teste "Antes e depois dos botões por categoria").

## 1. Grade de ferramentas do cartão do cliente (da esquerda para a direita, de cima para baixo)

Ampliado em 20/12/2026 por ordem do Dr. Caio ("substituir esses e outros que um protético nunca usaria"). Passaram de 2 para 6 as posições trocadas, mais o par Pulso Diário e Diretriz.

| Posição | Medicina | Odontologia (PAX Odonto da clínica) | Laboratório (PAX DentalWorks) | Mudou? |
|---|---|---|---|---|
| 1 | RESUMO | RESUMO | RESUMO | Não |
| 2 | MENSAGENS | MENSAGENS | MENSAGENS | Não |
| 3 | IMAGENS | IMAGENS | IMAGENS | Não |
| 4 | BIOIMPEDÂNCIA | BIOIMPEDÂNCIA | PRODUÇÃO 3D | Só no laboratório |
| 5 | ANTROPOMETRIA | ANTROPOMETRIA | ORDENS DE SERVIÇO | Só no laboratório |
| 6 | DINAMOMETRIA | DINAMOMETRIA | FORNO | Só no laboratório |
| 7 | CALORIMETRIA | CALORIMETRIA | FRESADORA | Só no laboratório |
| 8 | ULTRASSOM | ULTRASSOM | ESTOQUE E COMPRAS | Só no laboratório |
| 9 | OUTRAS AVALIAÇÕES | OUTRAS AVALIAÇÕES | CLÍNICAS | Só no laboratório |
| Faixa larga | PULSO DIÁRIO e DIRETRIZ (dois botões) | PULSO DIÁRIO e DIRETRIZ (dois botões) | VISÃO GERAL (um botão largo) | Só no laboratório |

Observação: nas categorias Odontologia e Protético, o andar extra (régua odontológica, tabela 2) fica encaixado entre as posições 3 e 4. Nada disso se move.

Por que o Pulso Diário cede o lugar com a Diretriz: a Diretriz é a janela da média do próprio Pulso Diário (7 dias, padrão de pressão medida em casa). Sem o Pulso, não há o que configurar. Ao desativar o atalho, os dois voltam.

Por que Resumo, Mensagens e Imagens ficam: servem a qualquer categoria, inclusive o laboratório (acompanhamento do caso, conversa com a clínica e foto).

## 2. Régua odontológica (segundo andar)

| Posição | Medicina | Odontologia | Protético (laboratório) |
|---|---|---|---|
| 1 | não existe | AVALIAÇÃO ODONTOLÓGICA | PAX DENTALWORKS |
| 2 | não existe | ODONTOGRAMA 3D | ODONTOGRAMA 3D (cadeado se o módulo não estiver liberado) |
| 3 | não existe | PLANO DE TRATAMENTO | CHEGADA DO CASO (nome editável no banco) |

Odontologia (lado Cara, PAX Odonto): idêntica ao que já existia. O teste de regressão confere os três nomes.

## 3. Regras dos atalhos

| Item | Regra |
|---|---|
| Quantos | Sete posições (seis avaliações e o Pulso Diário), uma por botão substituível |
| O que substituem | Escolha configurável em Módulos, seção "Atalhos no cockpit". Proposta atual na tabela 3.1 |
| Destinos possíveis | Produção 3D (Caso e 3D), Fresadora, Forno, Estoque e compras, Ordens de serviço, Clínicas, Financeiro, Visão geral, Módulos |
| Nome do botão | Até 24 caracteres, vem do banco |
| Onde valem | Somente na categoria Protético, para a empresa que os configurou |
| Reverter | Desmarcar "Ativo" devolve o botão original. Nada é apagado |
| Bloqueio | O botão mostra cadeado e o motivo (Não contratado ou Sem permissão); o clique abre a tela com o cartão de bloqueio |
| Nunca substituíveis | Resumo, Mensagens e Imagens (o servidor recusa com erro 400) |
| Decisão pendente | A proposta é do agente; a escolha definitiva de cada posição é do Dr. Caio |

### 3.1 Proposta atual (ativa só no laboratório de homologação)

| Botão substituído | Atalho | Abre | Módulo exigido |
|---|---|---|---|
| Bioimpedância | Produção 3D | Caso e 3D | base |
| Antropometria | Ordens de serviço | Ordens de serviço | base |
| Dinamometria | Forno | Forno | maquinas |
| Calorimetria | Fresadora | Fresadora | maquinas |
| Ultrassom | Estoque e compras | Estoque e compras | estoque |
| Outras avaliações | Clínicas | Clínicas | base |
| Pulso Diário (com Diretriz) | Visão geral | Visão geral | base |

Financeiro e Módulos ficam no menu lateral do painel; qualquer posição pode apontar para eles pela tela de Módulos.

## 4. Painel do laboratório (PAX DentalWorks): nove áreas e módulo exigido

| Área | Módulo exigido | Sem assinatura | Sem permissão do perfil |
|---|---|---|---|
| Visão geral | base | Cartão de bloqueio | Cartão de bloqueio |
| Ordens de serviço | base | Cartão de bloqueio | Cartão de bloqueio |
| Caso e 3D | base | Cartão de bloqueio | Cartão de bloqueio |
| Fresadora | maquinas | Cartão de bloqueio | Cartão de bloqueio |
| Forno | maquinas | Cartão de bloqueio | Cartão de bloqueio |
| Estoque e compras | estoque | Cartão de bloqueio | Cartão de bloqueio |
| Clínicas | base | Cartão de bloqueio | Cartão de bloqueio |
| Financeiro | financeiro | Cartão de bloqueio | Cartão de bloqueio |
| Módulos | base | Cartão de bloqueio | Cartão de bloqueio |

O bloqueio é decidido no servidor: rota de módulo bloqueado responde 403, e o panorama chega sem os valores em dinheiro (campo vazio) quando o Financeiro está bloqueado. A tela não decide nada, só desenha o cadeado.

## 5. Arquivos alterados nesta etapa

| Camada | Arquivos |
|---|---|
| Banco (somente DEV) | `scripts/migrations/20261220d_dentalworks_licenca_espessura_atalhos.sql`, `20261220e_dentalworks_atalhos_ampliados.sql` (amplia de 2 para 7 posições) |
| Servidor | `artifacts/api-server/src/lib/protetico/calculos.ts`, `licenca.ts` (novo), `servico.ts`, `src/routes/protetico.ts`, `src/routes/odonto.ts` |
| Testes do servidor | `artifacts/api-server/src/tests/protetico.test.ts` |
| Front do laboratório | `proteticoApi.ts`, `proteticoUi.tsx`, `PaxProteticoModal.tsx`, `RecepcaoModal.tsx`, `atalhosContexto.tsx` (novo), seções `VisaoGeral`, `OrdensServico`, `CasoEDentalWorks3D`, `Clinicas`, `EstoqueCompras`, `Financeiro`, `Modulos`, `EditorAtalhos` (novo), `ParametrosEspessura` (novo), `HistoricoCaso` (novo) |
| Front do cockpit | `CockpitShell.tsx`, `ClientIdentity.tsx`, `odonto/OdontoReguaSegundoAndar.tsx`, `odonto/odontoMapa.ts` |
| Teste de tela | `e2e/pax-protetico.spec.ts` |
| Especificação | `specs/pax-protetico.md` (etapa 3) |
