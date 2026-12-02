---
name: Aliases e retroalimentação das orientações
description: apelidos em orientacoes_aprovadas, simulações, lacunas e limites do casamento por palavras
---
Aliases (coluna `aliases` TEXT[]) só ajudam a ACHAR a orientação; entram na busca concatenados a perguntas_exemplo e nunca alteram o texto aprovado (mudar alias não derruba aprovação).
Ferramenta: `scripts/treinar-orientacoes.ts` (cria orientações novas SEMPRE rascunho, simula perguntas, ensina aliases, mede com 2 perguntas reservadas por tema). Lacunas reais: GET /duvidas-orientacoes/lacunas (fichas atendimento_nao_reconhecida).
**Why:** o casamento é por sobreposição de palavras (>=2 e líder único); perguntas inéditas acertam só ~32%, as vistas ~84%. O restante cai em humano, por segurança.
**How to apply:** após mexer em lib de atendimento, reiniciar API e api-worker. Resposta nova só vale após o médico aprovar; marcadores [..] bloqueiam aprovação.
