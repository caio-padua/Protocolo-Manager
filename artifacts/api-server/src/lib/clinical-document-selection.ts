/** Forma mínima que a seleção precisa; o catálogo documental reutiliza a mesma regra (inclui notas fiscais). */
export interface DocumentoSelecionavel {
  documentType: string;
  documentId: number;
  label: string;
  issuedAt: string;
}

const terms: Record<string, string[]> = {
  prescricao: ["receita", "receitas", "receituario", "prescricao", "formula", "formulas"],
  pedido_exames: ["exame", "exames"],
  atestado: ["atestado", "atestados", "declaracao", "declaracoes"],
  encaminhamento: ["encaminhamento", "encaminhamentos"],
  protocolo: ["protocolo", "protocolos"],
  ras_fap: ["ras fap", "relatorio", "relatorios"],
  carta_tratamento: ["carta de tratamento", "carta tratamento"],
  documento_assinado: ["documento assinado", "consentimento", "termo assinado", "termo", "termos"],
  plano_alimentar: ["plano alimentar", "planos alimentares", "dieta", "dietas", "cardapio"],
  treino: ["treino", "treinos", "ficha de treino", "ficha"],
  nota_fiscal: ["nota fiscal", "notas fiscais", "nfse", "nfs e"],
};
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/** Only narrows the caller's already authorized list; never fetches another person's document. */
export function selectClinicalDocuments<T extends DocumentoSelecionavel>(
  docs: T[],
  text: string,
): T[] {
  const normalized = normalize(text);
  const padded = ` ${normalized} `;
  const types = Object.keys(terms).filter(type =>
    terms[type].some(term => padded.includes(` ${term} `)));
  const todasDatas = [...text.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)]
    .map(m => `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
  // Duas datas = intervalo (entre/de ... a/e/até); uma data = dia exato.
  const intervalo = todasDatas.length >= 2 ? [todasDatas[0], todasDatas[1]].sort() : null;
  const isoDate = todasDatas.length === 1 ? todasDatas[0] : null;
  const reference = normalized.match(/\b(?:documento|codigo)\s+(\d+)\b/);
  let candidates = docs.filter(doc =>
    (!types.length || types.includes(doc.documentType)) &&
    (!isoDate || doc.issuedAt.slice(0, 10) === isoDate) &&
    (!intervalo || (doc.issuedAt.slice(0, 10) >= intervalo[0] && doc.issuedAt.slice(0, 10) <= intervalo[1])) &&
    (!reference || doc.documentId === Number(reference[1])));
  if (!types.length && !isoDate && !intervalo && !reference) {
    const labels = candidates.filter(doc => padded.includes(` ${normalize(doc.label)} `));
    if (labels.length) candidates = labels;
  }
  // Ordem por posição na lista do mesmo escopo (mais novo primeiro): penúltimo = 2º, antepenúltimo = 3º.
  const posicao = /\bantepenultim[oa]s?\b/.test(normalized) ? 2 : /\bpenultim[oa]s?\b/.test(normalized) ? 1 : null;
  if (posicao !== null) {
    const ordenados = [...candidates].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.documentId - a.documentId);
    return ordenados[posicao] ? [ordenados[posicao]] : [];
  }
  if (/\b(ultimo|ultima|mais recente|recente)\b/.test(normalized) && candidates.length) {
    const newest = candidates.reduce((date, doc) => doc.issuedAt > date ? doc.issuedAt : date, "");
    candidates = candidates.filter(doc => doc.issuedAt === newest);
  }
  return candidates;
}
