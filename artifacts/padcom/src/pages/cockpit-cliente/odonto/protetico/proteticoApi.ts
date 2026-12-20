// Cliente das rotas /api/protetico/*. A empresa vem da sessão no servidor; só a prévia do CEO envia empresaId (somente leitura).
import { useQuery } from "@tanstack/react-query";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface CasoProtetico {
  id: number; clinicaOrigemNome: string | null; clienteRef: string; dente: string; servico: string; material: string | null; cor: string | null;
  etapaOrdem: number; prazo: string | null; espessuraMinMm: number | null; espessuraCritica: boolean; simulado: boolean;
}
export interface ItemEstoque { id: number; item: string; cor: string | null; unidade: string; quantidade: number; minimo: number; custoCentavos: number; abaixoDoMinimo: boolean }
export interface LoteForno { id: number; programa: string; casos: number; duracaoMin: number; iniciadoEm: string | null; minutosRestantes: number | null }
export interface PanoramaProtetico {
  empresaId: number; rotulos: Record<string, string>; etapas: { ordem: number; rotulo: string }[];
  casos: CasoProtetico[]; estoque: ItemEstoque[]; forno: LoteForno[];
}

async function erro(r: Response): Promise<Error> {
  const c = await r.json().catch(() => ({})) as { error?: string };
  return new Error(c.error ?? `Erro ${r.status}`);
}

export const chavePanorama = (empresaRef: number | null) => ["protetico-panorama", empresaRef] as const;

export function usePanoramaProtetico(empresaRef: number | null, habilitado: boolean) {
  return useQuery<PanoramaProtetico>({
    queryKey: chavePanorama(empresaRef),
    enabled: habilitado,
    retry: false,
    queryFn: async ({ signal }) => {
      const q = empresaRef ? `?empresaId=${empresaRef}` : "";
      const r = await fetch(`${BASE}/api/protetico/panorama${q}`, { headers: collabAuthHeaders(), signal });
      if (!r.ok) throw await erro(r);
      return (await r.json()) as PanoramaProtetico;
    },
  });
}

async function enviar(metodo: string, caminho: string, corpo?: unknown): Promise<unknown> {
  const r = await fetch(`${BASE}/api/protetico${caminho}`, {
    method: metodo, headers: collabAuthHeaders(corpo ? { "Content-Type": "application/json" } : undefined), body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) throw await erro(r);
  return r.json();
}
export const avancarCaso = (id: number) => enviar("POST", `/casos/${id}/avancar`);
export const registrarCasoProtetico = (c: { clienteRef: string; dente: string; servico: string; material?: string; cor?: string; clinicaOrigemNome?: string; prazo?: string }) => enviar("POST", "/casos", c);
