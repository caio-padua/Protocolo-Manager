// Atlas 4D — regras puras (sem three): classificação dos nós do atlas original DRESTEVES e modelo PAX versionado.
// O atlas original NUNCA é alterado: o modelo PAX guarda só parâmetros de exibição e a referência ao conjunto original.
export type Tecido = "dente" | "gengiva" | "osso" | "seio";
export type Arcada = "superior" | "inferior";
export type Parte = "ambas" | Arcada;

export interface NoAtlas { tecido: Tecido; arcada: Arcada; fdi: number | null }

export const FDI_VALIDOS: readonly number[] = [1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((d) => q * 10 + d));

/** Classifica um nó do dental-core-v2 pelo nome original. Nome desconhecido devolve null (nunca adivinha). */
export function classificarNo(nome: string): NoAtlas | null {
  const t = /^tooth-(\d\d)$/.exec(nome);
  if (t) {
    const fdi = Number(t[1]); if (!FDI_VALIDOS.includes(fdi)) return null;
    return { tecido: "dente", arcada: fdi < 30 ? "superior" : "inferior", fdi };
  }
  if (nome === "gingiva-upper") return { tecido: "gengiva", arcada: "superior", fdi: null };
  if (nome === "gingiva-lower") return { tecido: "gengiva", arcada: "inferior", fdi: null };
  if (nome.startsWith("maxillary-sinus")) return { tecido: "seio", arcada: "superior", fdi: null };
  if (nome.startsWith("maxill")) return { tecido: "osso", arcada: "superior", fdi: null };
  if (nome.startsWith("mandib")) return { tecido: "osso", arcada: "inferior", fdi: null };
  return null;
}

/** Espelha direita/esquerda do mesmo arco (11 <-> 21, 36 <-> 46). Retorna null se FDI inválido. */
export function espelharFdi(fdi: number): number | null {
  if (!FDI_VALIDOS.includes(fdi)) return null;
  const q = Math.floor(fdi / 10), d = fdi % 10;
  return ({ 1: 2, 2: 1, 3: 4, 4: 3 } as Record<number, number>)[q]! * 10 + d;
}

export const NOME_DENTE = (fdi: number): string => {
  const nomes = ["", "incisivo central", "incisivo lateral", "canino", "primeiro pré-molar", "segundo pré-molar", "primeiro molar", "segundo molar", "terceiro molar"];
  return `${fdi} — ${nomes[fdi % 10] ?? "dente"}`;
};

export function visivelNaParte(no: NoAtlas, parte: Parte): boolean { return parte === "ambas" || no.arcada === parte; }

export type ModoVista = "original" | "pax" | "comparar";
export type EixoCorte = "nenhum" | "sagital" | "coronal" | "horizontal";
export interface ParametrosAtlas {
  modo: ModoVista; parte: Parte; opacidade: Record<Tecido, number>; calor: number; brilho: number;
  corte: { eixo: EixoCorte; posicao: number }; dente: number | null; isolar: boolean;
}
export const PARAMETROS_PADRAO: ParametrosAtlas = {
  modo: "pax", parte: "ambas", opacidade: { dente: 1, gengiva: 1, osso: 0.35, seio: 0 }, calor: 0.35, brilho: 0.5,
  corte: { eixo: "nenhum", posicao: 0.5 }, dente: null, isolar: false,
};

export const FORMATO_PAX = "pax-atlas-4d";
export const VERSAO_PAX = 1;
export interface ModeloPax {
  formato: typeof FORMATO_PAX; versao: number; identidade: { id: string; nome: string; criadoEm: string; versaoAnterior: string | null };
  referencia: { atlas: "DRESTEVES original"; base: "dental-core-v2.glb"; dentes: number; manifestoSha256: string | null };
  parametros: ParametrosAtlas;
  materiais: { original: "anatomy-materials.ts (DRESTEVES)"; pax: { esmalte: string; dentina: string; gengiva: string; calibravel: string[] } };
  transformacoes: { geometria: "inalterada"; observacao: string };
  catalogo: { pinos: "pendente"; implantes: "pendente"; componentes: "pendente"; coroas: "pendente" };
  dependencias: string[]; proveniencia: { origem: string; autoria: string; licenca: string };
}

export function criarModeloPax(parametros: ParametrosAtlas, nome: string, id: string, quando: string, anterior: string | null = null, manifestoSha256: string | null = null): ModeloPax {
  return {
    formato: FORMATO_PAX, versao: VERSAO_PAX, identidade: { id, nome, criadoEm: quando, versaoAnterior: anterior },
    referencia: { atlas: "DRESTEVES original", base: "dental-core-v2.glb", dentes: 32, manifestoSha256 },
    parametros: JSON.parse(JSON.stringify(parametros)) as ParametrosAtlas,
    materiais: { original: "anatomy-materials.ts (DRESTEVES)", pax: { esmalte: "marfim com translucidez incisal", dentina: "quente", gengiva: "rosada com variação", calibravel: ["calor", "brilho"] } },
    transformacoes: { geometria: "inalterada", observacao: "O modelo guarda só parâmetros de exibição; nenhuma superfície do atlas é deformada." },
    catalogo: { pinos: "pendente", implantes: "pendente", componentes: "pendente", coroas: "pendente" },
    dependencias: ["three", "GLTFLoader + MeshoptDecoder (EXT_meshopt_compression, KHR_mesh_quantization)", "atlas DRESTEVES (manifesto.json com SHA-256)"],
    proveniencia: { origem: "Projeto Lovable DRESTEVES do titular, binários do site publicado; ver manifesto do atlas", autoria: "Dr. Caio Pádua / projeto DRESTEVES", licenca: "Uso interno do titular; sem alegação de exclusividade de terceiros" },
  };
}

const num01 = (n: unknown, pad: number): number => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : pad);
/** Valida e normaliza um arquivo PAX. Recusa formato/versão desconhecidos; nunca aceita valor fora da faixa. */
export function lerModeloPax(txt: string): ModeloPax {
  let o: any; try { o = JSON.parse(txt); } catch { throw new Error("Arquivo PAX ilegível (não é JSON)."); }
  if (o?.formato !== FORMATO_PAX) throw new Error("Arquivo não é um modelo PAX Atlas 4D.");
  if (o.versao !== VERSAO_PAX) throw new Error(`Versão ${String(o.versao)} do modelo PAX não é suportada (esta tela lê a versão ${VERSAO_PAX}).`);
  const p = o.parametros ?? {}; const pd = PARAMETROS_PADRAO;
  const modo: ModoVista = ["original", "pax", "comparar"].includes(p.modo) ? p.modo : pd.modo;
  const parte: Parte = ["ambas", "superior", "inferior"].includes(p.parte) ? p.parte : pd.parte;
  const eixo: EixoCorte = ["nenhum", "sagital", "coronal", "horizontal"].includes(p.corte?.eixo) ? p.corte.eixo : "nenhum";
  const dente = typeof p.dente === "number" && FDI_VALIDOS.includes(p.dente) ? p.dente : null;
  o.parametros = {
    modo, parte, calor: num01(p.calor, pd.calor), brilho: num01(p.brilho, pd.brilho), dente, isolar: p.isolar === true && dente !== null,
    opacidade: { dente: num01(p.opacidade?.dente, 1), gengiva: num01(p.opacidade?.gengiva, 1), osso: num01(p.opacidade?.osso, pd.opacidade.osso), seio: num01(p.opacidade?.seio, 0) },
    corte: { eixo, posicao: num01(p.corte?.posicao, 0.5) },
  } satisfies ParametrosAtlas;
  return o as ModeloPax;
}
