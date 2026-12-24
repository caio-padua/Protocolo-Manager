// Cliente das rotas /api/protetico/*. A empresa vem da sessão no servidor; só a prévia do CEO envia empresaId (somente leitura).
import { useQuery } from "@tanstack/react-query";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export type EstadoEspessura = "sem_medida" | "sem_limite" | "abaixo" | "ok";
export type MotivoBloqueio = "nao_contratado" | "sem_permissao";
export interface CasoProtetico {
  id: number; clinicaOrigemNome: string | null; clienteRef: string; dente: string; servico: string; material: string | null; cor: string | null;
  etapaOrdem: number; prazo: string | null;
  /** Espessura INFORMADA no cadastro do caso (nada é medido por esta tela). */
  espessuraMinMm: number | null;
  /** Mínimo cadastrado para o material e a indicação do caso; null = sem limite cadastrado. */
  limiteEspessuraMm: number | null; espessuraEstado: EstadoEspessura;
  espessuraCritica: boolean; atrasado: boolean; comAlerta: boolean;
  /** null = o perfil ou a assinatura não libera o módulo Financeiro: o servidor nem envia o valor. */
  valorCentavos: number | null; simulado: boolean;
  /** Peças da ordem (1 ou mais). `valorCentavos` é o valor TOTAL da ordem. */
  quantidade: number;
  /** Último movimento da ordem (ISO); null quando o servidor não informa. */
  atualizadoEm: string | null;
  /** "pendente" = a etapa atual pede aceite da peça e ainda não há; "aceito" = há; null = a etapa não pede aceite. */
  aceite: "pendente" | "aceito" | null;
}
export interface ItemEstoque {
  id: number; item: string; cor: string | null; unidade: string; quantidade: number; minimo: number; maximo: number; custoCentavos: number;
  abaixoDoMinimo: boolean; sugestaoCompra: number; custoReposicaoCentavos: number;
}
export interface LoteForno { id: number; programa: string; casos: number; duracaoMin: number; iniciadoEm: string | null; minutosRestantes: number | null }
export type StatusEquipamento = "disponivel" | "em_producao" | "manutencao";
export interface Equipamento { id: number; tipo: "fresadora" | "impressora"; nome: string; status: StatusEquipamento; casoId: number | null; observacao: string | null }
export interface ModuloProtetico { chave: string; nome: string; descricao: string; estado: "ativo" | "disponivel"; liberado: boolean; motivo: MotivoBloqueio | null }
export interface AcessoModulo { liberado: boolean; motivo: MotivoBloqueio | null }
export interface EspessuraMinima { id: number; material: string; indicacao: string; minimoMm: number; ativo: boolean }
export type AtalhoChave = "producao_3d" | "fresadora" | "forno" | "estoque";
export interface AtalhoProtetico { slot: number; substitui: string; atalho: string; rotulo: string; ativo: boolean; secao: string | null; liberado: boolean; motivo: MotivoBloqueio | null }
export interface EventoCaso { id: number; em: string; motivo: string; etapaDeId: number | null; etapaParaId: number; de: string | null; para: string }
export interface ClinicaResumo { nome: string; ordens: number; emProducao: number; prontas: number; valorCentavos: number | null }
export interface Indicadores { ordensEmProducao: number; entregasHoje: number; ordensComAlerta: number; itensParaRepor: number | null; valorEmProducaoCentavos: number | null }
export interface Financeiro {
  valorTotalCentavos: number; valorEmProducaoCentavos: number; valorProntoParaEnviarCentavos: number;
  porEtapa: { ordem: number; rotulo: string; ordens: number; valorCentavos: number }[]; custoReposicaoCentavos: number | null;
}
export interface PanoramaProtetico {
  empresaId: number; empresaNome: string | null; hoje: string; rotulos: Record<string, string>; etapas: { ordem: number; rotulo: string; exigeAceite: boolean }[];
  casos: CasoProtetico[]; estoque: ItemEstoque[]; forno: LoteForno[]; equipamentos: Equipamento[]; modulos: ModuloProtetico[];
  indicadores: Indicadores; clinicas: ClinicaResumo[]; financeiro: Financeiro | null;
  acessos: Record<string, AcessoModulo>; espessuras: EspessuraMinima[]; atalhos: AtalhoProtetico[];
}

/** Erro da API; nos 403 de licença traz o módulo e o motivo. */
export class ErroApiProtetico extends Error {
  constructor(mensagem: string, public status: number, public modulo?: string, public motivo?: MotivoBloqueio) { super(mensagem); }
}

async function erro(r: Response): Promise<Error> {
  const c = await r.json().catch(() => ({})) as { error?: string; modulo?: string; motivo?: MotivoBloqueio };
  return new ErroApiProtetico(c.error ?? `Erro ${r.status}`, r.status, c.modulo, c.motivo);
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
/** `etapaEsperada` = etapa que a tela mostrava no clique: se outra tela já avançou o caso, o servidor responde 409 (etapa_mudou) em vez de pular uma etapa. */
export const avancarCaso = (id: number, etapaEsperada?: number) => enviar("POST", `/casos/${id}/avancar`, etapaEsperada === undefined ? undefined : { etapaEsperada });
export const registrarCasoProtetico = (c: { clienteRef: string; dente: string; servico: string; material?: string; cor?: string; clinicaOrigemNome?: string; prazo?: string; valorCentavos?: number; quantidade?: number }) => enviar("POST", "/casos", c);
/** Com `fdi`, `versao` e `sha256` o aceite (ou recusa) vale para UM dente, naquela versão e naquele arquivo; o servidor confere os três contra a peça ativa. */
export interface IdentidadeDaPeca { fdi?: number; versao?: number; sha256?: string }
export const registrarAceitePeca = (id: number, corpo: ({ decisao: "aceita"; caso: unknown; nota?: string } | { decisao: "recusada"; nota: string }) & IdentidadeDaPeca) => enviar("POST", `/casos/${id}/aceite`, corpo);
export const mudarStatusEquipamento = (id: number, status: StatusEquipamento, casoId?: number) => enviar("PUT", `/equipamentos/${id}`, { status, casoId });
export const registrarEntradaEstoque = (id: number, quantidade: number) => enviar("POST", `/estoque/${id}/entrada`, { quantidade });
export const iniciarCicloForno = (id: number) => enviar("POST", `/forno/${id}/iniciar`, {});
export const salvarAtalhoProtetico = (slot: number, a: { substitui: string; atalho: string; rotulo: string; ativo: boolean }) => enviar("PUT", `/atalhos/${slot}`, a);
export const salvarEspessuraMinima = (e: { material: string; indicacao: string; minimoMm: number; ativo?: boolean }) => enviar("PUT", "/espessuras", e);

export function useHistoricoCaso(casoId: number | null, empresaRef: number | null, etapaAtual: number | null) {
  return useQuery<EventoCaso[]>({
    queryKey: ["protetico-historico", empresaRef, casoId, etapaAtual],
    enabled: casoId !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      const q = empresaRef ? `?empresaId=${empresaRef}` : "";
      const r = await fetch(`${BASE}/api/protetico/casos/${casoId}/historico${q}`, { headers: collabAuthHeaders(), signal });
      if (!r.ok) throw await erro(r);
      return (await r.json()) as EventoCaso[];
    },
  });
}

// ---------- peças por dente (E1): situação lida da função única do banco ----------
export type EstadoPecaAceite = "pendente" | "aceito" | "recusada" | "obsoleto" | "validacao_falhou" | "dependencia_mudou";
export interface PecaAceite { fdi: number; versao: number; sha256: string; hashCurto: string; estado: EstadoPecaAceite; valido: boolean; dependeDe: number[] }
export interface SituacaoAceite {
  etapaExigeAceite: boolean; etapa: string | null; aceito: boolean; pendente: boolean;
  /** true = nesta etapa o caso só avança com TODOS os dentes aceitos na versão e no arquivo ativos. */
  porPeca: boolean; vinculado: boolean; clinicaNome: string | null; ordemRef: string | null; pecas: PecaAceite[];
}
export const chaveAceite = (empresaRef: number | null, casoId: number | null) => ["protetico-aceite", empresaRef, casoId] as const;

export function useSituacaoAceite(casoId: number | null, empresaRef: number | null, habilitado: boolean) {
  return useQuery<SituacaoAceite>({
    queryKey: chaveAceite(empresaRef, casoId),
    enabled: habilitado && casoId !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      const q = empresaRef ? `?empresaId=${empresaRef}` : "";
      const r = await fetch(`${BASE}/api/protetico/casos/${casoId}/aceite${q}`, { headers: collabAuthHeaders(), signal });
      if (!r.ok) throw await erro(r);
      return ((await r.json()) as { situacao: SituacaoAceite }).situacao;
    },
  });
}
