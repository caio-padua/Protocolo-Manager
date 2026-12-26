// Cliente das rotas da PINTURA DA ARCADA (PAXODONTO). A clínica vem do servidor; nenhum caminho interno de armazenamento chega à tela.
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
export type DenteNominal = 11 | 21;
export interface ResumoLente {
  fechada: boolean; triangulos: number; contornoArestas: number;
  global: { amostras: number; minMm: number | null; medianaMm: number | null; maxMm: number | null };
  interior: { faces: number; amostras: number; minMm: number | null; medianaMm: number | null; maxMm: number | null } | null;
}
export interface ComparacaoDente {
  fdi: DenteNominal; triangulosManual: number; triangulosPintado: number; emComum: number; somenteManual: number; somentePintado: number; jaccard: number;
  manual: { larguraMm: number; alturaMm: number; zMargemMm: number }; pintado: { larguraMm: number; alturaMm: number; zMargemMm: number };
  margemGengivalDeslocadaMm: number; fonte: { pintados: number; regraAntigaPorFaltaDeVoto: number; excluidosPorGengivaPintada: number };
  lenteManual: ResumoLente; lentePintada: ResumoLente;
}
export interface VistaPintura {
  vista: string; rotulo: string; pixelsCobertos: number; temPintada: boolean; votos: { pixelsClassificados: number; reamostrada: boolean } | null;
  recibo: { estado: string; modelo: string; custoUsd: number; custoEstado: string; tokensEntrada: number | null; tokensSaida: number | null; latenciaMs: number; motivo: string | null } | null;
}
export interface RegistroRevisao { fdi: DenteNominal; escolha: "pintura" | "corte_manual" | "indefinido"; papel: "dentista" | "protetico"; nota: string; em: string; aprovacaoClinica: false }
export interface Pintura {
  id: number; client_id: number; criado_em_brt: string; estado: "em_andamento" | "concluida" | "falhou" | "incerta"; motivo: string | null; modelo: string; custo_usd: number;
  vistas: VistaPintura[];
  marcas: { gengiva?: number; esmalte?: number; cervical?: number; semVoto?: number; semMaioria?: number; triangulos?: number; vistasUsadas?: number; faixaMaioria?: number };
  comparacao: { dentes?: ComparacaoDente[]; lateralidade?: string; estudoReferenciaId?: number;
    /** Separação dos dentes pelo motor do DRESTEVES (mesmo núcleo do Estúdio Matrix). Ausente nas pinturas antigas, feitas pelo separador anterior. */
    separacao?: { versao: string; revisaoReferencia: string; arcada: string; totalTriangulos: number; gengiva: number; semIdentificacao: number; emDentes: number; ausentesFdi: number[]; auditoria?: { nota: number; aprovada: boolean } };
    dentesMotor?: Array<{ id: string; fdiProvisorio: number; fdiConfirmado: false; triangulos: number; solidoFechado: boolean; raizMedida: false }> };
  revisao_humana: { historico?: RegistroRevisao[] };
}
export interface RespostaLista { pinturas: Pintura[]; podeIniciar: boolean; vistasPadrao: Array<{ id: string; rotulo: string }>; reservaPorChamadaUsd: number; legenda: Array<{ cor: string; texto: string }>; aviso?: string }

async function erroDe(r: Response): Promise<Error> { const c = await r.json().catch(() => ({})) as { error?: string }; return new Error(c.error ?? `Erro ${r.status}`); }
export async function listarPinturas(clientId: number): Promise<RespostaLista> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/pinturas-arcada`, { headers: collabAuthHeaders() }); if (!r.ok) throw await erroDe(r);
  const corpo = await r.json() as Partial<RespostaLista>; // resposta fora do contrato = erro explícito, nunca tela vazia fingindo sucesso
  if (!Array.isArray(corpo.pinturas)) throw new Error("Resposta inesperada do servidor ao listar as pinturas.");
  return corpo as RespostaLista;
}
export async function abrirImagemPintura(id: number, vista: string, tipo: "foto" | "mapa" | "pintada" | "comparacao"): Promise<string> {
  const r = await fetch(`${BASE}/api/odonto/pinturas-arcada/${id}/imagem/${vista}/${tipo}`, { headers: collabAuthHeaders() }); if (!r.ok) throw await erroDe(r); return URL.createObjectURL(await r.blob());
}
export async function baixarLentePintura(id: number, fonte: "manual" | "pintada", fdi: DenteNominal, formato: "stl" | "glb"): Promise<void> {
  const r = await fetch(`${BASE}/api/odonto/pinturas-arcada/${id}/lente/${fonte}/${fdi}/${formato}`, { headers: collabAuthHeaders() }); if (!r.ok) throw await erroDe(r);
  const url = URL.createObjectURL(await r.blob()), a = document.createElement("a"); a.href = url; a.download = `lente-${fdi}-${fonte}-pintura-${id}.${formato}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export async function registrarEscolha(id: number, corpo: { fdi: DenteNominal; escolha: RegistroRevisao["escolha"]; papel: RegistroRevisao["papel"]; nota: string }): Promise<void> {
  const r = await fetch(`${BASE}/api/odonto/pinturas-arcada/${id}/revisao`, { method: "POST", headers: { ...collabAuthHeaders(), "content-type": "application/json" }, body: JSON.stringify(corpo) }); if (!r.ok) throw await erroDe(r);
}
export async function iniciarPintura(clientId: number, vistas: string[], custoMaximoUsd: number): Promise<{ aviso: string }> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/pinturas-arcada`, { method: "POST", headers: { ...collabAuthHeaders(), "content-type": "application/json" }, body: JSON.stringify({ vistas, confirmoCustoMaximoUsd: custoMaximoUsd }) }); if (!r.ok) throw await erroDe(r); return r.json();
}
export const ROTULO_ESTADO_PINTURA: Record<Pintura["estado"], string> = { em_andamento: "Em andamento", concluida: "Concluída", falhou: "Falhou (nada inventado)", incerta: "Resultado incerto (parado)" };
export const usd = (n: number): string => `US$ ${n.toFixed(4).replace(".", ",")}`;
export const mm = (n: number | null | undefined): string => (n === null || n === undefined ? "não medido" : `${n.toFixed(2).replace(".", ",")} mm`);
export const pct = (n: number): string => `${(n * 100).toFixed(1).replace(".", ",")}%`;
