---
name: Marca por categoria — registro único e gerador
description: Onde ficam os parâmetros da marca PAX + complemento de cada categoria e como gerar as artes.
---
Parâmetros (prefixo, acabamento, escalas, largura máxima, complemento por categoria) vivem em `artifacts/padcom/src/lib/marca-categoria-config.json`. Artes: `node scripts/marca-categoria/gerar.mjs [slug...]` (preview do padcom rodando) gera `assets/brand/marca-<slug>(-clean).png`; `PaxterLogo` pega pela categoria do login. Categoria sem arte cai no texto dourado.
**Why:** Dr. Caio quer parâmetros registrados, sem retrabalho quando surgir categoria nova.
**How to apply:** categoria nova = uma linha no JSON + rodar o gerador. O painel editável dentro da Fonte Pax ainda NÃO existe (depende de decidir onde persistir). Nomes aprovados em 14/12/2026: Fit, Nutri, Fisio, Biomed, Psi, Fono, Enfer, Farma, Terap Ocupa, Terap Integra.

**Atualização (painel construído):** parâmetros agora também no banco (tabela `marca_categoria_parametros`, criada sob demanda na rota `marca-categoria-config`, global da plataforma, só o dono da plataforma grava). Painel em `/font-packs` (`PainelMarcasCategoria`). O menu desenha a marca na hora SOMENTE se o valor salvo difere do JSON/arte pronta; senão usa o PNG. Não verificado logado em tela.

**Categoria com arte oficial pronta (Protético, 20/12/2026):** quando o CEO entrega a arte (PNG transparente), não regerar pela Fonte Pax: `python3 scripts/marca-categoria/compor-oficial.py <slug> <arquivo>` encaixa no molde 1019x275 (altura do PAX igual às demais, subtítulo padrão) e grava `marca-<slug>(-clean).png`. Registrar em `MARCA_POR_CATEGORIA` e no JSON (`arte`, sem `complemento`, para o gerador e o painel ignorarem). O teste de marca conta as categorias: atualizar o número ao acrescentar uma. O canto superior esquerdo troca pela categoria da empresa (ou da clínica escolhida em Visões da Plataforma).
