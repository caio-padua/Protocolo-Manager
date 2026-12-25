---
name: skill-layout-paxter
description: "Sistema de design Paxter (Padcon Conect / PADCOM). Linguagem visual skeuomorfica 3D, vocabulario oficial (Saliente/Bevel, Concavo/Well, Painel 3D), tokens da marca e padroes do Console de Orcamento. Ler ANTES de criar ou redesenhar qualquer tela do Manager para manter a essencia 3D. Tambem ler para QUALQUER previa de link (og:image, WhatsApp, Telegram, cartao de compartilhamento): seguir references/previa-de-link.md."
---

# Skill Layout Paxter — Sistema de Design (Padcon Conect)

Linguagem visual do Manager, definida pelo CEO Dr. Caio. Mantida pelo Dr. Replit Paxter.
Regra mae: **nunca perca a essencia dos paineis e sub-paineis 3D. So incorpore beneficios.**
Toda mudanca e de APRESENTACAO; o motor de calculo e o payload de salvar nunca mudam por estetica.

## 0. Arquivos de referencia (ler conforme a tarefa)

**Pedido de PREVIA DE LINK (WhatsApp/Telegram/og:image): ler `references/previa-de-link.md` ANTES de desenhar. O padrao aprovado NAO se reinventa.**

| Arquivo | Quando ler |
|---|---|
| `references/componentes-3d.md` | criar/redesenhar qualquer botao/controle 3D (receita + JSX de cada um) |
| `references/alinhamento-espacamento.md` | alinhar por linhas-guia visiveis e definir espacamento (respiro 3D) |
| `references/revisao-final.md` | ao TERMINAR uma tela: checklist "como cliente" + paridade celular x desktop |
| `references/cadastros-substancias-insumos.md` | alterar as listas ou formulários de substâncias e insumos: paridade visual obrigatória determinada pelo titular |
| `references/grade-imaginaria.md` | construir QUALQUER card ou lista de itens (modelo mental de zonas, anti-padroes, receita JSX, checklist de 10 pontos) — ler ANTES de criar card/linha nova em QUALQUER sistema |
| `references/marca/marca.md` | usar a LOGO: qual peca (loginho com vidro x logo sem vidro) usar em cada fundo; molde visual numerado (`molde-paxter.png`) + referencia de codigo de cada peca |
| `references/relevo-3d-ouro/tecnica.md` | renderizar TEXTO/WORDMARK/selo em ALTO-RELEVO 3D DOURADO (ex.: "PAXTER" no topo claro): receita das 3 camadas (parede/face/halo), valores testados e armadilhas (contorno "carcomido", tema escuro intacto) + imagens antes/depois. Ler ANTES de mexer em wordmark/selo dourado em relevo |
| `references/botao-ajuda-interrogacao.md` | QUALQUER botao "?" de ajuda, janela de parametros/referencias de grafico ou tela (molde unico JanelaAjuda, ordem fixa: botoes coloridos em cima, por que no meio, referencias bibliograficas embaixo). Ler ANTES; copiar igual, nao inventar |
| `references/previa-de-link.md` | FLYER DE COMUNICACAO (Telegram/WhatsApp com dados) + QUALQUER previa de link (WhatsApp/Telegram, og:image): padrao "Receituario" aprovado (placa up bevel + gaveta, risca de giz, tagline), imagem e componente de referencia em `references/previa-de-link/`, passo a passo de exportar e subir `?v=N` |

Fluxo de uso: para card/lista -> ler `references/grade-imaginaria.md` PRIMEIRO -> escolher controle por
INTENCAO (secao 4) -> montar com receita (`componentes-3d.md`) -> alinhar e espacar
(`alinhamento-espacamento.md`) -> revisar como cliente e conferir celular x desktop (`revisao-final.md`).

## 0.1 Lei do Registro de Modelagem (OBRIGATORIA)

Decisao do CEO (20/06/2026): o CEO vai construir dezenas ou centenas de sistemas e TODOS herdam
ESTA mesma linguagem visual. Por isso nenhum padrao novo pode ficar so no codigo de uma tela — tem
que virar regra ESCRITA aqui, senao nao se propaga aos primos (IHE, futuros sistemas).

| Passo | O que fazer | Quando |
|---|---|---|
| 1. LER | Ler esta skill (e a referencia da tarefa) ANTES de criar/redesenhar qualquer tela. | Inicio |
| 2. REUSAR | Escolher controle por INTENCAO (secao 4); nunca inventar estilo novo por tela. | Construcao |
| 3. REGISTRAR | Padrao NOVO (ou decisao de design aprovada pelo CEO) vira: vocabulario (secao 1), token (secao 2), Padrao numerado (secao 3) ou linha na tabela de intencao (secao 4). | ANTES de dar a tela por pronta |
| 4. ANUNCIAR | Avisar o CEO do que entrou na skill (e, se for diretriz/metodo, promulgar artigo no Codigo Paxter). | Ao registrar |

Regra-mae: a SKILL e a fonte-da-verdade do design; o codigo da tela e so a APLICACAO dela. Tela
pronta sem o padrao novo registrado = trabalho incompleto.

## 0.2 LEI DIAMANTE DO LUGAR FIXO (decisao do CEO, 24/11/2026) — vale acima de qualquer padrao

Origem: uma tela inteira (Sinapse Clinica) foi refeita varias vezes porque botoes mudavam de
lugar, de texto e de largura. O CEO tem TDAH: movimento inesperado na tela e custo, nao detalhe.

| # | Regra | Como cumprir |
|---|---|---|
| 1 | **Todo campo ocupa o MESMO lugar no espaco**, esteja selecionado ou nao, tenha conteudo ou nao. | Grade de colunas fixas (largura em rem) no cabecalho e nas linhas; coluna vazia continua reservada. |
| 2 | **Botao NAO se transmuta.** Excluir nunca vira Confirmar. | O botao original permanece com o mesmo texto e na mesma posicao; o botao de confirmacao tem SLOT RESERVADO ao lado (`invisible`, nao `hidden`) e so aparece ali. |
| 3 | **Nada some e reaparece empurrando o vizinho.** | Slot reservado + `invisible`; nunca renderizacao condicional que desloca irmaos. |
| 4 | **Aviso, balao e confirmacao nascem JUNTO DO MOUSE** (ate ~16 px do ponteiro), nunca no canto da tela. | Guardar a ultima posicao do ponteiro; aviso `fixed` perto dela; acao de desfazer (Recuperar) dentro do proprio aviso, 6 s. |
| 5 | **Acao destrutiva = 2 passos rapidos, perto do dedo**, sem janela modal. | Excluir -> Confirmar no slot ao lado (4 s) -> aviso com Recuperar. Nunca apagar: desativar. |
| 6 | **Botao de acao fica PERTO do dado que ele afeta.** | Colunas de acao logo apos a coluna do nome (nome com largura maxima), nao na extrema direita da tela. |
| 7 | **Estado selecionado usa a cor do proprio grupo**, nunca uma cor generica (rosa/ambar). | `color-mix` da cor do bloco a 14% + filete de 4 px na esquerda. |
| 8 | **Ligado/desligado = Saliente (up) ou Concavo (afundado), nunca apagado** (sem opacidade baixa). | `tecla-3d` x `concave-3d`, opacidade 1. |
| 9 | **Vidro = o vidro do medalhao da marca** (`.pax-medallion::after`, em `components/layout/paxter-fx/PaxterSymbolGlass.css`): brilho no aro superior, filete claro, SEM borda de aco/ouro. | Reusar o gradiente da cupula; nao inventar moldura. |
| 10 | **Antes de QUALQUER pedido de tela: ler esta skill.** | Passo 1 obrigatorio da Lei 0.1. |

Teste obrigatorio quando houver botao de duas etapas: medir `boundingBox` do botao antes e depois do
clique (x igual) e confirmar que o botao de confirmacao aparece em x maior.

## 1. Vocabulario oficial (fala -> codigo)

Sempre falar com o CEO usando "Saliente" e "Concavo". No codigo usar as classes existentes.

| Parte do bloco | Como FALAR | Classe CSS no codigo | O que e |
|---|---|---|---|
| Bloco inteiro que salta da tela | Painel 3D / Skeuomorfico | `panel-3d`, `panel-3d-sub`, `panel-3d-hero` | Cartao com relevo, sombra externa + topo iluminado |
| Bloco selecionado | Painel ativo | `panel-3d-active` | Painel 3D + halo na cor primaria |
| Parte que SAI para fora (alto-relevo) | Saliente / Bevel | `screen-3d` | Mini-tela elevada; numeros/titulos em destaque |
| Parte AFUNDADA (baixo-relevo) | Concavo / Well | `concave-3d` | Campo "gravado" onde o dado entra |
| Campo de input gravado | Campo gravado | `field-engraved` | Input afundado: degrade sutil no topo + sombra interna forte (insert nitido) |
| Tecla classica | Botao 3D | `btn-3d`, `btn-3d-soft` | Botao que afunda no `:active` |
| Faixa de incentivo | Banner de incentivo | `incentive-banner` | Degrade mint suave, carrega "quanto falta" |
| Bevel GROSSO (botao alto) | Bevel grosso | `bevel-3d` | Chanfro saliente forte; impressao de botao grosso que salta da folha |
| Luz latente (LED) | LED / luz | `paxter-led` (+`-amber`/`-green`/`-red`) + `paxter-led-on` / `-off` / `-breathe` | Ponto que acende/apaga (pulso); ciano padrao, amarelo=AGORA, verde=META/OK, vermelho=excede; LED verde SEM `-on` = aceso ESTAVEL (calmo, sem neon) |
| Luzinha em vela (status de ferramenta) | Luzinha em vela | `paxter-led paxter-led-breathe` + `-green`/`-amber` | Luz ao lado do TITULO de uma ferramenta/integracao: respiro LENTO (vela, 3,6s) com halo CONTIDO; verde=ligado, amarelo=desligado. Ver Padrao 17 |
| Pulso de atencao | Pulso / atencao | `paxter-attention` | Outline ciano que pisca no hover SEM apagar o relevo |
| Neon estavel de baixo | Underglow | `paxter-underglow` | Luz ciano que sobe do rodape, ESTAVEL (nao pisca), intensa e difusa |
| Alerta em relevo + neon | Alerta clinico | `paxter-alert` (+`-red`/`-amber`) | Painel de alerta com bevel 3D e neon na propria cor (vermelho/ambar) |

Skeuomorfico = estilo que imita objeto fisico real (parece botao/tela de verdade).
Bevel = chanfro que projeta para fora. Well/Inset = campo afundado para dentro.

As definicoes vivem em `artifacts/padcom/src/index.css` (procurar `.panel-3d`, `.screen-3d`,
`.concave-3d`, `.field-engraved`, `.incentive-banner`, `.btn-3d`). Essas classes sao
**unlayered de proposito** para vencer utilitarios do Tailwind/shadcn — nao reordenar camadas.

## 2. Tokens da marca

PIVOT NAVY/OURO (lei promulgada em 23/06/2026): a marca Paxter passou a ser **navy + ouro**. O
verde-petroleo (`#3D7A7A`) e o ciano (`#45B8CC`) SAIRAM do chrome de marca. As classes 3D do
`index.css` (`btn-3d`, `panel-3d`, `bevel-3d`, etc.) ja foram reapontadas para navy/ouro — por isso,
onde as tabelas abaixo dizem "verde-petroleo", LEIA navy: a CLASSE e a fonte-da-verdade, o nome da
cor e legado. Verde, ambar, vermelho e ciano sobrevivem SO como cor de STATUS (ver 4.3), nunca como
chrome de marca.

| Token | Valor | Uso |
|---|---|---|
| Navy (primary) | `#16284a` | Sidebar, headers, CTA primario, titulos, barras preenchidas |
| Ouro (accent) | dourado 3D (clip + text-shadow) | Wordmark, molduras, aneis, selos, realce premium |
| Ciano | `#45B8CC` / `hsl(187 72% 48%)` | SO status "etapa atual" / foco; nunca chrome de marca |
| Verde / ambar / vermelho | tailwind green / amber / red | SO status: concluido / limite / erro |
| Branco | `#FFFFFF` | Fundo de paineis claros |
| Cantos | radius 6px a 8px (`0.25rem`–`0.375rem`) | SEMPRE quadrados; nunca pill/arredondado infantil |
| Labels KPI | MAIUSCULO + `tracking` expandido | Rotulos de indicador |

Toggle quadrado (decisao do CEO, 19/06/2026): o `Switch` usa cantos bem quadrados — trilho
`rounded-[3px]`, thumb `rounded-[2px]`, nunca a pilula arredondada padrao. Mexer so no componente base
`artifacts/padcom/src/components/ui/switch.tsx`, que propaga a todos os toggles do sistema.

Estilo: elegante, empirico, sem infantilidades. Tema escuro tem variantes `.dark` para
todas as classes 3D — ao criar classe nova, criar tambem a variante `.dark`.

### 2.1 Tipografia

## LEI DAS 4 FONTES — travada pelo CEO em 13/08/2026

Este quadro e a LEI. Quatro fontes, quatro trabalhos, sem sobreposicao. Antes de escrever
qualquer `fontFamily` nova, ache o trabalho na coluna 2 e use a fonte da coluna 1.
**Se o trabalho nao estiver na tabela, NAO invente fonte: pergunte ao CEO.**

| Fonte | Trabalho (o unico que ela faz) | Onde vive | Pesos reais |
|---|---|---|---|
| **EB Garamond** — a PRINCIPAL | TITULO, nome de paciente, ALGARISMO e valor financeiro. Tela e PDF. | `fontFamily: "'EB Garamond', serif"`; pilhas `--app-font-serif` e `--app-font-display`; `.ttf` em `artifacts/api-server/assets/fonts` | 400 a **800** + italico |
| **Inter** — a OPERACIONAL | Toda a UI funcional: botao, rotulo de KPI, dado de tabela, texto de sistema. | pilha `--app-font-sans` (com a gaveta `PaxmedNum` na frente) | familia completa |
| **Lora** — a da LEITURA NA TELA | Texto de PERGUNTA da anamnese do cliente. **PERMANENTE — decisao do CEO em 24/06/2026, reafirmada em 13/08/2026.** Nao trocar por nada. | `.leva-q` no `index.css`; Google Fonts no `index.html` do padcom | 400 a 700 + italico |
| **Cardo** — a SECUNDARIA, do DOCUMENTO | Paragrafo de leitura corrida DENTRO de documento em PDF que o paciente le (blocos narrativos da Carta de Tratamento e afins). | so `.ttf` no `artifacts/api-server/assets/fonts` — **nao carrega no navegador** | 400 e 700, sem 800, sem negrito-italico |

### Cardo — as 4 proibicoes (decisao do CEO em 13/08/2026)

O CEO adotou o Cardo como fonte secundaria e deixou a escolha dos casos com o agente. Para que
"alguns casos" nunca vire "qualquer caso", os limites ficam escritos aqui:

1. **Cardo NUNCA em numero, KPI, total ou valor financeiro.** Numero e sempre EB Garamond.
2. **Cardo NUNCA em titulo pesado.** Ele so tem 400 e 700; pedir mais faz o programa falsificar
   peso — exatamente o defeito que aposentou o Cormorant.
3. **Cardo NUNCA em tela do aplicativo.** Na tela ja existem duas donas: Lora para a leitura do
   cliente e Inter para a operacao. Cardo e fonte de DOCUMENTO.
4. **Cardo NUNCA escrito a mao dentro de um componente.** Entra por variavel/constante do gerador,
   nunca `fontFamily: "'Cardo', serif"` solto no meio de uma tela.

**Estado hoje:** o Cardo esta ADOTADO na doutrina, mas ainda **nao esta montado em nenhum arquivo**.
Ele entra no dia em que o primeiro documento usar leitura corrida serifada. Fonte que ninguem usa
nao e carregada — isso e proposital, nao esquecimento.

## LEI DO NUMERAL — "O Mostrador" — travada pelo CEO em 13/08/2026

Numero **nao e digito**: e uma EXPRESSAO com anatomia — simbolo, parte inteira, separador,
centavos, unidade. Todas as partes saem do MESMO material, com hierarquia interna. Um mostrador
de relogio fino nao mistura metais; a peca numerica do Paxter tambem nao.

**Origem:** em 13/08/2026 o CEO flagrou "R$ 3.385,00" no Painel de Controle com o cifrao em Inter
e os algarismos em EB Garamond — dois materiais na mesma peca.

**Regra unica:** toda expressao numerica visivel nasce de `components/numeral/Numeral.tsx`
(`Valor`, `Percentual`, `Medida`, `Numeral`). **Proibido** formatar dinheiro ou porcentagem a mao
no JSX. **Proibido** `toFixed()` para EXIBIR — ele devolve ponto decimal americano ("17.0%").

### Molde oficial: A — Mostrador Pleno (escolha do CEO em 13/08/2026)

| Molde | Centavos | Onde usar |
|---|---|---|
| **A — Pleno (PADRAO)** | mesmo corpo do inteiro, opacidade 82% | **padrao do sistema**: painel, lista, cobranca, orcamento |
| B — Alto | elevados e menores, como relojoaria | so peca de vitrine: carta, proposta, capa de PDF |
| C — Tecnico | tudo na linha de base, sem elevacao | planilha densa, relatorio contabil, extrato |

Quem nao passar molde recebe o A. So passar `molde` para fugir do padrao, e com motivo.

### As 4 armadilhas ja pagas (nao repetir)

1. **A gaveta `PaxmedNum` NUNCA conserta dinheiro.** Ela cobre `U+0030-0039`, so os dez
   algarismos. O **"R" de "R$" e letra**; poe-la na gaveta serifaria menu, botao e tabela do
   sistema inteiro. A gaveta e rede de seguranca para numero solto em frase, nao lei.
2. **Nao aplicar a gaveta DENTRO da peca.** A pilha `--app-font-display` ja e EB Garamond; somar a
   gaveta (que carrega `size-adjust: 115.1%`, calibrado para casar com o Inter) deixaria o
   algarismo ~15% maior que o simbolo ao lado.
3. **Dado ausente NAO vira zero.** `Math.abs(null)` da 0 em silencio, e "R$ 0,00" numa tela de
   receita e mentira contabil. Valor nao finito mostra travessao e se declara indisponivel.
4. **Espacamento so por margem de CSS quebra o texto.** Numero montado com varios `<span>` precisa
   de espaco inquebravel DE VERDADE; so com margem, copiar entrega "R$3.385,00" grudado e o Ctrl+F
   por "R$ 3.385" nao acha nada.

**Peso:** o corpo principal vai a **800**, que e o maximo REAL do EB Garamond. `font-black` (900)
faz o programa falsificar peso — o mesmo defeito que aposentou o Cormorant.

**Tela viva de referencia:** rota `/lei-do-numeral` (fora do menu), 8 zonas, com o defeito antigo
e o corrigido lado a lado e os tres moldes clicaveis.

### 2.1.1 Historico da fonte principal

**Decisao do CEO em 13/08/2026.** O **Cormorant Garamond foi APOSENTADO** do
**aplicativo PADCOM (`artifacts/padcom`) e dos dois geradores de PDF**. Escopo exato, para nao
mentir: as vitrines de marca `parxis-site` e `vitrine-demo` AINDA usam Cormorant e nao foram
tocadas — la nao existe numero de sistema nem valor financeiro, entao o defeito nao aparece.
Limpar as vitrines depende de ordem do CEO. Motivo: o algarismo do Cormorant e old-style (baixo, com descida) e
so ficava alto depois de uma cirurgia manual no arquivo da fonte — um remendo que ninguem
conseguiria reproduzir num documento novo. O EB Garamond ja nasce com algarismo alto e de largura
fixa, e tem peso REAL de 400 a 800 com italico, entao nao depende do navegador engrossar letra.
Medicoes que sustentam a decisao: dos 54 arquivos de fonte comparados, so EB Garamond e Cardo
alinham numero em coluna sozinhos; o Cormorant tinha o pior algarismo dos 54.
**Nunca reintroduzir Cormorant, Playfair ou Marcellus como serifa de titulo/nome.**

Regra (decisao do CEO, 24/06/2026): a serifa **Lora** e reservada a LEITURA do cliente (pergunta da
anamnese). NUNCA usar serifa em rotulo KPI, botao ou dado operacional — esses continuam sans/MAIUSCULO.

**PADRAO DE NUMERAL FINANCEIRO (aprovado pelo CEO, 19/07/2026):**

| Atributo | Valor | Motivo |
|---|---|---|
| `fontFamily` | `'EB Garamond', serif` | Serifa grife unica do sistema; algarismo alto e tabular NATIVOS, sem adaptacao |
| `fontVariantNumeric` | `lining-nums tabular-nums` | Redundante no EB Garamond (ja e assim de fabrica), mas mantido como cinto de seguranca |
| `letterSpacing` | `0.01em` | Pequeno ar entre digitos serifados melhora leitura |
| `fontWeight` | `700` (`font-bold`) ou `800` (`font-extrabold`) conforme tamanho | KPI grande = extrabold; card secundario = bold. **800 e o peso mais pesado que existe de verdade no EB Garamond — nao pedir 900, o navegador falsificaria.** |
| Cor PENDENTE (KPI) | `text-red-500` | Unico local onde vermelho e permitido — campinho bevel de resumo |
| Cor demais valores | `text-primary` | Normal, sem alarme cromatico |

**GAVETA DE NUMERAIS ("PaxmedNum") — onde ela entra e onde NAO entra:**

| Pilha de fonte | Leva a gaveta? | Motivo |
|---|---|---|
| `--app-font-sans` (Inter) | **SIM** — `"PaxmedNum", "Inter", sans-serif` | Faz o algarismo do texto sans sair em EB Garamond, com `size-adjust: 115.1%` para casar com a altura do numero do Inter |
| `--app-font-serif` / `--app-font-display` | **NAO** — `"EB Garamond", Georgia, serif` | A pilha JA e EB Garamond: o algarismo e nativo e do tamanho certo. Meter a gaveta ali deixaria o numero 15% maior que a letra ao lado |
| Outra fonte qualquer (Cinzel, Lora, Georgia, Playfair de pele travada) | **SIM** | A fonte de baixo NAO e EB Garamond, entao a gaveta continua fazendo o servico dela: dar algarismo serifado a um texto que nao teria |

**A regra em uma frase:** so NAO prefixe `PaxmedNum` quando a proxima fonte da pilha ja for o
proprio EB Garamond. Escrever `PaxmedNum, var(--app-font-display)` e ERRADO desde 13/08/2026.

**FONTE NO PDF — duas regras opostas, nao unificar:** o `.woff` do Manrope exige
`{ subset: true }`, mas o `.ttf` do EB Garamond exige `{ subset: false }`. As fontes do
EB Garamond sao instancias de fonte variavel e o recorte do `fontkit` as corrompe (metade das
letras some — comprovado em 13/08/2026). O recorte delas ja foi feito antes, com `fontTools`.
| Cor PENDENTE (KPI) | `text-red-500` | Unico local onde vermelho e permitido — campinho bevel de resumo |
| Cor demais valores | `text-primary` | Normal, sem alarme cromatico |

**Badges de status de pagamento (largura fixa igual — aprovado CEO 19/07/2026):**

- Largura fixa `width: 68px` nos dois badges (PAGO e PENDENTE) — mesma caixa, texto centralizado
- PAGO: `bg-green-100 text-green-700 border-green-200`
- PENDENTE: `bg-red-100 text-red-600 border-red-200`
- Fonte: `text-[9px] font-black uppercase tracking-wider`
- Regra: vermelho nos BADGES dos cards e permitido; vermelho no VALOR dos cards nao e (so no KPI de resumo)

### 2.2 Pele escura "misto" da anamnese do cliente (/anamnese/v2)

Graduada do mockup `anamnese-escura/FonteLora` em 24/06/2026. **Excecao LOCAL** a regra "ciano =
foco/atual" (secao 4.3): nesta tela a SELECAO de resposta usa OURO (anel + rotulo), nao ciano. O anel
de FOCO de teclado continua CIANO (acessibilidade) — so o estado SELECIONADO virou ouro.

| Elemento | Tratamento | Classe |
|---|---|---|
| Painel da pergunta (escuro) | navy "misto" CHAPADO (`#14304f -> #0f2442 -> #0b1c34`), verniz topo ~0.18, SEM vidro/backdrop-filter | `.dark .leva-card` |
| Chip de resposta ATIVO | anel + rotulo OURO (claro `#b9923f`/`#8a6d2f`; escuro `#c2a05a`/`#f4e2a8`) | `.leva-chip[data-active]` |
| Ouvir / Video | ciano (`#0e7d92` claro / `#5cc4d6` escuro) | `.leva-action` |
| Gravar / responder por voz | OURO (`#8a6d2f` claro / `#f0c674` escuro) | `.leva-action-rec` |
| Foco de teclado | continua CIANO | `:focus-visible` |

## 3. Padroes de composicao

- **Conclusao visual primeiro**: o numero/decisao em Saliente; o detalhe em Concavo.
- **Fluxo, nao frase**: caminho/sequencia vira blueprint com setas (ex.: AGORA -> META),
  nunca paragrafo linear. Vale na tela como na resposta ao CEO (Densidade B).
- **Barras**: preferir segmentos a barra continua lisa. A faixa atual NAO leva bolinha por
  cima: ela PULSA a propria luz por detras (`paxter-tier-live`, glow via `filter: drop-shadow`,
  mesma cadencia 1.4s das LEDs). Faixas atingidas preenchidas (primary), futuras esmaecidas.
- **Barra de evolucao horizontal (TierTrack)**: faixas de desconto como barra HORIZONTAL
  segmentada (mesmo padrao das barras de Sessoes/Frequencia), preenchida ate a faixa ATUAL,
  faixa atual pulsando a luz por detras e, abaixo, DOIS inserts concavos RETANGULARES por
  faixa (% e limiar de sessoes; nunca empilhados). Os dois inserts tem MESMA altura e largura
  (`h-7`, `flex-1`), SEM espaco entre simbolo e numero (`-N%`, `>=N`, colado) em `whitespace-nowrap`
  e fonte legivel (`text-[11px]`) — nunca numeros minusculos. Decisao do CEO (19/06/2026): o
  numero gruda no simbolo (antes havia espaco).
  Substitui a antiga escada vertical (TierLadder). Renderizada no front a partir do catalogo
  (override do item OU escada global do settings); so com >=2 faixas. Referencia em
  `artifacts/padcom/src/pages/orcamentos/novo.tsx`.
- **Leitura por insert (AGORA/META)**: cada leitura = rotulo em Bevel grosso (`bevel-3d`) com
  LED em cima + valor em Concavo (`concave-3d`) com a PORCENTAGEM grande em cima e as SESSOES
  pequenas embaixo, sempre SEM espaco entre simbolo e numero (`-N%`, `>=N`, colado). LED de AGORA =
  amarelo (`paxter-led-amber`); LED de META / melhor faixa = verde (`paxter-led-green`); ambos
  piscam em sincronia.
- **Cancelamento de preco (risco vermelho fino)**: preco cheio substituido por desconto recebe
  UM risco vermelho FINO e horizontal sobre o valor (overlay `absolute`, `h-[1.5px]`,
  `bg-red-500/70`, `rounded-full`, `pointer-events-none`), SUTIL — so para dar o entendimento.
  Decisao viva do CEO (18/06/2026): troca o antigo selo de proibido pelo risco fino.
- **Guias de alinhamento**: linhas empilhadas de mesmo significado alinham por colunas
  verticais via caixa de largura fixa + `flex justify-between` (token na guia esquerda, valor
  na guia direita) — formam linhas verticais imaginarias a esquerda e a direita.
- **Luz latente (LED)**: `paxter-led` + `paxter-led-on` (pulso, keyframe `paxterPulse`) /
  `paxter-led-off`. Tons: ciano (padrao), `paxter-led-amber` (AGORA), `paxter-led-green`
  (META/melhor faixa) — cor do glow via variavel `--led-glow`; mesma cadencia = sincronia.
- **Pulso de atencao (hover)**: `paxter-attention` faz o bloco piscar um outline ciano no
  hover (keyframe `paxterAttention`) SEM apagar o relevo — usa `outline`, nunca `box-shadow`.
  Reservado a casos pontuais; em bloco interativo preferir o underglow estavel.
- **Neon estavel saindo de baixo (`paxter-underglow`)**: luz ciano que sobe do RODAPE do bloco,
  ESTAVEL (nao acende/apaga), intensa e difusa (`::after` com `radial-gradient` + `blur`,
  `pointer-events-none`). Usar em bloco interativo que precisa "chamar" sem piscar — ex.: bloco
  de Sessoes. Decisao do CEO (18/06/2026): substitui o pulso piscante nesse bloco.
- **Painel de alerta clinico TRI-ESTADO (`paxter-alert`)**: o aviso de posologia tem 3 estados com a
  MESMA fala-base "limite terapeutico" + a FAIXA entre parenteses (por extenso, "por mes") nos 3
  estados — decisao do CEO em 19/06/2026 (antes cada estado tinha frase DIFERENTE: "limite clinico de
  prescricao", "efeito terapeutico", "faixa terapeutica"; a palavra "teto" continua PROIBIDA no
  contexto clinico). (1) ACIMA — "Acima do limite terapeutico (N a M por mes)": vermelho com neon
  (`paxter-alert paxter-alert-red`) + LED `paxter-led-red paxter-led-on`, acao a direita "Espace para
  no minimo X dias". (2) ABAIXO — "Abaixo do limite terapeutico (N a M por mes)": ambar com neon
  (`paxter-alert paxter-alert-amber`) + LED `paxter-led-amber paxter-led-on`, acao "Use no maximo X
  dias entre aplicacoes". (3) DENTRO — "Dentro do limite terapeutico (N a M por mes)" + acao
  "Posologia no alvo": verde calmo SEM neon, MAS com fundo verde via classe UNLAYERED companheira
  `bevel-3d bevel-3d-ok` (NAO usar `bg-emerald-50`, que perde para o bevel unlayered) para APARECER
  claramente — antes era so `bevel-3d` + texto esmeralda e "sumia" no desktop (queixa do CEO). LED
  `paxter-led-green` SEM `-on`. A faixa entre parenteses
  degrada para "ate M por mes" (so max) ou "a partir de N por mes" (so min). Cor do neon via
  `--alert-glow`. No mobile o alerta empilha (`flex-col` -> `sm:flex-row`). Variante `.dark` incluida.
- **LINGUAGEM DE ESTADO (glow raro e intencional)** — calibracao promulgada em 21/06/2026 (queixa do
  CEO de "luzes muito expandidas" + diagnostico do Dr. Chat). REGRA: o glow NAO e decoracao global; um
  bloco so "acende" quando ha ESTADO REAL (atencao, atraso, alerta, sucesso) ou no HOVER de desktop.
  No celular nunca depende de hover. O relevo 3D nunca e apagado — calibra-se so a LUZ (blur, alcance,
  opacidade), nunca o bevel. Classes e quando usar:
  | Classe | Quando acende | Cor (significado unico, secao 4.3) |
  |---|---|---|
  | `pw-hover-luxury` | hover de desktop apenas (tem guarda `@media (hover:none)`) | luz neutra/ciano discreta |
  | `is-attention` | bloco pede atencao agora | ambar |
  | `has-side-beacon` + `beacon-amber`/`beacon-red`/`beacon-green`/`beacon-blue` | farol lateral de estado | ambar=atencao, vermelho=atraso/critico, verde=sucesso, ciano=info/foco |
  | `pw-urgent` (keyframe `pwUrgent`) | urgencia real que precisa pulsar | vermelho |
  Calibracao aplicada (referencia): `paxter-underglow::after` mais calmo; `paxter-alert` glow de
  18px/2px -> 10px/1px e opacidade .55 -> .42 (claro e escuro); `neon-hover::after` reduzido. ANTES de
  criar classe de luz nova, reusar estas + `paxter-underglow`/`paxter-attention`/`paxter-alert`/LEDs.
- **Porquinho**: SVG INLINE de PERFIL, vetor achatado (nao 3D), nos tons da marca
  (verde-petroleo + ciano), sem dependencia de imagem externa. Definido direto no banner de
  desconto em `novo.tsx` (substitui o antigo PNG 3D realista).
- **Ampola injetavel (vidro OPC)**: icone da substancia = vetor FLAT de uma AMPOLA classica
  injetavel (NAO frasco): ponta de quebra no topo, haste estreita, ANEL DE QUEBRA colorido na COR
  da substancia (`color`), bulbo, ombro e corpo cilindrico com liquido (cor da substancia) +
  menisco, anel de graduacao e brilhos de vidro nos tons da marca. Componente
  `Ampola({ color, width })` em `pages/orcamentos/VitrineCard.tsx` (assinatura preservada;
  substitui o frasco-ampola/vial anterior, reprovado pelo CEO em 19/06/2026).
- **Concordancia de direcao da frequencia (FrequencyDial)**: a barra de frequencia mede
  EFICIENCIA (mais frequente = barra mais cheia para a DIREITA). Por isso a seta da DIREITA
  ENCURTA o intervalo (mais frequente, barra cresce) e a da ESQUERDA AUMENTA o intervalo (menos
  frequente, barra recua). Setas, barra segmentada, teclado e arraste apontam todos no mesmo
  sentido — nunca deixar a seta brigar com o crescimento da barra.
- **Defaults clinicos ao abrir a Montagem**: substancia entra com 8 sessoes e 1x por semana
  (`frequencyDays` 7); dieta, formula e consulta entram com 1 sessao. Vem do catalogo
  (`budget_catalog`), entao Vitrine e Apresentacao herdam o mesmo default. O proprio default
  semanal NAO pode disparar alerta de "excede": substancias semanais com limite usam
  `maxAplicacoesMes` 5 (min 6 dias) para 7 dias passar com folga (decisao do CEO em 19/06/2026,
  estendida tambem a Tirzepatida).

### 3.1 Padroes-mae (valem para TODAS as telas de orcamento)

- **Padrao 1 — numero variavel em insert alinhado**: todo numero que MUDA (porcentagem, sessoes,
  valor) fica dentro de um insert Concavo (`concave-3d`); sempre que possivel o rotulo ao lado
  ou acima vai em Bevel com chanfro 3D (`bevel-3d`). Inserts que sao PARES (ex.: % e >= sessoes;
  AGORA e META) tem o MESMO alinhamento: mesma altura e largura, lado a lado com seus vizinhos.
- **Padrao 2 — clonar para o sistema**: estes padroes do Console de Orcamento sao a referencia
  para TODAS as telas de orcamento (Montagem, Parametrizacao, Apresentacao e futuras). Ao criar
  ou redesenhar qualquer tela de orcamento, reusar este vocabulario 3D — nao inventar estilo novo.
- **Padrao 3 — titulo de bloco em placa Saliente (`BlockTitle`)**: o titulo de cada card NAO e
  texto solto; vai numa placa Bevel (`bevel-3d`, MAIUSCULO, `tracking` expandido) com o icone
  Lucide a esquerda, na cor tematica do bloco (primary, ambar, ciano, esmeralda). A placa SALTA
  da folha — o titulo vira a "etiqueta gravada" do painel. Helper local recebe `icon`, `color`.
- **Padrao 4 — sinal de status com SLOT fixo (`StatusChip`)**: marcador on/off (ex.: VITRINE,
  LIMITES) NUNCA aparece/some entre linhas — isso desalinha colunas. NUNCA usar "TETO/MES" (palavra
  "teto" proibida no contexto clinico). Usa-se um chip de largura
  FIXA (`concave-3d`, `w-[72px]`, `shrink-0`) SEMPRE presente: LED aceso (`paxter-led-on`, cor
  verde/ambar) quando ativo, LED apagado + `opacity-70` quando inativo. Verde = vitrine/positivo,
  ambar = restricao/limite clinico. Slot constante = linhas sempre alinhadas em coluna.
- **Padrao 5 — toggle em sulco Concavo (`ToggleWell`)**: todo `Switch` vai dentro de um well
  (`concave-3d`, `flex items-center gap-3`, `px-3 py-2.5`) com o `Label` ao lado — o controle
  parece afundado na base do painel, nunca solto na folha.
- **Padrao 6 — explicacao para leigo empilhada (`ExplainRow`)**: instrucao/ajuda NUNCA e
  paragrafo linear; e UMA ideia por linha, cada uma num insert Concavo com LED a esquerda
  (`paxter-led-on`) e o termo em negrito + frase curta. Espelha a Densidade B do CEO (uma linha,
  um assunto fechado) dentro da tela.
- **Padrao 7 — layout empilhado por assunto (lego)**: campos relacionados agrupam-se em
  sub-painel (`panel-3d-sub`) com um rotulo de secao MAIUSCULO no topo e os campos EMPILHADOS
  na vertical (`space-y-3`), nunca espremidos numa grade larga de muitas colunas. Assuntos
  distintos = sub-paineis lado a lado (ex.: "Descontos por pagamento" x "Parcelamento e plano").
- **Padrao 8 — respiro entre pecas 3D**: blocos com relevo (paineis, chips, inserts, cards de
  caminho) NUNCA se encostam. Gap minimo de 12px (`gap-3` / `space-y-4`) para a sombra externa
  "respirar"; pecas coladas matam o 3D. Ex.: inserts de taxa de cartao em `gap-3`; cards dos "3
  caminhos" em `gap-6` (acomoda o `scale-105` do recomendado); lista/historico de orcamentos em
  `space-y-5` com cada linha em `p-4` (decisao do CEO em 19/06/2026: estava amontoado em `space-y-4`/`p-3`).
- **Padrao 9 — rotulo de multiplicador com espaco (`N x`)**: contador de parcela/repeticao
  escreve-se "N x" COM espaco (ex.: "12 x", nunca "12x"), de preferencia numa placa `bevel-3d`
  acima do campo gravado.
- **Padrao 10 — tabela alinhada ao pixel + mobile empilhado**: tabela de edicao usa o MESMO
  template de colunas (`grid-cols-[...]`) no cabecalho E nas linhas; o cabecalho leva
  `border border-transparent` para casar com a borda de 1px do `panel-3d-sub` da linha (alinha ao
  pixel). A partir de `lg` e grade de colunas; abaixo de `lg` vira formulario EMPILHADO 2-colunas
  com rotulo por campo (helper `CatCell`, rotulo `lg:hidden`), Nome em `col-span-2`. Nunca
  espremer a grade larga no celular.
- **Padrao 11 — toggle em well tambem no preview**: todo `Switch`, inclusive na tela de
  Apresentacao (preview do cliente), vai em sulco `concave-3d` (Padrao 5). Selects que acompanham
  o toggle recebem `field-engraved` para a linha inteira parecer gravada.
- **Padrao 12 — POSICAO FIXA + CAMPO VAZIO ROTULADO (lei promulgada pela Agenda Semanal,
  19/06/2026) — ver `references/grade-imaginaria.md` (modelo completo, receita JSX, checklist)**: vale para TODAS as telas do sistema, nao so orcamento. Todo dado de um card/linha
  ocupa um SLOT em posicao FIXA: o olho do CEO (TDAH) sempre acha o mesmo dado no mesmo lugar,
  card a card. (a) NUNCA usar `flex-wrap` para os dados-chave do cabecalho — `flex-wrap` faz a
  posicao deslizar conforme o tamanho do texto. Em vez disso, ancorar: titulo (nome) `truncate`
  numa coluna `min-w-0` a esquerda e o sinal/status com `shrink-0` na direita
  (`flex items-start justify-between`). (b) Campo opcional NUNCA some: renderiza-se sempre o slot
  com seu rotulo MAIUSCULO; quando vazio, mostra-se um placeholder neutro ("—"), nunca se remove a
  linha (remover desloca todos os campos abaixo). Helper canonico `MetaField({label, value, icon})`:
  rotulo em `bevel`/uppercase fixo + valor gravado ou "—". Grade de slots = `grid` de N colunas
  fixas (`grid-cols-2 lg:grid-cols-3`), nao `flex-wrap`.
- **Padrao 13 — LINHA DE ITEM EM COLUNAS FIXAS COM SULCO (lei promulgada pela Agenda Semanal,
  19/06/2026) — ver `references/grade-imaginaria.md` (template de colunas + receita comentada)**: lista de itens repetidos (substancias, parcelas, exames) usa UM `grid` de template
  de colunas FIXO (`grid-cols-[14px_minmax(0,1fr)_0.75rem_3rem_4.5rem_2rem]` e similares) para que
  TODAS as linhas aliem ao pixel. Cada coluna tem funcao unica e ordem estavel: (1) QUADRADINHO de
  COR identitario (`h-3.5 w-3.5 rounded-[3px] ring-1`, cor da entidade) — cor pertencendo ao ITEM
  e quadradinho, NUNCA LED (LED so para status on/off binario, Padrao 4); (2) nome `truncate`;
  (3) SULCO concavo divisor (`w-px bg-foreground/15` com realce 3D) separando blocos de colunas;
  (4) numeros tabulares alinhados a direita; (5) estado em texto curto centralizado; (6) controle
  (CAIXINHA `Checkbox` para marcar/confirmar — a palavra "CONFIRMAR" como botao-texto fica
  proibida; usa-se a caixinha, individual e "marcar todas"). Acoes em massa (lupa expandir/recolher,
  "marcar todas") ficam numa barra de altura fixa (`min-h`) acima da lista, para nao empurrar as
  linhas. Todo `Checkbox` sem texto visivel ao lado recebe `aria-label` descritivo.
- **Padrao 14 — SIMBOLO DA MARCA EM MEDALHAO DE VIDRO (lei promulgada em 23/06/2026)**: o
  simbolo premium do Paxter (aura+faixa+faisca) NUNCA aparece cru nem dentro de um quadradinho
  improvisado; vai SEMPRE dentro do medalhao de vidro nitido, por UMA fonte unica:
  `components/layout/paxter-fx/PaxterSymbolGlass.tsx`. Props: `size` (px do simbolo; padding e
  raio escalam sozinhos) e `tone` — `dark` (vidro navy translucido, para QUALQUER fundo escuro:
  sidebar, headers navy, splash) e `light` (vidro champanhe um tom ACIMA do painel, SO em
  fundo claro). O `tone` vai no wrapper, nunca no simbolo. Vale para TODOS os simbolos da marca,
  internos e externos (sidebar, anamnese, /anamnese/v2, portal, area, agendar, entrada). UNICA
  EXCECAO: o SITE publico (`abertura.tsx`, variant `hero` do lockup) segue chapado (sem vidro),
  por ser a superficie "cartaz". Acessibilidade: o simbolo e DECORATIVO (`aria-hidden` + `alt=""`);
  ele sempre acompanha o texto "PAXTER" visivel, que ja carrega o nome ao leitor de tela — nao
  duplicar com `alt="PAXTER"`.

- **Padrao 15 — FAIXA DA IA EM AREAS FIXAS (lei promulgada em 25/06/2026, Mesa de Validacao Clinica)**:
  quando a inteligencia artificial organiza dados clinicos para o medico, ela NUNCA escreve paragrafo
  corrido; preenche QUADRANTES de posicao fixa, cada um com rotulo MAIUSCULO + 2-3 topicos curtos (a
  mesma Densidade B do CEO dentro da tela). A faixa inteira e um `panel-3d` com borda de destaque
  (roxo-IA `#6a78c4`, `borderWidth: 2`), titulo em `bevel-3d` com icone `Sparkles`, um chip "REVISAR"
  no canto superior direito e SEMPRE um aviso em rodape ("texto gerado por inteligencia artificial...
  requer revisao e validacao do medico", com icone `AlertTriangle`). Os quadrantes sao `concave-3d`
  numa grade FIXA (`grid-cols-2`), nunca `flex-wrap`. A IA PODE comentar correlacao exames<->sintomas,
  mas o conteudo e sempre revisavel — nunca vira conduta automatica. A IA organiza/redige o que JA esta
  visual na tela; ela nao substitui os achados estruturados do motor, so os apresenta melhor.
- **Padrao 16 — BLOCO DE ASSINATURA DO MEDICO (Mesa de Validacao Clinica, 25/06/2026)**: a assinatura
  e a IMAGEM (JPEG) vinda do cadastro do profissional, exibida numa mini-tela `screen-3d`, ao lado do
  carimbo (CRM/COREN) e do botao `btn-3d` "Assinar PDF". O documento assinado mostra selo verde
  ICP-Brasil (`ShieldCheck` esmeralda). Em producao a assinatura NUNCA e fonte cursiva digitada — e
  sempre o JPEG cadastrado; a fonte cursiva no mockup e so placeholder visual.
- **Padrao 17 — LUZINHA EM VELA: status de FERRAMENTA/integracao (apelido oficial do CEO, 27/06/2026)**:
  toda ferramenta/integracao com estado ligado/desligado (ZapSign, Telegram, Asaas, futuras) leva UMA
  luzinha ao lado do TITULO (placa Bevel saliente do bloco), com a receita unica
  `paxter-led paxter-led-breathe` + `paxter-led-green` (ligado) / `paxter-led-amber` (desligado). O
  respiro e LENTO (keyframe `paxterBreathe`, 3,6s — cadencia de vela) e o halo e CONTIDO (blur curto,
  SEM espalhamento) — NUNCA usar `paxter-led-on` (1,4s, rapido e difuso demais) para status de
  ferramenta. UMA luz so por ferramenta: nao repetir LED no badge do segredo (cofre) E no titulo ao
  mesmo tempo. Nao confundir com `paxter-led-alert` (vermelho, `paxter-led-slow`), reservado SO ao
  alarme da anamnese. Semantica de "ligado": ferramenta COM switch `active` (ex.: ZapSign) usa o
  proprio `active`; ferramenta SEM switch (ex.: Asaas, Certificado A1) usa "credencial principal
  configurada" (`apiKeyStatus.isSet` / `isSet`) como verde. Receita completa e armadilhas em
  `references/componentes-3d.md`.

- **Padrao 18 — CARD DE INTEGRACAO/GATEWAY (modelagem travada pelo CEO em 28/06/2026, comecando por
  Twilio e Gupshup; replicar nas demais telas de ferramenta)**: todo card de ferramenta/integracao
  segue UMA modelagem fixa, em 4 zonas, com POSICOES FIXAS (Padrao 12 — slot nao desliza com ou sem
  informacao). Componentes reusaveis em `artifacts/padcom/src/pages/comunicacao/_shared.tsx`:
  `IntegrationCard`, `StatusInsert`, `ToggleWell`, `CredentialField`, `VaultStatusStrip`.
    - ZONA A (cabecalho): icone em placa Bevel PROPORCIONAL (`h-8 w-8`, glifo `h-4 w-4` — nunca o
      `h-9/h-5` antigo, que o CEO julgou grande demais) + nome em MAIUSCULO + LUZ DE VELA (Padrao 17)
      a DIREITA do nome (decisao do CEO em 28/06/2026: melhor concordancia; antes ficava colada ao
      icone). A direita do card, o STATUS TEXTUAL dentro de um insert Concavo (`StatusInsert`) de
      largura FIXA (`min-w-[124px]`): "Configurado" (verde) / "Sem credenciais" (ambar) /
      "Indisponivel" (vermelho, em erro) / "Verificando..." (neutro). O texto de status mora no
      sulco — nunca solto.
    - ZONA B (toggle no TOPO): o liga/desliga ("Gateway ativo") fica LOGO ABAIXO do cabecalho, ANTES
      da informacao, num `ToggleWell` (sulco Concavo, Padrao 5) — nunca misturado no meio do bloco.
    - ZONA C (informacao): linhas `ExplainRow`. Dentro do card de gateway, a luzinha verde a esquerda
      de CADA linha vira poluicao (o card ja tem UMA luz de vela no cabecalho) — passar `noLed` para
      esconde-la (decisao do CEO em 28/06/2026). FORA do gateway (governanca, hierarquia, emails etc.)
      `ExplainRow` mantem a luz por padrao — NAO remover globalmente.
    - ZONA C-bis (faixa de status do cofre): logo abaixo da informacao, UMA faixa `VaultStatusStrip`
      SEMPRE presente (Padrao 12 — nunca aparece/some), na MESMA posicao em todos os cards, para que
      os campos de credencial abaixo fiquem alinhados por uma linha horizontal imaginaria entre os
      cards. Linha unica de altura fixa: verde "Credenciais completas no cofre" quando `configured` /
      ambar "Faltam N credenciais — veja os campos marcados Vazio" caso contrario. NAO lista os nomes
      das chaves que faltam (redundante) — o detalhe de QUAL falta vem do selo "Vazio" de cada campo.
      Substitui a antiga caixa condicional de "chaves faltando" (que so aparecia em erro e desalinhava).
    - ZONA D (credencial): por campo, `CredentialField` — na linha do rotulo MAIUSCULO, a DIREITA, um
      SELO em placa Bevel com a PALAVRA de estado: "Configurado" (verde) quando ha valor no cofre /
      "Vazio" (ambar) quando nao ha. O selo e PALAVRA, nao luz: decisao do CEO em 28/06/2026 para
      NAO encher o card de luzinhas verdes e para dizer num relance se o campo tem valor sem precisar
      clicar no olho. HONESTIDADE (anti-simulacao): o selo diz "Configurado" (= guardado no cofre),
      NUNCA "Autenticado"/"Certificado" — o sistema nao testa se a chave realmente funciona. EMBAIXO,
      um retangulo insert Concavo (altura fixa `h-10`) com o input + um OLHO (`Eye`/`EyeOff`), e a
      legenda "No cofre:" com o valor mascarado em DESTAQUE (mono/negrito/`text-foreground`) contra o
      rotulo discreto (`text-muted-foreground`) — decisao do CEO em 28/06/2026: o valor precisava
      saltar aos olhos. A mascara mostra os ULTIMOS 6 caracteres (`mask` em `secure-settings.ts`: valor
      com 6 ou menos fica todo mascarado, para nao vazar quase tudo); o dono reconhece o proprio valor
      num relance e o OLHO revela o resto. O OLHO revela o VALOR REAL do cofre: o dono logado tem
      direito de ver o proprio segredo (analogia do CEO: "ver meu proprio RG"). Isso NAO viola a regra
      de seguranca (Art. 65): o valor nunca trafega por padrao — so sob acao explicita, por rota POST
      `/reveal` protegida por `requireCollaborator` (mesma protecao da gravacao). Campo vazio = mantem
      o valor atual ao salvar. Campo que carrega valor com prefixo/forma tecnica exibe SO a parte util
      via prop `normalize`: numero do WhatsApp guardado como `whatsapp:+...` mostra so o numero; numero
      de origem do Gupshup so digitos (DDI sem "+", ex.: `5511999998888`, regra da API do Gupshup). O
      rotulo ja diz o canal e o motor recoloca o prefixo sozinho — nao repetir a palavra do canal no campo.
    - GUPSHUP (3 campos): `apiKey` (secreto), `appName` (= `src.name`) e `sourceNumber` (numero
      WhatsApp Business, DDI sem "+"). A API do Gupshup exige os tres em todo envio, entao
      `isGupshupConfigured` so e verdadeiro com os tres no cofre. Twilio tambem tem 3 campos
      (accountSid, authToken, whatsappFrom) — ambos com 3 campos ajuda o alinhamento entre cards.

- **Padrao 19 — ENVIO BRANDED PELO MOTOR UNICO "Hermes Paxter" (lei promulgada pelo CEO em 28/06/2026)**:
  TODA mensagem que sai do sistema para o cliente (e-mail, WhatsApp, Telegram) veste a marca PAXTER
  navy/ouro por UM motor unico (`artifacts/api-server/src/lib/messaging/`), nunca por HTML montado a
  mao na rota. A rota so descreve o CONTEUDO num documento neutro `PaxterDoc` (`eyebrow`, `titulo`,
  `paragrafos[]`, `botao?`, `notaRodape?`, `assunto?`) e chama `enviarMensagemPaxter(doc, destino,
  canais, ctx)`; o motor escolhe o casco por canal e devolve resultado HONESTO por canal
  (`{channel, sent, error?}` — anti-simulacao, Art. 47/65).
    - E-MAIL: casco "Hermes" — fundo "TERNO" navy (v2, 28/06/2026): cor solida de fallback `#0a1430`
      (MAIS clara que o antigo `#05080f`, que o CEO reprovou por "muito escuro") + gradiente de
      profundidade `#0b1426->#0e1c3a->#16284e` + brilho dourado discreto no topo + tramado fino a cada
      22px; cartao `#0e1a34` com moldura ouro
      `rgba(201,162,79,.34)`, cabecalho com SIMBOLO de vidro + WORDMARK PAXTER (PNGs oficiais em
      `/brand/`, Padrao 14) + subtitulo "CLINICAL INTELLIGENCE SYSTEM", titulo em serifa creme
      `#f3ead6`, paragrafos `#c2cee0`, BOTAO ouro "bulletproof" (gradiente `#f0d488→#b88a3f`, texto
      navy). Quando ha `botao`, mostra SEMPRE o endereco por extenso ("Se o botao nao abrir, copie e
      cole este endereco") para acessibilidade. Uma frase por paragrafo (ritmo TDAH).
    - WHATSAPP / TELEGRAM: o visual de marca vem de um BANNER-imagem unico, gerado por `@napi-rs/canvas`
      e servido em `GET /api/brand/paxter-banner.png`. O banner COMPOE as ARTES OFICIAIS 3D (Padrao 14),
      NUNCA desenha simbolo/wordmark chapado na mao — esta foi a correcao travada pelo CEO em 30/06/2026
      ("estava chapado, sem o simbolo de vidro 3D do logotipo"). Receita do banner (mesma identidade do
      cabecalho do e-mail): (1) fundo navy gradiente `#16315a->#102043->#0e1a34` + brilho dourado discreto
      no topo; (2) moldura ouro DUPLA; (3) SIMBOLO no MEDALHAO DE VIDRO — `paxter-symbol.png` num clipe
      arredondado com sombra projetada, borda ouro `rgba(201,162,79,.6)` e verniz de vidro no topo
      (Padrao 14); (4) WORDMARK ouro 3D oficial `paxter-wordmark.png` abaixo; (5) filete ouro + subtitulo
      "CLINICAL INTELLIGENCE SYSTEM". Sao os MESMOS PNGs oficiais de `assets/` (em producao copiados para
      `dist/assets/`); o relevo/brilho 3D nao se recria com formas de canvas porque imagem estatica nao
      roda CSS — usa-se a arte renderizada oficial. A funcao `renderPaxterBannerPng` e ASSINCRONA
      (`loadImage`) e cacheia o Buffer. A legenda e texto do MESMO doc (WhatsApp markdown `*negrito*`,
      Telegram HTML `<b>`), assinada "— PAXTER · Clinical Intelligence System".
    - REGRA-MAE: nenhuma rota nova reescreve casco/banner por conta propria; estende-se o motor. NUNCA
      logar token (Twilio/Telegram). Canal sem credencial degrada com honestidade (mock/erro nomeado),
      nunca finge envio.

- **Padrao 20 — TABELA DE SUBSTANCIAS ALINHADA no e-mail rico (lei promulgada pelo CEO em 28/06/2026,
  E-mail Paxter v2; CARTOES descartados pelo CEO na mesma data — ele preferiu a TABELA)**: a lista de
  substancias de QUALQUER e-mail clinico (pre-sessao, pos-sessao, protocolo, onboarding) e uma TABELA
  com COLUNAS ALINHADAS na vertical entre TODAS as substancias, sobre painel `#13234a` (um tom ACIMA do
  card, para "saliente"), com zebra leve nas linhas. Colunas FIXAS, nesta ordem: SUBSTANCIA | DOSE |
  SESSAO | FREQUENCIA | STATUS. Regras: (1) DOSE so na QUANTIDADE da substancia em miligramagem (ex.:
  "5 mg") — o motor REMOVE a concentracao "/ N ml" automaticamente (helper `soMiligramas`); (2) nome da
  substancia em serifa creme `#f3ead6`, ponto colorido semantico opcional antes do nome; (3) SESSAO no
  formato "4/12"; (4) FREQUENCIA no formato "a cada N dias"; (5) STATUS em pilula (Padrao 4): verde
  `#0f2a1e/#34d399` = "Aplicado", vermelho `#2a1010/#f87171` = "Nao aplicado"; (6) coluna so aparece se
  PELO MENOS uma substancia tiver aquele dado (degrade gracioso — sem colunas vazias). Fonte UNICA:
  `artifacts/api-server/src/lib/messaging/substance-table.ts` (`blocoTabelaSubstancias`); ninguem
  remonta a tabela a mao (Art. 57). Previa viva: `GET /api/brand/email-preview`.

- **Padrao 21 — COLUNA DE BOTOES-FILTRO COM NEON RESPIRANDO (lei promulgada pelo CEO em 15/07/2026,
  Sala de Triagem do Console de Exames)**: grupo de filtros mutuamente exclusivos que muda o CONTEUDO
  de uma lista vai numa COLUNA VERTICAL de botoes empilhados, largura FIXA (`w-[220px] shrink-0`),
  para que as bordas esquerda/direita formem as linhas verticais imaginarias (Padrao 12 e Grade
  Imaginaria). Regras: (1) cada botao e um grid de colunas fixas `[16px | rotulo 1fr | contagem 2.5rem]`
  — icone, rotulo MAIUSCULO truncate, contagem `tabular-nums` alinhada a direita (slot SEMPRE presente;
  sem contagem = travessao "—"); a coluna fica ALINHADA A ESQUERDA do painel (decisao do CEO em
  15/07/2026); (2) botao NAO selecionado = Saliente `btn-3d-soft` (up bevel) com texto na cor semantica
  do status; (3) botao SELECIONADO = AFUNDADO `concave-3d` (impressao de PRESSIONADO — decisao do CEO
  em 15/07/2026, substitui a versao inicial que era `btn-3d` navy) + classe `paxter-neon-breathe`:
  halo neon que RESPIRA em cadencia de vela (3,6s, mesma do Padrao 17) num pseudo-elemento `::after`
  (box-shadow nao e aditivo: animar direto no botao APAGARIA o relevo 3D), cor do halo via variavel
  CSS `--neon-glow` na cor semantica do filtro (ciano=todos, ouro=nao cadastrados, vermelho=a conferir,
  cinza=ignorados); (4) `prefers-reduced-motion` congela a respiracao num halo estatico; (5) o TITULO
  da lista comandada pelos filtros e uma placa Saliente (Padrao 3, `bevel-3d`, MAIUSCULO) que MUDA de
  texto, icone e cor conforme o botao selecionado — a lista nunca troca de conteudo sem o titulo
  anunciar; (6) listas longas comandadas pelos filtros sao ENUMERADAS: numero sequencial "N." em slot
  fixo a esquerda de cada linha, `tabular-nums`, cor muted (branco translucido na linha ativa). CSS
  fonte unica: `.paxter-neon-breathe` + keyframe `paxterNeonBreathe` em `artifacts/padcom/src/index.css`.
  Referencia viva: Sala de Triagem (`ConsoleExamesTool.tsx`).

- **Padrao 22 — "COMO FUNCIONA" EM DEGRAUS NUMERADOS (lei promulgada pelo CEO em 15/07/2026, Sala de
  Triagem)**: explicacao de funcionamento de uma ferramenta NUNCA e paragrafo linear (cansativo para
  TDAH/TOC). Vai como passo a passo empilhado sob o rotulo MAIUSCULO "COMO FUNCIONA": cada passo e UMA
  linha curta num grid `[20px | texto 1fr]` — medalha redonda Concava (`concave-3d`, h-5 w-5) com o
  numero na cor semantica do RESULTADO do passo (navy=neutro, verde=automatico ok, ouro=nao cadastrado,
  vermelho=exige decisao, cinza=ignorado) + frase de UMA linha com seta "→" separando causa e efeito.
  Maximo ~5 passos; texto `text-[10px]` navy. Referencia viva: Sala de Triagem (`ConsoleExamesTool.tsx`).

- **Padrao 30 — ESTADO DE INTEGRACAO EM CHIP FIXO + ACAO BLOQUEADA EXPLICADA (Agenda Configuração, 2026)**:
  cada agenda externa mostra estado num chip `concave-3d` de largura FIXA (`w-[148px]`) com LED:
  verde estavel = atualizada, ambar `-breathe` = aguardando, vermelho `-on` = erro (texto do erro
  em `paxter-alert-red` logo abaixo), `paxter-led-off` = leitura desligada. "Ultima atualizacao" e
  "Ultima tentativa" sempre presentes (slot com "—"). Acao sem autorizacao NUNCA some: o botao fica
  desabilitado e um `paxter-alert paxter-alert-amber` explica quem pode e qual caminho alternativo
  (ex.: solicitacao de expediente). Atualizacao assincrona (202) mostra "Atualizando…" ate o estado
  real confirmar, nunca conclusao instantanea. Referencia: `pages/agenda/AgendaIntegrationPanel.tsx`.

## 4. Catalogo de Controles por Intencao (botao x toggle x acao)

Paradigma travado pelo CEO (19/06/2026): cada INTENCAO tem UM controle e UMA cor. Ao criar ou
redesenhar QUALQUER tela, escolher o controle pela intencao nestas tabelas e reusar — nunca inventar
estilo novo por tela. Esta secao e a fonte-da-verdade para propagar o design Paxter as demais paginas.

### 4.1 Botoes por intencao

| Intencao (o que o clique faz) | Componente / Classe | Cor | Regra de uso |
|---|---|---|---|
| Acao primaria (avancar, salvar, confirmar, lancar) | `Button` + `btn-3d` | verde-petroleo cheio | so 1 por bloco; e o CTA principal; afunda no `:active` |
| Acao secundaria / escolha neutra (escolher 1 entre varios, voltar, alternativa) | `Button` + `btn-3d-soft` | claro/neutro | TODOS os pares iguais — nunca colorir so um (parece "ja escolhido") |
| Estado terminal positivo (aceito, concluido, confirmado) | `Button` + `btn-3d-ok` | verde sucesso + check | SO apos a acao feita; nunca como CTA inicial |
| Incremento dentro de banner (adicionar N sessoes) | `Button` + `btn-3d` | verde-petroleo | vive dentro do `incentive-banner`; texto "Adicionar N sessoes" |
| Acao destrutiva (excluir, remover) | `Button` + `btn-3d` em tom vermelho | vermelho | pede confirmacao antes; nunca verde |
| Acao textual leve / inline (eu digito, editar, link) | botao texto + icone Lucide | muted -> ciano no hover | SEM relevo; sutil; nao compete com o CTA |
| Stepper (+ / -, setas de incremento) | par de `Button` quadrados | neutro | a DIRECAO concorda com a barra que controla (ver concordancia da frequencia, secao 3) |

### 4.2 Toggles e selecao de estado

| Intencao | Componente | Padrao | Regra |
|---|---|---|---|
| Liga/desliga uma opcao editavel | `Switch` | ToggleWell (`concave-3d` + `Label` ao lado, `px-3 py-2.5`) — Padrao 5/11 | sempre afundado no sulco; vale tambem no preview/Apresentacao |
| Status on/off so LEITURA (VITRINE, LIMITES) | StatusChip — Padrao 4 | slot fixo `concave-3d w-[72px] shrink-0` + LED | SEMPRE presente (nunca aparece/some): LED aceso = ativo; apagado + `opacity-70` = inativo |
| Selecionar 1 entre N (cenario, faixa) | cartao / `Button` `btn-3d-soft` | todos iguais; recomendado por MOLDURA + selo, NAO por cor de botao | a cor do botao nunca carrega "recomendado" nem "aceito" |

### 4.2.1 Historico de documentos clinicos

- Cada tipo de documento tem seu proprio `Switch` acessivel dentro de `ToggleWell`; o historico
  inicia fechado e so consulta o servidor depois de aberto.
- Erro de consulta e lista vazia sao estados diferentes; nunca esconder falha como "sem registros".
- Cada linha do historico mantem identidade, data e acoes alinhadas em colunas estaveis; em celular,
  as acoes podem quebrar para baixo sem sobrepor o nome ou o estado do documento.
- Abrir e baixar usam rota autenticada que revalida profissional, cliente e clinica; nao reutilizar
  link publico antigo nem token de arquivo sem prazo para o uso interno do Cockpit.
- "Reenviar" abre uma area secundaria por documento, sem disparo automatico; exige canal marcado,
  destinatario cadastrado e confirmacao explicita.
- O reenvio transmite o PDF ja emitido, sem gerar ou assinar outro arquivo; e-mail recebe anexo,
  WhatsApp e Telegram recebem link aleatorio com validade de sete dias.
- O historico de tentativas exibe canal, destino mascarado e estado fiel: aceitacao do provedor
  nunca deve ser apresentada como confirmacao de entrega.

### 4.3 Cor -> significado unico (nunca reaproveitar a cor para 2 sentidos)

| Cor | Significado UNICO | Onde aparece |
|---|---|---|
| Verde-petroleo cheio (botao) | acao primaria disponivel | `btn-3d` |
| Verde sucesso (+ check / LED verde) | estado terminal: aceito / concluido / dentro do alvo | `btn-3d-ok`, `paxter-led-green`, alerta "dentro" |
| Ciano | item ATUAL / foco / destaque | halos, anel de foco, barra acesa |
| Ambar | restricao / limite / atencao | `paxter-alert-amber`, `paxter-led-amber`, StatusChip de limite |
| Vermelho | excede / erro / destrutivo | `paxter-alert-red`, `paxter-led-red`, botao destrutivo |
| Neutro claro | acao secundaria / escolha em aberto | `btn-3d-soft` |
| Verde-petroleo em MOLDURA + sombra + selo | "recomendado para voce" (sem encher o botao) | cartao de cenario recomendado (Apresentacao) |

Regra-mae da cor: existem DOIS verdes e eles NAO se misturam — verde-PETROLEO cheio (`btn-3d`) =
acao primaria disponivel; verde-SUCESSO esmeralda cheio (`btn-3d-ok`) = aceito/feito. Recomendacao
NUNCA usa o verde-sucesso cheio: marca o recomendado por MOLDURA + selo em relevo, senao o cliente
acha que ja aceitou (decisao do CEO no redesenho dos cards de pagamento da Apresentacao).

### 4.4 Padrao 23 — Tipografia comum no Cockpit, fluxo proprio por ferramenta

- A tela autonoma de Prescricao no menu lateral e a referencia de tipografia,
  contraste, componentes e tratamento visual claro do Cockpit.
- Todas as abas usam Inter na operacao; EB Garamond fica em titulos, nomes e
  valores que pertencem a essa fonte; Lora continua exclusiva das perguntas de
  leitura da anamnese.
- Usar navy/ouro como cores de marca, relevo Paxter e tokens semanticos para
  texto, campos, bordas e estados. Nao levar texto claro de tema escuro para
  superficies claras.
- Cada ferramenta conserva sua organizacao funcional. A disposicao da Prescricao
  nao deve ser copiada para fluxos distintos; a mesma ferramenta dentro e fora do
  Cockpit deve manter a maior paridade possivel.
- Preservar o seletor de cliente ja estabelecido e seu modo atual de busca.
- Escopar ajustes ao conteudo do Cockpit; nao alterar estilos globais, selecao de
  cliente, autorizacao ou logica clinica por razao visual.

**Why:** em 01/11/2026, o CEO aprovou a tela autonoma de Prescricao como modelo
visual, mas escolheu manter a estrutura propria de cada ferramenta e preservar
o seletor de cliente atual.

**How to apply:** aplicar este padrao ao harmonizar as doze abas ativas do
Cockpit; reutilizar a tela original embutida quando isso preservar o fluxo e as
validacoes existentes.

### 4.4.1 Regua deslizante e acoes da identidade do Cockpit

- Usar o padrao da regua deslizante aprovado na terceira previa do Cockpit para
  os seus modos de visualizacao: mesmas ferramentas, ordem e identificacao clara
  da ferramenta selecionada. Quando nao couberem, todas continuam acessiveis.
- Editar cadastro e Pastas do Drive ocupam posicoes estaveis, alinhadas, com
  controles de tamanho uniforme. Sem cliente selecionado, as acoes nao operam.
- O atalho superior de protocolo nao compoe a nova proposta. A aba Protocolos e
  o acesso ao gerador permanecem; nao apagar ferramentas ou entradas do menu.
- Uma previa visual informa que suas acoes sao demonstrativas. Na integracao real,
  preservar os efeitos existentes, as permissoes e a identidade do cliente.

**Why:** em 08/11/2026, o responsavel aprovou a faixa deslizante do Cockpit 3 e
pediu alinhamento fixo das acoes, sem duplicar o atalho superior de protocolo.

**How to apply:** usar a mesma regua nas propostas e, quando o design for integrado,
nas visualizacoes reais do Cockpit, mantendo suas ferramentas e protecoes.

### 4.4.2 Cockpit — tecido contínuo e identificação do certificado

- O responsável escolheu o modelo B: tecido azul mais claro com risca de giz
  dupla igual à marcação de consulta, contínuo por trás do cabeçalho e da régua.
- O tecido alcança a borda do menu aberto ou recolhido, sem faixa branca.
  A régua mantém seu comportamento durante a rolagem; botões e abas não mudam.
- A área de trabalho preserva os temas claro e escuro e os controles reais.
- O certificado no Cockpit pertence ao médico autenticado e acompanha a
  identidade da própria conta, nunca a fotografia ou identidade do cliente.
- Um estado visual de certificado não substitui autorização e conferência do
  médico responsável pelo documento no momento de sua emissão.

**Why:** em 10/11/2026, o responsável escolheu o modelo B após relatar emenda
no tecido e espaço branco junto ao menu.

**How to apply:** usar uma pintura coordenada para a superfície e a régua
fixa; conferir menu aberto e recolhido, contraste e estados reais do certificado.

### 4.5 Padrao 24 — Formulários do Corpo Clínico e ações no rodapé

- A aba “Dados” é a referência visual para todas as abas do cadastro do profissional.
- Usar a mesma fonte operacional, escala de rótulo, caixa alta, contraste, campo `field-engraved`, espaçamento e guias de alinhamento; não criar uma segunda pele visual para senha, Google ou histórico.
- Campos de acesso permanecem organizados por assunto, mas sem painéis Concavos aninhados que não existam na aba “Dados”.
- A ação principal de salvar o profissional fica no rodapé inferior direito da janela, fora da área rolável.
- Ações independentes de identidade, senha e vínculo Google ficam no final do respectivo formulário, em uma linha alinhada à direita; não devem disparar o salvamento dos dados clínico-profissionais.
- A alternância de disponibilidade de agenda não significa permissão de login nem cargo administrativo.
- Reaproveitar os contratos e controles já existentes; mudança visual não altera credenciais, permissões, vínculos ou persistência.

**Why:** em 01/11/2026, o CEO identificou que a área de senha e Google parecia um formulário diferente e que os botões de salvar não estavam no rodapé inferior direito.

**How to apply:** usar este padrão ao alterar qualquer aba do diálogo de cadastro/edição do Corpo Clínico, em computador e celular.

### 4.6 Padrão 25 — Identidade da conta no rodapé do menu

- O rodapé do menu mostra a foto do perfil da própria conta autenticada; sem foto, mostra as iniciais da mesma pessoa.
- A foto vem do registro próprio do colaborador no Corpo Clínico/Perfil; nunca usar a foto do médico responsável quando for outra pessoa.
- O cartão claro em relevo usa texto navy escuro com contraste; ouro fica como detalhe de moldura, não como texto pequeno.
- Exibir nome e função/categoria em slots fixos; não deixar o CPF visível permanentemente no menu.
- Dados pessoais adicionais permanecem atrás da abertura explícita do cartão e mascarados por padrão.
- O título da área é neutro (“Minha conta”), pois o titular pode ser médico, outro profissional ou administrador não clínico.
- A categoria exibida descreve o cadastro; ela não concede nem prova autoridade administrativa ou clínica.

**Why:** em 06/11/2026, o CEO apontou baixo contraste no rodapé e pediu uma foto da própria conta, observando que o administrador pode não ser médico.

**How to apply:** reutilizar o registro autenticado em `/api/collaborator/me`, com iniciais como alternativa; manter foto, nome e função ligados à mesma pessoa, sem inferir privilégios.

### 4.7 Padrão 26 — Prévia de identidade em documentos

- Mostrar cabeçalho e rodapé lado a lado com os campos de identidade, com opção de ampliar e reduzir.
- Mostrar o símbolo recém-escolhido antes de salvar, centralizado sem distorção e com o padrão de cor do documento.
- Informar formatos aceitos e limite de tamanho junto ao botão de seleção; recusar fundo inadequado.
- Exibir contagem de caracteres, mas validar a largura física real com a fonte da prova, sem cortar texto.
- Diferenciar a ilustração aproximada da prova salva; identificar símbolos e dados de demonstração.

**Why:** em 07/11/2026, o responsável pediu uma forma simples de conferir alinhamento e proporção da identidade antes de salvar.

**How to apply:** usar este padrão ao configurar a identidade empresarial do Modelo 2B; não apresentar a ilustração como documento clínico aprovado.

Nota tecnica (relevo 3D vence Tailwind): as classes de relevo (`bevel-3d`, `panel-3d`, etc.) ficam
SEM `@layer` de proposito e por isso sobrepoem utilitarios `bg-*`/`border-*` do Tailwind. Para tingir
um bloco em relevo (ex.: alerta "dentro do alvo" verde) NAO adianta por `bg-emerald-50` — crie/use
uma classe unlayered companheira (ex.: `bevel-3d-ok`) que sobrescreve so `background`/`border-color`.

### 4.8 Padrao 27 — Selo de modalidade do local (Sede / Local externo / Online / Indefinido)

Atualizacao (correcao de cadastros): rotulos visiveis passaram a ser SEDE, LOCAL EXTERNO, ONLINE, INDEFINIDO (valores internos `sede`/`externo`/`online`/`definir` inalterados). SEDE deixou de ser navy chapado (lia como preto): agora navy claro `#e3e9f4` com texto navy. Estado ativo de botao bevel NAO usa mais `bg-primary text-primary-foreground` (o `bevel-3d` unlayered vence o fundo e sobra texto branco em face clara): usar `bevel-3d pax-escolha` com `aria-pressed` (ver Padrao 31).

Lei promulgada em 07/11/2026 para a tela LOCAIS DE ATENDIMENTO (`/cadastros/clinicas`).
- 4 estados, cada um com icone + cor fixa (fonte: `pages/cadastros/locais/locais-modo.ts`): SEDE = navy com texto ouro (Building2); OUTRO ENDERECO = ouro claro com borda ouro (MapPinned); ONLINE = azul claro com borda azul (Video); A DEFINIR = ambar (HelpCircle).
- O selo mora na ZONA 1 (barra superior) do card, ao lado do LED de ativo; nunca ao lado do nome. Resumo por modalidade no cabecalho da empresa usa os mesmos selos com contagem (contagem nao leva LED).
- Hierarquia: Empresa (painel recolhivel) > Estado > Cidade > Regiao; online e "a definir" ganham secao propria sem geografia.
- Filtro por modalidade = botoes bevel com `aria-pressed`; ativo = `bg-primary text-primary-foreground ring-2 ring-[#b8892b]` (nunca so mudar a cor do texto).
- Formulario: 3 botoes grandes (Presencial / Online / A definir) + Switch "O local fisico e o mesmo endereco da empresa" (aparece em Presencial e em Online; em Online o texto e "Usar o endereco da empresa como referencia"). Ligado: campos de endereco somem e o endereco da empresa e mostrado. Online guarda endereco so como referencia e pode ter "Observacao do local".
- Modalidade nunca e presumida: sem informacao = A DEFINIR.

### 4.8.1 Padrao 31 — Janela de altura estavel, legenda alinhada e resumo de slots fixos

Fonte: `pages/cadastros/locais/locais.css` (classes unlayered `.pax-*`).
- Dialogo de cadastro com secoes/abas: `DialogContent` recebe `pax-dialogo-fixo` (altura efetiva fixa `min(46rem, 100dvh - 2rem)`); cabecalho, barra de secoes e rodape `shrink-0`; so o miolo rola (`pax-dialogo-miolo` ou `TabsContent flex-1 overflow-y-auto`). Trocar secao nunca redimensiona a janela; o rodape com SALVAR fica sempre visivel.
- Cabecalho de dialogo de registro filho mostra SEMPRE o dono (ex.: "Empresa proprietaria") num insert concavo; nunca depender de o usuario lembrar o contexto.
- Filtro com legenda: UMA linha por significado (`pax-filtro-linha`): botao bevel de largura fixa a esquerda (mesma largura e altura em todas as linhas) + texto de ajuda a direita. Nada de chips em `flex-wrap` com legenda separada.
- Estado ativo de escolha bevel: `bevel-3d pax-escolha` + `aria-pressed`/`data-state`. Claro = face ouro clara + texto navy + anel ouro; escuro = face navy + texto ouro. Nunca texto branco sobre face clara.
- Resumo por categoria: `pax-resumo` com TODOS os slots sempre presentes na mesma ordem, inclusive contagem zero (`data-zero` so atenua). No celular os slots empilham em posicoes iguais (1 coluna); a partir de 768px viram colunas iguais. Rotulo nunca truncado com reticencias — se nao cabe, empilha.
- Cabecalho de pagina com acao principal: no celular a acao desce abaixo do titulo em largura total (`flex-col sm:flex-row`); nunca sobrepor o titulo.
- Toda variante tem `.dark`.

### 4.9 Padrao 28 — Aba "Agenda Google" no cadastro do local

Lei promulgada em 07/11/2026. Fonte: `pages/cadastros/locais/AgendaGoogleTab.tsx`.
- A agenda do Google e ESCOLHIDA numa lista da conta conectada (bevel com amostra da cor real, `aria-pressed`, ocupadas desabilitadas dizendo "Ja usada em: ..."), nunca digitada. O campo de ID na aba Contato e somente leitura.
- Papel da agenda (Local, Remoto, Externo, Pessoal, Geral) e obrigatorio e sempre confirmado pelo usuario; o nome da agenda apenas SUGERE.
- Cor e endereco vem do Google por acao explicita (caixa "Usar a cor" e botao "Preencher a aba Endereco"). O endereco so preenche o formulario, nunca salva sozinho; texto fora do formato "Rua, n - bairro, cidade - UF, CEP" nao e chutado.
- Importacao de .ics/link: SEMPRE em 2 passos. "VER PREVIA (NAO GRAVA NADA)" mostra tabela emoldurada (1a linha pastel) e so entao "CONFIRMAR IMPORTACAO DE N COMPROMISSOS". Eventos que o proprio sistema criou para sessoes de clientes aparecem separados e nunca sao importados.
- Enter no campo de link nunca submete o formulario do local.

**Why:** o CEO pediu cadastrar agendas dentro da tela do local, importar por arquivo ou link, e nunca triplicar compromissos.

**How to apply:** qualquer nova fonte de agenda (outra conta Google, outro formato) entra nesta aba com previa antes de gravar.

### 4.10 Padrao 32 — Vinculo empresarial do profissional (originario + ate 5 empresas)

Lei promulgada em 09/11/2026. Fontes: `pages/professionals/empresas-vinculo.tsx` e `pages/professionals/index.tsx`; regra no servidor em `api-server/src/lib/professional-empresas.ts`; spec em `specs/vinculo-empresas-profissional.md`.
- Posicao 1 = VINCULO ORIGINARIO: dropdown "Vinculo originario" na faixa Identidade da aba DADOS (`field-engraved`, obrigatorio no cadastro novo). E a unica porta para trocar a empresa de origem.
- Posicoes 2 a 5 (Secundaria, Terciaria, Quaternaria, Quinaria) = empresas onde tambem presta servico, na aba VINCULOS, em painel `panel-3d-sub` com as 5 posicoes SEMPRE presentes e na mesma ordem. A Principal e espelho somente leitura (`concave-3d` com cadeado e "Altere na aba Dados"); posicao livre sem anterior preenchida fica desabilitada com "—"; sem lacunas.
- Cada escolha salva na hora (indicador de carregando ao lado, nunca botao SALVAR escondido). Opcoes excluem empresas ja usadas; empresa inativa so aparece se ja estiver gravada; "— Remover este vinculo —" no fim da lista.
- Agenda so abre nas empresas da lista: a aba VINCULOS agrupa os locais POR EMPRESA (cabecalho com nome, selo da posicao e "liberadas/total agendas"); empresa sem local mostra "Nenhum local cadastrado nesta empresa."; nunca listar locais de empresa fora do vinculo.
- Remover (ou trocar) empresa que ainda tem agenda liberada = servidor recusa com 409 listando as agendas; a tela mostra o aviso inline (`role="alert"`) e nada some. A tela nunca desliga agenda sozinha.
- Card da lista: linha fixa com chip `concave-3d` da empresa originaria ("—" se vazio) + selo `bevel-3d` "+N" de empresas adicionais ("+0" quando nenhuma; `title` com os nomes).
- Apenas o dono da plataforma edita; os demais enxergam sem alterar. Erro do servidor sempre aparece com a mensagem real, nunca "Erro ao salvar" generico.

**Why:** o CEO pediu que cada profissional tenha empresa de origem e ate 5 empresas de atuacao, e que a agenda so abra nas empresas onde ele esta cadastrado (antes a aba listava os 26 locais de todas as empresas).

**How to apply:** qualquer tela que vincule profissional a local, agenda ou empresa (inclusive `cadastros/equipe`) filtra pelas empresas do profissional e repassa a mensagem de recusa do servidor.

### 4.11 Padrao 33 — Campo ligado: titulo Saliente, resposta Concava, legenda de origem

Lei promulgada em 11/11/2026 (pedido do CEO). Fontes: `components/CampoLigado.tsx` e `lib/legendas-origem-protocolo.ts`; aplicada em `pages/protocols/new.tsx` (Dados Gerais do lancador).
- Todo dado que NAO e digitado (vem de cadastro ou do Agenda Configuração) e mostrado como `CampoLigado`: titulo na placa Saliente (`bevel-3d`), resposta em poco Concavo (`concave-3d`), somente leitura.
- Legenda de origem: chip com LETRA + NUMERO no canto superior direito da placa e, em letra pequena logo abaixo, o caminho da tela/planilha de origem ("C3 = Cliente > Agenda de enfermagem"). Letras: C = cadastro do cliente, M = Agenda Configuração, E = Equipe. Codigo novo entra primeiro em `LEGENDAS_ORIGEM`.
- "Local de atendimento" NAO e campo separado: a agenda comporta o local (o endereco aparece dentro da resposta da agenda).
- Horario padrao nunca e digitado: vem do inicio do expediente (`agenda_windows`) da agenda. Regra: inicio mais cedo de cada dia; vale o inicio que mais se repete (empate = o mais cedo). Sem expediente cadastrado = mensagem em vermelho dizendo onde cadastrar; nunca um horario inventado.

**Why:** o CEO se perdia sem saber de onde cada dado vinha e o bloco antigo era texto corrido numa caixa so.

**How to apply:** qualquer tela que mostre dado ligado a outra tela/planilha usa `CampoLigado` com um codigo registrado.

### 4.12 Padrao 34 — Sub-cadastro em abas dentro da janela fixa (aba "Locais Externos" da empresa)

Lei promulgada em 11/11/2026 (pedido do CEO). Fonte: `components/empresa/LocaisExternosAba.tsx`, dentro de `pages/cadastros/empresas.tsx` (janela `pax-dialogo-fixo`).
- Cadastro filho NUNCA vira menu separado: vive como aba do cadastro pai. A aba tem DUAS visoes: lista (cartoes `bevel-3d`, botao "NOVO ...") e edicao.
- Edicao: faixa `panel-3d-sub` no topo com botao `btn-3d-soft` "Lista" (volta) + sub-abas `bevel-3d empresa-aba` (ativa navy/ouro, mesma pele do medico); miolo com rolagem propria (`overflow-y-auto`); rodape com nome do registro a esquerda e CANCELAR / SALVAR a direita.
- A janela NAO muda de altura ao trocar de aba ou de visao: o miolo rola por dentro (medido: 736 px em todas as abas).
- Enter dentro de campo e bloqueado (a aba mora dentro do formulario do pai). O rodape do pai troca para so "FECHAR" nessa aba.
- Mensagens usam o `useToast` do app (o Toaster do sonner NAO esta montado: `toast` do sonner nao aparece).

**Why:** o CEO quer cadastro filho dentro do pai, com cara do cadastro do medico e sem a janela pular de tamanho.

**How to apply:** qualquer sub-cadastro dentro de janela de cadastro copia esta estrutura (lista -> edicao com sub-abas, altura fixa).

### 4.13 Padrao 35 — Ativar/desativar por interruptor; excluir so com confirmacao do CEO

- Cartao de cadastro (empresa, local, local externo) NUNCA tem lixeira solta. Ao lado de "Editar" vai um interruptor
  (`Switch` dentro de `label.bevel-3d`, texto "Ativo/Inativo"; empresa: "Ativa/Inativa"). Reversivel, sem apagar nada.
- Item desativado fica na lista (opacidade reduzida, LED ambar, selo DESATIVADO) para poder ser reativado.
- Excluir, quando existir, e botao separado, so para o CEO (`isPlatformOwner`), habilitado so com o item ja desativado,
  abre dialogo que exige digitar o nome exato. O servidor valida de novo e apenas carimba (`excluido_em`), nunca apaga a linha.
- Desativar EMPRESA pede `window.confirm` (impacto maior); local e local externo desativam direto.

### 4.14 Padrao 36 — Dialogo de cadastro com trilho de abas (posicao alta, altura fixa)

Decisao do CEO (11/11/2026): abas internas "espalhadas" em varias linhas e dialogo que encolhia/subia ao trocar de aba.

| Regra | Como fica | Onde vive |
|---|---|---|
| Trilho = UMA linha | Retangulos Salientes (`bevel-3d`) de mesma altura (`4.25rem`), icone em cima + nome CURTO embaixo, `flex-nowrap`; em tela estreita o trilho rola de lado, nunca quebra | `components/ui/trilho-abas.tsx` (`TrilhoAbas`) |
| Grupos por assunto | Cada item tem `grupo`; entre grupos o respiro e maior (`ml-2`). Ordem = ordem de preenchimento (cadastro, fiscal, sistema, locais) | constante de abas da tela (ex.: `ABAS_EMPRESA`) |
| Aba ativa | Navy com borda dourada (`.empresa-aba[data-state="active"]`) | `index.css` |
| Altura FIXA | `pax-dialogo-fixo`: `min(52rem, 100dvh - 1rem)`, cabecalho e rodape fixos, so o miolo rola | `locais/locais.css` |
| Posicao ALTA | `top-2 translate-y-0` no `DialogContent` (nunca centralizado na vertical) — trocar de aba nao move nem encolhe o dialogo | tela |
| Cabecalho em 1 linha | Titulo + nome da entidade lado a lado (`flex-row items-baseline`), para sobrar altura ao miolo | tela |
| Largura | `w-[calc(100vw-1rem)] max-w-5xl` quando o trilho tem 8 ou mais abas | tela |
| Aba sem salvar proprio | Rodape mostra so FECHAR (aba de lista/consulta) | tela |

Anti-padroes: `TabsList` com `flex-wrap` (altura do trilho muda conforme a largura); rotulo longo no trilho
("Identidade dos documentos" vira "Identidade", o titulo completo vai no `title`); dado do cadastro mostrado
na FRENTE do card quando o lugar dele e uma aba interna (ex.: lista de locais da empresa foi para a aba "Locais").
Teste de aceite: mesmo `top` e mesma altura do dialogo em TODAS as abas, em 1024x576 e 1440x900.

### 4.15 Padrao 37 — Cadastro "bater o olho" (TOC + TDAH): titulo Saliente, contador, selo por aba

Pedido do CEO (11/11/2026): "os titulos tem que estar em up bevel" e "bater o olho e ja extrair a informacao".
Erro que gerou o padrao: titulo de secao em texto solto com filete (`Divider`) dentro do cadastro — viola o Padrao 3.

Base de pesquisa (validada em design de formularios e acessibilidade cognitiva): proximidade e agrupamento (Gestalt),
posicao FIXA de cada elemento (memoria espacial), feedback de progresso sem precisar procurar (visibilidade do estado do
sistema, Nielsen), uma coluna de leitura com rotulo acima do campo, divulgacao progressiva (so a aba aberta).

| Camada | Regra | Componente |
|---|---|---|
| 1. Cabecalho | Titulo do dialogo em placa Saliente (`bevel-3d`) + NOME da entidade em negrito MAIUSCULO + #id + CNPJ em mono; a direita, contador do cadastro inteiro ("CADASTRO PREENCHIDO 18/31") | `ResumoCadastro` |
| 2. Trilho | Uma linha (Padrao 36). Cada aba de cadastro tem SELO no canto: circulo verde com check = completa; circulo ambar com numero = quantos campos faltam. Abas sem campo contavel (lista, consulta, opcionais) ficam sem selo | `TrilhoAbas` com `pendencias` |
| 3. Secao | Titulo SEMPRE em placa Saliente (altura `h-7`, MAIUSCULO, icone Lucide a esquerda, cor primary); filete fino leva o olho ate a direita; legenda curta opcional ("para a NF-e; pode ser igual ao comercial"); contador `n/total` num slot Concavo de largura fixa (`w-[4.5rem]`), verde com check quando completo, ambar quando parcial, cinza quando zero | `PlacaSecao` + `ContadorPreenchido` (`components/ui/placa-secao.tsx`) |
| 4. Campo | Rotulo `.lbl` acima, campo gravado (`field-engraved`) abaixo; campos curtos (nome fantasia, razao social, bairro, cidade) lado a lado na grade, campo longo ocupa a linha | tela |

Regras duras:
1. Titulo de secao NUNCA e texto solto; sempre placa Saliente. `Divider` so serve para separar listas na tela principal.
2. Titulo curto na placa (ate 3 palavras); explicacao longa vai na legenda a direita, nunca dentro da placa.
3. Contador de preenchimento usa Check/numero e cor do texto — NUNCA LED (LED em contagem e proibido, Grade Imaginaria).
4. O criterio "campo conta para o selo" fica numa tabela unica (`SECOES` + `SECOES_DA_ABA`); campo opcional (complemento, zona, apelido, slug) nao entra. Integracoes sao opcionais: sem selo.
5. Contadores usam `useWatch` dentro do proprio componente: digitar nao re-renderiza o formulario inteiro.
6. Placa dentro de grade usa `col-span-full` (ja embutido); um titulo preso numa celula da grade desalinha tudo.
7. Slot do selo e do contador e fixo: nada aparece/some e desloca vizinhos.
Aceite: abrir cada aba e, sem rolar, saber (a) qual empresa, (b) qual aba, (c) quantos campos faltam por secao e por aba.

### 4.16 Padrao 38 — Classificacao por clique (nada digitado) e Padrao 39 — inativas no proprio grupo

Pedido do CEO (11/11/2026): "eu nao quero digitar; deixe os tipos disponiveis para eu so clicar, em up bevel, e ao lado a explicacao".

| Parte | Regra |
|---|---|
| Escolha por clique | Todo dado que e uma lista fechada (categoria, porte, grau, CNAE) e uma COLUNA de botoes Salientes (`bevel-3d pax-escolha`) um sobre o outro; nunca `Select`, nunca campo de digitar. Largura do botao fixa (`15.5rem`), altura minima `h-12` |
| Estado | Nao escolhido = Saliente. Escolhido = AFUNDADO em ouro (`aria-pressed="true"`, classe `pax-escolha` em `locais/locais.css`). Clicar no escolhido desmarca, exceto dado obrigatorio (CNAE) |
| Explicacao | Ao lado de cada botao, num poco Concavo da mesma altura. Linha escolhida: texto forte + barra ouro a esquerda; as demais em cinza. A explicacao diz o que a opcao SIGNIFICA, nunca repete o rotulo |
| Eixos | Cada eixo (um assunto) tem placa Saliente de titulo + contador `0/1` ou `1/1` (Padrao 37). Ordem: do mais amplo para o mais especifico |
| Resumo no topo | Faixa fixa (`sticky top-0`) com um chip por eixo mostrando a escolha atual ("nao escolhido" em ambar): da para ler a classificacao inteira sem rolar |
| Valor fora da lista | Dado antigo que nao esta na lista aparece como linha escolhida "Outro: ..." com aviso; nunca e apagado nem convertido em silencio |
| Nunca supor | Cadastro novo nasce SEM escolha (nada pre-marcado). Empresa antiga sem valor mostra "nao escolhido" |
| Papel x classificacao | O papel no sistema (empresa independente x espelho Genesis) e uma FAIXA informativa, nunca uma opcao de tipo. Genesis = espelho do Instituto Padua: classificacao desabilitada, nada gravado |
| Dados da aba principal | Onde a classificacao aparecia como `Select`, fica so um resumo somente leitura (titulo Saliente + resposta Concava) com o botao "Abrir classificacao" |

Implementacao: `pages/cadastros/ClassificacaoEmpresa.tsx` (eixos em `EIXOS_CLASSIFICACAO`; para criar outro eixo, acrescentar la).
Valores espelhados no servidor (`validarClassificacao` em `routes/empresas.ts`): mexeu num, mexa no outro.

**Padrao 39 — empresa inativa fica no proprio grupo.** Em lista agrupada (cidade, zona), item desativado NAO vai para o fim da pagina:
fica no mesmo grupo, depois dos ativos (se o grupo tem varias zonas, num bloco "Inativas de <grupo>" ao fim do grupo), com opacidade reduzida
e interruptor "Inativa". Um interruptor no topo da lista, "Mostrar inativas (n)", esconde todas de uma vez (padrao: ligado, para nada "sumir").

### 4.17 Padrao 40 — Tela de cadastro minimalista: texto escrito, linha vertical, sem simbolo e sem contador

Pedido do CEO em 11/11/2026 ("eu nao gosto de simbolozinhos; eu gosto do escrito"). Vale para Empresas, Locais e todas as subtelas.

1. **Zero simbolo.** Placas, cartoes, botoes e abas levam so texto. Unicos simbolos permitidos: `+` e `−` do controle de sanfona. Excecao: logotipo real da empresa no vidro `.vidro-logo` (quina de 6px, igual a foto de perfil, nunca bolha). Sem logotipo real, o vidro mostra as iniciais escritas, nunca um icone.
2. **Zero contador.** Nada de "N ativas", numerozinho em chip, "n/total" nem selo numerico em aba. Isto SUBSTITUI os contadores n/total e os selos de aba do Padrao 37 e a contagem do Padrao 38. Tambem nao exibir `#id` nem LED de status em cartao.
3. **Dado = `JanelaDado`.** Janela Concava com rotulo escrito (9px maiusculo) numa coluna fixa de 6,25rem + valor; todos os rotulos ficam na mesma linha vertical imaginaria. Mostrar so os dados que existem.
4. **Titulo = `PlacaTitulo`.** Placa Saliente de largura unica (18rem), texto maiusculo, sem icone, sem clique. `PlacaSecao` = placa + linha fina + dica escrita opcional.
5. **Grupo (cidade, empresa, painel recolhivel) = `BarraGrupo`.** UMA peca Saliente so, sem divisoes internas: titulo a esquerda e `+`/`−` no extremo direito; a barra inteira e o botao (`aria-expanded`). Fechado ou pressionado = afundado (insert bevel). Painel recolhivel (ex.: Codigos das empresas) usa a MESMA barra, fica no fim da lista e leva uma frase escrita dizendo para que serve. Corpo abre/fecha com `SanfonaVertical`.
6. **Sem subdivisao de cidade.** Uma cidade e UM grupo (grade unica); nao criar placas de zona/bairro ("Centro") nem placa "Inativas": inativas ficam esmaecidas depois das ativas.
7. **Selecao = insert bevel.** Aba ou botao escolhido fica AFUNDADO (gradiente claro, sombra interna forte, borda dourada) e NUNCA troca para azul/navy (`.empresa-aba` em index.css). Escolha de classificacao continua afundada em ouro (`.pax-escolha`).
8. **Interruptor = `ChaveOuro`.** Trilho dourado quando ligado (igual ao toggle "liberado" da Governanca); substitui o `Switch` azul nas telas de Empresas e Locais. Item protegido (Instituto Padua) fica desabilitado, com explicacao em `title`, sem cadeado.
9. **Botoes so com texto**: "EDITAR", "VER EQUIPE", "ABRIR TODAS AS CIDADES".

Componentes: `components/ui/placa-titulo.tsx`, `placa-secao.tsx`, `barra-grupo.tsx(+css)`, `janela-dado.tsx`, `chave-ouro.tsx(+css)`, `sanfona-vertical.tsx`, `trilho-abas.tsx`. Classes 3D sao UNLAYERED: sobrescrever raio/fundo exige CSS proprio tambem fora de layer.

## 5. Console de Orcamento (referencia viva)

- `pages/orcamentos/novo.tsx` — Montagem (apresentacao). Banner de desconto: titulo
  Saliente no topo; leituras AGORA/META (Bevel grosso + LED; Concavo com % em cima e sessoes
  embaixo); botao 3D; barra de evolucao horizontal (TierTrack) pulsando a luz por detras da faixa atual.
- `pages/orcamentos/parametrizacao.tsx` — Parametrizacao (referencia viva dos Padroes 3 a 7).
  Titulos em `BlockTitle` (placa Saliente por bloco); "Descontos e Plano" em dois sub-paineis
  empilhados; "Desconto por Volume" explicado em `ExplainRow` empilhados; catalogo com nome/tipo
  em `field-engraved` e sinais `StatusChip` (VITRINE/LIMITES) em slot fixo; toggles em
  `ToggleWell`. `TierEditor` define as faixas; "Numero de faixas" gera/encurta N inputs de %.
- A dose EXIBIDA vem do catalogo; a dose SALVA vem de `r.dose`. Diferenca proposital.
- `Apresentacao` reidrata `itemVolumeTiers` do catalogo por `catalogId` (snapshot do
  orcamento nao persiste override de faixas).

## 6. As tres telas-mae (peles de layout do sistema)

Decisao do CEO (23/06/2026): o sistema tem TRES layouts-mae ("peles"). Toda tela nova NASCE de uma
delas — nunca um layout avulso. O motor 3D skeuomorfico e a marca sao os mesmos nas tres; o que muda
e O PUBLICO (quem usa) e o AMBIENTE (claro/escuro, densidade). Nomear cada tela e conceitua-la AQUI
e pre-requisito para construir/redesenhar qualquer pagina.

| Nº | Nome OFICIAL | Apelido (entre parenteses) | Quem usa | Ambiente |
|---|---|---|---|---|
| 1 | layout do sistema interno | (Console) | equipe que OPERA (medico, enfermagem, administrativo) | sidebar navy fixa + conteudo claro; alta densidade operacional |
| 2 | a denominar (proxima) | — | cliente/paciente (externo) | claro (anamnese clara) |
| 3 | a denominar | — | cliente/paciente (externo) | escuro (anamnese escura) |

### 6.1 Tela 1 — layout do sistema interno (apelido: Console)

REFORCO (CEO 23/06/2026): o nome OFICIAL desta tela e **"layout do sistema interno"**. A palavra
**"Console" e SO um apelido informal, sempre entre parenteses** — nunca usar "Console" como nome
oficial nem batizar a tela so de "Console".

| Atributo | Definicao |
|---|---|
| Quem usa | A equipe que OPERA o sistema (medico, enfermagem, administrativo, financeiro) — nunca o cliente |
| Estrutura | Sidebar navy ESCURA fixa a esquerda (lockup PAXTER puro no topo + menu) + area de conteudo CLARA a direita |
| Densidade | ALTA — painel operacional com muitos KPIs, cards, listas e tabelas |
| Tom de cor | Navy (sidebar) + creme/branco (conteudo); ouro SO na marca; relevo 3D skeuomorfico (a essencia) |
| Exemplos vivos | "Painel de Controle / Visao geral operacional"; Dashboard; Console de Orcamento (secao 5) |

## 7. Linha vermelha (nao cruzar)

- Nao alterar `/api/budgets/calculate` nem o payload de `salvar()` por motivo estetico.
- Nao trocar cantos quadrados por arredondados infantis.
- Nao remover o relevo 3D dos paineis/sub-paineis — e a essencia.
- Ao mexer em classe 3D, mexer so no render (cor/sombra/forma), nunca na logica de dados.

### 4.18 Padrao 41 — Cartao de AGENDA (um desenho, duas telas)

Agenda e local de atendimento sao coisas distintas. O cartao de agenda e o MESMO componente
(`components/CartaoAgenda.tsx`) na Agenda Configuracao (tecla da lista) e no cadastro interno da empresa (aba "Agendas", nunca "Locais").

1. Vidro de cor (`VidroCor`) a esquerda; a cor e UMA so (`agenda_resources.color`, espelhada no local ligado pelo servidor nos dois sentidos).
2. Tres linhas, titulo e valor lado a lado, SEM quebra de linha (valor longo corta com reticencias, o texto inteiro vai no title):
   "Agenda profissional" + categoria gravada; "Forma" + Sede / Online / Outro local; "Título agenda" + nome livre.
3. Titulos em EB Garamond semibold discreto (13px) numa coluna de largura fixa (7rem) para os valores alinharem na vertical; valores em Inter medium 10,5px maiusculo. Nada de negrito pesado.
4. Sem categoria gravada = "categoria pendente" (nunca deduzir do nome). A palavra "remoto" nao existe mais.
5. Na Agenda Configuracao a coluna da lista tem 400px (lg) e 520px (xl) para o titulo mais longo caber inteiro.
6. Nenhum texto dessas telas chama a agenda de "local": local e o endereco fisico (aba Externos); agenda e agenda.

### 4.19 Padrao 42 — Barra congelada da Agenda (comandos + faixa de agendas + cartao rapido)

Telas de agenda com muito controle seguem UM bloco congelado no topo (`.ag-congelada`, `pages/agenda/BarraAgenda.tsx` + `agenda-barra.css`).

1. Linha de comandos estreita (36px): seta anterior, periodo (2 linhas: "09 — 15 NOV 2026" + "Esta semana"), seta proxima, Hoje, segmentado Dia/Semana/Mes (Concavo com o ativo Saliente), forma de exibir, ICS e Google so com icone e dica, e "Novo agendamento" em `btn-3d`.
2. "Hoje" fica apagado (`btn-3d-soft`) quando ja estamos no periodo atual e ganha destaque quando nao estamos.
3. Faixa de agendas = UMA barra continua (`.ag-trilho`, Concavo) com um BOTAO RETANGULAR EM RELEVO (`bevel-3d`, `.ag-chip`) por agenda. Esquerda, 2 linhas: SO a categoria profissional tirada do campo da agenda ("Médico", "Enfermeira", "Biomédico"), maior e em negrito, e embaixo o nome da agenda MENOR, em 1 linha, sem repetir a categoria ("MEDICO - CAIO - SEDE" vira "CAIO - SEDE"; o nome inteiro fica na nuvenzinha). Canto direito: PORCENTAGEM de ocupacao (peca `Percentual` do Numeral, EB Garamond) com a sigla "OCUP" minuscula embaixo. Rodape: barrinha delgada de VIDRO ACETINADO (`.ag-vidro`) na cor da agenda. NUNCA faixa colorida na lateral (CEO reprovou). Desligada = afundada (`concave-3d`). Dois cliques = so esta.
3.1. Ocupacao = vagas ocupadas / vagas previstas no periodo exibido (GET /agenda/ocupacao). 100% = porcentagem em ambar. Sem janela, Google ou falha = travessao (nunca zero inventado). A antiga barrinha "OCUPADO 4/6" acima do botao foi RETIRADA a pedido do CEO.
3.15. Nuvenzinha (hover): pequena, TRANSLUCIDA (blur), `pointer-events:none`, ancorada no CANTO INFERIOR DIREITO do botao (nunca sobre as outras agendas). Abre em ~40 ms, fica ~2 s e esvanece em ~1 s; mexer o mouse de novo reabre; TIRAR o mouse NAO a fecha (ela segue o proprio tempo). Fica ~14 px abaixo do botao. Conteudo com titulo por linha: nome inteiro da agenda, Atendimentos (algarismos: "38 atendimentos"), Ocupacao ("4 de 6 vagas", SEM porcentagem: ela ja esta no botao), Tempo ("30 min"), Endereco (so agenda presencial da SEDE, atual da empresa, ou local externo que tenha endereco proprio; online e home care nunca) e Profissional (ou "Agenda compartilhada"). A categoria nao repete (ja esta na linha 1). Sem vagas = "0%", nunca travessao. Espessura do vidro aprovada: 0,72 rem.
3.2. O aviso de agendas ocultas ocupa espaco FIXO (`.ag-ocultas`): aparecer ou sumir nunca desloca os botoes.
4. "+" e "−" na ponta direita (`bevel-3d`, 34px) maximizam/minimizam: maximizado vira gaveta (`.ag-gaveta`, `panel-3d-sub`) por cima da grade, com grupos, "So esta", Mostrar todas e Limpar selecao; Esc fecha. Nasce minimizada em tela e celular.
5. No celular o bloco ocupa 3 linhas (periodo, comandos, agendas); "Novo agendamento" vira so "+" (texto fica para leitor de tela).
6. Cartao rapido (`CartaoRapido.tsx`): so de passar o mouse num atendimento abre um quadro `panel-3d` com nome do paciente (EB Garamond), horario, agenda, profissional, local e as aplicacoes (ou "Sem aplicacao nesta visita"); fecha ao sair. No toque nao abre sozinho. Compromisso do Google mostra so titulo, agenda e horario, nunca a descricao.

RESUMO EM 1 LINHA: design Paxter = paineis 3D skeuomorficos, Saliente para a conclusao e
Concavo para o dado, cores verde-petroleo/ciano, cantos quadrados, fluxos com setas — so
apresentacao muda, o motor nunca.


### Padrao 43 - Cadastro com campo de apelido + previa do botao (Agenda Configuracao)
1. Nome da agenda nao muda (referencia do Google): campo com linha pequena embaixo "Referencia do Google".
2. Apelido = "o nome que aparece na segunda linha" do botao; ja vem sugerido do nome (tira "AGENDA" e a profissao) e respeita o que a clinica digitar; vazio volta a sugestao. Cada clinica escolhe o seu (multiclinica).
3. Previa do botao (PreviaBotaoAgenda) usa as MESMAS classes do botao real (ag-chip): cor + apelido + profissao ficam visiveis ao escolher. Campos empilhados, alinhados, com linha de altura fixa embaixo.
4. Nuvenzinha sem titulo (nao repete o botao), 2 colunas, endereco na linha inteira embaixo; ~2 s.

### Padrao 44 - Grade da Agenda: folhinha de dia, compromisso em up bevel, cantos limpos
1. Cabecalho do dia = folhinha retangular de quinas quase retas (3px), sem aparencia de botao: faixa azul-marinho clara e alta com o MES, corpo creme com numero e dia da semana por extenso; HOJE = moldura dourada dupla em relevo, nunca circulo escuro.
2. Compromisso = tom pastel da cor da agenda + moldura fina da MESMA cor + relevo para fora (luz no topo, assentamento embaixo). Faixa lateral ("giz") proibida. Google = mesma moldura + hachura fina.
3. "Agora" e o som moram no canto superior esquerdo da grade (coluna das horas), sem linha propria; a faixa de cima so existe quando ha proximo atendimento.
4. Barra de agendas: sem contador "N de N" e sem indicador de ocultas; botao apagado ja mostra o que esta desligado; "Mostrar todas" fica no painel do +.

### Padrao 45 - Volante por toque (Meus Jogos)
1. Dezena = botao redondo de no minimo 44 x 44 px (classe mj-bola), grade auto-fill sem rolagem horizontal; marcada = aro dourado + miolo dourado afundado + selo de visto no canto (nunca so cor), aria-pressed e foco visivel.
2. Volante dentro de um poco concavo (concave-3d); faixa de selecao fica em painel-3d-sub fixada acima da barra inferior: dezenas marcadas, quantidade, texto de ajuda e preco em EB Garamond. Preco vem sempre do servidor; sem preco oficial = "—".
3. Resultado sorteado = bola dourada pequena (mj-bola-resultado), so leitura. Estado de pedido = linha do tempo de 5 passos com icone + rotulo + texto para leitor de tela.
4. Acoes em 2 colunas (Limpar/Aleatorio, Favorito/Ao pedido), alvo minimo 44 px; confirmacao em duas etapas com texto claro; botao desativado mostra o motivo escrito ao lado.

### Padrao 46 - Fotos de evolucao corporal (Area do Cliente + Comparador do Cockpit)
1. Envio (celular): 4 cartoes concavos em 2 colunas (Frente, Costas, Perfil esquerdo, Perfil direito), cada um com silhueta guia (componente Silhueta), texto de como posar e botao btn-3d-soft de 44 px; guia "Como tirar as fotos" recolhivel em bevel-3d; consentimento em caixa de 20 px.
2. Historico = um poco concavo por data (DD/MM/AAAA, ouro), 4 miniaturas 3:4; vaga sem foto mostra "—", nunca espaco em branco.
3. Comparador (modal panel-3d, maximizavel): abas de angulo (bevel-3d ativo), chips de data btn-3d-soft/bevel-3d com "n/4 fotos", modos Lado a lado / Cortina / Transicao, grade ouro com linhas ciano de cabeca e pes; data sem foto no angulo fica desabilitada com "—".
4. Foto corporal so aparece por rota autenticada (blob local temporario); nunca por endereco publico.

### Padrao 47 - Tela sobre tecido risca de giz + esteira horizontal retratil (Pedidos dos Clientes)
Toda tela NOVA nasce assim. Definido pelo CEO em 20/11/2026.
1. **Fundo = tecido risca de giz de ponta a ponta**: envolver a pagina em `<div className="pm-tecido">` (`pages/pedidos-medicos/pedidos-tecido.css`; mesmos valores do `--cc-fabric` do Cockpit: claro creme com giz dourado, escuro azul com giz platina). Sangra sobre o padding do Layout (margem negativa) e usa `background-attachment: fixed`: nunca aparece faixa branca ao expandir.
2. **TUDO dentro de painel flutuante**: `panel-3d` (bloco), `panel-3d-sub` (cartao interno), `concave-3d` (janela de dado/area afundada). Nada solto no tecido.
3. **Linha de producao = esteiras horizontais retrateis**: cada esteira e um `panel-3d` com `BarraGrupo` (+/-). Fechada vira faixa estreita vertical (`pm-esteira-fechada`); aberta ocupa o espaco ao lado. A ultima aberta vai primeiro (`order-first`).
4. **PROIBIDO retangulo colorido solto** (vermelho/verde/azul de "etapa"). Status = sinal discreto: `bevel-3d` + texto (`pm-pendente` para pendente). Paleta so navy/ouro/creme.
5. **Interruptor = `ChaveOuro` dentro de `concave-3d`**, com frase dizendo o que liga/desliga e o efeito. Nunca toggle feito a mao.
6. **Linguagem clara**: verbo que o leigo entende ("Enviar orcamento ao cliente"), nunca "Publicar". Cada bloco diz em 1 frase para que serve.
7. Secoes secundarias: `BarraGrupo` + `SanfonaVertical` dentro do painel.
Referencia viva: `pages/pedidos-medicos/FilaPedidos.tsx` e `index.tsx`.

### Padrao 48 — Sinapse clínica: polos, códigos e condução pendente

Fonte: tela Sinapses Clínicas. Aplicar quando uma tela mostra perguntas ou sinais
ligados a saídas de catálogo, sem confundir desenho do vínculo com aprovação clínica.

1. **Faixa horizontal do neurônio:** pergunta/código à esquerda, destino/código à
   direita e fio no centro. As extremidades recebem mais largura que o centro; o
   centro mantém fundo branco nítido e espaço suficiente para distinguir os fios.
2. **Código completo nos dois polos:** mostrar o código integral, como `C-GER03` e
   `EXA-12`, não apenas a sigla. O nome completo fica visível na sanfona e também
   pode ser lido ao apontar o mouse; o controle precisa conservar nome acessível
   por teclado e toque.
3. **Condução tem estados diferentes:** fio contínuo representa ligação ativa;
   fio tracejado representa proposta ainda pendente. Proposta não acende simulação,
   não entra na contagem de ligações ativas e não alimenta nenhum motor clínico.
    Ligação ativa cujo destino esteja vazio, inativo ou ausente não é condução real:
    permanece visível com fio vermelho tracejado e rótulo “sem saída”, mas não acende
    simulação nem pode ser criada, aprovada, clonada ou reativada.
4. **Sanfona vertical:** cada correspondência pode abrir para mostrar código,
   nome, eixo de origem, justificativa da proposta e ações de revisão. “Aprovar” e
   “Recusar” só aparecem para propostas; recusa preserva o registro.
5. **Carga inicial auditável:** a carga é idempotente, mantém as ligações ativas,
   ignora códigos ausentes e não escolhe destino por mera semelhança quando o
   catálogo não oferece correspondência clara. Itens sem ligação permanecem
   visíveis com motivo escrito.
    Ao abrir, destacar uma pergunta ligada para que a corrente seja legível; deixar
    os outros fios disponíveis, mas visualmente discretos.
6. **Pele:** usar o padrão Paxter de painel Saliente/Concavo, tecido claro e navy/ouro.
   Não usar retângulos coloridos soltos; cor de categoria identifica o fio, enquanto
   o estado pendente é identificado por tracejado e texto.
7. **Conexão por dois pontos no modo de edição:** clicar no ponto do polo de origem
   ancora o fio; após soltar, ele continua seguindo o ponteiro. Clicar no ponto da
   saída conclui a ligação. Escape cancela; começar por outro ponto de origem
   reinicia o fio. Preservar o arraste para quem preferir esse gesto.
8. **Confirmação da corrente:** somente após o servidor confirmar a gravação, o fio
   acende com um brilho breve e a relação fica selecionada e visível. Erro, sessão
   recusada, duplicidade ou destino inválido nunca recebem brilho de sucesso. A
   animação respeita `prefers-reduced-motion`; no celular, cada ponto tem alvo de
   toque mínimo de 40 px.

9. **Aprovado pelo CEO em 24/11/2026 (Sinapse Clinica):** titulo da tela "Sinapse Clinica";
   faixa inferior "Mapa das ligacoes" (antes "sanfona"), linha por correspondencia em grade fixa
   (codigo em janela concava, nome, Excluir, slot de Confirmar); contadores como fichas;
   termostato fino (15 px, trilho concavo e botao saliente, 3 px da borda, dentro da moldura,
   sem passar por baixo do vidro); legenda de fios Ativas/Propostas/Sem saida em up/afundado;
   fio e pino na cor do bloco da pergunta; pino quadrado vazado com respiracao suave (so em foco);
   duas pancadas no pino de origem armam, uma na saida liga e continua armado, duas pancadas no
   vidro ou Esc desarmam; balao do fio e aviso junto ao mouse; seta de menu em cada saida abre o
   cadastro (substancias com dose alinhada, tomadas em andares, via/apresentacao lado a lado,
   observacao embaixo); vidro puro sem moldura. Vale a Lei 0.2 em tudo isso.

**Why:** o responsável quer enxergar a relação pergunta→saída como um neurônio
conduzindo corrente, com correspondências legíveis e editáveis, sem ligar propostas
não revisadas ao funcionamento clínico.

**How to apply:** preservar os polos e a sanfona em telas semelhantes; separar
visualmente dados ativos de propostas e manter a condução clínica bloqueada até
aprovação explícita.

### Padrão 49 — Visões da Plataforma: perfil visual e clínica de referência

1. O acionador exclusivo do CEO usa a mesma largura útil, altura de 32 px e margens do campo de busca da barra lateral. No menu recolhido, mantém alvo de 32 px e nome acessível por tecnologia assistiva.
2. Abre um diálogo pesquisável com quatro eixos separados: categoria oficial da empresa, especialidade oficial, clínica e perfil visual. No monitor, os eixos ficam lado a lado; no celular, empilham sem rolagem horizontal.
3. Categoria, especialidade e clínica vêm de dados reais autorizados. Uma empresa em várias categorias aparece nos grupos correspondentes, mas cada empresa aparece uma vez no resultado filtrado.
4. Clínicas ativas aparecem antes das inativas. Inativas ficam em grupo próprio, com situação escrita e indicação de consulta; clínicas arquivadas e a organização proprietária não entram na lista.
5. O perfil visual continua usando a simulação já existente: muda apenas a apresentação do menu; a autorização real continua no servidor. A categoria/especialidade da empresa nunca vira profissão ou cargo do profissional.
6. A clínica escolhida fica identificada como **referência visual**, em memória da sessão do CEO. Ela não troca `tenantContext`, não altera dados, não muda permissões e não alimenta consultas de outros módulos. “Todas as clínicas” limpa somente a referência.
7. A rota do diretório exige autoridade global do CEO, retorna só identificador, nome, situação e classificação oficial, e envia `Cache-Control: no-store`. A interface consulta com `cache: no-store`, cancela resposta atrasada e limpa a seleção quando muda a sessão.
8. Carregamento, erro, nova tentativa e ausência de resultados são estados distintos. Não apresentar lista fixa de clínicas nem reaproveitar resultado antigo após falha ou troca de sessão.
9. A escolha usa botões semânticos com estado pressionado visual Concavo e foco visível. O texto selecionado permanece legível: navy no tema claro e ouro no escuro. O diálogo aceita Tab, Enter/Espaço e Escape; alvos de toque no celular têm no mínimo 40 px.

**Base de acessibilidade consultada:** W3C Web Accessibility Initiative, Authoring Practices Guide — padrão Combobox e listas agrupadas: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/ e https://www.w3.org/WAI/ARIA/apg/patterns/listbox/examples/listbox-grouped/.

**Why:** a barra lateral precisa permitir comparação visual rápida sem sugerir que uma escolha de interface alterou a identidade, a autorização ou o isolamento de dados.

**How to apply:** reutilizar este padrão para qualquer seletor de contexto visual exclusivo de administradores; uma troca operacional de clínica exige autorização e contexto reais no servidor, fora deste padrão.

## Gráfico de linha com faixas
Antes de criar ou mexer em qualquer gráfico de linha (Pulso, antropometria, exames), ler `references/grafico-linha-faixas.md`: espessura, faixas, quadradinho preto vazado e setas vêm de `graficoPadrao.ts`.

## Regras da tela Sinapse (acrescentadas em 24/11/2026)
1. Botão apertado mantém a aparência de apertado e o texto nunca muda; botão não muda de lugar (Lei Diamante do Lugar Fixo).
2. Títulos de painel ficam na mesma linha, em faixas Salientes separadas; botões de minimizar, maximizar e demais ficam no extremo direito do painel de título.
3. Cor de seleção aparece só em quadradinho de vidro (`.sinapse-vidro-cor`), nunca pintando linha ou painel. Quadradinhos ficam na face medial (virados para o centro), espelhados nos dois lados.
4. Fileiras de chips deslizantes: centralizadas, sem setas; bordas esmaecidas e fio fino arrastável embaixo mostram que há mais a rolar.
5. Brilho (neon) sempre discreto; pontas de fio quadradas; o fio nasce dentro do quadradinho do pino e atravessa a abertura da moldura (nunca rabicho pré-desenhado).
6. Legenda em vidro "picado" conforme o tipo da linha, com picado leve; o picado do fio dentro da craniotomia não muda.
7. Craniotomia: três controles fixos (alongar na vertical em 3 níveis, alargar na tela inteira, tela inteira); clique no fio solta um cometa de luz.
8. Fundo da faixa: forro claro de risca de giz (`leva-fabric`), com o conteúdo em `relative z-[1]`.

### Padrão 50 — Wordmark de produto PAX: desenho fixo e metais 3D

Este padrão define imagens editáveis de novas marcas com prefixo PAX. Ele não substitui a arte oficial de nenhuma marca já aprovada.

1. **Fonte dos desenhos:** usar os alfabetos transparentes extraídos e preservar os arquivos de origem. A reconstrução dos defeitos da cursiva foi expressamente autorizada pelo responsável; estimar pixels não equivale a recuperar com exatidão os dados perdidos. Não acrescentar ornamentos às letras.
2. **Máscara única:** ouro e aço devem partir da mesma máscara alfa raster. Trocar acabamento não pode trocar fonte, contorno, avanço, espaçamento, escala, alinhamento, dimensões nem geometria 3D. Fontes CSS não substituem os alfabetos.
3. **Composição:** `PAX` geométrico + complemento cursivo, em campos separados, na mesma linha de base. Cada trecho escolhe seu próprio alfabeto.
4. **Altura:** maiúscula geométrica de 160 pixels; 120 e 240 pixels são variações proporcionais. Na composição, maiúscula cursiva a 62%; minúsculas preservam a proporção do alfabeto. Em fonte única, a altura escolhida vale para a fonte selecionada.
5. **Largura:** deriva dos avanços naturais dos glifos; nunca esticar ou comprimir. `PAXBEAUTY` mede cerca de 1.466 × 164 pixels, proporção de 8,94:1; a extração mede 9,47:1 a 240 pixels. A diferença natural de 5,9% não autoriza deformar o nome.
6. **Espaçamento:** geométrico = 2,5% da altura; cursivo ajustado pelos contornos de cada par, sem sobrepor traços; junção entre trechos = 6%. Não invadir vazados nem cortar traços.
7. **Relevo geométrico:** preservar nas letras existentes os pixels e as faces inclinadas da referência, sem acrescentar extrusão, chanfro, sombra ou riscos. Acentos e símbolos novos, por ordem de 12/12/2026, devem ter faces em relevo piramidal coerentes com a referência de Pádua; são desenhos novos, não recortes originais.
8. **Relevo cursivo:** decisão do responsável em 12/12/2026: relevo delicado, luz superior esquerda e sombra curta oposta, sem aspecto piramidal pesado. Fundo claro usa sombra escura; fundo escuro, separação clara discreta; transparência combina os dois. A alteração de material não muda a geometria nem a transparência para o mesmo fundo.
9. **Ouro:** oferecer polido, escovado, escovado sem realce e escovado com realce. O padrão inicial é escovado sem realce, de baixo reflexo.
10. **Aço:** oferecer escovado suave, escovado com realce e polido. Em cada família de fonte, todos os metais compartilham exatamente o mesmo relevo e máscara final.
11. **Prova de invariância:** comparar dimensões e todos os valores alfa entre o recorte original e os acabamentos metálicos do mesmo texto, tanto na fonte única quanto na composição geométrica + cursiva.
12. **Saída:** fundo transparente por padrão na marca composta; altura mantém a proporção; PNG exportado corresponde à prévia. O valor antigo `ouro-acetinado` continua válido como alias de ouro escovado sem realce.
13. **Limite de marca:** o gerador não altera nem publica automaticamente o wordmark oficial do PAXMED. A arte oficial continua sendo a fonte visual nas telas existentes.
14. **Acentos e símbolos:** criar marcas coerentes com cada família; no geométrico, seguir o agudo com relevo da captura de PÁDUA fornecida pelo responsável. Na cursiva, usar traços e relevo delicados, sem pirâmide pesada. As peças novas não são recortes originais e não podem ser apresentadas como tal.

**Por que:** a família PAX precisa preservar o desenho da referência; o responsável autorizou especificamente um relevo mais delicado na cursiva, pois o efeito piramidal pode prejudicar traços finos.

**Como aplicar:** usar este padrão no Font Packs e em novos wordmarks PAX. Conferir máscara alfa idêntica entre acabamentos, transparência e fundos claro e escuro.

### Padrão 51 — Cascata ÁREA → NATUREZA → TIPO e matriz de liberação (PaxCare)

Aplicação: `UploadCofre.tsx` (upload) e `PainelLiberacao` (liberação por clínica e área), aba UPLOAD EXAMES.

| Elemento | Regra |
|---|---|
| ÁREA e TIPO | Campo de seleção côncavo (`concave-3d`), título em maiúsculas com `tracking-widest`; área indisponível aparece desativada com o motivo. |
| NATUREZA | Três botões lado a lado (EXAME, LAUDO, DOCUMENTO): escolhido = `btn-3d`, demais = `btn-3d-soft`; `aria-pressed` obrigatório. |
| Faixa superior | Os DOIS painéis da aba usam o mesmo molde: `panel-3d` + `login-card-topbar` com ícone e título. Nunca um painel com faixa e outro com placa. |
| QUEM PODE VER | Mora no painel de BAIXO (QUEM VÊ SEUS EXAMES), junto da grade de liberação, em campo côncavo (`concave-3d`), nunca em placa Saliente dentro do painel de envio; a clínica do cadastro já vem marcada; alvo de toque mínimo 44 px; sem escolha feita o bloco fica no lugar, só orientando. |
| Matriz de liberação | Linhas = áreas, colunas = naturezas; cada célula é um botão SIM (`btn-3d`) ou NÃO (`btn-3d-soft`) com `aria-label` "Área Natureza"; sem rolagem horizontal no celular. |
| Fonte do catálogo | Sempre o servidor (`/client-portal/cofre/catalogo`); a tela nunca lista área ou tipo por conta própria. |

## Lei do Contraste Escuro (PaxCare / area do cliente) — decisao do Dr. Caio, 03/12/2026

Motivo: no tema escuro um botao (PAXPRICE, "Abrir o site completo") ficou com texto navy sobre fundo navy, invisivel.
Causa: o tema escuro e uma classe `.dark` no container `.area-elite`, nao no `body`; botoes e links herdavam a cor escura do tema claro.

1. O container escuro define a cor base CLARA: `.area-elite.dark { color: hsl(var(--foreground)) }` (fim do index.css, bloco "PADRAO ESCURO").
2. Todo remapeamento claro de `.area-elite` (text-teal-*, text-slate-*, bg-slate-*, bg-white, text-cyan-*) TEM de ter versao `.area-elite.dark` nesse bloco. Classe nova de cor = criar a versao escura junto.
3. Proibido cor fixa escura de texto (`text-slate-900`, `#16294a`) ou fundo claro (`bg-white`) sem variante `dark:` ou regra escura. Usar tokens: `text-primary`, `text-muted-foreground`, `text-accent`.
4. Botao/link com `bevel-3d`/`concave-3d` em tela escura: texto herda a cor clara; ativo = `concave-3d text-accent` (ouro).
5. Antes de entregar tela do PaxCare: conferir claro E escuro, celular E monitor; nenhum texto pode sumir.
6. Excecoes (continuam claros de proposito): QR Code do PIX (`bg-white`) e `<option>` do seletor nativo.
7. Guarda automatica: `e2e/area-cliente-contraste-escuro.spec.ts` abre as 17 abas do PaxCare no escuro e falha se algum texto tiver contraste menor que 3:1. Rodar apos mexer em tela do PaxCare ou em cor do index.css. Provado: com a regra de texto claro desligada ele acusa exatamente os botoes do PAXSTORE, PAXHOME e PAXPRICE.

### Padrão 52 — Estúdio em doca fixa (ferramenta que não pode cobrir o 3D)

Origem: Estúdio do MATRIX (19/12/2026). O palco 3D de uma célula da grade é pequeno; um painel de ferramentas dentro dele cobre o dente que está sendo desenhado.

| Regra | Como cumprir |
|---|---|
| Um painel só, abas sem repetição | `panel-3d-sub` com abas; aba ativa = `concave-3d`, inativa = `btn-3d-soft`. O que a barra do palco já faz (escolher dente, isolar, gengiva) NÃO é repetido no painel. |
| Doca no lado oposto ao palco, DENTRO da janela | Portal para o `[role="dialog"]` (nunca `document.body`: o Radix põe `pointer-events:none` fora da janela, o clique morre, e foco/clique fora fecha a janela). `absolute bottom-2 z-[300] max-h-[50%] overflow-auto`, `sm:w-[26rem]`; lado = oposto ao centro do palco (medido em `getBoundingClientRect`); celular = largura total (`max-sm:inset-x-2`). Achado pelo teste real: com `document.body` o botão não clicava. |
| Tema | Dentro da janela herda o tema; só se cair em `document.body` é preciso repor `dark`. |
| Fechar sempre no mesmo lugar | Botão "Fechar estúdio" fixo no topo da doca; o botão que abre fica na barra do palco, sem mudar de texto de lugar. |
| Botão que não pode agir fica no lugar | "Liberar ao protético" desabilitado, nunca escondido; confirmação reserva espaço com `invisible` (Lei do Lugar Fixo). |
| Cálculo não é tela | A lib do motor entra por cópia literal (`motor-dresteves`, ORIGEM.json); a tela é Paxter. |

### Padrao 49 — Resultado de IA de imagem comparado com o método manual (Pintura da Arcada, PAXODONTO, 25/12/2026)

Fonte: `pages/cockpit-cliente/odonto/pintura-arcada/PinturaArcadaPainel.tsx`. Aplicar quando uma
tela mostra o que uma IA produziu ao lado do método anterior, para humano revisar.

| # | Regra | Como fica |
|---|---|---|
| 1 | Trilho à esquerda por DATA (`panel-3d-sub`, LED do estado + data + custo), trabalho à direita; abaixo de `lg` empilha. | Grade `lg:grid-cols-[15rem_1fr]` |
| 2 | Imagens em trio fixo: origem, resultado da IA, comparação. Cada uma em `panel-3d-sub` com título em `bevel-3d` e imagem em `concave-3d` de proporção fixa (3:2). | Vista ausente = cartão com texto "indisponível", nunca some |
| 3 | Toda imagem de comparação tem LEGENDA de cores em tabela abaixo (cor + significado). | Cor sem legenda é proibida |
| 4 | Tabela por dente: coluna "Corte manual", coluna "IA", coluna "Diferença"; lado a lado, mesma linha. Número extremo avisa que pode ser artefato. | `overflow-x-auto` no celular |
| 5 | Dois blocos de revisão com papéis separados (dentista, protético), cada um com seletor de dente, escolha e observação. A escolha NÃO aprova nada clinicamente e o texto diz isso. | Registro só acrescenta (historico) |
| 6 | Custo de IA que é estimativa se declara estimativa na própria linha; preço não conferido é dito. | Nunca mostrar estimativa como valor cobrado |
| 7 | Ação que gasta dinheiro: 2 passos na mesma linha (Lei do Lugar Fixo). "Iniciar" não muda de texto nem de lugar; o botão "Confirmar custo de até US$ X" e "Desistir" ficam em slots reservados (`invisible`, não `hidden`) à direita e mostram o teto exato. | Servidor recusa se o teto digitado não for o exato |
| 8 | Subtela exclusiva de uma categoria (aqui só PAXODONTO) é filtrada por lista central (`SUBS_SOMENTE_PAXODONTO`) em TODOS os lugares que listam subtelas (modal e visões do cockpit). | Protético/DentalWorks não a recebem |
| 9 | Resposta do servidor fora do contrato vira erro explícito com "Tentar novamente", nunca tela vazia nem queda da tela. | Validar o formato em `listarPinturas` |
