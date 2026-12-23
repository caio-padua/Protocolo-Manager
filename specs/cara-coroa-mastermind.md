# Cara e Coroa — Programa Mastermind (degraus)

Estado de engenharia: EM ESPECIFICAÇÃO (22/12/2026). Ambiente: só DEV. Dados: sintéticos ou autorizados. Nada publicado, nada cobrado do dentista.
Origem: pedido do Dr. Caio em 22/12/2026 ("mastermind", usar IA no máximo, mostrar o sorriso ao paciente) + alinhamento PAX-6-CLINICAS (Codex).

## Objetivo
Entregar, degrau por degrau, STL 1 a 4 e GLB 1 e 2 com a inteligência artificial supondo, o motor determinístico medindo e o humano aprovando; cada degrau tem um resultado VISÍVEL na tela.

## Princípios (vindos do alinhamento PAX-6-CLINICAS)
1. Motor geométrico determinístico mede e fecha a malha. IA propõe (restrições, hipóteses, rótulos); nunca escreve vértice nem libera peça.
2. IA1 segmenta (multivista), IA2 propõe restrições para a reconstrução, IA3 audita de forma independente; divergência vai ao humano.
3. STL3 tem DOIS critérios: (A) coroa observada com fechamento rastreável; (B) raízes inferidas, opcionais, sem invasão e sem contaminar a restauração. STL4 deriva só do A. Fonte original preservada.
4. Estender o controle que já existe no Odonto 4D sintético (concessão por ordem com expiração e revogação, `lib/odonto-4d/servico.ts`) a ordens e versões reais; bloquear `avancarEtapa` do DentalWorks sem peça aprovada. Não duplicar.
5. Corrigir `motor-dresteves/lib/tooth-reconstruction.ts` (concatena tronco e raízes sem união) na cópia integrada, sem segunda cópia.
6. Separar "IA indisponível" de "inferência comprovada" em todo resultado e teste.
7. Simulação roda no crédito do CEO, com teto configurável; em produção o consumo é do dentista (`odonto_consumo`, chave idempotente).
8. Aprendizado: correções validadas viram casos em banco (versão, antes, depois, autor, clínica) para recuperação de casos semelhantes. Sem treino automático de pesos por exame.

## Degraus (um por vez; cada um com aceite do Dr. Caio)
| # | Degrau | Resultado visível |
|---|---|---|
| 1 | Vitrine do Sorriso: apresentação ao paciente em 3 estados (dentes sem gengiva, com gengiva sem lentes, com lentes em todos os dentes escolhidos) | tela única para mostrar ao paciente |
| 2 | Fábrica de casos sintéticos parametrizados (ausências, recessão, papila inflamada, apinhamento, implante) com verdade conhecida + torneio das IAs medido pelo motor | placar por IA e por tipo de caso |
| 3 | Fotos do paciente: IA de visão ancora a foto ao 3D e mostra o sorriso novo no rosto (rotulado como simulação) | rosto com antes e depois |
| 4 | Implantes: modo estudo com qualquer tipo em qualquer dente (rótulo de estudo) e GLB 2 do plano | plano de tratamento girável |
| 5 | Banco de casos e aprendizado por recuperação (correções viram casos) | IA sugere a partir de casos parecidos |
| 6 | STL 2, 3 e 4 gravados no servidor com vínculo hash, versão e derivados; travas multiclínica e bloqueio no DentalWorks | pacote ao laboratório |

## Falhas previstas (resumo)
| Falha | Barreira |
|---|---|
| IA inventa geometria | só o motor escreve malha; saída da IA é JSON validado |
| Custo de IA estoura | teto por caso e por dia, medido por tokens, chave idempotente |
| Foto de paciente vaza | só empresa dona, armazenamento privado, sem log do conteúdo |
| Simulação confundida com resultado | rótulo "simulação" fixo no resultado gerado por IA de imagem |
| Edição de um dente altera outros | teste de isolamento por FDI antes e depois |

## Pronto quando (por degrau)
Resultado visível na tela, teste determinístico PASS, teste semântico PASS (sem alucinação), captura em desktop e celular, revisão independente única, commit local sem push.

## Linhas vermelhas
Não editar o motor DRESTEVES fora da cópia integrada acordada; não tocar produção; não apagar dados; sem paciente real sem ordem escrita; sem cobrança do dentista nesta fase.
