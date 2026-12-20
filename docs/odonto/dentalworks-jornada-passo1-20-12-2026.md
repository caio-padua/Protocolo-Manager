# PAX DentalWorks — Jornada completa, Passo 1 (laboratório populado)

Data: 20/12/2026. Ambiente: somente desenvolvimento (homologação privada do Manager). Nada foi publicado, nada foi enviado ao GitHub, nada foi alterado em produção.
Especificação: `specs/pax-protetico.md`, seção "ETAPA 4" (requisitos 29 a 39, falhas F1 a F13).

Este relatório é separado da tela de propósito: a interface do produto não carrega avisos de simulação. Aqui ficam os dados sintéticos, as limitações e o que não foi provado.

---

## 1. O que o Passo 1 entregou

| Item | Situação | Onde se vê |
|---|---|---|
| Laboratório populado (Instituto Anderson, id 143) | 13 ordens (7 antigas intactas + 6 novas), 5 clínicas parceiras fictícias, 8 itens de estoque | Visão geral, Ordens de serviço, Clínicas, Financeiro, Estoque |
| Caso do paciente fictício "Anderson M." | 4 lentes de contato dental x R$ 650,00 = R$ 2.600,00, dentes 12, 11, 21 e 22, etapa "Ajuste e aprovação", 3 eventos de histórico | Ordens em destaque, Ordens (busca "anderson"), Caso e 3D |
| Produto x empresa x paciente | Produto = PAX DentalWorks (menu lateral). Empresa = Instituto Anderson (área de trabalho) e clínica de origem em cada ordem. Paciente = "Paciente (referência autorizada)" | Caso e 3D, Chegada do Caso |
| Quantidade por ordem | Coluna nova `quantidade` (1 a 99, padrão 1); valor total continua em `valor_centavos` | Ordens, Visão geral, Caso e 3D |
| Histórico retroativo | Linhas acrescentadas (nenhuma editada); leitura por data e identificador; a linha de partida herda a etapa anterior na leitura | Caso e 3D, Histórico do caso |
| Busca por paciente, clínica ou número | Campo "Buscar" na seção Ordens | Ordens de serviço |
| Celular | Tabelas de ordens viram cartões abaixo de 768 px (mesmo HTML, mesmos identificadores de teste) | Visão geral e Ordens no celular |
| Prévia do CEO | Continua somente leitura: gravação direta recebe 403 e nada muda no banco | Teste "servidor real" |

---

## 2. Dados sintéticos (todos fictícios)

| OS | Clínica de origem (texto) | Paciente (referência) | Trabalho | Quantidade | Valor total | Etapa | Prazo |
|---|---|---|---|---|---|---|---|
| 8 | Clínica Odontológica Aurora | Anderson M. | Lente de contato dental, dissilicato BL1, dentes 12, 11, 21, 22 | 4 | R$ 2.600,00 | Ajuste e aprovação | 28/12/2026 |
| 9 | Odonto Vila Verde | Camila T. | Coroa de zircônia A2 | 1 | R$ 550,00 | Recebido | 31/12/2026 |
| 10 | Odonto Vila Verde | Henrique B. | Coroa de zircônia A3, dentes 16, 17 | 2 | R$ 960,00 | Bancada e maquiagem | 23/12/2026 |
| 11 | Clínica Bosque Dental | Larissa P. | Dentadura, arcada inferior | 1 | R$ 1.350,00 | STL conferido | 05/01/2027 |
| 12 | Clínica Bosque Dental | Murilo F. | Lente de contato dental BL2, dentes 13, 14, 23 | 3 | R$ 1.800,00 | Na fresadora | 18/12/2026 (atrasada) |
| 13 | Odontologia Mares | Sofia G. | Coroa de dissilicato A1 | 1 | R$ 460,00 | Pronto para envio | 19/12/2026 |

Nenhuma clínica foi criada como empresa; os nomes são apenas texto em `clinica_origem_nome`. Nenhum paciente real, conta, exame, imagem, pagamento, integração, mensagem ou fabricação real foi usado.
Estoque acrescentado: pastilha de dissilicato A1 (3 de mínimo 6, abaixo do mínimo) e A2 (9 de mínimo 6).

---

## 3. Limitações conhecidas (declaradas, não escondidas)

| # | Limitação | Efeito |
|---|---|---|
| 3.1 | Preço editável e ações reais exigem sessão de usuário do laboratório. Hoje o laboratório 143 não tem profissional vinculado em desenvolvimento | A prévia do CEO lê tudo e não grava. Avançar etapa, receber caso e editar preço de verdade ficam para o Passo 2 |
| 3.2 | Datas fixas envelhecem | "Entregas de hoje", "atrasada" e "alertas" mudam com o calendário; os testes leem a API viva e não usam números fixos de calendário |
| 3.3 | A linha "Registro de partida do histórico" (20/12/2026 04:20, horário de Brasília) continua visível | O histórico é só de acréscimo; a linha não foi editada |
| 3.4 | Forno com contagem manual e equipamentos | Não foram alterados neste passo |
| 3.5 | Verificação automática de acessibilidade (axe) não instalada | Foram feitas checagens básicas (nome de botões e campos, papel de diálogo); a varredura completa NÃO EXECUTADA |
| 3.6 | Formato de data do histórico: "18/12/2026, 14:10" (com vírgula) | Formato já existente; não alterado |
| 3.7 | Os testes de tela usam um token do dono da plataforma assinado localmente, escolhendo a empresa pelo seletor "Visões da Plataforma" | Não é um login normal de usuário do laboratório |
| 3.8 | A conexão pelo endereço público de desenvolvimento às vezes cai na primeira chamada ("socket hang up") | A leitura é repetida até 3 vezes só nesse caso; resposta com erro HTTP nunca é repetida |
| 3.9 | MATRIX (arcada): `matrix.test.ts` continua com as 2 falhas de antes (14 de 16 peças; faltam 18, 28, 38 e 48) | Não faz parte do Passo 1 |

---

## 4. Como voltar à versão anterior

| Passo | Comando ou arquivo | Executar |
|---|---|---|
| 4.1 Código | Marca local do Git `dentalworks-antes-jornada-20261220` (`git diff dentalworks-antes-jornada-20261220` mostra o que mudou) | Só com ordem escrita |
| 4.2 Dados | `scripts/migrations/rollback/20261220f_dentalworks_jornada_anderson.down.sql` (remove os casos 8 a 13, o histórico acrescentado, o estoque novo e a coluna `quantidade`) | Só com ordem escrita; NÃO foi executado |
| 4.3 Cópia dos dados anteriores | `generated-artifacts/dentalworks-retorno-20261220/protetico-dados-antes.sql` e `protetico-esquema-antes.sql` (só em disco; a pasta não vai para o Git) | Só com ordem escrita |

---

## 5. Evidências

As evidências de cada teste (PASS, FAIL, NÃO EXECUTADO) estão na mensagem de entrega e nos arquivos abaixo.

| Arquivo | Conteúdo |
|---|---|
| `e2e/dentalworks-jornada-anderson.spec.ts` | Servidor real (contas, isolamento, prévia somente leitura) e tela (computador 1366 px e celular 402 px) |
| `generated-artifacts/regressao-dentalworks/jornada-anderson/` | Capturas: visão geral, capa com Anderson, ordens, caso, financeiro; `resultado.json` |
| `artifacts/api-server/src/tests/protetico.test.ts` | Regras puras e API (quantidade, unitário, somas, histórico retroativo) |
| `artifacts/api-server/src/tests/protetico-composicao-real.test.ts` | Perfil sem Financeiro não recebe valor; laboratório B não enxerga o Anderson |

RESUMO EM 1 LINHA: o laboratório do Instituto Anderson agora aparece populado e navegável com o caso Anderson (4 x R$ 650,00 = R$ 2.600,00), só em desenvolvimento, com retorno garantido e com as limitações declaradas aqui, fora da tela.
