// Marca do canto superior esquerdo por CATEGORIA da empresa (decisao do CEO, 11/12/2026):
// o logo muda conforme a categoria, nao a especialidade. Medicina mantem a arte oficial PaxMed.
// Demais categorias usam, por enquanto, o nome em texto dourado; a arte oficial de cada uma
// substitui este texto quando o CEO a fornecer. Slugs vêm de segmentos_catalogo.
export const MARCA_POR_CATEGORIA: Record<string, string> = {
  medicina: "PAXMED",
  odontologia: "PAXODONTO",
  "educacao-fisica": "PAXFIT",
  nutricao: "PAXNUTRI",
  fisioterapia: "PAXFISIO",
  "biomedicina-estetica": "PAXBIOMED",
  psicologia: "PAXPSI",
  fonoaudiologia: "PAXFONO",
  enfermagem: "PAXENFER",
  farmacia: "PAXFARMA",
  "terapia-ocupacional": "PAXTERAPOCUPA",
  "terapias-integrativas": "PAXTERAPINTEGRA",
  // Laboratorio de protese: arte oficial PAX DentalWorks fornecida pelo CEO em 20/12/2026 (marca-protetico*.png).
  protetico: "PAX DentalWorks",
};

/** Nome da marca para a categoria; null quando e Medicina, sem categoria ou desconhecida (usa a arte oficial). */
export function nomeMarcaTextual(slug: string | null | undefined): string | null {
  if (!slug || slug === "medicina") return null;
  return MARCA_POR_CATEGORIA[slug] ?? null;
}

// Artes oficiais geradas por scripts/marca-categoria/gerar.mjs a partir de marca-categoria-config.json.
const ARTES = import.meta.glob("@/assets/brand/marca-*.png", { eager: true, import: "default" }) as Record<string, string>;
const achar = (nome: string) => Object.entries(ARTES).find(([caminho]) => caminho.endsWith(`/${nome}`))?.[1];

/** Arte (com sombra e limpa) da categoria; null quando ainda nao foi gerada (usa o texto dourado). */
export function arteDaCategoria(slug: string | null | undefined): { face: string; limpa: string } | null {
  if (!slug) return null;
  const face = achar(`marca-${slug}.png`);
  const limpa = achar(`marca-${slug}-clean.png`);
  return face && limpa ? { face, limpa } : null;
}
