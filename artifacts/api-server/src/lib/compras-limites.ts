import type { Db, Q, Saldo } from "./compras";
import { ErroCompra } from "./compras";

/**
 * Saldos de TODAS as substâncias com o mínimo e o máximo cadastrados na própria substância.
 * Nomes internos: dinamico = comprometido (reservas dos protocolos fechados), estatico = livre (Estoque Real),
 * fisico = Estoque Vendável (Real + Comprometido). Somente leitura.
 */
export async function saldosComLimites(db: Q, empresaId: number): Promise<Saldo[]> {
  const r = await db.query(
    `WITH fis AS (SELECT substance_id, SUM(quantity)::float8 AS fisico FROM stock_items WHERE empresa_id=$1 GROUP BY substance_id),
          din AS (SELECT substance_id, SUM(quantidade_reservada - quantidade_consumida - quantidade_liberada)::float8 AS comprometido
                    FROM estoque_reservas WHERE empresa_id=$1 AND status='ativa' GROUP BY substance_id)
     SELECT s.id AS "substanciaId", s.name AS nome, COALESCE(f.fisico,0) AS fisico, COALESCE(d.comprometido,0) AS dinamico,
            s.estoque_minimo AS minimo, s.estoque_maximo AS maximo
       FROM substances s LEFT JOIN fis f ON f.substance_id=s.id LEFT JOIN din d ON d.substance_id=s.id
      ORDER BY s.name, s.id`, [empresaId]);
  return r.rows.map((x: any) => {
    const fisico = Number(x.fisico), dinamico = Number(x.dinamico);
    return { substanciaId: Number(x.substanciaId), nome: String(x.nome), fisico, dinamico, estatico: fisico - dinamico, minimo: Number(x.minimo), maximo: Number(x.maximo) };
  });
}

function inteiro(v: unknown, campo: string): number {
  const n = Number(v);
  if (typeof v === "boolean" || v === null || v === "" || !Number.isSafeInteger(n) || n < 0 || n > 99999) {
    throw new ErroCompra(`${campo}: informe um número inteiro entre 0 e 99999.`, 400);
  }
  return n;
}

/** Grava mínimo e máximo de uma substância. Mínimo maior que máximo é recusado. */
export async function gravarLimites(db: Db, substanciaId: number, corpo: { minimo?: unknown; maximo?: unknown }) {
  const minimo = inteiro(corpo.minimo, "Estoque mínimo"), maximo = inteiro(corpo.maximo, "Estoque máximo");
  if (minimo > maximo) throw new ErroCompra("O estoque mínimo não pode ser maior que o máximo.", 400);
  const r = await db.query(
    `UPDATE substances SET estoque_minimo=$2, estoque_maximo=$3 WHERE id=$1 RETURNING id AS "substanciaId", estoque_minimo AS minimo, estoque_maximo AS maximo`,
    [substanciaId, minimo, maximo]);
  if (!r.rowCount) throw new ErroCompra("Substância não encontrada.", 404);
  return r.rows[0];
}
