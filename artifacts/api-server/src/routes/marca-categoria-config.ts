import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { requirePlatformOwner } from "../middleware/tenantContext";

// Parametros da marca PAX por categoria (global da plataforma). Leitura: qualquer profissional logado.
// Escrita: so o dono da plataforma (CEO). Tabela criada sob demanda; sem apagar nada.
const router: IRouter = Router();

const PADRAO = { escalaPrefixo: 0.4779, escalaComplemento: 0.643, larguraMaxima: 940, acabamento: "ouro-escovado-com-realce" };
const SEMENTE: Array<[string, string]> = [
  ["odontologia", "Odonto"], ["educacao-fisica", "Fit"], ["nutricao", "Nutri"], ["fisioterapia", "Fisio"],
  ["biomedicina-estetica", "Biomed"], ["psicologia", "Psi"], ["fonoaudiologia", "Fono"], ["enfermagem", "Enfer"],
  ["farmacia", "Farma"], ["terapia-ocupacional", "Terap Ocupa"], ["terapias-integrativas", "Terap Integra"],
];
const ACABAMENTOS = new Set(["ouro-escovado-com-realce", "ouro-escovado-sem-realce", "ouro-escovado", "ouro-polido"]);

let pronta: Promise<void> | null = null;
function garantir(): Promise<void> {
  pronta ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS marca_categoria_parametros (
      slug TEXT PRIMARY KEY, complemento TEXT NOT NULL,
      escala_prefixo DOUBLE PRECISION NOT NULL, escala_complemento DOUBLE PRECISION NOT NULL,
      largura_maxima INTEGER NOT NULL, acabamento TEXT NOT NULL,
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_por TEXT)`);
    for (const [slug, comp] of SEMENTE) {
      await db.execute(sql`INSERT INTO marca_categoria_parametros (slug, complemento, escala_prefixo, escala_complemento, largura_maxima, acabamento)
        VALUES (${slug}, ${comp}, ${PADRAO.escalaPrefixo}, ${PADRAO.escalaComplemento}, ${PADRAO.larguraMaxima}, ${PADRAO.acabamento})
        ON CONFLICT (slug) DO NOTHING`);
    }
  })().catch((e) => { pronta = null; throw e; });
  return pronta;
}

const mapear = (r: Record<string, unknown>) => ({
  slug: r.slug as string, complemento: r.complemento as string,
  escalaPrefixo: Number(r.escala_prefixo), escalaComplemento: Number(r.escala_complemento),
  larguraMaxima: Number(r.largura_maxima), acabamento: r.acabamento as string,
  atualizadoEm: r.atualizado_em,
});

router.get("/marca-categoria", requireCollaborator, async (_req, res): Promise<void> => {
  await garantir();
  const r = await db.execute(sql`SELECT * FROM marca_categoria_parametros ORDER BY slug`);
  res.json({ padrao: PADRAO, categorias: r.rows.map((x) => mapear(x as Record<string, unknown>)) });
});

router.put("/marca-categoria/:slug", requireCollaborator, requirePlatformOwner, async (req, res): Promise<void> => {
  await garantir();
  const slug = String(req.params.slug);
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) { res.status(400).json({ error: "Categoria inválida." }); return; }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const complemento = typeof b.complemento === "string" ? b.complemento.trim() : "";
  const ep = Number(b.escalaPrefixo), ec = Number(b.escalaComplemento), lm = Number(b.larguraMaxima);
  const acab = String(b.acabamento ?? "");
  if (!complemento || complemento.length > 30) { res.status(400).json({ error: "Complemento de 1 a 30 letras." }); return; }
  if (!(ep >= 0.2 && ep <= 1) || !(ec >= 0.2 && ec <= 1)) { res.status(400).json({ error: "Escalas entre 0,20 e 1,00." }); return; }
  if (!Number.isInteger(lm) || lm < 300 || lm > 1000) { res.status(400).json({ error: "Largura máxima entre 300 e 1000." }); return; }
  if (!ACABAMENTOS.has(acab)) { res.status(400).json({ error: "Acabamento inválido." }); return; }
  const por = `profissional:${req.tenantContext?.professionalId ?? "?"}`;
  await db.execute(sql`INSERT INTO marca_categoria_parametros (slug, complemento, escala_prefixo, escala_complemento, largura_maxima, acabamento, atualizado_por)
    VALUES (${slug}, ${complemento}, ${ep}, ${ec}, ${lm}, ${acab}, ${por})
    ON CONFLICT (slug) DO UPDATE SET complemento=${complemento}, escala_prefixo=${ep}, escala_complemento=${ec},
      largura_maxima=${lm}, acabamento=${acab}, atualizado_em=NOW(), atualizado_por=${por}`);
  res.json({ ok: true });
});

export default router;
