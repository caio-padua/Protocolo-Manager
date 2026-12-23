// PAX DentalWorks: ACEITE DA PEÇA pelo protético. A trava é mecânica (a linha gravada não pode ter falha) e humana (alguém aceitou).
// O servidor recalcula a validação da linha enviada; métrica forjada pelo navegador é ignorada. Registros só se acrescentam.
import { sql } from "drizzle-orm";
import type { Executor } from "../odonto/odonto-servico";
import { ErroOdonto } from "../odonto/odonto-servico";
import { prepararCaso } from "../odonto/linha-unica";
import { ErroProtetico } from "./servico";

export const NOTA_MAX = 500;

export interface AceiteRegistrado {
  id: number; decisao: "aceita" | "recusada"; profissionalId: number | null; nota: string | null; linhaChave: string | null; linhaImpressao: string | null;
  naoMedido: string[]; validacaoOk: boolean | null; criadoEm: string;
}
const mapear = (r: any): AceiteRegistrado => ({
  id: Number(r.id), decisao: r.decisao, profissionalId: r.profissional_id === null ? null : Number(r.profissional_id), nota: (r.nota ?? null) as string | null,
  linhaChave: (r.linha_chave ?? null) as string | null, linhaImpressao: (r.linha_impressao ?? null) as string | null,
  naoMedido: Array.isArray(r.nao_medido) ? r.nao_medido.map(String) : [], validacaoOk: r.validacao ? Boolean((r.validacao as { ok?: boolean }).ok) : null,
  criadoEm: new Date(r.criado_em).toISOString(),
});

async function etapaAtual(exec: Executor, empresaId: number, casoId: number): Promise<{ exige: boolean; rotulo: string | null }> {
  const c = await exec(sql`SELECT c.etapa_ordem, e.exige_aceite, e.rotulo FROM protetico_casos c
    LEFT JOIN protetico_etapas e ON e.empresa_id = c.empresa_id AND e.ordem = c.etapa_ordem
    WHERE c.id = ${casoId} AND c.empresa_id = ${empresaId}`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
  return { exige: Boolean(c.rows[0].exige_aceite), rotulo: (c.rows[0].rotulo ?? null) as string | null };
}

/** Situação atual: vale o ÚLTIMO registro. Sem registro = pendente. */
export async function situacaoDoAceite(exec: Executor, empresaId: number, casoId: number) {
  const etapa = await etapaAtual(exec, empresaId, casoId);
  const u = await exec(sql`SELECT * FROM protetico_caso_aceites WHERE empresa_id = ${empresaId} AND caso_id = ${casoId} ORDER BY id DESC LIMIT 1`);
  const ultimo = u.rows[0] ? mapear(u.rows[0]) : null;
  const aceito = ultimo?.decisao === "aceita" && ultimo.validacaoOk === true;
  return { etapaExigeAceite: etapa.exige, etapa: etapa.rotulo, aceito, pendente: etapa.exige && !aceito, ultimo };
}
export async function historicoDeAceites(exec: Executor, empresaId: number, casoId: number): Promise<AceiteRegistrado[]> {
  await etapaAtual(exec, empresaId, casoId);
  const r = await exec(sql`SELECT * FROM protetico_caso_aceites WHERE empresa_id = ${empresaId} AND caso_id = ${casoId} ORDER BY id DESC LIMIT 50`);
  return r.rows.map(mapear);
}

/** Registra aceite (com a Linha Única do protético, recalculada aqui) ou recusa (com motivo). Só vale na etapa que exige aceite. */
export async function registrarAceite(exec: Executor, empresaId: number, casoId: number, profissionalId: number | null, b: Record<string, unknown>) {
  const etapa = await etapaAtual(exec, empresaId, casoId);
  if (!etapa.exige) throw new ErroProtetico(409, `A etapa atual${etapa.rotulo ? ` ("${etapa.rotulo}")` : ""} não pede aceite de peça.`);
  const nota = typeof b.nota === "string" && b.nota.trim() ? b.nota.trim().slice(0, NOTA_MAX) : null;
  if (b.decisao === "recusada") {
    if (!nota) throw new ErroProtetico(400, "Informe o motivo da recusa.");
    const r = await exec(sql`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, profissional_id, nota) VALUES (${empresaId}, ${casoId}, 'recusada', ${profissionalId}, ${nota}) RETURNING id`);
    return { id: Number(r.rows[0].id), decisao: "recusada" as const };
  }
  if (b.decisao !== "aceita") throw new ErroProtetico(400, "Decisão inválida: use aceita ou recusada.");
  let p: ReturnType<typeof prepararCaso>;
  try { p = prepararCaso({ caso: b.caso }); } catch (e) { if (e instanceof ErroOdonto) throw new ErroProtetico(e.status, e.message); throw e; }
  const r = await exec(sql`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, profissional_id, nota, linha_chave, linha_impressao, linha_payload, validacao, nao_medido)
    VALUES (${empresaId}, ${casoId}, 'aceita', ${profissionalId}, ${nota}, ${p.caso.chave}, ${p.impressao}, ${JSON.stringify(p.caso)}::jsonb, ${JSON.stringify(p.validacao)}::jsonb, ${JSON.stringify(p.validacao.naoMedido)}::jsonb) RETURNING id`);
  return { id: Number(r.rows[0].id), decisao: "aceita" as const, impressao: p.impressao, naoMedido: p.validacao.naoMedido };
}
