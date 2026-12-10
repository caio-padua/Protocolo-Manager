# Classificação da empresa — fonte única (decisão do CEO, 10/12/2026)

Fonte oficial: CATEGORIA (múltipla) + ESPECIALIDADES por categoria = tabelas `segmentos_catalogo`, `segmentos_especialidades`, `empresa_segmentos`.

| Item | Situação |
|---|---|
| `empresas.area_atuacao` (coluna) | Legado. Mantida sem apagar. Nenhuma rota lê para decidir nada nem grava. |
| POST/PUT /empresas com `areaAtuacao` | Recusado com 422. |
| Resposta `areaAtuacao` em /empresas | Somente leitura, DERIVADA das categorias (`areaLegadaDerivada`). Sai junto com a coluna. |
| Habilitação do atendimento (menu de ações) | Derivada das categorias (`habilitacaoAtendimentoDe`). Sem categoria = só ações gerais (sem padrão "medicina"). |
| PUT /central-atendimento/segmentos | Descontinuada (409). Alterar em Cadastros > Empresas > Classificação. |
| `empresa_atendimento_segmentos` (tabela) | Preservada, sem uso. Estava vazia na homologação. |
| Certificados por empresa | Filtro por categoria (múltipla), não mais por área de atuação. |
| Migração do legado | `migrarAreaLegadaParaCategoria(pool, aplicar)`: só empresa sem categoria e valor exato; idempotente. |

Remoção futura (só com ordem do CEO): DROP da coluna `area_atuacao`, remover `areaAtuacao` do schema Drizzle e da resposta, e DROP de `empresa_atendimento_segmentos`.
Mapa categoria -> atendimento: medicina, odontologia, fisioterapia, nutrição = mesmo nome; Biomedicina e Estética = estética; Educação Física/Personal Trainer e Pilates = segmentos próprios. Psicologia e demais: sem ação específica ainda.
