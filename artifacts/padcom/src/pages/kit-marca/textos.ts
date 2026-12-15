// Textos (instruções e prompts) que viajam dentro dos pacotes do Kit de Marca para outras LLMs.
// Escritos para uma LLM de código (Lovable, Cursor, Claude Code) ler sem conhecer o repositório.

export const PROMPT_BRILHO = `# PROMPT PRONTO — copie tudo e cole na LLM

Você vai aplicar na minha tela a identidade viva da marca PAXMED: o símbolo (quadrado com "R") dentro de um medalhão de vidro,
com a faixa de luz e a faísca correndo o contorno, e o nome PAXMED (wordmark) com a luz passando por cima das letras.

REGRAS INEGOCIÁVEIS
1. NÃO redesenhe nada. NÃO troque a arte por texto digitado ou por SVG inventado. Use exatamente os arquivos de código e as imagens deste pacote.
2. NÃO "melhore", renomeie, simplifique ou reescreva os componentes. Copie os arquivos como estão.
3. Projeto: React + TypeScript + Vite (Tailwind é usado nas classes utilitárias de PaxterSymbolPremium: "relative", "absolute", "inset-0", "w-full", "h-full", "object-contain").
4. O alias "@/" deve apontar para "src/" (padrão do Vite). Se não existir, ajuste só os caminhos de import, nunca a lógica.

PASSO A PASSO
A. Copie a pasta "codigo/" para "src/components/paxter-fx/" (8 arquivos: PaxterSymbolGlass.tsx, PaxterSymbolGlass.css, PaxterSymbolPremium.tsx, traceFlash.tsx, paxterSymbolPath.ts, PaxterRasterGlow.tsx, PaxterWordmarkArt.tsx, PaxterHeadlineArt.tsx).
B. Copie a pasta "imagens/" para "src/assets/brand/" mantendo os nomes dos arquivos (os imports dos componentes dependem desses nomes).
C. Se os imports de imagem usarem "@/assets/brand/...", confira que esse caminho existe. Não renomeie as imagens.
D. Use assim:

    import { PaxterSymbolGlass } from "@/components/paxter-fx/PaxterSymbolGlass";
    import { PaxterWordmarkArt } from "@/components/paxter-fx/PaxterWordmarkArt";

    // fundo escuro (navy)
    <PaxterSymbolGlass size={64} tone="dark" />
    // fundo claro (pastel / creme) — miolo claro, ouro em mistura normal
    <PaxterSymbolGlass size={64} tone="pastel" />
    // mais espaço entre o símbolo e a moldura dourada (fração do tamanho; 0 = original)
    <PaxterSymbolGlass size={64} tone="dark" respiro={0.09} />
    // nome PAXMED com a luz passando (largura em pixels)
    <PaxterWordmarkArt width={168} tone="dark" cycleDelay={900} />

E. A luz do símbolo e a luz do nome usam o mesmo ciclo de 12 segundos. O nome entra 900 milissegundos depois do símbolo (propriedade cycleDelay) — a luz "desce" do símbolo para o nome. Não altere esses tempos.
F. Respeite "prefers-reduced-motion": o código já desliga a animação; não remova.

O QUE NÃO FAZER
- Não coloque o símbolo direto sobre fundo claro usando tone="dark" (o miolo escuro é parte do medalhão).
- Não use CSS "filter" ou "opacity" no medalhão inteiro: apaga o vidro.
- Não gere o nome PAXMED com fonte do sistema: o nome é uma arte (imagem) oficial.

QUANDO TERMINAR
Mostre-me a tela, diga quais arquivos criou e confirme que NENHUM arquivo do pacote foi modificado além dos caminhos de import.
`;

export const LEIA_ME_BRILHO = `# 01 — CÓDIGO EXATO DO BRILHO (símbolo + nome)

## O que é
O brilho com raio da marca tem duas peças que trabalham juntas:

| Peça | Arquivo | O que faz |
|---|---|---|
| Medalhão de vidro | PaxterSymbolGlass.tsx + PaxterSymbolGlass.css | Moldura dourada em degradê + cúpula de vidro perolado (mix-blend-mode: screen) + miolo escuro |
| Símbolo vivo | PaxterSymbolPremium.tsx | Aura dourada pulsando + metal 3D (PNG) + faixa de luz + faísca correndo o contorno |
| Motor da faísca | traceFlash.tsx + paxterSymbolPath.ts | A "formiguinha": um traço de luz que percorre o contorno vetorial do símbolo (stroke-dashoffset) |
| Nome PAXMED com luz | PaxterRasterGlow.tsx (+ PaxterWordmarkArt.tsx / PaxterHeadlineArt.tsx) | A arte do nome fica parada; por cima, três camadas de luz recortadas pela silhueta limpa das letras: respiro, pólvora (faísca fina) e sol (faixa larga) |

## Tempos (não alterar)
| Item | Valor |
|---|---|
| Ciclo da luz (símbolo e nome) | 12000 ms |
| Atraso do nome em relação ao símbolo | 900 ms (cycleDelay) |
| Respiro do nome | 6200 ms |
| Aura do símbolo | 3800 ms |

## Por que o brilho não "serrilha"
A luz do nome é recortada por "mask-image" usando a arte LIMPA (paxmed-paxmed-clean.png). Nunca use a arte com sombra como máscara.

## Tons
| tone | Onde usar | Miolo do medalhão |
|---|---|---|
| dark | fundo escuro | navy (degradê #102140 para #070f22) |
| light | fundo claro (igual a pastel desde 14/12/2026) | creme (#f8f2e3 para #eadfc4); o ouro entra em mistura normal |
| pastel | fundo claro / pastel / creme | creme (#f8f2e3 para #eadfc4); o ouro entra em mistura normal |
| espresso | fundo claro, versão antiga | espresso (marrom-café, #2a2113 para #160f06); o ouro entra em screen |

## Propriedade respiro
"respiro" aumenta o espaço entre o símbolo e a moldura dourada. É uma fração do tamanho do símbolo somada ao espaço padrão (0,07). Exemplo: respiro={0.09} dá 0,16 no total. O padrão é 0 (medalhão original).

## Arquivos de imagem
| Arquivo | Uso |
|---|---|
| paxter-symbol-cut.png | metal 3D do símbolo (recortado, com transparência) |
| paxmed-paxmed.png / .webp | nome PAXMED, arte oficial com sombra (fundo escuro) |
| paxmed-paxmed-clean.png | nome PAXMED limpo: máscara da luz e face no tom claro |
| paxmed-headline.png / .webp / -clean.png | nome + frase "Clinical Intelligence System" |

Veja também PROMPT-PRONTO.md (cole na LLM) e exemplo-uso.tsx.
`;

export const EXEMPLO_USO = `// exemplo-uso.tsx — como a tela deve montar o conjunto da marca
import { PaxterSymbolGlass } from "@/components/paxter-fx/PaxterSymbolGlass";
import { PaxterWordmarkArt } from "@/components/paxter-fx/PaxterWordmarkArt";

export function MarcaNoTopoEscuro() {
  return (
    <div style={{ background: "#0b1426", padding: 24, display: "flex", alignItems: "center", gap: 10 }}>
      <PaxterSymbolGlass size={38} tone="dark" />
      <PaxterWordmarkArt width={150} tone="dark" cycleDelay={900} />
    </div>
  );
}

export function MarcaNoTopoClaro() {
  return (
    <div style={{ background: "#f4ecda", padding: 24, display: "flex", alignItems: "center", gap: 10 }}>
      <PaxterSymbolGlass size={38} tone="pastel" respiro={0.06} />
      <PaxterWordmarkArt width={150} tone="light" cycleDelay={900} />
    </div>
  );
}
`;

export const LEIA_ME_SIMBOLO = `# 02 — LOGO SÍMBOLO EM TODOS OS ACABAMENTOS

Estrutura das pastas: acabamento / fundo / tamanho.

| Parte do nome do arquivo | Valores |
|---|---|
| Acabamento | ouro-original, ouro-escovado-sem-realce, ouro-escovado-com-realce, ouro-escovado, ouro-polido, aco-suave, aco-realce, aco-polido |
| Fundo | transparente, branco, preto |
| Tamanho | quadrado em pixels (64, 120, 240, 380, 512) |

Observações honestas
1. A arte original do símbolo tem 381 x 369 pixels. O tamanho 380 é o nativo; 512 é ampliado (fica um pouco mais suave).
2. Os acabamentos mudam só a COR de cada pixel (mapa de luminosidade para a rampa do metal). O relevo, o contorno e a transparência da arte original são preservados.
3. Para fundo transparente use sempre os arquivos da pasta "transparente".
4. O símbolo é quadrado com cantos arredondados e a letra R com X. Nunca redesenhe; use o PNG.
`;

export const LEIA_ME_ALFABETO = `# 03 — ALFABETO PAX COMPLETO (geométrico + cursivo)

## Conteúdo do pacote
| Pasta | O que tem |
|---|---|
| alfabeto-pax-geometrico/ | uma imagem PNG por letra (A-Z e 0-9) + meta.json |
| alfabeto-pax-cursivo/ | uma imagem PNG por letra (A-Z, a-z e 0-9) + meta.json |
| folhas-prontas/ | folhas já montadas (ouro polido, ouro escovado, aço polido) em fundo transparente, incluindo acentos e a regra do P |
| codigo/ | o motor EXATO que monta as palavras (TypeScript, roda no navegador com canvas) |

## Como ler o meta.json
Cada letra tem: file (nome do PNG), w e h (largura e altura em pixels), dy (deslocamento vertical da linha de base; letras com cauda como Q ou y têm dy diferente de 0). O campo "pad" no topo é a margem interna transparente de cada PNG. A altura útil da letra é h menos 2 vezes pad.

## Regras do alfabeto (decisões do Dr. Caio)
| Regra | O que vale |
|---|---|
| Geométrico = só maiúsculas | Qualquer texto no alfabeto geométrico é convertido para MAIÚSCULAS antes de montar |
| Cursivo | Aceita maiúsculas e minúsculas |
| Modo misto | Quando se mistura cursivo com geométrico, as maiúsculas cursivas ficam a 62% da altura das geométricas |
| Regra do P | O P geométrico tem a barriga só em cima. A letra seguinte pode ENCAIXAR embaixo dela, mas só A e J. As demais (E, D, R...) mantêm o espaçamento normal. O encaixe só aproxima, nunca sobrepõe |
| Acentos | Letra acentuada = letra base + marca desenhada por código (agudo, grave, circunflexo, til, trema, cedilha). Funciona com texto composto ou decomposto (normalizar em NFC) |
| i minúsculo cursivo acentuado | A marca SUBSTITUI o pontinho do i |
| Símbolos e pontuação | Construídos por código para as duas famílias: ! ? # @ . , : ; ' " ( ) [ ] { } / \\ - _ = + * % $ & < > | ~ ^ ® © € £ ° º ª § … |
| Espaço | Entre palavras: 34% da altura da letra |
| Acabamentos | ouro polido, ouro escovado (com e sem realce), aço suave, aço com realce, aço polido. Só a cor muda; relevo e transparência vêm da arte |

## Como a LLM deve usar
Opção 1 (recomendada, sem código): use as imagens prontas de folhas-prontas/ ou monte o texto colocando os PNGs das letras lado a lado pela linha de base, respeitando dy e a regra do P.
Opção 2 (código): copie a pasta codigo/ para src/lib/, copie alfabeto-pax-geometrico/ e alfabeto-pax-cursivo/ para public/font-packs/pax/ e public/font-packs/cursiva/ (os nomes de pasta importam), e chame:

    import { renderizarWordmarkPax } from "@/lib/font-packs-render";
    const canvas = await renderizarWordmarkPax(
      [{ texto: "PAXMED", fonte: "pax" }],
      { acabamento: "ouro-polido", fundo: "transparente", altura: 160, misto: false },
    );
    // canvas.toBlob(...) para baixar, ou canvas.toDataURL("image/png")

Alturas aceitas: 120, 160 e 240. Fundos aceitos: "branco", "preto", "transparente".
`;

export const LEIA_ME_MEDALHAO = `# 04 — MEDALHÃO DE VIDRO (símbolo com vidro por cima)

## Variações incluídas
| Pasta | O que é |
|---|---|
| medalhao-escuro/ | Miolo navy, para fundos escuros |
| medalhao-claro-pastel/ | Miolo creme/pastel com vidro e brilho, para fundos claros (como o fundo claro do PaxCare) |
| medalhao-espresso/ | Miolo marrom-café (tom claro anterior) |
| simbolo-puro-brilho/ | O símbolo sozinho, sem medalhão, em quatro níveis de brilho |

Cada pasta de medalhão tem duas famílias: "padrao" (folga original) e "folga-ampla" (mais espaço entre o símbolo e a moldura dourada).

## Anatomia do medalhão (de fora para dentro)
| Camada | Descrição |
|---|---|
| 1. Moldura | Degradê dourado a 135 graus (#6f5421, #f6e6a8, #c9a24e, #8a6d2f, #f1dd9a, #927235), 2 px de espessura |
| 2. Miolo | Navy (#102140 para #070f22), espresso (#2a2113 para #160f06) ou pastel (#f8f2e3 para #eadfc4) |
| 3. Símbolo | PNG do metal 3D. No escuro entra com mix-blend-mode: screen; no pastel entra em mistura normal (screen apagaria o ouro em fundo claro) |
| 4. Vidro | Cúpula de vidro perolado no aro superior (screen), centro e base transparentes para não lavar o símbolo |

## Regra de ouro do vidro
O símbolo usa "screen". Por isso o miolo precisa ser escuro, OU o símbolo precisa trocar para mistura normal (é o que o tom pastel faz). Nunca coloque screen sobre creme.

## Usar como código
Copie codigo/PaxterSymbolGlass.tsx, .css e PaxterSymbolPremium.tsx (mais traceFlash.tsx e paxterSymbolPath.ts do pacote 01) e use:

    <PaxterSymbolGlass size={64} tone="pastel" respiro={0.09} />

Usar como imagem: escolha a PNG do tamanho desejado. Tamanho no nome do arquivo = tamanho do símbolo; a imagem inteira é um pouco maior (símbolo + folga + moldura).
`;

export const LEIA_ME_FLUTUANTE = `# 05 — SÍMBOLO FLUTUANTE DA VITRINE PAXMED

Abra demo.html neste pacote no navegador para ver funcionando (ele usa as imagens da pasta imagens/).

## Anatomia (de trás para frente)
| z-index | Camada | Classe | Função |
|---|---|---|---|
| 0 | Auras | parxis-aura-1 / parxis-aura-2 | Brilho dourado respirando (7 s) |
| 0 | Halo cônico | parxis-halo-conic | Degradê cônico girando devagar (28 s) |
| 0 | Anel | parxis-ring | Anel dourado fino pulsando (6 s) |
| 0 | Partículas | parxis-particles | 14 pontinhos de ouro subindo |
| 0 | Sombra | parxis-shadow | Elipse preta embaixo; fica nítida quando o símbolo desce |
| 0 | Superfície | parxis-surface | Linha dourada de 1 px onde a sombra se apoia |
| 1 | Símbolo | parxis-symbol-wrap > tilt > levitate > img + sheen | A imagem flutuando (20 s), com luz prismática passando (6,5 s) |
| 2 | Nome | parxis-wordmark | Arte do nome PAXMED na frente, parado |

## Como posicionar a PARTE DE BAIXO (o ponto que você perguntou)
| Elemento | Posição | Explicação |
|---|---|---|
| Símbolo | top: 42% do palco, centralizado | Fica um pouco acima do centro |
| Nome PAXMED | top: calc(50% + clamp(28px, 3.2vw, 58px)) | Começa logo abaixo do centro e fica NA FRENTE do símbolo (z-index 2) |
| Mergulho | a 50% do ciclo de 20 s o símbolo desce --parxis-dip (clamp 20px a 36px) | Só a base (cerca de 15%) passa ATRÁS do nome. Dura menos de 1 segundo e é raro |
| Sombra | top: calc(50% + clamp(100px, 9vw, 142px)) | Elipse de 42 px de altura, bem abaixo do símbolo |
| Linha de superfície | top: calc(50% + clamp(122px, 10vw, 166px)) | 1 px, dourada, onde a sombra "pousa" |
| Celular (até 767 px) | símbolo top 40%, nome top calc(50% + 22px), sombra +74px, linha +106px, flutuação 34 px, mergulho 18 px | Já está no CSS |

Regra: o nome nunca se move. Só o símbolo sobe e desce; a sombra se adapta (mais densa quando o símbolo desce, difusa quando paira alto).

## Movimento e acessibilidade
1. Parallax do mouse: o script em codigo/ParxisMonogram.tsx (ou no demo.html) grava --mx e --my (de -1 a 1) no palco; o símbolo inclina até 10 graus em Y e 8 graus em X.
2. Movimento reduzido: o CSS já tem estado de repouso (símbolo pousado, sombra e halo estáticos) quando prefers-reduced-motion ou data-motion="reduce".

## Arquivos
| Arquivo | Uso |
|---|---|
| demo.html | Demonstração pronta, sem dependências |
| codigo/estilos-simbolo-flutuante.css | CSS EXATO da vitrine (animações e posições) |
| codigo/variaveis-de-cor.css | Paleta champanhe usada pelo CSS |
| codigo/ParxisMonogram.tsx | Componente React EXATO (parallax + camadas) |
| imagens/paxmed-symbol-hero-champagne.png | Símbolo do palco |
| imagens/paxmed_wordmark.png | Nome PAXMED do palco |

## Prompt para a LLM
Cole PROMPT-PRONTO.md.
`;

export const PROMPT_FLUTUANTE = `# PROMPT PRONTO — símbolo flutuante PAXMED

Implemente na minha landing page o "símbolo flutuante" da vitrine PAXMED, copiando EXATAMENTE os arquivos deste pacote.

1. Abra demo.html e reproduza o mesmo resultado na minha tela.
2. Copie codigo/estilos-simbolo-flutuante.css e codigo/variaveis-de-cor.css para o CSS global do projeto, sem alterar valores, durações ou nomes de classe.
3. Copie imagens/ para a pasta pública e aponte as variáveis CSS --parxis-symbol-url e (se usar o nome em CSS) a imagem do nome.
4. Use o componente codigo/ParxisMonogram.tsx (ele já traz o parallax do mouse). Se o projeto não usar React, use o script do demo.html.
5. A parte de baixo: o nome PAXMED fica NA FRENTE do símbolo; o símbolo mergulha e só a base passa atrás do nome; a sombra e a linha dourada ficam abaixo. As posições estão no LEIA-ME.md, tabela "Como posicionar a parte de baixo". Não ajuste os números.
6. Mantenha o estado de movimento reduzido.
7. NÃO redesenhe o símbolo, NÃO troque o nome por texto, NÃO use outra animação.
Ao terminar, descreva o que foi copiado e confirme que nenhum valor do CSS foi alterado.
`;

export const PROMPT_MESTRE = `# PROMPT MESTRE — Kit de Marca PAXMED para LLM

Você receberá um pacote do Kit de Marca PAXMED. Ele contém código e imagens OFICIAIS. A sua tarefa é APLICAR, não criar.

Leia, nesta ordem, os LEIA-ME.md de cada pasta:
01-brilho-com-raio       código exato do brilho do símbolo e do nome
02-simbolo-acabamentos   símbolo nos acabamentos, fundos e tamanhos
03-alfabeto              letras geométricas e cursivas + regras
04-medalhao-de-vidro     símbolo com vidro, folga ampla e versão pastel
05-simbolo-flutuante     símbolo flutuante da vitrine

Regras gerais
1. Nunca redesenhe símbolo, letras ou nome. Use somente as imagens e o código do pacote.
2. Não altere valores de cor, tempos de animação ou nomes de classe.
3. Wordmark PAXMED = imagem oficial, nunca texto digitado.
4. Fundo escuro: medalhão tone="dark". Fundo claro: tone="pastel".
5. Em dúvida, pare e pergunte; não invente.
`;
