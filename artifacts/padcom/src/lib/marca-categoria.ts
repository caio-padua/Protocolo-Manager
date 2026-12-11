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
  "biomedicina-estetica": "PAXESTETICA",
  psicologia: "PAXPSI",
  fonoaudiologia: "PAXFONO",
  enfermagem: "PAXENF",
  farmacia: "PAXFARMA",
  "terapia-ocupacional": "PAXTO",
  "terapias-integrativas": "PAXVIDA",
};

/** Nome da marca para a categoria; null quando e Medicina, sem categoria ou desconhecida (usa a arte oficial). */
export function nomeMarcaTextual(slug: string | null | undefined): string | null {
  if (!slug || slug === "medicina") return null;
  return MARCA_POR_CATEGORIA[slug] ?? null;
}
