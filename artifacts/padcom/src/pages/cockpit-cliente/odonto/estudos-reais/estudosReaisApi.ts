// Cliente das rotas de estudos reais com 3 IAs (somente leitura; a clínica vem do servidor).
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface Receita { espessuraCervicalMm: number; espessuraMeioMm: number; espessuraIncisalMm: number }
export interface Recibo {
  papel: "visao" | "projeto" | "auditoria"; tentativa: number; servico: string; modeloPedido: string; modeloResolvido: string | null; estado: string;
  recibo: string | null; tokensEntrada: number | null; tokensSaida: number | null; latenciaMs: number | null; custoUsd: number; motivo: string | null;
}
export interface AchadoAuditoria { fdi: number; severidade: "info" | "atencao" | "bloqueio"; descricao: string; evidencia: string[] }
export interface EstudoReal {
  id: number; client_id: number; numero: number; data_estudo: string; data_ref: string; estado: "em_andamento" | "consolidado" | "falhou" | "incerto";
  motivo: string | null; parecer: string | null; custo_usd: number; criado_em_brt: string;
  medidas: { dentes?: Array<{ fdi: number; larguraMm: number; alturaCoroaVisivelMm: number; areaLabialMm2: number }>; lentes?: Record<string, { fechada: boolean; volumeMm3: number; espessuraMediaProjetadaMm: number }> } | null;
  alinhamento: { estado: string; motivo: string } | null;
  ia1: { lateralidade?: { conclusao: string; justificativa: string }; achadosRelevantes?: string[]; alinhamentoFotoModelo?: { possivel: string; justificativa: string } } | null;
  ia2: { propostas?: Array<{ fdi: number; confiancaDeclarada: number; receita: Receita; justificativa: string }>; ressalvas?: string[] } | null;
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
