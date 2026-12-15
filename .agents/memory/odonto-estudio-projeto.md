---
name: Odonto — Estúdio de Projeto (implante, coroa, ponte, lente)
description: Terceiro botão de cada painel da vitrine e ordem de construção do motor vindo do repositório do Dr. Esteves.
---
Cada painel da vitrine tem 3 botões embaixo: Conteúdo, Opções, Projeto. Projeto = implante, coroa, ponte, lente + saídas (apresentar ao cliente, enviar ao protético). Hoje tudo INDISPONÍVEL com motivo escrito; ordem de construção em specs/odonto-estudio-projeto.md.
**Why:** Dr. Caio vai licenciar para dentistas de facetas/lentes; fluxo = STL -> projeto -> apresentar ao cliente -> STL de cada peça ao protético.
**How to apply:** ponte e persistência de projeto NÃO existem na origem (desenhar aqui); liberação de peça é validada no servidor; uma etapa por vez; nunca arcada ou peça genérica no lugar de dado real.

## Achados de 15/12/2026 (leitura da origem e do Drive)
- A origem JÁ tem pipeline quase completo de lente automática: arch-compiler/tissue-projection (separa dente, gengiva, cervical por COR de fotos pintadas por IA paga), tooth-fill (dente do atlas do mesmo FDI moldado no scan; rugosidade só pinta a cor da cervical), tooth-reconstruction (envelope por fatias), scan-restorations/veneer-* (lente 0,2/0,4/0,6), review-geometry/review-package (malha fechada + ZIP). Medido só no dente 11 do atlas e arcada sintética; precisão em scan real NÃO medida.
- Drive do Dr. Caio, pasta PROJETO PAXODONTO ROBO IMPLANTE: só 3 documentos (robô de implante com Fábio Morgon via 3 fiduciais; especificação; "blindagem" jurídica/técnica). Nada sobre lente automática; a visão "pular o Exocad" é pedido novo. Cópias de leitura em generated-artifacts/drive-paxodonto.
- Dr. Caio quer blindar o motor (mover geometria para o servidor, INPI): combina com liberação validada no servidor.
- Erro meu corrigido: afirmei que a regra de rugosidade não existia; existe em tooth-fill.ts (surfaceRoughness), usada só para tom da cervical.
**How to apply:** ZIP de STL real do Dr. Caio está no Drive (nome com CAIO_HENRIQUE_FERNANDES_STL); é o caso de teste natural para medir a origem.

## Método combinado com o CEO (15/12/2026)
- Passo a passo: o Dr. Replit audita o espelho do Esteves, escreve UM arquivo de perguntas (generated-artifacts/pergunta-unificada/) para o CEO colar no Lovable e no chat; só programa depois das respostas.
- **Why:** o CEO desenhou as decisões-chave (cervical=raiz exposta, preencher antes de cortar, vizinhos esq/dir, 3 STLs); sozinho o Replit não chegaria ao estado atual.
- **How to apply:** não programar o motor de STL sem resposta colada; ordem real hoje = segmentar e dar dono ao triângulo, depois preencher (inverso de R5) — confirmar com o Lovable.
