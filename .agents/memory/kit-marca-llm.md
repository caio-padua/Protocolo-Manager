---
name: Kit de Marca para LLM
description: tela /kit-marca que empacota código exato + imagens + prompts da marca PAXMED para outras LLMs; decisões do medalhão claro.
---
Tela /kit-marca (menu "Kit de Marca para LLM") gera ZIPs no navegador: código vem de arquivos reais via import ?raw (nunca cópia digitada), imagens via fetch, PNGs via canvas.

- PaxterSymbolGlass: tone="light" passou a ser PASTEL (miolo creme, ouro em mistura normal); espresso antigo = tone="espresso"; prop `respiro` soma folga entre símbolo e moldura (0 = original).
**Why:** o símbolo usa mix-blend screen e some em miolo claro; no pastel o metal entra em mistura normal. Dr. Caio pediu tela clara com vidro e mais espaço (14/12/2026).
**How to apply:** nunca usar screen sobre miolo claro; o medalhão em canvas (kit-marca/desenho.ts) replica o CSS de PaxterSymbolGlass.css — mexeu num, mexa no outro.
- Pacote do flutuante fatia styles.css e Home.tsx da vitrine por marcadores de texto; se a vitrine mudar esses comentários, o ZIP 05 falha explicitamente.
- Local: o Kit vive DENTRO da tela Fonte Pax (/font-packs, abaixo de "Marcas por categoria"); /kit-marca só redireciona. Sem item próprio no menu.
**Why:** Dr. Caio mandou colocar a página no Font Packs (14/12/2026). Medalhões: cada situação (tom x apertado/folga ampla, e cada brilho do símbolo puro) é um download separado.
- Fonte Pax: todo painel usa `PainelRecolhivel` (BarraGrupo + sanfona, estado salvo por chave no navegador); ordem fixa: Gerador, Kit de Marca (01 a 06), "Marcas por categoria" por ÚLTIMO.
**Why:** Dr. Caio exigiu mesmo padrão em todos os painéis, minimizáveis na horizontal, e Marcas por categoria no fim (15/12/2026).
