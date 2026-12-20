// Categoria oficial do contexto atual (Odontologia, Medicina, ...).
// Valor único calculado pelo Layout: a categoria da clínica de referência escolhida em
// "Visões da Plataforma" (só prévia visual, nunca troca a empresa operacional) ou, sem
// referência, a categoria da própria empresa da sessão. Telas só LEEM; ninguém grava aqui.
import { createContext, useContext, type ReactNode } from "react";

const CategoriaContexto = createContext<string | null>(null);

// Especialidades (slugs) da mesma clínica de referência; vazio = nenhuma conhecida.
const EspecialidadesContexto = createContext<readonly string[]>([]);

// Empresa da clínica de referência (prévia do CEO). null = a própria empresa da sessão.
const EmpresaReferenciaContexto = createContext<number | null>(null);
export function useEmpresaReferenciaContexto(): number | null {
  return useContext(EmpresaReferenciaContexto);
}

export function CategoriaContextoProvider({ slug, especialidades, empresaReferenciaId, children }: { slug: string | null | undefined; especialidades?: readonly string[]; empresaReferenciaId?: number | null; children: ReactNode }) {
  return (
    <CategoriaContexto.Provider value={slug ?? null}>
      <EspecialidadesContexto.Provider value={especialidades ?? SEM_ESPECIALIDADES}>
        <EmpresaReferenciaContexto.Provider value={empresaReferenciaId ?? null}>{children}</EmpresaReferenciaContexto.Provider>
      </EspecialidadesContexto.Provider>
    </CategoriaContexto.Provider>
  );
}
const SEM_ESPECIALIDADES: readonly string[] = [];

export function useEspecialidadesContexto(): readonly string[] {
  return useContext(EspecialidadesContexto);
}

/** Slug oficial de Harmonização Orofacial (HOF) no catálogo de especialidades da Odontologia. */
export const ESPECIALIDADE_HOF = "harmonizacao-orofacial-hof";
export const ehContextoHof = (categoria: string | null | undefined, especialidades: readonly string[]): boolean =>
  categoria === "odontologia" && especialidades.includes(ESPECIALIDADE_HOF);

/** Slug oficial de Cirurgia Bucomaxilofacial no catálogo de especialidades da Odontologia. */
export const ESPECIALIDADE_BUCOMAXILO = "cirurgia-bucomaxilofacial";
export type EspecialidadeFacial = "hof" | "bucomaxilo";
/** Um único botão ocupa o terceiro slot. Clínica com as duas especialidades: HOF vence (decisão registrada). */
export function especialidadeFacialDe(categoria: string | null | undefined, especialidades: readonly string[]): EspecialidadeFacial | null {
  if (categoria !== "odontologia") return null;
  if (especialidades.includes(ESPECIALIDADE_HOF)) return "hof";
  if (especialidades.includes(ESPECIALIDADE_BUCOMAXILO)) return "bucomaxilo";
  return null;
}
export function useEspecialidadeFacial(): EspecialidadeFacial | null {
  return especialidadeFacialDe(useCategoriaContexto(), useEspecialidadesContexto());
}

export function useContextoHof(): boolean {
  return ehContextoHof(useCategoriaContexto(), useEspecialidadesContexto());
}

export function useCategoriaContexto(): string | null {
  return useContext(CategoriaContexto);
}

export const ehCategoriaOdontologia = (slug: string | null | undefined): boolean => slug === "odontologia";

/** Laboratório de prótese dentária (categoria Protético): usa o odontograma e ganha o Pax Protético. */
export const ehCategoriaProtetico = (slug: string | null | undefined): boolean => slug === "protetico";
export function useContextoProtetico(): boolean {
  return ehCategoriaProtetico(useCategoriaContexto());
}

/** Segundo andar odontológico: Odontologia e Protético (o laboratório também vê o odontograma). */
export function useContextoOdontologico(): boolean {
  const slug = useCategoriaContexto();
  return ehCategoriaOdontologia(slug) || ehCategoriaProtetico(slug);
}
