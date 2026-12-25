// Liga as medidas que o SERVIDOR gravou no estudo (medidas.dentes) ao validador de justificativa da IA 2. Puro.
// Só entram grandezas em milímetros; área (mm2) e razão não são mm e ficam de fora.
import type { MedidaPersistida } from "./justificativa-projeto";

export interface DenteMedido { fdi: number; larguraMm?: number; alturaCoroaVisivelMm?: number; profundidadeLabialMm?: number }
const GRANDEZAS: Array<[keyof Omit<DenteMedido, "fdi">, string, string]> = [
  ["larguraMm", "largura", "largura"], ["alturaCoroaVisivelMm", "altura-coroa", "altura da coroa visível"], ["profundidadeLabialMm", "profundidade-labial", "profundidade labial"],
];
export function medidasPersistidas(dentes: readonly DenteMedido[] | null | undefined): MedidaPersistida[] {
  const out: MedidaPersistida[] = [];
  for (const d of dentes ?? []) for (const [campo, id, grandeza] of GRANDEZAS) { const v = d[campo]; if (typeof v === "number" && Number.isFinite(v) && v > 0) out.push({ id: `${d.fdi}-${id}`, fdi: d.fdi, grandeza, regiao: null, valorMm: v }); }
  return out;
}
