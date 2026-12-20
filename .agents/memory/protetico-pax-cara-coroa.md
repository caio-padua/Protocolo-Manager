---
name: Protético Pax — Cara e Coroa
description: Tela de apresentação do PAX Odonto 4D ao protético; decisões comerciais e limites de honestidade dos números
---
Tela "Protético Pax" (menu esquerdo, rota /protetico-pax) é só simulação local: nada gravado, sem backend. Contas em lib/protetico-pax.ts (centavos e minutos inteiros).

- Modelo comercial dito pelo Dr. Caio em 15/12/2026: "Cara e Coroa". Cara = PAX Odonto do dentista (gera o STL); Coroa = PAX Odonto do protético (recebe pedidos, inclusive de outros dentistas, e exige licença Coroa). A plataforma monetiza (5% ou valor por lente: ainda NÃO decidido).
- Tempo manual informado pelo Dr. Caio: 30 a 40 min por dente no Exocad. Meta de automação 91% veio do ChatGPT: é objetivo, nunca resultado medido.
- Valores em reais (hora do protético, preço por lente) são exemplos editáveis e rotulados; receita da plataforma fica atrás do botão "Visão do dono" (oculta na apresentação ao protético).
- No protótipo Matrix, a quarta dimensão representa movimento mandibular sintético; não confundir com registro real de movimento do cliente.
- A representação por colunas é uma simplificação didática; não equivale a uma malha tridimensional arbitrária nem demonstra substituição do Exocad.
- A prova do foguete demonstra métodos numéricos em dois problemas separados: retorno livre e descida lunar; não apresentar como missão espacial integrada.

**Why:** o protético não pode ter mais trabalho do que já tem; resultados de modelos sintéticos não comprovam precisão em anatomia, fabricação ou missão espacial reais.
**How to apply:** ao evoluir a tela, manter rótulos de fonte (informado/meta/exemplo) e não afirmar que substitui o Exocad.

## Pax Protético / Coroa (20/12/2026)
Empresa categoria `protetico` ganha 2º andar com PAX PROTÉTICO + ODONTOGRAMA 3D + botão de recebimento (nome no banco, padrão "Chegada do Caso"); Odontologia não muda. Empresas fictícias: Instituto Anderson (laboratório) e Clínica Odontológica Aurora; "Instituto Pinto" já existia (cadastro de amigo real do Dr. Caio): não mexer. Dono da plataforma só LÊ outra empresa na prévia (`?empresaId=`); gravação só na própria. Pendente: visualizador STL, logo/tela do Dr. Caio, tela admin completa, cobrança.
**Why:** laboratório e clínica são empresas independentes; o laboratório só vê os próprios casos.
**How to apply:** ver `specs/pax-protetico.md`; marca textual do protético NÃO foi adicionada em marca-categoria (teste exige 11 categorias).

### Referência de tela recebida do Dr. Caio (20/12/2026)
Protótipo do ChatGPT "PAX DentalWorks" (HTML único, sem 3D real, logo = texto "PAX / DENTALWORKS / MANUFATURA ODONTOLÓGICA"). Cópia local em `attached_assets/ref-pax-dentalworks-cockpit.html` (só disco) e captura em `generated-artifacts/ref-pax-dentalworks.png`. 9 seções: Visão geral, Ordens de serviço, DentalWorks 3D, Fresadora, Forno, Estoque e compras, Clínicas, Financeiro, Módulos. Esteira de 7 etapas (a nossa tem 6). Estilo plano navy/ouro, cantos arredondados: conflita com o vocabulário 3D e com "cantos sempre quadrados".
**Why:** o Dr. Caio disse que daria logo e tela do Pax Protético; nome divergente (DentalWorks x Pax Protético) e fidelidade visual aguardam decisão dele.
**How to apply:** não replicar sem decisão sobre fidelidade visual e nome; dados do protótipo são fictícios, nunca gravar como reais.
