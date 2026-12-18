// Interpretação determinística (regras, sem IA) de pedido de ajuste. Ambíguo => pergunta; nunca inventa medida.
const REGIOES = ["mesial", "distal", "incisal", "cervical", "vestibular", "palatina", "lingual"];
export type Interpretacao =
  | { tipo: "ajuste"; fdi: number; regiao: string; manter: number[]; medidaMm: number | null }
  | { tipo: "esclarecer"; perguntas: string[] };
export function interpretar(txt: string): Interpretacao {
  const t = txt.toLowerCase();
  const fdis = [...t.matchAll(/\b([1-4][1-8])\b/g)].map((m) => Number(m[1]));
  const regiao = REGIOES.find((r) => t.includes(r));
  const idxManter = t.search(/mantenh|preserv|n[aã]o mexa|deixe/);
  const antes = idxManter >= 0 ? t.slice(0, idxManter) : t;
  const depois = idxManter >= 0 ? t.slice(idxManter) : "";
  const alvo = [...antes.matchAll(/\b([1-4][1-8])\b/g)].map((m) => Number(m[1]));
  const manter = [...depois.matchAll(/\b([1-4][1-8])\b/g)].map((m) => Number(m[1]));
  const mm = t.match(/(\d+(?:[.,]\d+)?)\s*mm/);
  const perguntas: string[] = [];
  if (alvo.length !== 1) perguntas.push(fdis.length ? "Qual dente exatamente deve ser ajustado?" : "Qual dente (número FDI) deve ser ajustado?");
  if (!regiao) perguntas.push("Qual região do dente: mesial, distal, incisal, cervical ou face?");
  if (/\b(um pouco|mais|menos|ajuste)\b/.test(t) && !mm && perguntas.length === 0 && /pouco|mais|menos/.test(t)) perguntas.push("Quantos milímetros? Não vou assumir uma medida.");
  if (perguntas.length) return { tipo: "esclarecer", perguntas };
  return { tipo: "ajuste", fdi: alvo[0]!, regiao: regiao!, manter, medidaMm: mm ? Number(mm[1]!.replace(",", ".")) : null };
}
