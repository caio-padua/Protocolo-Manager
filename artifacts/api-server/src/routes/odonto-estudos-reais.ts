// Estudos reais com 3 IAs, por DATA, por ficha. Leitura apenas.
// Visibilidade: a clínica DONA do cliente vê tudo; outra clínica só vê se o cliente liberou odontologia/exame para ela E o vínculo PaxCare está ativo (mesma regra do cofre de exames).
// Os arquivos (lente STL, imagens, PDF) saem pela rota já existente /odonto/exames/:id/arquivo, que aplica a mesma visibilidade.
import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { sessionEmpresaId } from "../lib/exam-tenant";

const router: IRouter = Router();
const inteiro = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : -1; };

/** Fragmento: o cliente (coluna) é da empresa OU liberou odontologia/exame para ela com vínculo ativo. */
const podeVer = (empresaId: number, clientCol: string) => sql`(
  EXISTS (SELECT 1 FROM clients c WHERE c.id = ${sql.raw(clientCol)} AND c.empresa_id = ${empresaId})
  OR EXISTS (SELECT 1 FROM cofre_liberacao l WHERE l.client_id = ${sql.raw(clientCol)} AND l.empresa_id = ${empresaId} AND l.area = 'odontologia' AND l.natureza = 'exame' AND l.liberado
       AND EXISTS (SELECT 1 FROM paxcare_vinculos pv WHERE pv.client_id = l.client_id AND pv.empresa_id = l.empresa_id AND pv.status = 'ativo')))`;

const COLS = sql`e.id, e.client_id, e.numero, to_char(e.data_estudo AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS data_estudo, to_char(e.data_ref, 'YYYY-MM-DD') AS data_ref, e.estado, e.motivo, e.parecer, e.custo_usd::float8 AS custo_usd,
  e.medidas, e.alinhamento, e.ia1, e.ia2, e.ia3, e.chamadas, e.arquivos, e.cofre_item_id, e.entradas, to_char(e.data_estudo AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS criado_em_brt`;

const tabelaAusente = (e: unknown) => /odonto_estudos_reais/.test(String((e as Error)?.message ?? e)) && /does not exist|não existe/i.test(String((e as Error)?.message ?? e));

router.get("/odonto/clientes/:clientId/estudos-reais", async (req: Request, res: Response) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const cliente = inteiro(req.params.clientId); if (cliente < 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  try {
    const rows = (await db.execute(sql`SELECT ${COLS} FROM odonto_estudos_reais e WHERE e.client_id = ${cliente} AND ${podeVer(emp, "e.client_id")} ORDER BY e.data_estudo DESC, e.numero DESC`)).rows;
    res.setHeader("Cache-Control", "no-store");
    res.json({ estudos: rows });
  } catch (e) {
    if (tabelaAusente(e)) { res.json({ estudos: [], aviso: "Tabela de estudos reais ainda não existe neste ambiente." }); return; }
    req.log.error({ err: String(e) }, "estudos reais: listar"); res.status(500).json({ error: "Não foi possível ler os estudos." });
  }
});

router.get("/odonto/estudos-reais/:id", async (req: Request, res: Response) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const id = inteiro(req.params.id); if (id < 0) { res.status(400).json({ error: "Estudo inválido." }); return; }
  try {
    const r = (await db.execute(sql`SELECT ${COLS} FROM odonto_estudos_reais e WHERE e.id = ${id} AND ${podeVer(emp, "e.client_id")}`)).rows[0];
    if (!r) { res.status(404).json({ error: "Estudo não encontrado nesta clínica." }); return; }
    res.setHeader("Cache-Control", "no-store"); res.json(r);
  } catch (e) { req.log.error({ err: String(e) }, "estudos reais: ler"); res.status(500).json({ error: "Não foi possível ler o estudo." }); }
});

export default router;
