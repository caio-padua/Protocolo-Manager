import { normalizeMatriz, matrizEfetiva, type Matriz } from "@workspace/governanca";
import { getJsonSetting } from "./secure-settings";

export const CHAVE_TETO = "governanca.matriz";
export const chaveReducoes = (empresaId: number) => `governanca.reducoes.${empresaId}`;
export const chaveVagas = (empresaId: number) => `governanca.vagas.${empresaId}`;
export const CHAVE_PRECOS = "governanca.precos";

/**
 * Matriz que o servidor OBEDECE: teto do CEO menos as reducoes da empresa.
 * Sem empresa valida devolve o proprio teto (comportamento anterior).
 * Nunca excede o teto: reducao so desliga.
 */
export async function carregarMatrizEfetiva(empresaId?: number | null): Promise<Matriz> {
  const teto = await getJsonSetting<Matriz>(CHAVE_TETO);
  if (!empresaId || !Number.isSafeInteger(empresaId) || empresaId <= 0) return normalizeMatriz(teto);
  const reducoes = await getJsonSetting<unknown>(chaveReducoes(empresaId));
  return matrizEfetiva(teto, reducoes);
}
