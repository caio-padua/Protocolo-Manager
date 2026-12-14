// Categoria oficial do contexto atual (Odontologia, Medicina, ...).
// Valor único calculado pelo Layout: a categoria da clínica de referência escolhida em
// "Visões da Plataforma" (só prévia visual, nunca troca a empresa operacional) ou, sem
// referência, a categoria da própria empresa da sessão. Telas só LEEM; ninguém grava aqui.
import { createContext, useContext, type ReactNode } from "react";

const CategoriaContexto = createContext<string | null>(null);

export function CategoriaContextoProvider({ slug, children }: { slug: string | null | undefined; children: ReactNode }) {
  return <CategoriaContexto.Provider value={slug ?? null}>{children}</CategoriaContexto.Provider>;
}

export function useCategoriaContexto(): string | null {
  return useContext(CategoriaContexto);
}

export const ehCategoriaOdontologia = (slug: string | null | undefined): boolean => slug === "odontologia";

export function useContextoOdontologico(): boolean {
  return ehCategoriaOdontologia(useCategoriaContexto());
}
