// Atalhos do PAX DentalWorks no cockpit do laboratório. O Cockpit provê; o cartão do cliente (ClientIdentity) consome.
// Fora da categoria Protético não há provedor: o cartão desenha exatamente os botões de sempre.
import { createContext, useContext } from "react";
import { Box, Cog, Flame, Package, type LucideIcon } from "lucide-react";
import type { AtalhoProtetico } from "./proteticoApi";

export interface AtalhosProtetico {
  /** Só os atalhos ativos. */
  atalhos: readonly AtalhoProtetico[];
  abrir: (a: AtalhoProtetico) => void;
}
const Contexto = createContext<AtalhosProtetico | null>(null);
export const ProvedorAtalhosProtetico = Contexto.Provider;
export const useAtalhosProtetico = (): AtalhosProtetico | null => useContext(Contexto);

/** Ícone e linha de apoio de cada destino possível do atalho (o nome do botão vem do banco). */
export const VISUAL_ATALHO: Record<string, { Icone: LucideIcon; apoio: string }> = {
  producao_3d: { Icone: Box, apoio: "Caso e 3D" },
  fresadora: { Icone: Cog, apoio: "Máquinas" },
  forno: { Icone: Flame, apoio: "Ciclos" },
  estoque: { Icone: Package, apoio: "Reposição" },
};
