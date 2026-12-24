// PAX DentalWorks: ACEITE DA PEÇA pelo protético. A trava é mecânica (a linha gravada não pode ter falha) e humana (alguém aceitou).
// O servidor recalcula a validação da linha enviada; métrica forjada pelo navegador é ignorada. Registros só se acrescentam.
import { sql } from "drizzle-orm";
import type { ArmazenamentoOdonto, Executor } from "../odonto/odonto-servico";
import { ErroOdonto } from "../odonto/odonto-servico";
import { prepararCaso } from "../odonto/linha-unica";
import { ErroProtetico } from "./servico";
import { casoTemPecas, conferirPecaAtiva, pedidoDeAceitePeca, situacaoDasPecas, type SituacaoDasPecas } from "./pecas";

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

async function etapaAtual(exec: Executor, empresaId: number, casoId: number): Promise<{ exige: boolean; rotulo: string | null; ordem: number; porPeca: boolean }> {
  const c = await exec(sql`SELECT c.etapa_ordem, e.exige_aceite, e.exige_peca_vinculada, e.rotulo FROM protetico_casos c
    LEFT JOIN protetico_etapas e ON e.empresa_id = c.empresa_id AND e.ordem = c.etapa_ordem
    WHERE c.id = ${casoId} AND c.empresa_id = ${empresaId}`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
  return { exige: Boolean(c.rows[0].exige_aceite), rotulo: (c.rows[0].rotulo ?? null) as string | null, ordem: Number(c.rows[0].etapa_ordem), porPeca: Boolean(c.rows[0].exige_peca_vinculada) };
}

/** Situação atual. A pendência vem da MESMA função do banco que trava o avanço (protetico_aceite_pendente): painel e trava nunca divergem.
 *  Caso com peças vinculadas traz também a situação de cada dente (versão, hash curto, estado). */
export async function situacaoDoAceite(exec: Executor, empresaId: number, casoId: number) {
  const etapa = await etapaAtual(exec, empresaId, casoId);
  const u = await exec(sql`SELECT * FROM protetico_caso_aceites WHERE empresa_id = ${empresaId} AND caso_id = ${casoId} ORDER BY id DESC LIMIT 1`);
  const ultimo = u.rows[0] ? mapear(u.rows[0]) : null;
  const pend = await exec(sql`SELECT protetico_aceite_pendente(${empresaId}, ${casoId}, ${etapa.ordem}) AS pendente`);
  const pendente = Boolean(pend.rows[0]?.pendente);
  const pecas: SituacaoDasPecas = await situacaoDasPecas(exec, empresaId, casoId);
  const aceito = pecas.vinculado && etapa.porPeca ? !pendente : ultimo?.decisao === "aceita" && ultimo.validacaoOk === true;
  return { etapaExigeAceite: etapa.exige, etapa: etapa.rotulo, aceito, pendente, ultimo, porPeca: pecas.vinculado && etapa.porPeca, ...pecas };
}
export async function historicoDeAceites(exec: Executor, empresaId: number, casoId: number): Promise<AceiteRegistrado[]> {
  await etapaAtual(exec, empresaId, casoId);
  const r = await exec(sql`SELECT * FROM protetico_caso_aceites WHERE empresa_id = ${empresaId} AND caso_id = ${casoId} ORDER BY id DESC LIMIT 50`);
  return r.rows.map(mapear);
}

/** Registra aceite (com a Linha Única do protético, recalculada aqui) ou recusa (com motivo). Só vale na etapa que exige aceite. */
export async function registrarAceite(exec: Executor, arm: ArmazenamentoOdonto | null, empresaId: number, casoId: number, profissionalId: number | null, b: Record<string, unknown>) {
  const etapa = await etapaAtual(exec, empresaId, casoId);
  if (!etapa.exige) throw new ErroProtetico(409, `A etapa atual${etapa.rotulo ? ` ("${etapa.rotulo}")` : ""} não pede aceite de peça.`);
  const nota = typeof b.nota === "string" && b.nota.trim() ? b.nota.trim().slice(0, NOTA_MAX) : null;
  const vinculado = await casoTemPecas(exec, empresaId, casoId);
  if (b.fdi !== undefined) {
    if (!vinculado) throw new ErroProtetico(400, "Este caso não tem peças vinculadas por dente.");
    return registrarAceiteDePeca(exec, arm, empresaId, casoId, profissionalId, b, nota);
  }
  if (vinculado && etapa.porPeca) throw new ErroProtetico(400, "Este caso tem peças vinculadas: informe o dente (fdi) e a versão da peça que você está decidindo.", { codigo: "aceite_por_peca" });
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

/** Id do último registro do MESMO dente (0 = nenhum), lido ANTES de conferir a decisão vigente e gravado junto com o novo registro. Dois registros do mesmo dente não podem ter o mesmo anterior
 *  (índice único): quem decidiu olhando o mesmo estado que outro clique já alterou falha no banco, em vez de gravar duplicado. Ler no momento de gravar NÃO serve: já enxergaria o registro do outro clique. */
async function lerAnterior(exec: Executor, casoId: number, fdi: number): Promise<number> {
  const r = await exec(sql`SELECT COALESCE(max(a.id), 0) AS ant FROM protetico_caso_aceites a WHERE a.caso_id = ${casoId} AND a.fdi = ${fdi}`);
  return Number(r.rows[0]?.ant ?? 0);
}
const erroUnico = (e: unknown): boolean => (e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505";
/** Executa a gravação; se outro clique do mesmo dente gravou primeiro (violação do índice único), devolve "simultaneo" em vez de gravar duplicado. */
async function gravarSerial(gravar: () => Promise<{ rows: any[] }>): Promise<{ rows: any[] } | "simultaneo"> {
  try { return await gravar(); } catch (e) { if (erroUnico(e)) return "simultaneo"; throw e; }
}
/** Dois cliques ao mesmo tempo: o segundo devolve o registro do primeiro se a decisão é a mesma (repetido); se a decisão é outra, pede para atualizar. Nunca grava duplicado. */
async function decidirSimultaneo(exec: Executor, empresaId: number, casoId: number, pedido: ReturnType<typeof pedidoDeAceitePeca>, sha256: string) {
  const u = await exec(sql`SELECT id, decisao, peca_versao, arquivo_sha256 FROM protetico_caso_aceites WHERE empresa_id = ${empresaId} AND caso_id = ${casoId} AND fdi = ${pedido.fdi} ORDER BY id DESC LIMIT 1`);
  const x = u.rows[0];
  if (x && x.decisao === pedido.decisao && Number(x.peca_versao) === pedido.versao && x.arquivo_sha256 === sha256) {
    return { id: Number(x.id), decisao: pedido.decisao, fdi: pedido.fdi, versao: pedido.versao, sha256, repetido: true as const };
  }
  throw new ErroProtetico(409, "Outra decisão sobre este dente foi gravada ao mesmo tempo. Atualize a tela e decida de novo.", { codigo: "decisao_simultanea" });
}

/** Aceite ou recusa de UM dente. O servidor confere versão e arquivo (relê os bytes e recalcula o hash) e grava numa instrução só, condicionada à versão ainda ser a ativa. */
async function registrarAceiteDePeca(exec: Executor, arm: ArmazenamentoOdonto | null, empresaId: number, casoId: number, profissionalId: number | null, b: Record<string, unknown>, nota: string | null) {
  if (b.decisao !== "aceita" && b.decisao !== "recusada") throw new ErroProtetico(400, "Decisão inválida: use aceita ou recusada.");
  const pedido = pedidoDeAceitePeca(b, nota);
  if (pedido.decisao === "recusada" && !nota) throw new ErroProtetico(400, "Informe o motivo da recusa.");
  const ativa = await conferirPecaAtiva(exec, arm, empresaId, casoId, pedido);
  const anterior = await lerAnterior(exec, casoId, pedido.fdi); // ANTES da conferência abaixo (ver lerAnterior)
  // Repetir o mesmo clique não acumula registro: se o estado vigente do dente já é esta decisão, devolve o registro existente.
  const vig = await exec(sql`SELECT aceite_id, estado, valido FROM protetico_aceite_vigente(${empresaId}, ${casoId}) WHERE fdi = ${pedido.fdi}`);
  const v = vig.rows[0];
  if (v && ((pedido.decisao === "aceita" && v.estado === "aceito" && v.valido) || (pedido.decisao === "recusada" && v.estado === "recusada"))) {
    return { id: Number(v.aceite_id), decisao: pedido.decisao, fdi: pedido.fdi, versao: pedido.versao, sha256: ativa.sha256, repetido: true };
  }
  const guarda = sql`p.empresa_id = ${empresaId} AND p.caso_id = ${casoId} AND p.fdi = ${pedido.fdi} AND p.versao = ${pedido.versao} AND p.arquivo_sha256 = ${ativa.sha256}
    AND p.versao = (SELECT max(z.versao) FROM protetico_caso_pecas z WHERE z.caso_id = p.caso_id AND z.fdi = p.fdi)`;
  const obsoleta = () => new ErroProtetico(409, "A peça mudou de versão enquanto você decidia. Atualize e decida de novo.", { codigo: "versao_obsoleta" });
  if (pedido.decisao === "recusada") {
    const r = await gravarSerial(() => exec(sql`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, profissional_id, nota, fdi, peca_versao, arquivo_sha256, anterior_id)
      SELECT ${empresaId}, ${casoId}, 'recusada', ${profissionalId}, ${nota}, p.fdi, p.versao, p.arquivo_sha256, ${anterior} FROM protetico_caso_pecas p WHERE ${guarda} RETURNING id`));
    if (r === "simultaneo") return decidirSimultaneo(exec, empresaId, casoId, pedido, ativa.sha256);
    if (!r.rows[0]) throw obsoleta();
    return { id: Number(r.rows[0].id), decisao: "recusada" as const, fdi: pedido.fdi, versao: pedido.versao, sha256: ativa.sha256, repetido: false };
  }
  let p: ReturnType<typeof prepararCaso>;
  try { p = prepararCaso({ caso: b.caso }); } catch (e) { if (e instanceof ErroOdonto) throw new ErroProtetico(e.status, e.message); throw e; }
  if (!p.caso.dentes.some((d) => d.fdi === pedido.fdi)) throw new ErroProtetico(400, `A linha enviada não contém o dente ${pedido.fdi}.`);
  const r = await gravarSerial(() => exec(sql`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, profissional_id, nota, linha_chave, linha_impressao, linha_payload, validacao, nao_medido, fdi, peca_versao, arquivo_sha256, dependencias, anterior_id)
    SELECT ${empresaId}, ${casoId}, 'aceita', ${profissionalId}, ${nota}, ${p.caso.chave}, ${p.impressao}, ${JSON.stringify(p.caso)}::jsonb, ${JSON.stringify(p.validacao)}::jsonb, ${JSON.stringify(p.validacao.naoMedido)}::jsonb,
      p.fdi, p.versao, p.arquivo_sha256,
      COALESCE((SELECT jsonb_object_agg(d.f::text, (SELECT max(q.versao) FROM protetico_caso_pecas q WHERE q.caso_id = p.caso_id AND q.fdi = d.f)) FROM unnest(p.depende_de) d(f)), '{}'::jsonb),
      ${anterior}
    FROM protetico_caso_pecas p WHERE ${guarda} RETURNING id`));
  if (r === "simultaneo") return decidirSimultaneo(exec, empresaId, casoId, pedido, ativa.sha256);
  if (!r.rows[0]) throw obsoleta();
  return { id: Number(r.rows[0].id), decisao: "aceita" as const, fdi: pedido.fdi, versao: pedido.versao, sha256: ativa.sha256, impressao: p.impressao, naoMedido: p.validacao.naoMedido, repetido: false };
}
