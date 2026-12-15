// Montagem dos pacotes (ZIP) do Kit de Marca. Código exato = arquivos reais importados com ?raw.
import JSZip from "jszip";
import { renderizarWordmarkPax, type Acabamento, type FontePack } from "@/lib/font-packs-render";

import glassTsx from "@/components/layout/paxter-fx/PaxterSymbolGlass.tsx?raw";
import glassCss from "@/components/layout/paxter-fx/PaxterSymbolGlass.css?raw";
import premiumTsx from "@/components/layout/paxter-fx/PaxterSymbolPremium.tsx?raw";
import traceTsx from "@/components/layout/paxter-fx/traceFlash.tsx?raw";
import caminhoTs from "@/components/layout/paxter-fx/paxterSymbolPath.ts?raw";
import rasterTsx from "@/components/layout/paxter-fx/PaxterRasterGlow.tsx?raw";
import wordmarkTsx from "@/components/layout/paxter-fx/PaxterWordmarkArt.tsx?raw";
import headlineTsx from "@/components/layout/paxter-fx/PaxterHeadlineArt.tsx?raw";

import fpRender from "@/lib/font-packs-render.ts?raw";
import fpAcentos from "@/lib/font-packs-acentos.ts?raw";
import fpSimbolos from "@/lib/font-packs-simbolos.ts?raw";
import fpMaterial from "@/lib/font-packs-material.ts?raw";
import fpReparar from "@/lib/font-packs-reparar-cursiva.ts?raw";
import fpRelevo from "@/lib/font-packs-relevo-novo.ts?raw";

import homeTsx from "@/vitrines/paxmed/pages/Home.tsx?raw";
import vitrineCss from "@/vitrines/paxmed/styles.css?raw";

import symbolCutPng from "@/assets/brand/paxter-symbol-cut.png";
import wordmarkPng from "@/assets/brand/paxmed-paxmed.png";
import wordmarkWebp from "@/assets/brand/paxmed-paxmed.webp";
import wordmarkCleanPng from "@/assets/brand/paxmed-paxmed-clean.png";
import headlinePng from "@/assets/brand/paxmed-headline.png";
import headlineWebp from "@/assets/brand/paxmed-headline.webp";
import headlineCleanPng from "@/assets/brand/paxmed-headline-clean.png";

import {
  ACABAMENTOS_SIMBOLO, FUNDOS_KIT, canvasParaPng, desenharMedalhao, simboloComAcabamento, simboloQuadrado,
  type TomMedalhao,
} from "./desenho";
import {
  EXEMPLO_USO, LEIA_ME_ALFABETO, LEIA_ME_BRILHO, LEIA_ME_FLUTUANTE, LEIA_ME_MEDALHAO, LEIA_ME_SIMBOLO,
  PROMPT_BRILHO, PROMPT_FLUTUANTE, PROMPT_MESTRE,
} from "./textos";

export type Progresso = (texto: string) => void;

const BASE = import.meta.env.BASE_URL;
export const URL_SIMBOLO_VITRINE = `${BASE}vitrines/paxmed/paxmed-symbol-hero-champagne.png`;
export const URL_NOME_VITRINE = `${BASE}vitrines/paxmed/paxmed_wordmark.png`;

async function buscar(url: string, o: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Kit de Marca: falha ao ler ${o} (${r.status})`);
  return r.blob();
}

export function salvarBlob(blob: Blob, nome: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function exigir(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`Kit de Marca: ${msg}`);
}

function fatiar(texto: string, inicio: string, fim: string, o: string, incluirFim = false): string {
  const i = texto.indexOf(inicio);
  exigir(i >= 0, `marcador inicial de "${o}" não encontrado`);
  const j = texto.indexOf(fim, i);
  exigir(j >= 0, `marcador final de "${o}" não encontrado`);
  return texto.slice(i, incluirFim ? j + fim.length : j);
}

const CODIGO_BRILHO: Array<[string, string]> = [
  ["PaxterSymbolGlass.tsx", glassTsx], ["PaxterSymbolGlass.css", glassCss], ["PaxterSymbolPremium.tsx", premiumTsx],
  ["traceFlash.tsx", traceTsx], ["paxterSymbolPath.ts", caminhoTs], ["PaxterRasterGlow.tsx", rasterTsx],
  ["PaxterWordmarkArt.tsx", wordmarkTsx], ["PaxterHeadlineArt.tsx", headlineTsx],
];

/* ------------------------------------------------------------------ 01 */
export async function montar01(zip: JSZip, prog: Progresso): Promise<void> {
  const raiz = zip.folder("01-brilho-com-raio")!;
  for (const [nome, texto] of CODIGO_BRILHO) raiz.file(`codigo/${nome}`, texto);
  const imagens: Array<[string, string]> = [
    ["paxter-symbol-cut.png", symbolCutPng], ["paxmed-paxmed.png", wordmarkPng], ["paxmed-paxmed.webp", wordmarkWebp],
    ["paxmed-paxmed-clean.png", wordmarkCleanPng], ["paxmed-headline.png", headlinePng],
    ["paxmed-headline.webp", headlineWebp], ["paxmed-headline-clean.png", headlineCleanPng],
  ];
  for (const [nome, url] of imagens) {
    prog(`01 · lendo ${nome}`);
    raiz.file(`imagens/${nome}`, await buscar(url, nome));
  }
  raiz.file("LEIA-ME.md", LEIA_ME_BRILHO);
  raiz.file("PROMPT-PRONTO.md", PROMPT_BRILHO);
  raiz.file("exemplo-uso.tsx", EXEMPLO_USO);
}

/* ------------------------------------------------------------------ 02 */
export const TAMANHOS_SIMBOLO = [64, 120, 240, 380, 512];

export async function montar02(zip: JSZip, prog: Progresso): Promise<void> {
  const raiz = zip.folder("02-simbolo-acabamentos")!;
  raiz.file("LEIA-ME.md", LEIA_ME_SIMBOLO);
  for (const ac of ACABAMENTOS_SIMBOLO) {
    const fonte = await simboloComAcabamento(ac.material);
    for (const fundo of FUNDOS_KIT) {
      for (const lado of TAMANHOS_SIMBOLO) {
        prog(`02 · ${ac.rotulo} · ${fundo} · ${lado}px`);
        const png = await canvasParaPng(simboloQuadrado(fonte, lado, fundo));
        raiz.file(`${ac.id}/${fundo}/simbolo-${ac.id}-${fundo}-${lado}px.png`, png);
      }
    }
  }
}

/* ------------------------------------------------------------------ 03 */
const LINHAS_PAX = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "0123456789", "ÁÉÍÓÚ ÀÈ ÂÊÔ ÃÕ ÇÜ", "PAXMED PAJ PA PJ PE PR", "! ? # @ . , : ; ( ) - / % & $"];
const LINHAS_CURSIVA = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "abcdefghijklm", "nopqrstuvwxyz", "0123456789", "áéíóú àè âêô ãõ çü", "Paxmed Padua"];
const ACABAMENTOS_FOLHA: Acabamento[] = ["ouro-polido", "ouro-escovado", "aco-polido"];

interface MetaPaco { pad: number; glifos: Record<string, { file: string }> }

export async function montar03(zip: JSZip, prog: Progresso): Promise<void> {
  const raiz = zip.folder("03-alfabeto")!;
  raiz.file("LEIA-ME.md", LEIA_ME_ALFABETO);
  const codigo: Array<[string, string]> = [
    ["font-packs-render.ts", fpRender], ["font-packs-acentos.ts", fpAcentos], ["font-packs-simbolos.ts", fpSimbolos],
    ["font-packs-material.ts", fpMaterial], ["font-packs-reparar-cursiva.ts", fpReparar], ["font-packs-relevo-novo.ts", fpRelevo],
  ];
  for (const [nome, texto] of codigo) raiz.file(`codigo/${nome}`, texto);

  const familias: Array<[FontePack, string]> = [["pax", "alfabeto-pax-geometrico"], ["cursiva", "alfabeto-pax-cursivo"]];
  for (const [fonte, pasta] of familias) {
    const base = `${BASE}font-packs/${fonte}/`;
    const metaBlob = await buscar(`${base}meta.json`, `${fonte}/meta.json`);
    const meta = JSON.parse(await metaBlob.text()) as MetaPaco;
    raiz.file(`${pasta}/meta.json`, metaBlob);
    const letras = Object.entries(meta.glifos);
    let feitas = 0;
    for (const [letra, g] of letras) {
      prog(`03 · letra ${letra} (${fonte}) ${++feitas}/${letras.length}`);
      raiz.file(`${pasta}/${g.file}`, await buscar(base + g.file, `${fonte}/${g.file}`));
    }
  }

  const folhas: Array<[FontePack, string[]]> = [["pax", LINHAS_PAX], ["cursiva", LINHAS_CURSIVA]];
  for (const [fonte, linhas] of folhas) {
    for (const acabamento of ACABAMENTOS_FOLHA) {
      for (let i = 0; i < linhas.length; i++) {
        prog(`03 · folha ${fonte} · ${acabamento} · linha ${i + 1}/${linhas.length}`);
        try {
          const canvas = await renderizarWordmarkPax([{ texto: linhas[i], fonte }], { acabamento, fundo: "transparente", altura: 160, misto: false });
          raiz.file(`folhas-prontas/${fonte}-${acabamento}-linha${i + 1}.png`, await canvasParaPng(canvas));
        } catch (e) {
          throw new Error(`Kit de Marca: falha na folha ${fonte}/${acabamento}/linha ${i + 1}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ 04 */
export const TAMANHOS_MEDALHAO = [40, 64, 96, 120, 160, 256];
export const RESPIRO_AMPLO = 0.09;
const TONS: Array<[TomMedalhao, string]> = [["escuro", "medalhao-escuro"], ["claro-pastel", "medalhao-claro-pastel"], ["espresso", "medalhao-espresso"]];
const BRILHOS: Array<[number, string]> = [[0.8, "fosco"], [1, "normal"], [1.2, "brilhante"], [1.4, "extra"]];

export async function montar04(zip: JSZip, prog: Progresso): Promise<void> {
  const raiz = zip.folder("04-medalhao-de-vidro")!;
  raiz.file("LEIA-ME.md", LEIA_ME_MEDALHAO);
  for (const [nome, texto] of CODIGO_BRILHO.slice(0, 5)) raiz.file(`codigo/${nome}`, texto);
  for (const [tom, pasta] of TONS) {
    for (const [respiro, familia] of [[0, "padrao"], [RESPIRO_AMPLO, "folga-ampla"]] as const) {
      for (const fundo of FUNDOS_KIT) {
        for (const tamanho of TAMANHOS_MEDALHAO) {
          prog(`04 · ${pasta} · ${familia} · ${fundo} · ${tamanho}px`);
          const c = await desenharMedalhao({ tamanho, tom, respiro, fundo });
          raiz.file(`${pasta}/${familia}/${fundo}/medalhao-${tom}-${familia}-${fundo}-${tamanho}px.png`, await canvasParaPng(c));
        }
      }
    }
  }
  for (const [brilho, nome] of BRILHOS) {
    const fonte = await simboloComAcabamento(null, brilho);
    for (const fundo of FUNDOS_KIT) {
      for (const lado of [120, 240, 512]) {
        prog(`04 · símbolo puro · brilho ${nome} · ${fundo} · ${lado}px`);
        raiz.file(`simbolo-puro-brilho/${nome}/${fundo}/simbolo-puro-${nome}-${fundo}-${lado}px.png`, await canvasParaPng(simboloQuadrado(fonte, lado, fundo)));
      }
    }
  }
}

/* ------------------------------------------------------------------ 05 */
export function cssFlutuante(): { variaveis: string; estilos: string; extra: string } {
  const variaveis = `:root {\n${fatiar(vitrineCss, "  /* Paleta Parxis */", "--gold-deep: oklch(0.55 0.07 80);", "paleta champanhe", true)}\n}\n`;
  const estilos = fatiar(vitrineCss, "/* ---- Parxis: monograma vivo ---- */", "/* Transição suave ao alternar entre modos */", "animações do símbolo")
    + fatiar(vitrineCss, "/* Transição suave ao alternar entre modos */", ".parxis-aura {\n  transition: transform 0.7s ease, opacity 0.7s ease, filter 0.7s ease;\n}", "transição final", true);
  const extra = `/* Nome PAXMED do palco (copiado de styles.css, bloco ".paxmed-wordmark-art") */
.parxis-wordmark.paxmed-wordmark-art,
html[data-contrast="high"] .parxis-wordmark.paxmed-wordmark-art {
  aspect-ratio: 1830 / 316;
  width: clamp(300px, 33vw, 440px);
  filter: drop-shadow(0 14px 30px rgba(0, 0, 0, 0.7)) !important;
}
@media (max-width: 767px) {
  .parxis-wordmark.paxmed-wordmark-art { width: min(76vw, 320px); }
}
`;
  return { variaveis, estilos, extra };
}

export function componenteFlutuante(): string {
  const corpo = fatiar(homeTsx, "function ParxisMonogram() {", "/* ————————————————— MANIFESTO", "componente ParxisMonogram");
  return `import { useEffect, useRef } from "react";\n\n// Copiado EXATAMENTE de vitrines/paxmed/pages/Home.tsx (ParxisMonogram).\n// A imagem do símbolo vem da variável CSS --parxis-symbol-url (defina no elemento pai) e o nome vem do style abaixo.\n${corpo.replace("function ParxisMonogram() {", "export function ParxisMonogram({ nomeUrl }: { nomeUrl: string }) {").replace("backgroundImage: `url(${paxmedWordmarkArt.url})`", "backgroundImage: `url(${nomeUrl})`")}`;
}

export function demoFlutuanteHtml(urlSimbolo: string, urlNome: string): string {
  const { variaveis, estilos, extra } = cssFlutuante();
  return `<!doctype html>
<html lang="pt-BR" data-motion="full">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Símbolo flutuante PAXMED — demonstração</title>
<style>
${variaveis}
html, body { margin: 0; background: #0a0405; color: #f5e6c4; min-height: 100%; }
body { background: radial-gradient(ellipse at 50% 30%, #2c0d10 0%, #0a0405 70%); }
.palco-demo { max-width: 1100px; margin: 0 auto; }
.relative { position: relative; } .flex { display: flex; } .items-center { align-items: center; } .justify-center { justify-content: center; }
.min-h-\\[560px\\] { min-height: 560px; }
${estilos}
${extra}
</style>
</head>
<body>
<main class="palco-demo" style="--parxis-symbol-url:url(${urlSimbolo})">
  <div id="palco" class="parxis-stage relative flex items-center justify-center min-h-[560px]" aria-label="PAXMED">
    <div class="parxis-halo-conic" aria-hidden="true"></div>
    <div class="parxis-aura parxis-aura-1" aria-hidden="true"></div>
    <div class="parxis-aura parxis-aura-2" aria-hidden="true"></div>
    <div class="parxis-ring" aria-hidden="true"></div>
    <div class="parxis-particles" aria-hidden="true" id="particulas"></div>
    <div class="parxis-symbol-wrap" aria-hidden="true">
      <div class="parxis-symbol-tilt">
        <div class="parxis-symbol-levitate">
          <div class="parxis-symbol-img" role="img" aria-label="Símbolo PAXMED"></div>
          <div class="parxis-symbol-sheen" aria-hidden="true"></div>
        </div>
        <div class="parxis-shadow" aria-hidden="true"></div>
        <div class="parxis-surface" aria-hidden="true"></div>
      </div>
    </div>
    <div class="parxis-wordmark paxmed-wordmark-art" role="img" aria-label="PAXMED" style="background-image:url(${urlNome})"></div>
  </div>
</main>
<script>
  var p = document.getElementById("particulas");
  for (var i = 0; i < 14; i++) { var s = document.createElement("span"); s.style.setProperty("--i", i); p.appendChild(s); }
  var el = document.getElementById("palco"), tx = 0, ty = 0, cx = 0, cy = 0;
  el.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2; });
  el.addEventListener("pointerleave", function () { tx = 0; ty = 0; });
  (function tick() { cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08; el.style.setProperty("--mx", cx.toFixed(3)); el.style.setProperty("--my", cy.toFixed(3)); requestAnimationFrame(tick); })();
</script>
</body>
</html>
`;
}

export async function montar05(zip: JSZip, prog: Progresso): Promise<void> {
  const raiz = zip.folder("05-simbolo-flutuante")!;
  const { variaveis, estilos, extra } = cssFlutuante();
  prog("05 · lendo imagens da vitrine");
  raiz.file("imagens/paxmed-symbol-hero-champagne.png", await buscar(URL_SIMBOLO_VITRINE, "símbolo da vitrine"));
  raiz.file("imagens/paxmed_wordmark.png", await buscar(URL_NOME_VITRINE, "nome da vitrine"));
  raiz.file("codigo/variaveis-de-cor.css", variaveis);
  raiz.file("codigo/estilos-simbolo-flutuante.css", `${estilos}\n${extra}`);
  raiz.file("codigo/ParxisMonogram.tsx", componenteFlutuante());
  raiz.file("demo.html", demoFlutuanteHtml("imagens/paxmed-symbol-hero-champagne.png", "imagens/paxmed_wordmark.png"));
  raiz.file("LEIA-ME.md", LEIA_ME_FLUTUANTE);
  raiz.file("PROMPT-PRONTO.md", PROMPT_FLUTUANTE);
}

/* ------------------------------------------------------------------ montagem */
export type IdPacote = "01" | "02" | "03" | "04" | "05" | "completo";

export const NOMES_ZIP: Record<IdPacote, string> = {
  "01": "kit-marca-01-brilho-com-raio.zip",
  "02": "kit-marca-02-simbolo-acabamentos.zip",
  "03": "kit-marca-03-alfabeto.zip",
  "04": "kit-marca-04-medalhao-de-vidro.zip",
  "05": "kit-marca-05-simbolo-flutuante.zip",
  completo: "kit-marca-paxmed-completo.zip",
};

const MONTADORES: Record<Exclude<IdPacote, "completo">, (z: JSZip, p: Progresso) => Promise<void>> = {
  "01": montar01, "02": montar02, "03": montar03, "04": montar04, "05": montar05,
};

export async function gerarPacote(id: IdPacote, prog: Progresso): Promise<Blob> {
  const zip = new JSZip();
  if (id === "completo") {
    zip.file("PROMPT-MESTRE.md", PROMPT_MESTRE);
    for (const k of ["01", "02", "03", "04", "05"] as const) await MONTADORES[k](zip, prog);
  } else {
    await MONTADORES[id](zip, prog);
  }
  prog("compactando o ZIP");
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

export const TEXTO_PROMPT_BRILHO = PROMPT_BRILHO;
export const TEXTO_PROMPT_FLUTUANTE = PROMPT_FLUTUANTE;
export const TEXTO_PROMPT_MESTRE = PROMPT_MESTRE;

/* ------------------------------------------------------------------ situações do painel 04 (cada uma = um download) */
export interface SituacaoMedalhao {
  id: string;
  rotulo: string;
  detalhe: string;
  tipo: "medalhao" | "puro";
  tom?: TomMedalhao;
  respiro?: number;
  brilho?: number;
}

export const SITUACOES_MEDALHAO: SituacaoMedalhao[] = [
  { id: "escuro-apertado", rotulo: "Escuro · apertado", detalhe: "Miolo azul-marinho, símbolo colado na moldura (padrão da marca)", tipo: "medalhao", tom: "escuro", respiro: 0 },
  { id: "escuro-folga-ampla", rotulo: "Escuro · folga ampla", detalhe: "Miolo azul-marinho, mais espaço entre símbolo e moldura", tipo: "medalhao", tom: "escuro", respiro: RESPIRO_AMPLO },
  { id: "claro-pastel-apertado", rotulo: "Claro pastel · apertado", detalhe: "Miolo creme com vidro, símbolo colado na moldura", tipo: "medalhao", tom: "claro-pastel", respiro: 0 },
  { id: "claro-pastel-folga-ampla", rotulo: "Claro pastel · folga ampla", detalhe: "Miolo creme com vidro, mais espaço", tipo: "medalhao", tom: "claro-pastel", respiro: RESPIRO_AMPLO },
  { id: "espresso-apertado", rotulo: "Espresso · apertado", detalhe: "Miolo marrom-café, símbolo colado na moldura", tipo: "medalhao", tom: "espresso", respiro: 0 },
  { id: "espresso-folga-ampla", rotulo: "Espresso · folga ampla", detalhe: "Miolo marrom-café, mais espaço", tipo: "medalhao", tom: "espresso", respiro: RESPIRO_AMPLO },
  { id: "puro-fosco", rotulo: "Símbolo puro · fosco", detalhe: "Só o símbolo, brilho 0,8", tipo: "puro", brilho: 0.8 },
  { id: "puro-normal", rotulo: "Símbolo puro · normal", detalhe: "Só o símbolo, brilho 1,0", tipo: "puro", brilho: 1 },
  { id: "puro-brilhante", rotulo: "Símbolo puro · brilhante", detalhe: "Só o símbolo, brilho 1,2", tipo: "puro", brilho: 1.2 },
  { id: "puro-extra", rotulo: "Símbolo puro · extra", detalhe: "Só o símbolo, brilho 1,4", tipo: "puro", brilho: 1.4 },
];

export async function canvasSituacao(s: SituacaoMedalhao, lado: number, fundo: Parameters<typeof desenharMedalhao>[0]["fundo"]): Promise<HTMLCanvasElement> {
  if (s.tipo === "medalhao") return desenharMedalhao({ tamanho: lado, tom: s.tom!, respiro: s.respiro ?? 0, fundo });
  return simboloQuadrado(await simboloComAcabamento(null, s.brilho ?? 1), lado, fundo);
}

export async function pngSituacao(s: SituacaoMedalhao, lado: number, fundo: Parameters<typeof desenharMedalhao>[0]["fundo"]): Promise<Blob> {
  return canvasParaPng(await canvasSituacao(s, lado, fundo));
}

export async function zipSituacao(s: SituacaoMedalhao, prog: Progresso): Promise<Blob> {
  const zip = new JSZip();
  zip.file("LEIA-ME.md", `# ${s.rotulo}\n\n${s.detalhe}.\n\nArquivos: PNG em 3 fundos (transparente, branco, preto) e ${TAMANHOS_MEDALHAO.join(", ")} pixels.\nO símbolo é arte oficial: nunca redesenhar, só usar estes arquivos.\nPara o código do medalhão, baixe o pacote do painel 01 (brilho com raio).\n`);
  for (const fundo of FUNDOS_KIT) {
    for (const lado of TAMANHOS_MEDALHAO) {
      prog(`${s.rotulo} · ${fundo} · ${lado}px`);
      zip.file(`${fundo}/${s.id}-${fundo}-${lado}px.png`, await pngSituacao(s, lado, fundo));
    }
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
