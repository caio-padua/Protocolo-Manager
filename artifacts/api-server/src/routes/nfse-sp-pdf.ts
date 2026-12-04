import { Router, type IRouter } from "express";
import multer from "multer";
import { sql } from "drizzle-orm";
import { createCanvas } from "@napi-rs/canvas";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { gerarPdfNota } from "../lib/nfse-sp-pdf";

// Carimbo/rubrica da nota e cópia ilustrativa em PDF. Só CEO. Carimbo antigo é arquivado, nunca apagado.
const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const dono = (req: { tenantContext?: { perfilPlataforma?: string } }) => req.tenantContext?.perfilPlataforma === "platform_owner";
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

async function carimboAtivo(empresaId: number): Promise<{ id: number; nome: string; conteudo: Buffer } | null> {
  const r = (await db.execute(sql`SELECT id, nome, conteudo FROM nfse_carimbos WHERE empresa_id=${empresaId} AND ativo AND arquivado_em IS NULL ORDER BY id DESC LIMIT 1`)).rows[0] as { id: number; nome: string; conteudo: Buffer } | undefined;
  return r ?? null;
}

router.get("/ceo/empresas/:empresaId/nfse/carimbo", requireCollaborator, async (req, res): Promise<void> => {
  if (!dono(req)) { res.status(403).json({ error: "Somente o CEO." }); return; }
  const c = await carimboAtivo(Number(req.params.empresaId));
  if (!c) { res.json({ existe: false }); return; }
  res.json({ existe: true, id: c.id, nome: c.nome, imagem: `data:image/png;base64,${Buffer.from(c.conteudo).toString("base64")}` });
});

router.post("/ceo/empresas/:empresaId/nfse/carimbo", requireCollaborator, upload.single("arquivo"), async (req, res): Promise<void> => {
  if (!dono(req)) { res.status(403).json({ error: "Somente o CEO." }); return; }
  const id = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  const f = req.file;
  if (!f?.buffer?.length) { res.status(400).json({ error: "Envie uma imagem PNG do carimbo." }); return; }
  try { PNG.sync.read(f.buffer); } catch { res.status(400).json({ error: "O carimbo precisa ser uma imagem PNG válida (de preferência com fundo transparente)." }); return; }
  await db.execute(sql`UPDATE nfse_carimbos SET ativo=false, arquivado_em=now() WHERE empresa_id=${id} AND ativo`);
  const nome = String(req.body?.nome || f.originalname || "Carimbo").slice(0, 120);
  const r = (await db.execute(sql`INSERT INTO nfse_carimbos (empresa_id, nome, conteudo) VALUES (${id}, ${nome}, ${f.buffer}) RETURNING id`)).rows[0] as { id: number };
  res.status(201).json({ id: r.id, nome });
});

// Gera uma rubrica/carimbo de TESTE (desenho qualquer) e guarda como carimbo ativo.
router.post("/ceo/empresas/:empresaId/nfse/carimbo-teste", requireCollaborator, async (req, res): Promise<void> => {
  if (!dono(req)) { res.status(403).json({ error: "Somente o CEO." }); return; }
  const id = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  const cv = createCanvas(600, 300), g = cv.getContext("2d");
  g.strokeStyle = "#1d3f8a"; g.lineWidth = 6; g.strokeRect(10, 10, 580, 280);
  g.lineWidth = 2; g.strokeRect(20, 20, 560, 260);
  g.fillStyle = "#1d3f8a"; g.font = "bold 30px sans-serif"; g.fillText("CARIMBO DE TESTE", 150, 70);
  g.font = "22px sans-serif"; g.fillText("Rubrica ilustrativa - sem valor", 150, 105);
  g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(60, 230);
  g.bezierCurveTo(120, 120, 170, 260, 220, 160); g.bezierCurveTo(260, 90, 300, 250, 360, 180);
  g.bezierCurveTo(400, 140, 450, 230, 540, 150); g.stroke();
  const png = cv.toBuffer("image/png");
  await db.execute(sql`UPDATE nfse_carimbos SET ativo=false, arquivado_em=now() WHERE empresa_id=${id} AND ativo`);
  const r = (await db.execute(sql`INSERT INTO nfse_carimbos (empresa_id, nome, conteudo) VALUES (${id}, 'Carimbo de teste', ${png}) RETURNING id`)).rows[0] as { id: number };
  res.status(201).json({ id: r.id, nome: "Carimbo de teste" });
});

// PDF ilustrativo da nota com o carimbo ao final do corpo. Nada é emitido nem enviado.
router.post("/ceo/empresas/:empresaId/nfse/pdf-previa", requireCollaborator, async (req, res): Promise<void> => {
  if (!dono(req)) { res.status(403).json({ error: "Somente o CEO." }); return; }
  const id = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  const emp = (await db.execute(sql`SELECT COALESCE(razao_social, nome) AS nome, cnpj, inscricao_municipal AS ccm, COALESCE(endereco_fiscal, endereco) AS endereco, email_geral AS email FROM empresas WHERE id=${id}`)).rows[0] as
    { nome: string; cnpj: string | null; ccm: string | null; endereco: string | null; email: string | null } | undefined;
  if (!emp) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const b = req.body ?? {};
  const valor = Number(b.valorCentavos);
  if (!Number.isInteger(valor) || valor <= 0) { res.status(400).json({ error: "Valor inválido." }); return; }
  const aliq = Number(b.aliquotaPercentual ?? 2) / 100;
  const cnpj = dig(emp.cnpj);
  const fmtCnpj = cnpj.length === 14 ? cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : (emp.cnpj ?? "");
  const ccm = dig(emp.ccm).padStart(8, "0").replace(/(\d)(\d{3})(\d{3})(\d)/, "$1.$2.$3-$4");
  const doc = dig(b.tomadorDocumento);
  const fmtDoc = doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : doc;
  const dataIso = typeof b.dataEmissao === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.dataEmissao) ? b.dataEmissao : new Date().toISOString().slice(0, 10);
  const car = b.comCarimbo === false ? null : await carimboAtivo(id);
  const pdf = await gerarPdfNota({
    prestador: { nome: emp.nome, cnpj: fmtCnpj, ccm, endereco: emp.endereco ?? "", municipio: "São Paulo      UF: SP", email: emp.email ?? "" },
    tomador: { nome: String(b.tomadorNome ?? ""), documento: fmtDoc, email: String(b.tomadorEmail ?? "") },
    numero: "00000001", emissao: dataIso.split("-").reverse().join("/"), hora: "00:00:00", codigoVerificacao: "SIMULAÇÃO",
    codigoServico: String(b.codigoServico ?? "04030"), descricaoServico: "Medicina e biomedicina", valorCentavos: valor, aliquota: aliq,
    discriminacao: String(b.discriminacao ?? ""), simulacao: true,
  }, car ? Buffer.from(car.conteudo) : null);
  if (req.query.formato === "png") {
    const dir = await mkdtemp(path.join(tmpdir(), "nfse-"));
    try {
      await writeFile(path.join(dir, "n.pdf"), pdf);
      await promisify(execFile)("pdftoppm", ["-png", "-r", "150", "-singlefile", path.join(dir, "n.pdf"), path.join(dir, "n")]);
      res.setHeader("Content-Type", "image/png");
      res.send(await readFile(path.join(dir, "n.png")));
    } catch {
      res.status(500).json({ error: "Não foi possível desenhar a prévia da nota." });
    } finally { await rm(dir, { recursive: true, force: true }); }
    return;
  }
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", 'inline; filename="previa-nfse.pdf"');
  res.send(pdf);
});

export default router;
