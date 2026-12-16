/**
 * PAX Organograma (montador): guarda o desenho do CEO no servidor.
 * Cada gravação é uma NOVA versão (nunca sobrescreve nem apaga: Regra de Ouro). Só o titular da plataforma.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access";

const router: IRouter = Router();
type Rows<T> = { rows: T[] };
const rows = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(q)) as unknown as Rows<T>).rows;

let pronta: Promise<void> | null = null;
const garantir = (): Promise<void> => {
  pronta ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_organograma_versoes (
      id SERIAL PRIMARY KEY,
      dados JSONB NOT NULL,
      criado_por INTEGER,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  })().catch((e) => { pronta = null; throw e; });
  return pronta;
};

const Corpo = z.object({
  titulo: z.string().max(200),
  setores: z.array(z.object({ id: z.string().max(80), nome: z.string().max(120), cor: z.string().max(20) })).max(60),
  blocos: z.array(z.object({
    id: z.string().max(80), tipo: z.enum(["card", "faixa"]), x: z.number(), y: z.number(), w: z.number(),
    titulo: z.string().max(200), subtitulo: z.string().max(400),
    vantagens: z.tuple([z.string().max(300), z.string().max(300), z.string().max(300)]), setor: z.string().max(80), recolhido: z.boolean().optional(),
  })).max(400),
  ligacoes: z.array(z.object({ id: z.string().max(80), de: z.string().max(80), para: z.string().max(80), tipo: z.enum(["governanca", "integracao"]), rotulo: z.string().max(80).optional(), cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), espessura: z.number().min(1).max(8).optional(), forma: z.enum(["reta", "l-h", "l-v", "degrau"]).optional(), dobra: z.number().min(0).max(1).optional() })).max(800),
  legenda: z.array(z.object({ id: z.string().max(80), tipo: z.enum(["governanca", "integracao"]), texto: z.string().max(200) })).max(30).optional(),
});

async function soTitular(req: Request, res: Response): Promise<boolean> {
  if (!(await isPlatformOwner(Number(req.collaborator?.professionalId)))) { res.status(403).json({ error: "Somente o titular da plataforma edita o organograma." }); return false; }
  return true;
}

router.get("/ceo/pax-organograma", requireCollaborator, (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    if (!(await soTitular(req, res))) return;
    await garantir();
    const r = await rows<{ id: number; dados: unknown; criado_em: string }>(sql`SELECT id, dados, criado_em FROM pax_organograma_versoes ORDER BY id DESC LIMIT 1`);
    res.json({ organograma: r[0]?.dados ?? null, versao: r[0]?.id ?? null, salvoEm: r[0]?.criado_em ?? null });
  })().catch(() => res.status(500).json({ error: "Falha ao ler o organograma salvo." }));
});

router.get("/ceo/pax-organograma/versoes", requireCollaborator, (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    if (!(await soTitular(req, res))) return;
    await garantir();
    const r = await rows<{ id: number; criado_em: string; blocos: number }>(sql`SELECT id, criado_em, jsonb_array_length(dados->'blocos') AS blocos FROM pax_organograma_versoes ORDER BY id DESC LIMIT 100`);
    res.json({ versoes: r });
  })().catch(() => res.status(500).json({ error: "Falha ao listar versões." }));
});

router.get("/ceo/pax-organograma/versoes/:id", requireCollaborator, (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    if (!(await soTitular(req, res))) return;
    const id = Number(req.params["id"]);
    if (!Number.isInteger(id) || id < 1) { res.status(400).json({ error: "Versão inválida." }); return; }
    await garantir();
    const r = await rows<{ id: number; dados: unknown; criado_em: string }>(sql`SELECT id, dados, criado_em FROM pax_organograma_versoes WHERE id = ${id}`);
    if (!r[0]) { res.status(404).json({ error: "Versão não encontrada." }); return; }
    res.json({ organograma: r[0].dados, versao: r[0].id, salvoEm: r[0].criado_em });
  })().catch(() => res.status(500).json({ error: "Falha ao ler a versão." }));
});

router.put("/ceo/pax-organograma", requireCollaborator, (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    if (!(await soTitular(req, res))) return;
    const p = Corpo.safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: "Organograma inválido. Nada foi salvo." }); return; }
    await garantir();
    const r = await rows<{ id: number; criado_em: string }>(sql`INSERT INTO pax_organograma_versoes (dados, criado_por) VALUES (${JSON.stringify(p.data)}::jsonb, ${Number(req.collaborator?.professionalId)}) RETURNING id, criado_em`);
    res.json({ versao: r[0]!.id, salvoEm: r[0]!.criado_em });
  })().catch(() => res.status(500).json({ error: "Falha ao salvar o organograma." }));
});

export default router;
