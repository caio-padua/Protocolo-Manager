# PAX DentalWorks: botões do cockpit, antes e depois, por categoria

Data: 20/12/2026. Fonte da prova: `generated-artifacts/botoes-por-categoria-computador.json` e `botoes-por-categoria-celular.json`, geradas pelo teste de ponta a ponta `e2e/pax-protetico.spec.ts` (teste "Antes e depois dos botões por categoria").

## 1. Grade de ferramentas do cartão do cliente (da esquerda para a direita, de cima para baixo)

| Posição | Medicina | Odontologia | Protético (laboratório) | Mudou? |
|---|---|---|---|---|
| 1 | RESUMO | RESUMO | RESUMO | Não |
| 2 | MENSAGENS | MENSAGENS | MENSAGENS | Não |
| 3 | IMAGENS | IMAGENS | IMAGENS | Não |
| 4 | BIOIMPEDÂNCIA | BIOIMPEDÂNCIA | PRODUÇÃO 3D | Só no Protético |
| 5 | ANTROPOMETRIA | ANTROPOMETRIA | ANTROPOMETRIA | Não |
| 6 | DINAMOMETRIA | DINAMOMETRIA | DINAMOMETRIA | Não |
| 7 | CALORIMETRIA | CALORIMETRIA | FRESADORA | Só no Protético |
| 8 | ULTRASSOM | ULTRASSOM | ULTRASSOM | Não |
| 9 | OUTRAS AVALIAÇÕES | OUTRAS AVALIAÇÕES | OUTRAS AVALIAÇÕES | Não |

Observação: nas categorias Odontologia e Protético, o andar extra (régua odontológica, tabela 2) fica encaixado entre as posições 3 e 4. Nada disso se move.

## 2. Régua odontológica (segundo andar)

| Posição | Medicina | Odontologia | Protético (laboratório) |
|---|---|---|---|
| 1 | não existe | AVALIAÇÃO ODONTOLÓGICA | PAX DENTALWORKS |
| 2 | não existe | ODONTOGRAMA 3D | ODONTOGRAMA 3D (cadeado se o módulo não estiver liberado) |
| 3 | não existe | PLANO DE TRATAMENTO | CHEGADA DO CASO (nome editável no banco) |

Odontologia (lado Cara, PAX Odonto): idêntica ao que já existia. O teste de regressão confere os três nomes.

## 3. Regras dos dois atalhos

| Item | Regra |
|---|---|
| Quantos | Até dois, nas posições 4 e 7 por padrão |
| O que substituem | Escolha configurável em Módulos, na seção "Atalhos no cockpit". Padrão proposto: Bioimpedância e Calorimetria (os dois botões clínicos sem uso no laboratório) |
| Destinos possíveis | Produção 3D (Caso e 3D), Fresadora, Forno, Estoque e compras |
| Nome do botão | Até 24 caracteres, vem do banco |
| Onde valem | Somente na categoria Protético, para a empresa que os configurou |
| Reverter | Desmarcar "Ativo" devolve o botão original. Nada é apagado |
| Bloqueio | O botão mostra cadeado e o motivo (Não contratado ou Sem permissão); o clique abre a tela com o cartão de bloqueio |
| Decisão pendente | Os dois substitutos são proposta. A escolha definitiva é do Dr. Caio |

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
| Banco (somente DEV) | `scripts/migrations/20261220d_dentalworks_licenca_espessura_atalhos.sql` |
| Servidor | `artifacts/api-server/src/lib/protetico/calculos.ts`, `licenca.ts` (novo), `servico.ts`, `src/routes/protetico.ts`, `src/routes/odonto.ts` |
| Testes do servidor | `artifacts/api-server/src/tests/protetico.test.ts` |
| Front do laboratório | `proteticoApi.ts`, `proteticoUi.tsx`, `PaxProteticoModal.tsx`, `RecepcaoModal.tsx`, `atalhosContexto.tsx` (novo), seções `VisaoGeral`, `OrdensServico`, `CasoEDentalWorks3D`, `Clinicas`, `EstoqueCompras`, `Financeiro`, `Modulos`, `EditorAtalhos` (novo), `ParametrosEspessura` (novo), `HistoricoCaso` (novo) |
| Front do cockpit | `CockpitShell.tsx`, `ClientIdentity.tsx`, `odonto/OdontoReguaSegundoAndar.tsx`, `odonto/odontoMapa.ts` |
| Teste de tela | `e2e/pax-protetico.spec.ts` |
| Especificação | `specs/pax-protetico.md` (etapa 3) |
