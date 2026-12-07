import { inArray, sql, type SQLWrapper } from "drizzle-orm";

/** Mesma chave para o filtro SQL e o mapa de resultados do catálogo. */
export function normalizarNomeCaderno(nome: string): string {
  return nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function nomeNormalizadoSql(nome: string | SQLWrapper) {
  // normalize é nativo do PostgreSQL UTF-8; não exige extensão unaccent.
  return sql<string>`lower(regexp_replace(normalize(${nome}, NFD), ${"[\u0300-\u036f]"}, '', 'g'))`;
}

export function nomesCadernosCorrespondem(coluna: SQLWrapper, nomes: string[]) {
  return inArray(nomeNormalizadoSql(coluna), nomes.map(nomeNormalizadoSql));
}
