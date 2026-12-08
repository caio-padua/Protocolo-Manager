# Catálogo de insumos e cotação na matriz

## Ajuste solicitado — apresentação livre e fornecedores separados

- Retirar a lista suspensa da área de apresentação; campos físicos livres, sem catálogo de formas imposto pelo sistema.
- Fontes continuam consultáveis, sem preenchimento automático ou inferência de dose.
- Classificar fornecimento de insumos e de substâncias no cadastro existente, sem duplicar empresas.
- Filtrar as opções e a consulta comercial pelo catálogo; o servidor recusa fornecedor que não fornece insumos ao salvar um insumo.
- Classificação explícita prevalece; registros anteriores só recebem vínculo derivado de ofertas documentadas e da identificação da semente de insumos, nunca do nome comercial.
- Preservar histórico e empresa da sessão; testar exclusivos, ambos, não classificados e acesso cruzado em banco isolado.

## Objetivo
Cadastrar materiais que não são substâncias (agulhas, seringas, assepsia, EPIs, descarte etc.),
com categoria e subcategoria, marcas e fornecedores em campos distintos, e cotá-los na mesma
matriz de fornecedores, por um interruptor "Substâncias | Insumos".

## Reforma da edição — 06/12/2026
- Reutilizar o formulário e as rotas existentes, sem novo módulo, tabela ou importação automática do anexo.
- Todos os campos comerciais do item permanecem editáveis, inclusive preço da embalagem e preço unitário por fornecedor.
- Alterar embalagem ou quantidade recalcula o unitário; alterar unitário recalcula embalagem, com arredondamento em centavos conforme o contrato existente.
- Abrir a edição também na matriz, usando o mesmo formulário; trocar o item deve reinicializar os campos.
- Invalidar catálogo e matriz após gravação; impedir envio de oferta parcialmente preenchida e preservar mensagens de conflito de versão.
- Identidade, empresa, identificadores, versão e procedência não são campos comerciais editáveis.
- Falhas previstas: troca de item mantendo dados antigos (reinicialização por chave); oferta incompleta apagada silenciosamente (recusa explícita); preço da embalagem sobrescrito ao salvar (enviar valor próprio); duplo envio durante gravação (campos bloqueados).
- Aceite: testes sintéticos de edição, recálculo nos dois sentidos, reabertura, cancelamento, erro e atualização das duas consultas; conferência de tipos e captura de tela quando acessível.
- Não alterar estoques, protocolos, cálculo de orçamento, prescrições nem integrações externas.

### Evidência da reforma
- `pnpm exec playwright test e2e/insumos-edicao.spec.ts --workers=1 --max-failures=1`: cinco testes aprovados; componentes reais montados em navegador com transporte sintético explicitamente rotulado, sem banco nem autenticação reais.
- Casos: todos os campos comerciais, quatro fabricantes, troca de fornecedor, embalagem/quantidade/unitário, reabertura, troca de item, cancelamento, oferta incompleta, matriz no celular e conflito de versão.
- Conferência de tipos do painel administrativo aprovada; compilação Vite aprovada com avisos de mapas de código-fonte em componentes existentes.
- Capturas dos componentes reais conferidas no monitor e no celular; a captura da rota real `/substances` não tinha sessão reconhecida e não comprovou a edição autenticada.
- Limite: persistência em banco e isolamento entre empresas não foram reexecutados nesta reforma exclusivamente de interface; rotas e permissões não foram modificadas.
- Sem importação do catálogo anexado, publicação ou operação externa.

### Correção solicitada após conferência de tela — 06/12/2026
- A ação de edição ficava fora da largura visível da tabela; mover para a primeira coluna fixa, com texto “Editar”, e levar o formulário aberto à área visível.
- Renomear cadastro, menu e resumo para “Substâncias, Insumos e Fornecedores”, preservando os endereços existentes.
- Conter busca, cadastro, avisos e cartões de substâncias em painel horizontal independente com “Minimizar” e “Maximizar”; preservar busca e rascunhos ao recolher.
- Não alterar contratos, dados clínicos, autorização, cálculos nem integrações.
- Verificar edição sem deslocamento horizontal na largura do painel exibido pelo titular e no celular; verificar o recolhimento das substâncias.
- Evidência: sete testes de navegador aprovados com dados e transporte sintéticos; inclui visibilidade de Editar em 548 pixels após rolagem horizontal, abertura do formulário, título, três painéis e busca preservada após recolher.
- Conferência de tipos aprovada; imagens sintéticas de monitor e celular conferidas. Captura da rota real confirmou título e painel de substâncias; a sessão anônima não permite validar gravação real de insumos.

## Padrão visual único de cadastro — pedido do titular em 06/12/2026
- Substâncias e insumos passam a compartilhar os mesmos componentes de cartão de registro, cabeçalho de edição, seção e rodapé de ações.
- Insumos deixam a tabela horizontal como lista principal: os dados existentes permanecem visíveis em cartões, com nome, categoria, resumo em cinco posições e ações à direita, como nas substâncias.
- Seções da edição têm um único acabamento navy/ouro, sem anéis de cores diferentes, ampliação ao foco ou mistura de painéis arredondados.
- Mesmas alturas de campos, espaçamentos e grade adaptável; no celular o nome e os dados podem quebrar sem ocultar os botões.
- Não adicionar campos clínicos fictícios a insumos; não remover campos, ações ou consultas das substâncias.
- Manter criação, edição, cancelamento, erros, rascunhos, recálculo, versão e invalidação das consultas.
- Riscos: perda de campo ao reorganizar (verificar todos os controles); regressão no envio (testes do corpo enviado); extrapolação horizontal (capturas e testes em 390 e 804 pixels); informações históricas confundidas com editáveis (preservar avisos).
- Limites: nenhuma mudança em banco, autenticação, contratos, custos, estoque ou emissão clínica.

### Evidências da padronização
- Dez testes de navegador aprovados em 42,8 segundos, com transporte interceptado exclusivamente pelo teste e dados sintéticos rotulados.
- Incluem edição completa dos insumos, dois sentidos do cálculo comercial, cancelamento, troca de registro, concorrência, oferta incompleta, Matriz no celular e painéis recolhíveis.
- Novo teste de paridade compara acabamento de todas as dez seções das substâncias com as seções dos insumos, altura dos campos e componente de cartão compartilhado.
- Gravação sintética da substância preservou dose, via, duração, preço e estoque no corpo enviado; composição manteve o contrato separado existente.
- Ambos os editores conferidos em 548 e 390 pixels, sem extrapolação horizontal; novos cadastros e cancelamento também verificados.
- Verificação de tipos do frontend e geração da versão compilada aprovadas; compilação em 34,14 segundos, com avisos de mapas de fonte preexistentes.
- Rota real `/substances` capturada; sessão anônima recebeu recusa de autenticação nas consultas protegidas, sem contorno da proteção.
- Limite explícito: gravação autenticada no banco real não executada; estes testes de gravação provam a interação e o conteúdo das requisições, não persistência real.

## Correção após rejeição visual do titular — 06/12/2026
- A entrega anterior não recebeu aceite: componentes compartilhados não comprovaram aderência ao desenho dos últimos cadastros.
- Fonte de desenvolvimento conferida por leitura: vitamina K1 tem dose padrão “10 MG / 1 ML”, mas concentração, volume e apresentação separados estão nulos; não inferir estes dados silenciosamente nem alterar dose clínica.
- Reutilizar PlacaTitulo e TrilhoAbas existentes; mesma ordem Identificação → Apresentação → Informações → Fornecedores nos dois editores.
- Uma área por vez; seções e rascunhos continuam montados, com rodapé de salvar estável.
- Substâncias: fonte de apresentação consultada por rota autenticada com seleção explícita quando houver várias; preenchimento do cadastro somente por ação humana e salvamento posterior, sem tocar dose padrão, posologia ou protocolos.
- Ofertas: uma tabela por apresentação, sem cartão dentro de cartão e sem repetir os mesmos fornecedores em dois blocos de edição.
- Preservar autenticação, cancelamento de consulta, troca de sessão, erros explícitos e rótulo de fonte histórica.
- Testar a alternância de abas, retenção de rascunho, seleção de fonte, ausência de alterações automáticas e dados da vitamina K1 reproduzidos sinteticamente.

## Regras
1. Sem tela nova: o cadastro é um painel horizontal (Minimizar/Maximizar) na tela de Substâncias; a cotação é um interruptor na tela da Matriz de fornecedores.
2. Marca (fabricante do produto) e fornecedor (quem vende) são conceitos distintos. Marcas ficam em `insumo_marcas` (até 4 por insumo); fornecedores são os de `fornecedores_cadastrados`.
3. Insumos têm tabelas próprias (`insumos`, `insumo_marcas`, `insumo_ofertas`); nunca usam ofertas de substância nem alteram preço de venda, estoque ou lote.
4. Uma oferta por (insumo, fornecedor), em centavos inteiros, com marca ofertada, embalagem, fonte e data.
5. Os 54 itens e seus preços de referência fornecidos pelo Dr. Caio são carregados em ofertas persistidas e editáveis. A interface não exibe avisos de dado fictício, teste, recebimento ou edição; a procedência interna não pode afirmar cotação confirmada.
6. A carga usa os dois fornecedores indicados em cada linha e alterna qual recebe o valor 20% acima e qual recebe o valor 10% abaixo do preço de referência. Nenhum terceiro fornecedor é associado por conveniência.
7. A carga é idempotente, preserva alterações humanas e arquiva as ofertas substituídas sem apagá-las. A rotina não roda em produção.
8. Fornecedores criados pela carga têm origem interna identificável como catálogo de insumos e ficam fora da matriz de substâncias enquanto não tiverem oferta de substância.
9. Acesso: somente proprietário da plataforma, clínica vinda da sessão.

## Riscos e provas
| Risco | Proteção | Prova |
| --- | --- | --- |
| Dado de referência confundido com cotação confirmada | Procedência interna fiel; não apresentar confirmação comercial inexistente | Conferência da fonte e da tela |
| Semente duplica | Chave única por nome | Rodar duas vezes e contar |
| Catálogo de insumos aparecer como catálogo de substâncias | Classificação explícita de fornecedor de insumos; matriz de substâncias depende de ofertas próprias | Contagem das colunas de cada matriz |

## Correção de preços de referência — 08/12/2026

- A planilha do titular contém 54 preços por embalagem, quantidade por embalagem e dois fornecedores separados por item. Esse conjunto é a fonte dos valores de referência.
- Cada oferta fica gravada em `insumo_ofertas`, no fornecedor indicado, com preço por embalagem e preço unitário calculado em centavos.
- Para a primeira linha, o primeiro fornecedor recebe 120% da referência e o segundo 90%; a ordem se inverte na linha seguinte e continua alternando.
- Os campos de preço e fornecedor continuam editáveis pela tela existente. A interface mostra os valores e fornecedores, sem rótulos de “fictício”, “teste”, “recebido”, “não comprovado” ou “editável”.
- A procedência interna identifica que os valores foram distribuídos a partir do catálogo do titular; não pode declarar que houve cotação ou confirmação do fornecedor.
- As seis ofertas extras associadas a materiais do kit não têm preço de referência no catálogo enviado. Preservar esses itens e seus registros anteriores, mas não deixar os valores estimados alimentarem a matriz nem o custo do kit.
- Ofertas substituídas são preservadas no histórico e desativadas, nunca apagadas. A carga não escolhe terceiros fornecedores e não altera ofertas humanas cuja procedência seja de cadastro manual.
- A regra da versão anterior que tratava os preços como fictícios e pedia rótulo de teste foi substituída por esta decisão do titular em 08/12/2026.

### Riscos e provas da correção de preços

| Risco | Proteção | Prova |
| --- | --- | --- |
| Um preço de referência virar cotação confirmada | `sintetico` e procedência interna fiéis, sem afirmação comercial na interface | Consultar campos gravados e captura da tela |
| Fornecedor extra ou preço arbitrário | Usar exclusivamente os dois fornecedores do catálogo e alternar 120% / 90% | Conferir as 54 linhas e a contagem de ofertas |
| Perder registros anteriores | Arquivar e desativar ofertas substituídas, sem `DELETE` | Comparar tabela de histórico e ofertas atuais |
| Estimativa antiga influenciar o kit | Excluir ofertas desativadas das leituras da matriz e dos cálculos | Consultar a matriz e o kit |
| Carga seguinte apagar edição humana | Atualizar apenas registros da carga anterior; preservar origem manual | Editar, recarregar e comparar o valor |

### Evidência da execução no laboratório — 08/12/2026

- O banco da clínica de laboratório ficou com 54 itens de referência e 108 ofertas ativas, exatamente duas por item.
- As sete empresas fornecedoras do catálogo são as únicas associadas às novas ofertas; a primeira agulha de referência de R$ 18,90 ficou a R$ 22,68 na Dental Cremer e R$ 17,01 na Cirúrgica Estilo; a linha seguinte inverte a ordem dos valores.
- As 180 ofertas anteriores foram copiadas para histórico e desativadas; os seis materiais extras do kit continuam cadastrados, sem preço ativo sem referência fornecida.
- A conferência automática comparou as 54 linhas, fornecedores, quantidades por embalagem e preços: zero divergências.
- Nove testes isolados de servidor e 16 testes de navegador passaram; a compilação do servidor e a conferência de tipos do painel administrativo passaram.
- A conferência completa de tipos do servidor continua apontando dois erros preexistentes em `area-paciente-medicacoes.ts`, fora deste catálogo.
- A captura real da rota `/substances` abriu o painel, mas a sessão anônima não autorizou as consultas; a exibição e a edição foram verificadas nos testes de navegador, e os valores reais do laboratório foram conferidos diretamente no banco.
- O sistema permaneceu no laboratório; nenhuma publicação ou cotação externa foi feita.

## Evidência da correção visual — 06/12/2026

- Interface: quatro abas iguais na ordem prevista, BarraGrupo nas duas listas, filtros compartilhados, PlacaTitulo nas seções; rodapé com posição estável ao trocar abas.
- Edição permanece aberta e preserva o rascunho ao clicar novamente em Editar.
- Consulta de apresentações e ofertas preserva a autenticação existente; erro de acesso não é apresentado como catálogo vazio.
- Adoção da fonte é explícita, não grava sozinha, não muda dose padrão, posologia ou protocolos e não deduz quantidade por embalagem.
- O campo legado em miligramas recebe apenas dose simples em miligramas compatível; não converte unidades nem transforma combinação de ativos em um valor numérico.
- Comando `pnpm exec playwright test e2e/insumos-edicao.spec.ts --workers=1 --max-failures=1`: treze testes aprovados com respostas interceptadas e dados exclusivamente sintéticos.
- Comando `pnpm --filter @workspace/padcom exec vitest run src/lib/protocol-substance-selection.test.ts src/pages/procedimentos/sugestao-produto.test.ts`: dezenove testes aprovados.
- Verificação de tipos da interface e compilação da interface aprovadas; nenhuma verificação do servidor inteiro foi inferida desses resultados.
- Capturas conferidas de ambas as listas, edição em painel estreito e celular, seleção de fonte e tabela de ofertas; arquivos locais em `test-results/`.
- Captura da rota real `/substances` abriu a estrutura nova; a consulta de fornecedores retornou ausência de sessão na captura anônima.
- Limites: não foi executada gravação real de catálogo, migração de campos vazios ou homologação autenticada na sessão do titular; revisão independente não executada nesta rodada; não houve publicação.
