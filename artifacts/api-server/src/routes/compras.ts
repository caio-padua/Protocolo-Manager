import { Router, type NextFunction, type Request, type Response } from "express";
import { db, pool } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { acesso } from "./fornecedores";
import { saldosComLimites, gravarLimites } from "../lib/compras-limites";
import { alternativasDoPedido, moverItens } from "../lib/compras-mover";
import {
  aprovarPedido, cancelarPedido, definirTipoFornecedor, editarRascunho, ErroCompra, exportarPedido, gerarRascunhos,
  lerPedido, listarFornecedoresCompra, listarPedidos, listarReposicao, receberPedido,
} from "../lib/compras";

const router = Router();

async function estrutura(_req: Request, res: Response, next: NextFunction): Promise<void> {
  const { rows } = await pool.query(`SELECT to_regclass('pedidos_compra') AS a, to_regclass('pedido_compra_itens') AS b,
    to_regclass('pedido_compra_eventos') AS c, to_regclass('fornecedor_tipo_compra') AS d, to_regclass('substance_ofertas') AS e,
    to_regclass('estoque_reservas') AS f`);
  if (!rows[0] || Object.values(rows[0]).some((v) => !v)) {
    res.status(503).json({ error: "Compras ainda não está instalado neste ambiente." }); return;
  }
  const colunas = await pool.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema=current_schema()
    AND ((table_name='substances' AND column_name IN ('estoque_minimo','estoque_maximo')) OR (table_name='pedidos_compra' AND column_name='frete_centavos'))`);
  if (colunas.rows[0].n !== 3) { res.status(503).json({ error: "Limites de estoque e frete ainda não estão instalados neste ambiente." }); return; }
  next();
}

function idDe(req: Request, res: Response): number | null {
  const id = req.params.id;
  if (typeof id !== "string" || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) { res.status(400).json({ error: "Identificador inválido." }); return null; }
  return Number(id);
}
function tratar(res: Response, e: unknown): void {
  if (e instanceof ErroCompra) { res.status(e.status).json({ error: e.message }); return; }
  throw e;
}
const guarda = [requireCollaborator, acesso, estrutura];
const empresa = (req: Request) => req.tenantContext.empresaId as number;
const autor = (req: Request) => req.tenantContext.professionalId as number;

router.get("/compras/reposicao", ...guarda, async (req, res) => {
  const saldos = await saldosComLimites(pool, empresa(req));
  res.json({ itens: await listarReposicao(pool, empresa(req), saldos), fornecedores: await listarFornecedoresCompra(pool, empresa(req)) });
});

router.get("/compras/limites", ...guarda, async (req, res) => {
  res.json({ itens: await saldosComLimites(pool, empresa(req)) });
});

router.put("/compras/limites/:id", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await gravarLimites(pool, id, req.body ?? {})); } catch (e) { tratar(res, e); }
});

router.get("/compras/pedidos/:id/alternativas", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await alternativasDoPedido(pool, empresa(req), id)); } catch (e) { tratar(res, e); }
});

router.post("/compras/pedidos/:id/mover", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await moverItens(pool, empresa(req), autor(req), id, req.body ?? {})); } catch (e) { tratar(res, e); }
});

router.put("/compras/fornecedores/:id/tipo", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await definirTipoFornecedor(pool, empresa(req), autor(req), id, req.body?.tipo)); } catch (e) { tratar(res, e); }
});

router.post("/compras/pedidos/gerar-rascunhos", ...guarda, async (req, res) => {
  const ids = req.body?.substanciaIds;
  if (ids !== undefined && (!Array.isArray(ids) || ids.length > 500 || ids.some((x: unknown) => !Number.isSafeInteger(x) || (x as number) < 1))) {
    res.status(400).json({ error: "Lista de substâncias inválida." }); return;
  }
  try {
    const saldos = await saldosComLimites(pool, empresa(req));
    res.status(201).json(await gerarRascunhos(pool, empresa(req), autor(req), saldos, ids));
  } catch (e) { tratar(res, e); }
});

router.get("/compras/pedidos", ...guarda, async (req, res) => {
  res.json(await listarPedidos(pool, empresa(req), typeof req.query.status === "string" ? req.query.status : undefined));
});

router.get("/compras/pedidos/:id", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await lerPedido(pool, empresa(req), id)); } catch (e) { tratar(res, e); }
});

router.put("/compras/pedidos/:id", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await editarRascunho(pool, empresa(req), autor(req), id, req.body ?? {})); } catch (e) { tratar(res, e); }
});

router.post("/compras/pedidos/:id/aprovar", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await aprovarPedido(pool, empresa(req), autor(req), id, req.body ?? {})); } catch (e) { tratar(res, e); }
});

router.post("/compras/pedidos/:id/exportar", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await exportarPedido(pool, empresa(req), autor(req), id, req.body?.versao)); } catch (e) { tratar(res, e); }
});

router.post("/compras/pedidos/:id/receber", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await receberPedido(pool, empresa(req), autor(req), id, req.body?.versao)); } catch (e) { tratar(res, e); }
});

router.post("/compras/pedidos/:id/cancelar", ...guarda, async (req, res) => {
  const id = idDe(req, res); if (id === null) return;
  try { res.json(await cancelarPedido(pool, empresa(req), autor(req), id, req.body ?? {})); } catch (e) { tratar(res, e); }
});

export default router;
