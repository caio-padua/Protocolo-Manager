import type { pool as Pool } from "@workspace/db";
import { brtDateTime, brtDisplayDate } from "./brt";

export type Db = typeof Pool;
export type Q = Pick<Db, "query">;

export class ErroCompra extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export type TipoCompra = "manipulacao" | "injetavel" | "sem_tipo";
/** Nomes internos preservados: dinamico = comprometido (reservas dos protocolos fechados), estatico = livre (Estoque Real), fisico = Estoque Vendável. */
export type Saldo = { substanciaId: number; nome: string; fisico: number; dinamico: number; estatico: number; minimo: number; maximo: number };

/**
 * O pedido nasce quando o livre (estático) fica abaixo do mínimo e pede o necessário para chegar ao máximo.
 * Máximo ausente ou menor que o mínimo usa o próprio mínimo como alvo; livre negativo sempre pede reposição.
 */
export function necessidadeUnidades(estatico: number, minimo: number, maximo?: number): number {
  if (!Number.isFinite(estatico) || !Number.isFinite(minimo)) return 0;
  const gatilho = Math.max(minimo, 0);
  if (!(estatico < gatilho)) return 0;
  const alvo = Number.isFinite(maximo) ? Math.max(maximo as number, gatilho) : gatilho;
  return Math.ceil(alvo - estatico);
}

export type OfertaCotacao = {
  varianteId: number; descricao: string; forma: string; fornecedorId: number; fornecedorNome: string; tipo: TipoCompra;
  caixaCentavos: number; quantidadeEmbalagem: number; unitarioCentavos: number; precoEm: string | null; documento: string | null;
  caixasNecessarias: number; menorNoTipo: boolean; menorGeral: boolean;
};
export type ItemReposicao = Saldo & { necessidade: number; ofertas: OfertaCotacao[]; semOferta: boolean; emPedidoAberto: boolean };

type LinhaOferta = {
  variante_id: number; substance_id: number; dose_total: string; forma: string; produto: string; fornecedor_id: number; fornecedor_nome: string;
  tipo: string | null; custo_unitario_centavos: number; custo_embalagem_centavos: number; quantidade_embalagem: number;
  criado_em: Date | string | null; documento: string | null;
};

const ordemMenor = (a: OfertaCotacao, b: OfertaCotacao) =>
  a.unitarioCentavos - b.unitarioCentavos || a.fornecedorId - b.fornecedorId || a.varianteId - b.varianteId;

/** Ofertas ativas por substância, com a menor marcada por tipo de fornecedor e no geral. Empate decide por fornecedor e variante (determinístico). */
export function montarOfertas(linhas: LinhaOferta[], necessidade: number): OfertaCotacao[] {
  const ofertas: OfertaCotacao[] = linhas
    .filter((l) => l.custo_unitario_centavos > 0 && l.custo_embalagem_centavos > 0 && l.quantidade_embalagem > 0)
    .map((l) => ({
      varianteId: l.variante_id, descricao: `${l.produto} ${l.dose_total}`.trim(), forma: l.forma,
      fornecedorId: l.fornecedor_id, fornecedorNome: l.fornecedor_nome,
      tipo: l.tipo === "manipulacao" || l.tipo === "injetavel" ? l.tipo : "sem_tipo",
      caixaCentavos: l.custo_embalagem_centavos, quantidadeEmbalagem: l.quantidade_embalagem, unitarioCentavos: l.custo_unitario_centavos,
      precoEm: l.criado_em ? new Date(l.criado_em).toISOString() : null, documento: l.documento,
      caixasNecessarias: necessidade > 0 ? Math.ceil(necessidade / l.quantidade_embalagem) : 0,
      menorNoTipo: false, menorGeral: false,
    }));
  ofertas.sort(ordemMenor);
  if (ofertas.length) ofertas[0].menorGeral = true;
  const vistos = new Set<TipoCompra>();
  for (const o of ofertas) if (!vistos.has(o.tipo)) { vistos.add(o.tipo); o.menorNoTipo = true; }
  return ofertas;
}

export async function lerOfertas(db: Q, empresaId: number, substanciaIds: number[]): Promise<Map<number, LinhaOferta[]>> {
  const mapa = new Map<number, LinhaOferta[]>();
  if (!substanciaIds.length) return mapa;
  const r = await db.query(
    `SELECT v.id AS variante_id, v.substance_id, v.dose_total, v.forma, s.name AS produto,
            o.fornecedor_id, f.nome AS fornecedor_nome, t.tipo,
            o.custo_unitario_centavos, o.custo_embalagem_centavos, o.quantidade_embalagem, o.criado_em, o.documento
       FROM substance_variantes v
       JOIN substances s ON s.id=v.substance_id
       JOIN substance_ofertas o ON o.empresa_id=v.empresa_id AND o.variante_id=v.id
       JOIN fornecedores_cadastrados f ON f.empresa_id=o.empresa_id AND f.id=o.fornecedor_id AND f.ativo=TRUE
       LEFT JOIN fornecedor_tipo_compra t ON t.empresa_id=f.empresa_id AND t.fornecedor_id=f.id
      WHERE v.empresa_id=$1 AND v.substance_id = ANY($2::int[])`, [empresaId, substanciaIds]);
  for (const l of r.rows as LinhaOferta[]) mapa.set(l.substance_id, [...(mapa.get(l.substance_id) ?? []), l]);
  return mapa;
}

async function substanciasEmPedidoAberto(db: Q, empresaId: number): Promise<Set<number>> {
  const r = await db.query(
    `SELECT DISTINCT i.substance_id FROM pedido_compra_itens i JOIN pedidos_compra p ON p.empresa_id=i.empresa_id AND p.id=i.pedido_id
      WHERE i.empresa_id=$1 AND p.status IN ('rascunho','aprovado','exportado')`, [empresaId]);
  return new Set(r.rows.map((x: { substance_id: number }) => x.substance_id));
}

/** Itens com livre abaixo do mínimo (ou negativo), cada um com a cotação das ofertas cadastradas. Somente leitura. */
export async function listarReposicao(db: Q, empresaId: number, saldos: Saldo[]): Promise<ItemReposicao[]> {
  const precisam = saldos.map((s) => ({ s, n: necessidadeUnidades(s.estatico, s.minimo, s.maximo) })).filter((x) => x.n > 0);
  const [linhas, abertos] = await Promise.all([lerOfertas(db, empresaId, precisam.map((x) => x.s.substanciaId)), substanciasEmPedidoAberto(db, empresaId)]);
  return precisam.map(({ s, n }) => {
    const ofertas = montarOfertas(linhas.get(s.substanciaId) ?? [], n);
    return { ...s, necessidade: n, ofertas, semOferta: ofertas.length === 0, emPedidoAberto: abertos.has(s.substanciaId) };
  });
}

export async function definirTipoFornecedor(db: Db, empresaId: number, profissionalId: number, fornecedorId: number, tipo: unknown) {
  if (tipo !== "manipulacao" && tipo !== "injetavel") throw new ErroCompra("Escolha farmácia de manipulação ou laboratório de injetáveis.", 400);
  const f = await db.query(`SELECT id FROM fornecedores_cadastrados WHERE empresa_id=$1 AND id=$2`, [empresaId, fornecedorId]);
  if (!f.rowCount) throw new ErroCompra("Fornecedor não encontrado nesta clínica.", 404);
  await db.query(
    `INSERT INTO fornecedor_tipo_compra(empresa_id,fornecedor_id,tipo,profissional_id) VALUES($1,$2,$3,$4)
     ON CONFLICT (empresa_id,fornecedor_id) DO UPDATE SET tipo=EXCLUDED.tipo, profissional_id=EXCLUDED.profissional_id, atualizado_em=now()`,
    [empresaId, fornecedorId, tipo, profissionalId]);
  return { fornecedorId, tipo };
}

export async function listarFornecedoresCompra(db: Q, empresaId: number) {
  return (await db.query(
    `SELECT f.id, f.nome, f.ativo, t.tipo FROM fornecedores_cadastrados f
       LEFT JOIN fornecedor_tipo_compra t ON t.empresa_id=f.empresa_id AND t.fornecedor_id=f.id
      WHERE f.empresa_id=$1 ORDER BY lower(f.nome), f.id`, [empresaId])).rows;
}

export async function evento(db: Q, empresaId: number, pedidoId: number, tipo: string, profissionalId: number, detalhe: unknown) {
  await db.query(`INSERT INTO pedido_compra_eventos(empresa_id,pedido_id,tipo,profissional_id,detalhe) VALUES($1,$2,$3,$4,$5::jsonb)`,
    [empresaId, pedidoId, tipo, profissionalId, JSON.stringify(detalhe ?? {})]);
}

export async function recalcular(db: Q, empresaId: number, pedidoId: number) {
  await db.query(
    `UPDATE pedidos_compra SET total_centavos=COALESCE((SELECT SUM(caixas::bigint*custo_embalagem_centavos) FROM pedido_compra_itens
        WHERE empresa_id=$1 AND pedido_id=$2),0), versao=versao+1, atualizado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, pedidoId]);
}

export type ResultadoRascunhos = { pedidos: number[]; itensIncluidos: number; ignorados: { substanciaId: number; nome: string; motivo: "sem_oferta" | "ja_em_pedido_aberto" }[] };

/** Cria rascunhos por fornecedor com a menor oferta de cada item a repor. Nada é enviado. Repetir não duplica. */
export async function gerarRascunhos(db: Db, empresaId: number, profissionalId: number, saldos: Saldo[], substanciaIds?: number[]): Promise<ResultadoRascunhos> {
  const tx = await db.connect();
  try {
    await tx.query("BEGIN");
    await tx.query(`SELECT pg_advisory_xact_lock(858, $1)`, [empresaId]);
    const empresa = await tx.query(`SELECT id FROM empresas WHERE id=$1 AND ativa=TRUE AND status='ATIVO' FOR SHARE`, [empresaId]);
    if (!empresa.rowCount) throw new ErroCompra("A clínica da sessão não está disponível.", 403);
    const itens = (await listarReposicao(tx, empresaId, saldos)).filter((i) => !substanciaIds || substanciaIds.includes(i.substanciaId));
    const res: ResultadoRascunhos = { pedidos: [], itensIncluidos: 0, ignorados: [] };
    const porFornecedor = new Map<number, { item: ItemReposicao; oferta: OfertaCotacao }[]>();
    for (const item of itens) {
      if (item.emPedidoAberto) { res.ignorados.push({ substanciaId: item.substanciaId, nome: item.nome, motivo: "ja_em_pedido_aberto" }); continue; }
      const oferta = item.ofertas.find((o) => o.menorGeral);
      if (!oferta) { res.ignorados.push({ substanciaId: item.substanciaId, nome: item.nome, motivo: "sem_oferta" }); continue; }
      porFornecedor.set(oferta.fornecedorId, [...(porFornecedor.get(oferta.fornecedorId) ?? []), { item, oferta }]);
    }
    for (const [fornecedorId, lista] of porFornecedor) {
      let pedido = (await tx.query(
        `SELECT id FROM pedidos_compra WHERE empresa_id=$1 AND fornecedor_id=$2 AND status='rascunho' ORDER BY id LIMIT 1 FOR UPDATE`, [empresaId, fornecedorId])).rows[0];
      const novo = !pedido;
      if (!pedido) pedido = (await tx.query(
        `INSERT INTO pedidos_compra(empresa_id,fornecedor_id,criado_por) VALUES($1,$2,$3) RETURNING id`, [empresaId, fornecedorId, profissionalId])).rows[0];
      let incluidos = 0;
      for (const { item, oferta } of lista) {
        const r = await tx.query(
          `INSERT INTO pedido_compra_itens(empresa_id,pedido_id,variante_id,substance_id,descricao,caixas,quantidade_embalagem,
             custo_embalagem_centavos,custo_unitario_centavos,necessidade_unidades,preco_em,preco_documento)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (pedido_id,variante_id) DO NOTHING RETURNING id`,
          [empresaId, pedido.id, oferta.varianteId, item.substanciaId, oferta.descricao, Math.min(9999, Math.max(1, oferta.caixasNecessarias)),
            oferta.quantidadeEmbalagem, oferta.caixaCentavos, oferta.unitarioCentavos, item.necessidade, oferta.precoEm, oferta.documento]);
        incluidos += r.rowCount ?? 0;
      }
      if (incluidos === 0 && novo) { await tx.query(`DELETE FROM pedidos_compra WHERE empresa_id=$1 AND id=$2`, [empresaId, pedido.id]); continue; }
      await recalcular(tx, empresaId, pedido.id);
      await evento(tx, empresaId, pedido.id, novo ? "criado" : "itens_adicionados", profissionalId, { itens: incluidos, origem: "reposicao" });
      res.pedidos.push(pedido.id); res.itensIncluidos += incluidos;
    }
    await tx.query("COMMIT");
    return res;
  } catch (e) { await tx.query("ROLLBACK"); throw e; } finally { tx.release(); }
}

const colunasPedido = `p.id, p.fornecedor_id AS "fornecedorId", f.nome AS fornecedor, p.status, p.observacao, p.total_centavos::float8 AS "totalCentavos", p.frete_centavos::float8 AS "freteCentavos",
  p.versao, p.criado_em AS "criadoEm", p.aprovado_em AS "aprovadoEm", p.exportado_em AS "exportadoEm", p.recebido_em AS "recebidoEm", p.cancelado_em AS "canceladoEm",
  (SELECT count(*)::int FROM pedido_compra_itens i WHERE i.empresa_id=p.empresa_id AND i.pedido_id=p.id) AS itens`;

export async function listarPedidos(db: Q, empresaId: number, status?: string) {
  const filtro = status && ["rascunho", "aprovado", "exportado", "recebido", "cancelado"].includes(status);
  return (await db.query(
    `SELECT ${colunasPedido} FROM pedidos_compra p JOIN fornecedores_cadastrados f ON f.empresa_id=p.empresa_id AND f.id=p.fornecedor_id
      WHERE p.empresa_id=$1 ${filtro ? "AND p.status=$2" : ""} ORDER BY p.id DESC LIMIT 300`, filtro ? [empresaId, status] : [empresaId])).rows;
}

export async function lerPedido(db: Q, empresaId: number, id: number) {
  const p = (await db.query(
    `SELECT ${colunasPedido}, f.cnpj, f.email, f.telefone FROM pedidos_compra p JOIN fornecedores_cadastrados f ON f.empresa_id=p.empresa_id AND f.id=p.fornecedor_id
      WHERE p.empresa_id=$1 AND p.id=$2`, [empresaId, id])).rows[0];
  if (!p) throw new ErroCompra("Pedido não encontrado nesta clínica.", 404);
  const itens = (await db.query(
    `SELECT id, variante_id AS "varianteId", substance_id AS "substanciaId", descricao, caixas, quantidade_embalagem AS "quantidadeEmbalagem",
            custo_embalagem_centavos AS "caixaCentavos", custo_unitario_centavos AS "unitarioCentavos", necessidade_unidades AS necessidade,
            preco_em AS "precoEm", preco_documento AS documento
       FROM pedido_compra_itens WHERE empresa_id=$1 AND pedido_id=$2 ORDER BY id`, [empresaId, id])).rows;
  const eventos = (await db.query(
    `SELECT e.id, e.tipo, e.profissional_id AS "profissionalId", e.detalhe, e.criado_em AS "criadoEm"
       FROM pedido_compra_eventos e WHERE e.empresa_id=$1 AND e.pedido_id=$2 ORDER BY e.id`, [empresaId, id])).rows;
  return { ...p, itensLista: itens, eventos };
}

export async function travar(tx: Q, empresaId: number, id: number, versao: unknown) {
  const p = (await tx.query(`SELECT id, status, versao FROM pedidos_compra WHERE empresa_id=$1 AND id=$2 FOR UPDATE`, [empresaId, id])).rows[0];
  if (!p) throw new ErroCompra("Pedido não encontrado nesta clínica.", 404);
  if (!Number.isSafeInteger(versao) || (versao as number) < 1) throw new ErroCompra("Informe a versão do pedido.", 400);
  if (p.versao !== versao) throw new ErroCompra("O pedido mudou; atualize antes de continuar.", 409);
  return p as { id: number; status: string; versao: number };
}

export async function transacao<T>(db: Db, fn: (tx: Q) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  try { await tx.query("BEGIN"); const r = await fn(tx); await tx.query("COMMIT"); return r; }
  catch (e) { await tx.query("ROLLBACK"); throw e; } finally { tx.release(); }
}

/** Frete digitado pela pessoa, em centavos inteiros (0 a 100.000.000). Nunca inventado pelo sistema. */
export function freteValido(v: unknown): number {
  const n = Number(v);
  if (typeof v === "boolean" || v === null || v === "" || !Number.isSafeInteger(n) || n < 0 || n > 100_000_000) throw new ErroCompra("Frete inválido: informe um valor em reais entre zero e um milhão.", 400);
  return n;
}

export async function editarRascunho(db: Db, empresaId: number, profissionalId: number, id: number, corpo: { versao?: unknown; observacao?: unknown; itens?: unknown; freteCentavos?: unknown }) {
  const frete = corpo.freteCentavos === undefined ? undefined : freteValido(corpo.freteCentavos);
  const obs = corpo.observacao === undefined ? undefined : corpo.observacao === null ? null : typeof corpo.observacao === "string" && corpo.observacao.length <= 1000 ? corpo.observacao.trim() || null : false;
  if (obs === false) throw new ErroCompra("Observação inválida.", 400);
  const itens = corpo.itens === undefined ? [] : corpo.itens;
  if (!Array.isArray(itens) || itens.length > 500) throw new ErroCompra("Itens inválidos.", 400);
  const alt = itens.map((i: any) => {
    const item = Number(i?.id), caixas = Number(i?.caixas);
    if (!Number.isSafeInteger(item) || item < 1 || !Number.isSafeInteger(caixas) || caixas < 1 || caixas > 9999) throw new ErroCompra("Quantidade de caixas inválida (1 a 9999).", 400);
    return { item, caixas };
  });
  await transacao(db, async (tx) => {
    const p = await travar(tx, empresaId, id, corpo.versao);
    if (p.status !== "rascunho") throw new ErroCompra("Só o rascunho pode ser editado.", 409);
    for (const a of alt) {
      const r = await tx.query(`UPDATE pedido_compra_itens SET caixas=$3 WHERE empresa_id=$1 AND pedido_id=$2 AND id=$4`, [empresaId, id, a.caixas, a.item]);
      if (!r.rowCount) throw new ErroCompra("Item não pertence a este pedido.", 404);
    }
    if (obs !== undefined) await tx.query(`UPDATE pedidos_compra SET observacao=$3 WHERE empresa_id=$1 AND id=$2`, [empresaId, id, obs]);
    if (frete !== undefined) await tx.query(`UPDATE pedidos_compra SET frete_centavos=$3 WHERE empresa_id=$1 AND id=$2`, [empresaId, id, frete]);
    await recalcular(tx, empresaId, id);
    await evento(tx, empresaId, id, "editado", profissionalId, { itens: alt, observacao: obs !== undefined, freteCentavos: frete });
  });
  return lerPedido(db, empresaId, id);
}

export async function aprovarPedido(db: Db, empresaId: number, profissionalId: number, id: number, corpo: { versao?: unknown; confirmar?: unknown }) {
  if (corpo.confirmar !== true) throw new ErroCompra("A aprovação precisa ser confirmada por uma pessoa.", 400);
  await transacao(db, async (tx) => {
    const p = await travar(tx, empresaId, id, corpo.versao);
    if (p.status !== "rascunho") throw new ErroCompra("Só o rascunho pode ser aprovado.", 409);
    const n = (await tx.query(`SELECT count(*)::int AS n FROM pedido_compra_itens WHERE empresa_id=$1 AND pedido_id=$2`, [empresaId, id])).rows[0].n;
    if (!n) throw new ErroCompra("O pedido não tem itens.", 409);
    await tx.query(`UPDATE pedidos_compra SET status='aprovado', aprovado_por=$3, aprovado_em=now(), versao=versao+1, atualizado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, id, profissionalId]);
    await evento(tx, empresaId, id, "aprovado", profissionalId, {});
  });
  return lerPedido(db, empresaId, id);
}

export async function cancelarPedido(db: Db, empresaId: number, profissionalId: number, id: number, corpo: { versao?: unknown; motivo?: unknown }) {
  const motivo = typeof corpo.motivo === "string" ? corpo.motivo.trim().slice(0, 500) : "";
  await transacao(db, async (tx) => {
    const p = await travar(tx, empresaId, id, corpo.versao);
    if (p.status === "cancelado" || p.status === "recebido") throw new ErroCompra("Pedido recebido ou cancelado não pode ser cancelado.", 409);
    if (p.status === "exportado" && !motivo) throw new ErroCompra("Pedido já exportado: informe o motivo para liberar a reposição.", 409);
    await tx.query(`UPDATE pedidos_compra SET status='cancelado', cancelado_em=now(), versao=versao+1, atualizado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, id]);
    await evento(tx, empresaId, id, "cancelado", profissionalId, { motivo: motivo || null });
  });
  return lerPedido(db, empresaId, id);
}

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function textoDoPedido(p: Awaited<ReturnType<typeof lerPedido>>, agora = new Date()): string {
  const linhas = p.itensLista.map((i: any) =>
    `${i.caixas} cx c/ ${i.quantidadeEmbalagem} un.  ${i.descricao}  ${brl(i.caixaCentavos)} cada  =  ${brl(i.caixas * i.caixaCentavos)}`);
  return [
    `PEDIDO DE COMPRA Nº ${p.id}`, `Fornecedor: ${p.fornecedor}${p.cnpj ? `  CNPJ: ${p.cnpj}` : ""}`,
    `Data: ${brtDisplayDate(agora)}`, "", ...linhas, "", `Itens: ${brl(Number(p.totalCentavos))}`,
    ...(Number(p.freteCentavos) > 0 ? [`Frete: ${brl(Number(p.freteCentavos))}`] : []),
    `Total: ${brl(Number(p.totalCentavos) + Number(p.freteCentavos ?? 0))}`,
    ...(p.observacao ? ["", `Observação: ${p.observacao}`] : []),
    "", `Aprovado em ${p.aprovadoEm ? brtDateTime(new Date(p.aprovadoEm)) : "-"}. Preços conforme a última lista cadastrada; confirme com o fornecedor antes de pagar.`,
  ].join("\n");
}

/** Receber = a mercadoria chegou (a entrada no estoque é feita na tela de Estoque). Libera o item para nova reposição. */
export async function receberPedido(db: Db, empresaId: number, profissionalId: number, id: number, versao: unknown) {
  await transacao(db, async (tx) => {
    const p = await travar(tx, empresaId, id, versao);
    if (p.status !== "exportado") throw new ErroCompra("Só o pedido exportado pode ser marcado como recebido.", 409);
    await tx.query(`UPDATE pedidos_compra SET status='recebido', recebido_em=now(), versao=versao+1, atualizado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, id]);
    await evento(tx, empresaId, id, "recebido", profissionalId, {});
  });
  return lerPedido(db, empresaId, id);
}

/** Exportar = gerar o texto para copiar/enviar por uma pessoa. O sistema não envia nada ao fornecedor. */
export async function exportarPedido(db: Db, empresaId: number, profissionalId: number, id: number, versao: unknown) {
  await transacao(db, async (tx) => {
    const p = await travar(tx, empresaId, id, versao);
    if (p.status === "exportado") return;
    if (p.status !== "aprovado") throw new ErroCompra("Só o pedido aprovado pode ser exportado.", 409);
    await tx.query(`UPDATE pedidos_compra SET status='exportado', exportado_em=now(), versao=versao+1, atualizado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, id]);
    await evento(tx, empresaId, id, "exportado", profissionalId, {});
  });
  const pedido = await lerPedido(db, empresaId, id);
  return { pedido, texto: textoDoPedido(pedido) };
}
