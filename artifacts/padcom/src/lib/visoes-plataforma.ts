export interface EspecialidadeVisao {
  slug: string;
  nome: string;
}

export interface CategoriaVisao {
  slug: string;
  nome: string;
  especialidades: EspecialidadeVisao[];
}

export interface ClinicaVisao {
  id: number;
  nome: string;
  status: string;
  ativa: boolean;
  categorias: CategoriaVisao[];
}

export const normalizarBuscaVisao = (texto: string): string =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();

export function categoriasDaVisao(clinicas: ClinicaVisao[]): CategoriaVisao[] {
  const unicas = new Map<string, CategoriaVisao>();
  for (const clinica of clinicas) {
    for (const categoria of clinica.categorias) {
      if (!unicas.has(categoria.slug)) unicas.set(categoria.slug, categoria);
    }
  }
  return [...unicas.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function especialidadesDaVisao(
  clinicas: ClinicaVisao[],
  categoriaSlug: string | null,
): Array<EspecialidadeVisao & { categoriaSlug: string; categoriaNome: string }> {
  const unicas = new Map<string, EspecialidadeVisao & { categoriaSlug: string; categoriaNome: string }>();
  for (const clinica of clinicas) {
    for (const categoria of clinica.categorias) {
      if (categoriaSlug && categoria.slug !== categoriaSlug) continue;
      for (const especialidade of categoria.especialidades) {
        const chave = `${categoria.slug}:${especialidade.slug}`;
        if (!unicas.has(chave)) {
          unicas.set(chave, { ...especialidade, categoriaSlug: categoria.slug, categoriaNome: categoria.nome });
        }
      }
    }
  }
  return [...unicas.values()].sort((a, b) =>
    a.categoriaNome.localeCompare(b.categoriaNome, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

export function filtrarClinicasDaVisao(
  clinicas: ClinicaVisao[],
  busca: string,
  categoriaSlug: string | null,
  especialidadeKey: string | null,
): ClinicaVisao[] {
  const termos = normalizarBuscaVisao(busca).split(/\s+/).filter(Boolean);
  const porId = new Map<number, ClinicaVisao>();
  for (const clinica of clinicas) {
    if (categoriaSlug && !clinica.categorias.some((categoria) => categoria.slug === categoriaSlug)) continue;
    if (especialidadeKey) {
      const [categoriaFiltro, especialidadeFiltro] = especialidadeKey.split(":");
      if (!clinica.categorias.some((categoria) =>
        categoria.slug === categoriaFiltro &&
        categoria.especialidades.some((especialidade) => especialidade.slug === especialidadeFiltro),
      )) continue;
    }
    const texto = normalizarBuscaVisao([
      clinica.nome,
      clinica.status,
      clinica.ativa ? "ativa ativa" : "inativa inativa",
      ...clinica.categorias.flatMap((categoria) => [
        categoria.nome,
        ...categoria.especialidades.map((especialidade) => especialidade.nome),
      ]),
    ].join(" "));
    if (!termos.every((termo) => texto.includes(termo))) continue;
    porId.set(clinica.id, clinica);
  }
  return [...porId.values()].sort((a, b) =>
    Number(b.ativa) - Number(a.ativa) || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}
