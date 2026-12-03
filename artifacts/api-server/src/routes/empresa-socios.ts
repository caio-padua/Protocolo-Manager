import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator";

// Quadro societário da empresa. O responsável empresarial entra como sócio proprietário com a cota que sobra
// (100% menos a soma dos outros sócios). Só o CEO da PaxMed lê e altera. Sócio removido é arquivado, nunca apagado.
const router: IRouter = Router();

function ceo(req: Request, res: Response): number | null {
  const prof = req.collaborator?.professionalId;
  if (!prof || !req.tenantContext?.authenticated || req.tenantContext.professionalId !== prof) { res.status(401).json({ error: "Faça login novamente." }); return null; }
  if (req.tenantContext.perfilPlataforma !== "platform_owner") { res.status(403).json({ error: "Somente o CEO da PaxMed altera os sócios." }); return null; }
  return prof;
}
const semTitulo = (n: string) => n.replace(/^\s*(enf\.?|dra?\.?|dr\(a\)\.?)\s+/i, "").trim();
const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

async function quadro(empresaId: number) {
  const e = (await db.execute(sql`SELECT e.dono_nome, p.name AS adm_nome, p.cpf AS adm_cpf
    FROM empresas e LEFT JOIN empresa_responsaveis r ON r.empresa_id = e.id LEFT JOIN professionals p ON p.id = r.administrador_professional_id
    WHERE e.id = ${empresaId}`)).rows[0] as { dono_nome: string | null; adm_nome: string | null; adm_cpf: string | null } | undefined;
  if (!e) return null;
  const outros = (await db.execute(sql`SELECT id, nome, cpf, cota_percentual::float AS cota FROM empresa_socios WHERE empresa_id = ${empresaId} AND ativo ORDER BY id`)).rows as Array<{ id: number; nome: string; cpf: string | null; cota: number }>;
  const soma = outros.reduce((a, o) => a + o.cota, 0);
  const nomeDono = e.dono_nome || (e.adm_nome ? semTitulo(e.adm_nome) : null);
  return {
    proprietario: nomeDono ? { nome: nomeDono, cpf: e.adm_cpf, cota: Math.round((100 - soma) * 100) / 100, funcao: "Sócio proprietário" } : null,
    outros, somaOutros: Math.round(soma * 100) / 100,
  };
}

router.get("/ceo/empresas/:empresaId/socios", requireCollaborator, async (req, res): Promise<void> => {
  if (ceo(req, res) === null) return;
  const id = Number(req.params.empresaId);
  const q = Number.isSafeInteger(id) ? await quadro(id) : null;
  if (!q) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  res.json(q);
});

router.put("/ceo/empresas/:empresaId/socios", requireCollaborator, async (req, res): Promise<void> => {
  if (ceo(req, res) === null) return;
  const id = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id) || !(await quadro(id))) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const lista = Array.isArray(req.body?.outros) ? req.body.outros as Array<{ nome?: unknown; cpf?: unknown; cota?: unknown }> : null;
  if (!lista) { res.status(400).json({ error: "Envie a lista de outros sócios." }); return; }
  const limpos: Array<{ nome: string; cpf: string | null; cota: number }> = [];
  for (const o of lista) {
    const nome = String(o.nome ?? "").trim(); const cota = Number(String(o.cota ?? "").replace(",", "."));
    if (!nome) { res.status(400).json({ error: "Todo sócio precisa de nome." }); return; }
    if (!Number.isFinite(cota) || cota <= 0 || cota >= 100) { res.status(400).json({ error: `Cota inválida para ${nome}: use um valor entre 0 e 100.` }); return; }
    const cpf = soDigitos(o.cpf);
    if (cpf && cpf.length !== 11) { res.status(400).json({ error: `CPF de ${nome} deve ter 11 números.` }); return; }
    limpos.push({ nome, cpf: cpf || null, cota });
  }
  const soma = limpos.reduce((a, o) => a + o.cota, 0);
  if (soma >= 100) { res.status(400).json({ error: "A soma das cotas dos outros sócios precisa ser menor que 100%; o restante fica com o proprietário." }); return; }
  await db.transaction(async (tx) => {
    await tx.execute(sql`UPDATE empresa_socios SET ativo = false WHERE empresa_id = ${id} AND ativo`);
    for (const o of limpos) await tx.execute(sql`INSERT INTO empresa_socios (empresa_id, nome, cpf, cota_percentual) VALUES (${id}, ${o.nome}, ${o.cpf}, ${o.cota})`);
  });
  res.json(await quadro(id));
});

export default router;
