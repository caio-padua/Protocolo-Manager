// PAX MEMBER > diretório de clínicas: tipos da resposta do servidor e filtros puros (sem tela, testáveis).
export type OrigemCodigo = "cadastro" | "vinculo_adicional" | "pax_member";
export interface ClinicaDto {
  empresaId: number; nome: string; cidade: string | null; estado: string | null;
  especialidades: string[]; souCliente: boolean; origens: { codigo: OrigemCodigo; rotulo: string }[];
}
export interface EspecialidadeDto { id: number | null; nome: string; clinicas: number; souClienteEm: number }
export interface CategoriaDto {
  id: number; slug: string; nome: string; clinicas: number; souClienteEm: number;
  especialidades: EspecialidadeDto[]; lista: ClinicaDto[];
}
export interface DiretorioDto { totais: { clinicas: number; categorias: number; souClienteEm: number }; categorias: CategoriaDto[] }

/** Minúsculas e sem acento, para a busca achar "Sao Paulo" e "São Paulo". */
export const normalizar = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export interface Filtro { especialidade: string | null; soMinhas: boolean; busca: string }

/** Clínicas da categoria que passam nos filtros. A ordem do servidor (minhas primeiro, depois A-Z) é preservada. */
export function filtrarClinicas(cat: CategoriaDto, f: Filtro): ClinicaDto[] {
  const q = normalizar(f.busca);
  return cat.lista.filter((c) =>
    (!f.soMinhas || c.souCliente)
    && (f.especialidade === null || c.especialidades.includes(f.especialidade))
    && (q === "" || normalizar(`${c.nome} ${c.cidade ?? ""} ${c.estado ?? ""}`).includes(q)));
}

/** Categoria aberta ao chegar: a primeira em que a pessoa já é cliente; sem nenhuma, a primeira da lista. */
export function categoriaInicial(d: DiretorioDto): number | null {
  return (d.categorias.find((c) => c.souClienteEm > 0) ?? d.categorias[0])?.id ?? null;
}

export interface MinhaClinica { empresaId: number; nome: string; cidade: string | null; estado: string | null; categorias: string[]; origens: string[] }

/** Clínicas onde sou cliente, cada uma UMA vez (mesmo que apareça em mais de uma categoria). */
export function minhasClinicas(d: DiretorioDto): MinhaClinica[] {
  const mapa = new Map<number, MinhaClinica>();
  for (const cat of d.categorias) for (const c of cat.lista) {
    if (!c.souCliente) continue;
    const m = mapa.get(c.empresaId) ?? { empresaId: c.empresaId, nome: c.nome, cidade: c.cidade, estado: c.estado, categorias: [], origens: c.origens.map((o) => o.rotulo) };
    m.categorias.push(cat.nome); mapa.set(c.empresaId, m);
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
}

export const localDaClinica = (c: { cidade: string | null; estado: string | null }): string =>
  [c.cidade, c.estado].map((x) => (x ?? "").trim()).filter(Boolean).join(" / ") || "Local não informado";
