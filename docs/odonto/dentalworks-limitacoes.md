# PAX DentalWorks: limitações conhecidas (documentadas fora da tela)

Data: 20/12/2026. A interface não exibe rótulos de simulação. Este documento é onde a natureza sintética dos dados e os limites de cada função ficam registrados.

## 1. Dados de homologação privada

| Item | Situação |
|---|---|
| Origem dos casos, clientes, clínicas, estoque, forno e equipamentos | Sintéticos, criados por migração em DEV para a empresa de laboratório de teste |
| Marcação | Coluna `simulado` verdadeira nos casos; a tela não a exibe |
| Produção | Nada foi aplicado em produção. A migração é só DEV e a produção só recebe com ordem escrita |
| Uso clínico real | Proibido. Nenhum dado de paciente real |

## 2. O que NÃO existe (e a tela não afirma que existe)

| Função | Situação real |
|---|---|
| Visualizador de arquivo STL | Não existe. A tela declara "indisponível nesta etapa" |
| Linha de término e margem da peça | Não existe |
| Medição de espessura | Não existe. O valor do caso é espessura INFORMADA no cadastro |
| CAM (geração de caminho de máquina) | Não existe |
| Comunicação com fresadora, impressora ou forno | Não existe. O status da máquina é registrado manualmente |
| Odontograma 3D no caso | O botão abre o motor 3D e o atlas de referência já existentes. Não carrega o arquivo do caso |
| Baixa automática de estoque por caso | Não existe |
| Custo por ordem, cobrança e nota fiscal | Não existem |
| Contratação e cobrança reais de módulo | Não existem. A assinatura é lida de `protetico_modulos`; quem ativa é a operação |

## 3. Espessura mínima

| Item | Situação |
|---|---|
| Regra | Mínimo por material e indicação, tabela `protetico_espessura_minima`, editável e desativável |
| Valores iniciais | Sintéticos (5 linhas). PRECISAM ser validados pelo responsável técnico do laboratório antes de qualquer uso real |
| Sem linha cadastrada | Sem limite e sem alerta. O sistema não inventa mínimo |
| Casamento | Por nome do material e da indicação, sem acento e sem diferenciar maiúsculas. Grafia diferente do cadastro do caso não casa e cai em "sem limite" |

## 4. Licença e permissão

| Item | Situação |
|---|---|
| Assinatura | Módulo ativo na empresa (`protetico_modulos.estado`) |
| Permissão | Lista de perfis por módulo (`protetico_modulos.perfis`). Hoje só o Financeiro restringe (perfil administrador). Matriz completa de papéis do laboratório não existe e não foi inventada |
| Dono da plataforma | Passa na checagem de perfil, nunca na de assinatura |
| Prévia do CEO em outra empresa | Segue a licença da empresa-alvo e é somente leitura |

## 5. Clínica e laboratório

| Item | Situação |
|---|---|
| Independência | Empresas separadas, cada uma com os próprios dados |
| Compartilhamento | Não é automático. O caso entra no laboratório pela recepção manual ("Chegada do Caso") |
| Compartilhamento autorizado entre empresas | Não construído. Depende de decisão e de especificação própria |

## 6. Testes não executados nesta etapa

| Teste | Motivo |
|---|---|
| Qualquer coisa em produção | Proibido sem ordem escrita |
| Teste com paciente, máquina ou arquivo STL reais | Não existem nesta etapa |
| Revisão independente (revisor separado) | Só se o Dr. Caio pedir |
