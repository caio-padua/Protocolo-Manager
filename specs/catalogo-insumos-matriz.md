# Catálogo de insumos e cotação na matriz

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

## Regras
1. Sem tela nova: o cadastro é um painel horizontal (Minimizar/Maximizar) na tela de Substâncias; a cotação é um interruptor na tela da Matriz de fornecedores.
2. Marca (fabricante do produto) e fornecedor (quem vende) são conceitos distintos. Marcas ficam em `insumo_marcas` (até 4 por insumo); fornecedores são os de `fornecedores_cadastrados`.
3. Insumos têm tabelas próprias (`insumos`, `insumo_marcas`, `insumo_ofertas`); nunca usam ofertas de substância nem alteram preço de venda, estoque ou lote.
4. Uma oferta por (insumo, fornecedor), em centavos inteiros, com marca ofertada, embalagem, fonte e data.
5. Ambiente de teste: os 54 itens enviados pelo Dr. Caio entram como fixture sintética (`sintetico=true`). Preços são fictícios, rotulados "DADO DE TESTE"; associações marca-fornecedor não são verificadas.
6. Semente idempotente e recusada em produção; nunca sobrescreve edição humana (ON CONFLICT DO NOTHING por nome).
7. Fornecedores criados pela semente têm `fonte` iniciando em "INSUMOS-TESTE" e ficam fora da matriz de substâncias enquanto não tiverem oferta de substância.
8. Acesso: somente proprietário da plataforma, clínica vinda da sessão.

## Riscos e provas
| Risco | Proteção | Prova |
| --- | --- | --- |
| Preço fictício lido como real | Marca "DADO DE TESTE" na tela e coluna `sintetico` | Captura de tela |
| Semente duplica | Chave única por nome | Rodar duas vezes e contar |
| Colunas vazias na matriz de substâncias | Filtro por fonte INSUMOS-TESTE sem oferta | Contagem de colunas antes/depois |
