// Cliente das rotas /api/protetico/*. A empresa vem da sessão no servidor; só a prévia do CEO envia empresaId (somente leitura).
import { useQuery } from "@tanstack/react-query";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface CasoProtetico {
  id: number; clinicaOrigemNome: string | null; clienteRef: string; dente: string; servico: string; material: string | null; cor: string | null;
  etapaOrdem: number; prazo: string | null; espessuraMinMm: number | null; espessuraCritica: boolean; atrasado: boolean; comAlerta: boolean;
  valorCentavos: number; simulado: boolean;
}
export interface ItemEstoque {
  id: number; item: string; cor: string | null; unidade: string; quantidade: number; minimo: number; maximo: number; custoCentavos: number;
  abaixoDoMinimo: boolean; sugestaoCompra: number; custoReposicaoCentavos: number;
}
export interface LoteForno { id: number; programa: string; casos: number; duracaoMin: number; iniciadoEm: string | null; minutosRestantes: number | null }
export type StatusEquipamento = "disponivel" | "em_producao" | "manutencao";
export interface Equipamento { id: number; tipo: "fresadora" | "impressora"; nome: string; status: StatusEquipamento; casoId: number | null; observacao: string | null }
export interface ModuloProtetico { chave: string; nome: string; descricao: string; estado: "ativo" | "disponivel" }
export interface ClinicaResumo { nome: string; ordens: number; emProducao: number; prontas: number; valorCentavos: number }
export interface Indicadores { ordensEmProducao: number; entregasHoje: number; ordensComAlerta: number; itensParaRepor: number; valorEmProducaoCentavos: number }
export interface Financeiro {
  valorTotalCentavos: number; valorEmProducaoCentavos: number; valorProntoParaEnviarCentavos: number;
  porEtapa: { ordem: number; rotulo: string; ordens: number; valorCentavos: number }[]; custoReposicaoCentavos: number;
}
export interface PanoramaProtetico {
  empresaId: number; empresaNome: string | null; hoje: string; rotulos: Record<string, string>; etapas: { ordem: number; rotulo: string }[];
  casos: CasoProtetico[]; estoque: ItemEstoque[]; forno: LoteForno[]; equipamentos: Equipamento[]; modulos: ModuloProtetico[];
  indicadores: Indicadores; clinicas: ClinicaResumo[]; financeiro: Financeiro;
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
    refetchInterval: habilitado ? 60_000 : false, // o relógio do forno anda sozinho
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
export const registrarCasoProtetico = (c: { clienteRef: string; dente: string; servico: string; material?: string; cor?: string; clinicaOrigemNome?: string; prazo?: string; valorCentavos?: number }) => enviar("POST", "/casos", c);
export const mudarStatusEquipamento = (id: number, status: StatusEquipamento, casoId?: number) => enviar("PUT", `/equipamentos/${id}`, { status, casoId });
export const registrarEntradaEstoque = (id: number, quantidade: number) => enviar("POST", `/estoque/${id}/entrada`, { quantidade });
export const iniciarCicloForno = (id: number) => enviar("POST", `/forno/${id}/iniciar`, {});
