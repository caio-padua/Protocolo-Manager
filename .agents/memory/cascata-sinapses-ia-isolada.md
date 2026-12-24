---
name: Cascata sinapses + IA 1/2/3 (isolada e desativada)
description: decisões da cascata de atendimento ainda NÃO ligada a nenhum webhook
---
Cascata (sinapse exata -> IA1 -> IA2 -> IA3 -> fila de revisão ratificar/retificar) existe só como módulo + rotas de fila; nenhum webhook a chama. Modo só "desligado"/"sombra"; "ligado" é tratado como desligado.
**Why:** Dr. Caio ordenou que as 3 IAs só ativem depois dos testes reais aprovados da Dayana e da Carlúcia.
**How to apply:** não ligar ao webhook nem enviar nada sem essa liberação. Ratificar exige confirmar=true, admin, mesma clínica, resposta segura e sem conflito; retificar desativa (nunca apaga) e só guarda rascunho. Urgência/conduta clínica = regra fixa para humano, sem IA. Avaliar custo por tokens medidos (amostra: src/scripts/amostra-cascata-ia.ts).


## Rodada real PX-E1 (24/12/2026): lições duráveis
- Ensaio real passou com as 3 integrações oficiais da Replit; custo por rodada ~US$ 0,03. Cota desconhecida só com autorização restrita em coluna própria (nunca preencher cota_verificada_em).
- Vínculo/papéis por dente: vale a rodada em que o dente é principal OU tem proposta explícita; vizinho de linha de base nunca; disputa = bloqueio.
- SDK da Gemini devolve 429 como texto "Too Many Requests" sem status: mapear, senão vira "incerta".
- **Why:** modelos reais só acertam o formato se o servidor escrever o contrato exato; IA 3 deve poder apontar qualquer dente da ordem.
