// Cliente das rotas de estudos reais com 3 IAs (somente leitura; a clínica vem do servidor).
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface Receita { espessuraCervicalMm: number; espessuraMeioMm: number; espessuraIncisalMm: number }
export interface Recibo {
  papel: "visao" | "projeto" | "auditoria"; tentativa: number; servico: string; modeloPedido: string; modeloResolvido: string | null; estado: string;
  recibo: string | null; tokensEntrada: number | null; tokensSaida: number | null; latenciaMs: number | null; custoUsd: number; motivo: string | null;
}
export interface AchadoAuditoria { fdi: number; severidade: "info" | "atencao" | "bloqueio"; descricao: string; evidencia: string[] }
export interface SlotRev { estado: "presente" | "ausente"; exameId?: number; resultadoId?: number; triangulos?: number; reaberto?: boolean; nota: string }
export interface RevisaoEstudo {
  revisao: number; derivada_de_revisao: number; criado_em_brt: string; data_ref: string; motivo: string; custo_ia_usd: number; arquivos: Record<string, number>; cofre_item_id: number | null;
  slots: Record<string, SlotRev | Record<string, SlotRev>>;
  ia3_vinculo: { revisaoDaEvidenciaAuditada?: number; parecerAnterior?: string | null; valeComoAuditoriaDestaRevisao?: boolean; novaAuditoria?: string };
  evidencias: { mapaNovo?: { legenda?: string; corRepresenta?: string }; lateralidade?: string; stl3?: { definicao: string; aviso: string; marcadores: Array<{ fdi: number; tipo: "menor" | "maior" | "menor_interior" | "maior_interior"; regiao: string; mm: number; distanciaContornoMm?: number }>; ligacaoComIAs?: { ia1?: string; ia2?: string; ia3?: { parecer: string; achados: Array<{ fdi: number; severidade: string; descricao: string }> } | null } } };
}
export interface AvaliacaoJustificativa { estado: "verificada" | "inconclusiva"; porDente: Array<{ fdi: number; resultado: { estado: "coerente" | "incoerente" | "nao_verificavel" | "contexto_invalido"; textoVerificado: string | null; textoNaoVerificado: string | null; problemas: Array<{ codigo: string; detalhe: string }> } }>; problemas: string[] }
export interface EstudoReal {
  revisoes?: RevisaoEstudo[]; justificativa_avaliacao?: AvaliacaoJustificativa | null;
  id: number; client_id: number; numero: number; data_estudo: string; data_ref: string; estado: "em_andamento" | "consolidado" | "falhou" | "incerto";
  motivo: string | null; parecer: string | null; custo_usd: number; criado_em_brt: string;
  medidas: { dentes?: Array<{ fdi: number; larguraMm: number; alturaCoroaVisivelMm: number; areaLabialMm2: number }>; lentes?: Record<string, { fechada: boolean; volumeMm3: number; espessuraMediaProjetadaMm: number }> } | null;
  alinhamento: { estado: string; motivo: string } | null;
  ia1: { lateralidade?: { conclusao: string; justificativa: string }; achadosRelevantes?: string[]; alinhamentoFotoModelo?: { possivel: string; justificativa: string } } | null;
  ia2: { propostas?: Array<{ fdi: number; confiancaDeclarada: number; receita: Receita; justificativa: string | Record<string, unknown> }>; ressalvas?: string[] } | null;
  ia3: { parecer?: string; achados?: AchadoAuditoria[]; recomendacaoAoDentista?: string } | null;
  chamadas: Recibo[]; arquivos: Record<string, number>; cofre_item_id: number | null;
}

export async function listarEstudosReais(clientId: number): Promise<{ estudos: EstudoReal[]; aviso?: string }> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/estudos-reais`, { headers: collabAuthHeaders() });
  if (!r.ok) { const c = await r.json().catch(() => ({})) as { error?: string }; throw new Error(c.error ?? `Erro ${r.status}`); }
  return r.json();
}
export async function baixarArquivoExame(exameId: number, nome: string): Promise<void> {
  const r = await fetch(`${BASE}/api/odonto/exames/${exameId}/arquivo`, { headers: collabAuthHeaders() });
  if (!r.ok) throw new Error(`Não foi possível abrir o arquivo (erro ${r.status}).`);
  const url = URL.createObjectURL(await r.blob()); const a = document.createElement("a"); a.href = url; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export async function abrirImagemExame(exameId: number): Promise<string> {
  const r = await fetch(`${BASE}/api/odonto/exames/${exameId}/arquivo`, { headers: collabAuthHeaders() });
  if (!r.ok) throw new Error(`Imagem indisponível (erro ${r.status}).`);
  return URL.createObjectURL(await r.blob());
}

export const dataBr = (iso: string): string => { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a}`; };
export const usd = (n: number): string => `US$ ${n.toFixed(4).replace(".", ",")}`;
export const mm = (n: number): string => `${n.toFixed(2).replace(".", ",")} mm`;
export const ROTULO_PARECER: Record<string, string> = { sem_ressalva: "Sem ressalva", com_ressalva: "Com ressalva", recomenda_nao_seguir: "Recomenda não seguir" };
export const ROTULO_ESTADO: Record<EstudoReal["estado"], string> = { em_andamento: "Em andamento", consolidado: "Consolidado", falhou: "Falhou (nada inventado)", incerto: "Resultado incerto (parado)" };
export const ROTULO_PAPEL: Record<Recibo["papel"], string> = { visao: "IA 1 - Visão", projeto: "IA 2 - Projeto", auditoria: "IA 3 - Auditoria" };
/** Tolera estudo sem alguma etapa: nunca inventa valor. */
export const receitaDo = (e: EstudoReal, fdi: number): Receita | null => e.ia2?.propostas?.find((p) => p.fdi === fdi)?.receita ?? null;
