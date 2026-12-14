// Categoria oficial do contexto atual (Odontologia, Medicina, ...).
// Valor único calculado pelo Layout: a categoria da clínica de referência escolhida em
// "Visões da Plataforma" (só prévia visual, nunca troca a empresa operacional) ou, sem
// referência, a categoria da própria empresa da sessão. Telas só LEEM; ninguém grava aqui.
import { createContext, useContext, type ReactNode } from "react";

const CategoriaContexto = createContext<string | null>(null);

// Especialidades (slugs) da mesma clínica de referência; vazio = nenhuma conhecida.
const EspecialidadesContexto = createContext<readonly string[]>([]);

export function CategoriaContextoProvider({ slug, especialidades, children }: { slug: string | null | undefined; especialidades?: readonly string[]; children: ReactNode }) {
  return (
    <CategoriaContexto.Provider value={slug ?? null}>
      <EspecialidadesContexto.Provider value={especialidades ?? SEM_ESPECIALIDADES}>{children}</EspecialidadesContexto.Provider>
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

export function useContextoHof(): boolean {
  return ehContextoHof(useCategoriaContexto(), useEspecialidadesContexto());
}

export function useCategoriaContexto(): string | null {
  return useContext(CategoriaContexto);
}

export const ehCategoriaOdontologia = (slug: string | null | undefined): boolean => slug === "odontologia";

export function useContextoOdontologico(): boolean {
  return ehCategoriaOdontologia(useCategoriaContexto());
}
