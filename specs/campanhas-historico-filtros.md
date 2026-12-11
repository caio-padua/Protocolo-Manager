# Filtros do histórico de campanhas de avatar

## Objetivo
Permitir que o CEO encontre campanhas no histórico por canal ou situação, com a lista e a contagem coerentes com o filtro ativo.

## Requisitos
1. O histórico oferece os filtros rápidos Todos, Voz, Vídeo, Com erros e Em andamento.
2. O filtro selecionado permanece visualmente destacado com borda dourada e expõe seu estado por `aria-pressed`.
3. A interface envia os filtros ativos como `canal` e/ou `status` para `GET /api/avatares/campanhas`.
4. A API aceita `canal=VOICE|VIDEO` e `status=em_andamento|concluida|com_erros`; filtros de canal e situação podem ser combinados.
5. `com_erros` significa campanhas que têm ao menos um item com status `erro`; a lista e a contagem usam os mesmos critérios.
6. A consulta continua limitada à empresa da sessão e mantém paginação e ordenação existentes.

## Casos extremos
- Valores de canal ou situação fora dos valores aceitos retornam HTTP 400.
- A ausência de filtros preserva a listagem atual.
- Uma combinação sem resultados mostra o estado vazio sem quebrar a tela.
- Campanhas com erro são identificadas pelo estado dos itens, não por um status de campanha inexistente.

## Definição de pronto
- Os cinco botões funcionam e o ativo tem borda dourada.
- A lista e o total retornados correspondem aos filtros, inclusive quando canal e situação são combinados.
- Filtros inválidos são recusados, e o escopo por empresa permanece aplicado.
- API e interface passam por verificação de tipos; a tela é conferida em desktop e celular.

## Linhas vermelhas
- Não alterar criação, processamento, reenvio nem dados persistidos das campanhas.
- Não remover nem relaxar autenticação, autorização ou isolamento por empresa.
