import type { Pool } from "pg";
import { ErroPaxmkt, evento } from "./paxmkt";
import { licencasDaEmpresa, type ModuloV1 } from "./paxmkt-v1";

type Db = Pick<Pool, "query">;

export const ESTAGIOS = [
  { id: "novo", label: "Novo Lead" },
  { id: "qualificando", label: "Qualificando" },
  { id: "proposta", label: "Proposta" },
  { id: "fechado", label: "Fechado" },
] as const;
export const FORMATOS = ["Feed 1:1", "Stories 9:16", "Banner 16:9"] as const;
export const STATUS_CRIATIVO = ["aprovado", "em_revisao"] as const;

/** Equipe PAXMKT só altera com papel operacional; qualquer vínculo de cliente (inclusive colaborador) trabalha o quadro do dia a dia. */
export const podeEscrever = (p: { papel: string; corporate: boolean }) =>
  p.corporate ? ["proprietario", "comercial", "operacoes"].includes(p.papel) : true;

const reais = (c: unknown) => Number(c) / 100;
const idNum = (raw: string): number => {
  if (!/^[1-9]\d{0,17}$/.test(raw)) throw new ErroPaxmkt(404, "Item não encontrado.");
  return Number(raw);
};

/** Período em dias: inteiro de 1 a 365; vazio = 30. Valor estranho é recusado, nunca corrigido em silêncio. */
export function periodo(raw: unknown): number {
  if (raw === undefined) return 30;
  const s = String(raw);
  if (!/^\d{1,3}$/.test(s) || Number(s) < 1 || Number(s) > 365) throw new ErroPaxmkt(400, "Período inválido: use de 1 a 365 dias.");
  return Number(s);
}

/** Módulo precisa estar ATIVO (não basta solicitado ou em implantação). Lê o banco a cada chamada. */
export async function exigirModuloAtivo(db: Db, empresaId: number, modulo: ModuloV1): Promise<void> {
  const l = await licencasDaEmpresa(db, empresaId);
  if (l[modulo] !== "ativo") throw new ErroPaxmkt(403, "Este módulo não está ativo para a empresa.");
}

// ---- Tráfego -------------------------------------------------------------------------------------------------
export async function serieTrafego(db: Db, empresaId: number, dias: number) {
  const r = await db.query(
    `SELECT dia::text AS day, sum(investimento_centavos) AS inv, sum(cliques)::int AS cliques, sum(leads)::int AS leads
       FROM paxmkt_serie_trafego WHERE empresa_id=$1 AND dia > current_date - $2::int GROUP BY dia ORDER BY dia`, [empresaId, dias]);
  return r.rows.map((x) => ({
    day: x.day as string, investimento: reais(x.inv), cliques: x.cliques as number, leads: x.leads as number,
    cpl: x.leads > 0 ? Math.round((Number(x.inv) / 100 / x.leads) * 100) / 100 : null,
  }));
}
export async function campanhas(db: Db, empresaId: number) {
  const r = await db.query(`SELECT id, nome, canal, investimento_centavos, cliques, leads FROM paxmkt_campanha WHERE empresa_id=$1 ORDER BY investimento_centavos DESC, id LIMIT 200`, [empresaId]);
  return r.rows.map((x) => ({ id: String(x.id), name: x.nome, channel: x.canal, investimento: reais(x.investimento_centavos), cliques: x.cliques, leads: x.leads }));
}

// ---- Captação ------------------------------------------------------------------------------------------------
export async function paginasDeCaptura(db: Db, empresaId: number) {
  const r = await db.query(`SELECT id, nome, caminho, visitas, leads FROM paxmkt_landing WHERE empresa_id=$1 ORDER BY leads DESC, id LIMIT 200`, [empresaId]);
  return r.rows.map((x) => ({ id: String(x.id), name: x.nome, path: x.caminho, visitas: x.visitas, leads: x.leads }));
}
/** Leads são dados pessoais: cada leitura fica registrada na trilha da empresa. Nunca devolve dado clínico. */
export async function listarLeads(db: Db, empresaId: number, limite: unknown, ator: number | null) {
  const s = limite === undefined ? "20" : String(limite);
  if (!/^\d{1,3}$/.test(s) || Number(s) < 1 || Number(s) > 100) throw new ErroPaxmkt(400, "Limite inválido: use de 1 a 100.");
  const r = await db.query(`SELECT id, nome, local, pagina, origem, nota, criado_em FROM paxmkt_lead WHERE empresa_id=$1 ORDER BY criado_em DESC, id DESC LIMIT $2`, [empresaId, Number(s)]);
  await evento(db, empresaId, "leads_lidos", { quantidade: r.rowCount }, ator);
  return r.rows.map((x) => ({ id: String(x.id), name: x.nome, location: x.local, page: x.pagina, origin: x.origem, score: x.nota, createdAt: new Date(x.criado_em).toISOString() }));
}

// ---- CRM -----------------------------------------------------------------------------------------------------
const negocioJson = (x: any) => ({ id: String(x.id), title: x.titulo, contact: x.contato, value: reais(x.valor_centavos), stage: x.estagio, note: x.nota });
export async function negocios(db: Db, empresaId: number) {
  const r = await db.query(`SELECT id, titulo, contato, valor_centavos, estagio, nota FROM paxmkt_negocio WHERE empresa_id=$1 ORDER BY id DESC LIMIT 500`, [empresaId]);
  return { stages: ESTAGIOS, deals: r.rows.map(negocioJson) };
}
export async function criarNegocio(db: Db, empresaId: number, b: Record<string, unknown>, ator: number | null) {
  const titulo = typeof b.title === "string" ? b.title.trim() : "";
  const contato = typeof b.contact === "string" ? b.contact.trim() : "";
  const nota = typeof b.note === "string" ? b.note.trim() : "";
  const valor = b.value === undefined ? 0 : b.value;
  if (!titulo || titulo.length > 200 || !contato || contato.length > 200 || nota.length > 500) throw new ErroPaxmkt(400, "Título e contato são obrigatórios (até 200 caracteres); nota até 500.");
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > 1_000_000_000) throw new ErroPaxmkt(400, "Valor inválido.");
  const r = await db.query(
    `INSERT INTO paxmkt_negocio (empresa_id, titulo, contato, valor_centavos, nota, criado_por) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, titulo, contato, valor_centavos, estagio, nota`,
    [empresaId, titulo, contato, Math.round(valor * 100), nota, ator]);
  await evento(db, empresaId, "negocio_criado", { id: r.rows[0].id }, ator);
  return negocioJson(r.rows[0]);
}
export async function moverNegocio(db: Db, empresaId: number, rawId: string, estagio: unknown, ator: number | null) {
  if (!ESTAGIOS.some((e) => e.id === estagio)) throw new ErroPaxmkt(400, "Etapa inválida.");
  const id = idNum(rawId);
  const antes = await db.query(`SELECT estagio FROM paxmkt_negocio WHERE id=$1 AND empresa_id=$2 FOR UPDATE`, [id, empresaId]);
  if (!antes.rowCount) throw new ErroPaxmkt(404, "Negócio não encontrado.");
  const r = await db.query(
    `UPDATE paxmkt_negocio SET estagio=$3, atualizado_em=now(), fechado_em = CASE WHEN $3='fechado' THEN COALESCE(fechado_em, now()) ELSE NULL END
      WHERE id=$1 AND empresa_id=$2 RETURNING id, titulo, contato, valor_centavos, estagio, nota`, [id, empresaId, estagio]);
  if (antes.rows[0].estagio !== estagio) await evento(db, empresaId, "negocio_movido", { id, de: antes.rows[0].estagio, para: estagio }, ator);
  return negocioJson(r.rows[0]);
}

// ---- Marca ---------------------------------------------------------------------------------------------------
const criativoJson = (x: any) => ({ id: String(x.id), title: x.titulo, format: x.formato, status: x.status, campaign: x.campanha, previewUrl: x.preview_url ?? null, downloadUrl: x.download_url ?? null });
export async function criativos(db: Db, empresaId: number) {
  const r = await db.query(`SELECT id, titulo, formato, status, campanha, preview_url, download_url FROM paxmkt_criativo WHERE empresa_id=$1 ORDER BY id DESC LIMIT 500`, [empresaId]);
  return r.rows.map(criativoJson);
}
export async function criarCriativo(db: Db, empresaId: number, b: Record<string, unknown>, ator: number | null) {
  const titulo = typeof b.title === "string" ? b.title.trim() : "";
  const campanha = typeof b.campaign === "string" ? b.campaign.trim() : "";
  if (!titulo || titulo.length > 200 || campanha.length > 200) throw new ErroPaxmkt(400, "Título obrigatório (até 200 caracteres).");
  if (!(FORMATOS as readonly string[]).includes(String(b.format))) throw new ErroPaxmkt(400, "Formato inválido.");
  const r = await db.query(`INSERT INTO paxmkt_criativo (empresa_id, titulo, formato, campanha, criado_por) VALUES ($1,$2,$3,$4,$5) RETURNING id, titulo, formato, status, campanha, preview_url, download_url`,
    [empresaId, titulo, b.format, campanha, ator]);
  await evento(db, empresaId, "criativo_criado", { id: r.rows[0].id }, ator);
  return criativoJson(r.rows[0]);
}
export async function aprovarCriativo(db: Db, empresaId: number, rawId: string, status: unknown, ator: number | null) {
  if (!(STATUS_CRIATIVO as readonly string[]).includes(String(status))) throw new ErroPaxmkt(400, "Situação inválida.");
  const id = idNum(rawId);
  const r = await db.query(
    `UPDATE paxmkt_criativo SET status=$3, aprovado_por = CASE WHEN $3='aprovado' THEN $4::int ELSE NULL END, aprovado_em = CASE WHEN $3='aprovado' THEN now() ELSE NULL END
      WHERE id=$1 AND empresa_id=$2 RETURNING id, titulo, formato, status, campanha, preview_url, download_url`, [id, empresaId, status, ator]);
  if (!r.rowCount) throw new ErroPaxmkt(404, "Peça não encontrada.");
  await evento(db, empresaId, "criativo_" + status, { id }, ator);
  return criativoJson(r.rows[0]);
}

// ---- Visão geral ---------------------------------------------------------------------------------------------
/**
 * Totais só com o que existe de verdade. Agendamentos e atendimentos ainda não têm fonte: vêm null (nunca zero) e o funil
 * fica vazio, porque a regra do pacote (valor = próxima etapa + saídas + pendentes) não pode ser cumprida sem a fonte.
 */
export async function visaoGeral(db: Db, empresaId: number, dias: number) {
  const t = await db.query(
    `SELECT count(*)::int AS n, sum(investimento_centavos) AS inv, sum(cliques)::int AS cliques, sum(leads)::int AS leads
       FROM paxmkt_serie_trafego WHERE empresa_id=$1 AND dia > current_date - $2::int`, [empresaId, dias]);
  const rec = await db.query(
    `SELECT sum(valor_centavos) AS rec FROM paxmkt_negocio WHERE empresa_id=$1 AND estagio='fechado' AND fechado_em > now() - make_interval(days => $2::int)`, [empresaId, dias]);
  const x = t.rows[0];
  const tem = x.n > 0;
  return {
    totals: {
      investimento: tem ? reais(x.inv) : null, cliques: tem ? x.cliques : null, leads: tem ? x.leads : null,
      agendamentos: null, atendimentos: null, receita: rec.rows[0].rec === null ? null : reais(rec.rows[0].rec),
    },
    funnel: [] as unknown[],
  };
}

// ---- PAXMKT Credits: livro de lançamentos (sem saldo, sem custódia) --------------------------------------------
export const CENTROS = ["traffic", "lead", "crm", "brand", "geral"] as const;
const lancJson = (x: any) => ({ id: String(x.id), key: x.chave, kind: x.natureza, center: x.centro, description: x.descricao, amount: reais(x.valor_centavos), reversesId: x.estorna_id == null ? null : String(x.estorna_id), environment: x.ambiente, createdAt: new Date(x.criado_em).toISOString() });
export async function extratoCredits(db: Db, empresaId: number, limite: unknown) {
  const n = limite === undefined ? 50 : Number(limite);
  if (!Number.isInteger(n) || n < 1 || n > 200) throw new ErroPaxmkt(400, "Limite inválido: use de 1 a 200.");
  const itens = await db.query(`SELECT * FROM paxmkt_credito_lancamento WHERE empresa_id=$1 ORDER BY id DESC LIMIT $2`, [empresaId, n]);
  const tot = await db.query(
    `SELECT centro, SUM(CASE WHEN natureza='consumo' THEN valor_centavos ELSE -valor_centavos END)::bigint AS liquido, COUNT(*)::int AS qtd
       FROM paxmkt_credito_lancamento WHERE empresa_id=$1 GROUP BY centro ORDER BY centro`, [empresaId]);
  const byCenter = tot.rows.map((r: any) => ({ center: r.centro, net: reais(r.liquido), entries: r.qtd }));
  return { items: itens.rows.map(lancJson), byCenter, totalNet: byCenter.reduce((s: number, c: { net: number }) => s + c.net, 0), custody: false, note: "Livro de consumo. Não guarda saldo nem recebe dinheiro." };
}
/** Só o dono da plataforma lança (tarifa e cobrança são dele). Idempotente por chave: repetição devolve o mesmo lançamento; chave igual com conteúdo diferente é recusada. */
export async function lancarCredito(db: Db, empresaId: number, b: Record<string, unknown>, ator: number | null) {
  const chave = typeof b.key === "string" ? b.key.trim() : "";
  const natureza = b.kind;
  const centro = b.center;
  const descricao = typeof b.description === "string" ? b.description.trim() : "";
  if (chave.length < 8 || chave.length > 120) throw new ErroPaxmkt(400, "Chave de idempotência obrigatória (8 a 120 caracteres).");
  if (natureza !== "consumo" && natureza !== "estorno") throw new ErroPaxmkt(400, "Natureza inválida.");
  if (!CENTROS.includes(centro as never)) throw new ErroPaxmkt(400, "Centro de resultado inválido.");
  if (!descricao || descricao.length > 300) throw new ErroPaxmkt(400, "Descrição obrigatória (até 300 caracteres).");
  let centavos: number;
  let estorna: number | null = null;
  if (natureza === "estorno") {
    estorna = idNum(String(b.reversesId ?? ""));
    const orig = await db.query(`SELECT natureza, valor_centavos, centro FROM paxmkt_credito_lancamento WHERE id=$1 AND empresa_id=$2`, [estorna, empresaId]);
    if (!orig.rowCount || orig.rows[0].natureza !== "consumo") throw new ErroPaxmkt(404, "Lançamento de consumo não encontrado.");
    centavos = Number(orig.rows[0].valor_centavos); // estorno é sempre integral
    if (centro !== orig.rows[0].centro) throw new ErroPaxmkt(400, "O estorno deve usar o mesmo centro do consumo.");
  } else {
    const v = b.amount;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1_000_000_000) throw new ErroPaxmkt(400, "Valor inválido.");
    centavos = Math.round(v * 100);
  }
  const ja = await db.query(`SELECT * FROM paxmkt_credito_lancamento WHERE empresa_id=$1 AND chave=$2`, [empresaId, chave]);
  if (ja.rowCount) {
    const x = ja.rows[0];
    if (x.natureza !== natureza || x.centro !== centro || Number(x.valor_centavos) !== centavos || (x.estorna_id == null ? null : Number(x.estorna_id)) !== estorna) throw new ErroPaxmkt(409, "Esta chave já foi usada com outro conteúdo.");
    return { ...lancJson(x), repeated: true };
  }
  try {
    const r = await db.query(
      `INSERT INTO paxmkt_credito_lancamento (empresa_id, chave, natureza, centro, descricao, valor_centavos, estorna_id, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [empresaId, chave, natureza, centro, descricao, centavos, estorna, ator]);
    await evento(db, empresaId, "credito_lancado", { id: r.rows[0].id, natureza, centro }, ator);
    return { ...lancJson(r.rows[0]), repeated: false };
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErroPaxmkt(409, "Este consumo já foi estornado ou a chave já existe.");
    throw e;
  }
}
