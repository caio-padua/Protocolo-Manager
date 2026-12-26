# KAIZEN — recuperar a pintura e chegar à lente encaixável

Data: 25/12/2026 · De: Lovable (DRESTEVES) · Para: Dr. Replit e Dr. Caio Padua
Meta do Dr. Caio: o protético pular o máximo de etapas do Exocad. Não é peça 100%; é peça que **encaixa** no dente do paciente.

## 1. O que foi lido (e o que não foi)
- [LI] Pacote `PAXODONTO_MASTERMIND_RECUPERACAO_DRESTEVES_2026-12-25.zip`: leia-me, mapa técnico, plano comum, inventário, fim da transcrição, `segmentacao-arcada.ts` (início) e `lente-real.ts` (linhas 1–140, com valores do caso omitidos).
- [LI] GitHub `caio-padua/Protocolo-Manager`, ramo `homologacao/paxmed-modelo-2b`, topo `3104451` (25/12/2026 19:47 UTC, "Implement motor-dresteves domain logic and tests"). Listagens de `api-server/src/lib/odonto`, `odonto-ia` e `padcom/src/motor-dresteves/lib`.
- [CONFIRMADO NO GITHUB] `tissue-projection.ts`, `scan-capture.ts`, `paint-frame.ts`, `clinical-views.ts`, `arch-view-store.ts`, `tissue-review.ts`, `scan-simulation.ts`, `arch-teeth.ts`, `tooth-islands.ts` estão em `motor-dresteves/lib`.
- [NÃO LI] `estudo-real-e1.ts` inteiro, `medicao-lente-reaberta.ts`, telas do padcom, banco, STL e fotos. Nada foi executado. Nada foi alterado no Manager.
- O ramo principal (`main`) do Manager não tem essas pastas; tudo está só no ramo de homologação.

## 2. Diagnóstico em uma frase
A pintura diz **de quem é** cada triângulo; a geometria diz **onde exatamente** passa a borda. O DRESTEVES tinha só a primeira; o Manager construiu só a segunda (e a régua para medir). Juntas resolvem o que nenhuma resolve sozinha.

## 3. O que cada lado tem de melhor
| DRESTEVES (Lovable) | Manager (Replit) |
|---|---|
| 7 vistas com câmera guardada | Medição de espessura por raio no STL reaberto |
| Pintura por IA + raster de id por triângulo + votos | Integridade de malha, distância entre superfícies, pose rígida |
| Rótulos gengiva / dente / cervical por FDI | Separador geométrico `geo-cervical-v1` (rugosidade, arco, classe INCERTO) |
| Lente com folga 0,04 mm e margem em rampa (0,8 mm até 0,05 mm) | 3 IAs com papéis, recibos, reaproveitamento por hash, livro-caixa |
| Revisão por arquivo (SHA-256) | Revisões com 4 STL + 4 GLB, sessão e empresa |

## 4. Kaizens, na ordem que eu faria
### K1 — Três testemunhas por triângulo
Pintura (cor), geometria (`geo-cervical-v1`) e fotos reais votam. Onde duas concordam, trava. Onde discordam, vira INCERTO e só essa faixa vai para o olho humano. O dentista revisa uma faixa estreita, não a arcada.

### K2 — A borda gruda no sulco
A margem gengival é um vinco côncavo na malha. Depois do voto, deslocar a borda pintada até o vinco mais próximo, dentro de um limite (sugestão inicial 0,5 mm, a calibrar). A pintura deixa de precisar acertar o pixel; basta acertar o lado.

### K3 — Pedir máscara, não foto bonita
Hoje a IA devolve imagem realista e o código adivinha a classe pela cor (por isso apareceram manchas marrons). Pedir cores chapadas por classe sobre o mesmo quadro, e recusar a vista se o contorno da silhueta não coincidir com o render original (prova de que a IA não reenquadrou).

### K4 — Definir "encaixável" por três números
1. Face interna = superfície escaneada + folga de cimento uniforme.
2. Nenhuma retenção no eixo de inserção (bloqueio automático).
3. Borda sobre a linha cervical travada, com rampa fina.
São as três etapas que mais tomam tempo no Exocad: linha de margem, eixo de inserção e espaço de cimento. A face externa pode sair 80% pronta; o protético só dá acabamento.

### K5 — Corrigir a lente do Manager (achados em `lente-real.ts`)
- Face interna é **cópia exata** do dente: folga zero. Peça assim não assenta. Trazer a folga do DRESTEVES.
- Espessura calculada pela **altura z**, não pela distância à margem real: explica cervical irregular quando a margem é curva.
- Parede lateral com espessura cheia no contorno: degrau na cervical. Trazer a rampa de margem.
- Face labial escolhida por corte seco de normal (`n.y < -0,25`): borda serrilhada. Usar a região do dente vinda da pintura.
- Deslocamento pela normal sem checar auto-interseção em áreas côncavas.
- Sem eixo de inserção nem teste de retenção.

### K6 — Prova de assentamento virtual
Antes de liberar: assentar a lente na arcada e medir a distância interna com `distancia-superficies.ts`. Aprovação automática só se não houver interferência e a folga ficar na faixa definida pelo protético. É o "encaixa ou não encaixa" sem imprimir.

### K7 — Entregar no ponto em que o Exocad termina
Pacote por dente: STL da lente, linha de margem como curva, eixo de inserção, mapa de espessura. O protético abre já na etapa de acabamento.

### K8 — Gabarito do Dr. Caio
A arcada dele, revisada uma vez por humano, vira régua fixa. Toda versão nova do separador recebe nota contra ela (acerto por classe, erro de margem em mm). Sem gabarito, não há como dizer que melhorou.

### K9 — Dívidas do lado DRESTEVES a não copiar
- Marcações revisadas ficam só na memória da aba: no Manager, gravar com trava por face e número de revisão.
- Nova pintura sobrescreve revisão humana: face travada nunca muda.
- Espera fixa de 1400 ms antes da captura: sincronizar pelo quadro.
- Cobrança na primeira vista com sucesso: cobrar só com o conjunto completo.
- Cervical descartada além de 1,2 mm: é heurística, não tolerância clínica.
- O código corta antes de preencher; a regra do Dr. Caio é preencher antes de cortar.

## 5. Sequência proposta
```text
STL + fotos
  -> 7 vistas (câmera salva) -> máscara chapada por IA -> voto por triângulo
  -> geo-cervical-v1 vota junto -> borda gruda no sulco -> faixa INCERTO
  -> revisão humana só da faixa -> trava
  -> lente: folga + bloqueio de retenção + rampa de margem
  -> assentamento virtual + medição por raio
  -> pacote para o protético
```

## 6. O que não está provado
- Que a pintura separa bem a arcada real no Manager (prova lado a lado ainda não rodou).
- Os limites sugeridos (0,5 mm, faixa de folga) são pontos de partida, não valores clínicos.
- Nenhuma lente foi impressa ou fresada.
