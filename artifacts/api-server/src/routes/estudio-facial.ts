import { createHash, randomUUID } from "node:crypto";
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import multer, { MulterError } from "multer";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, clientsTable, estudioFacialArquivosTable } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { ObjectStorageService } from "../lib/objectStorage";
import { EstudioFacialError, MAX_UPLOAD, conferirArquivo, ehSlot, ehVista } from "../lib/estudio-facial";

/**
 * Estudio Facial do Cockpit (HOF e Bucomaxilo): arquivos reais do cliente em armazenamento PRIVADO.
 * Toda leitura e escrita exige acesso profissional ATIVO e cliente da MESMA clinica (empresa do acesso).
 * Nunca apaga: remover/substituir preenche deleted_at e o original continua guardado.
 */
const router: IRouter = Router();
const storage = new ObjectStorageService();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1 } });

function uploadMw(req: Request, res: Response, next: NextFunction): void {
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof MulterError) { res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Arquivo acima do limite de 100 MB." : "Arquivo inválido." }); return; }
    if (err) { res.status(400).json({ error: "Falha no envio do arquivo." }); return; }
    next();
  });
}

const idDe = (v: unknown): number | null => (/^[1-9]\d{0,9}$/.test(String(v ?? "")) ? Number(v) : null);

function empresaDoAcesso(req: Request, res: Response): number | null {
  if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
    res.status(401).json({ error: "Entre com seu acesso profissional." });
    return null;
  }
  return req.tenantContext.empresaId;
}

async function clienteDaClinica(clientId: number, empresaId: number): Promise<boolean> {
  const [c] = await db.select({ id: clientsTable.id }).from(clientsTable)
    .where(and(eq(clientsTable.id, clientId), eq(clientsTable.empresaId, empresaId), isNull(clientsTable.deletedAt)));
  return Boolean(c);
}

const colunas = {
  id: estudioFacialArquivosTable.id, slot: estudioFacialArquivosTable.slot, vista: estudioFacialArquivosTable.vista,
  tipo: estudioFacialArquivosTable.tipo, mime: estudioFacialArquivosTable.mime, nome: estudioFacialArquivosTable.nomeOriginal,
  tomadaEm: estudioFacialArquivosTable.tomadaEm, origem: estudioFacialArquivosTable.origem, bytes: estudioFacialArquivosTable.bytes,
  sha256: estudioFacialArquivosTable.sha256, criadoEm: estudioFacialArquivosTable.createdAt,
};

async function acesso(req: Request, res: Response): Promise<{ clientId: number; empresaId: number } | null> {
  const empresaId = empresaDoAcesso(req, res);
  if (empresaId === null) return null;
  const clientId = idDe(req.params.id);
  if (clientId === null) { res.status(400).json({ error: "Cliente inválido." }); return null; }
  if (!(await clienteDaClinica(clientId, empresaId))) { res.status(404).json({ error: "Cliente não encontrado." }); return null; }
  return { clientId, empresaId };
}

const dataValida = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

router.get("/clients/:id/estudio-facial", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acesso(req, res); if (!a) return;
  const arquivos = await db.select(colunas).from(estudioFacialArquivosTable)
    .where(and(eq(estudioFacialArquivosTable.clientId, a.clientId), eq(estudioFacialArquivosTable.empresaId, a.empresaId), isNull(estudioFacialArquivosTable.deletedAt)))
    .orderBy(asc(estudioFacialArquivosTable.id));
  res.json({ arquivos });
});

router.post("/clients/:id/estudio-facial", requireCollaborator, uploadMw, async (req, res): Promise<void> => {
  const a = await acesso(req, res); if (!a) return;
  const { slot, vista, tomadaEm, origem } = (req.body ?? {}) as Record<string, unknown>;
  if (!ehSlot(slot)) { res.status(400).json({ error: "Tipo de arquivo inválido." }); return; }
  if (!ehVista(vista)) { res.status(400).json({ error: "Vista inválida." }); return; }
  if (tomadaEm !== undefined && tomadaEm !== "" && !dataValida(tomadaEm)) { res.status(400).json({ error: "Data inválida." }); return; }
  if (!req.file) { res.status(400).json({ error: "Escolha o arquivo." }); return; }
  let conf;
  try { conf = conferirArquivo(slot, vista, req.file.originalname, req.file.buffer); }
  catch (e) { if (e instanceof EstudioFacialError) { res.status(400).json({ error: e.message }); return; } throw e; }
  const caminho = `estudio-facial/${a.empresaId}/${a.clientId}/${randomUUID()}`;
  try {
    await storage.savePrivateObject(caminho, req.file.buffer, conf.mime); // original byte a byte
    const criado = await db.transaction(async (tx) => {
      await tx.update(estudioFacialArquivosTable).set({ deletedAt: new Date() }).where(and(
        eq(estudioFacialArquivosTable.clientId, a.clientId), eq(estudioFacialArquivosTable.slot, slot),
        eq(estudioFacialArquivosTable.vista, vista), isNull(estudioFacialArquivosTable.deletedAt)));
      const [n] = await tx.insert(estudioFacialArquivosTable).values({
        clientId: a.clientId, empresaId: a.empresaId, slot, vista, tipo: conf.tipo, mime: conf.mime,
        nomeOriginal: req.file!.originalname.slice(0, 200), tomadaEm: typeof tomadaEm === "string" && tomadaEm ? tomadaEm : null,
        origem: typeof origem === "string" && origem.trim() ? origem.trim().slice(0, 120) : "Importação local",
        bytes: req.file!.size, sha256: createHash("sha256").update(req.file!.buffer).digest("hex"), storagePath: caminho,
        profissionalId: req.collaborator?.professionalId ?? null,
      }).returning(colunas);
      return n;
    });
    res.status(201).json(criado);
  } catch (err) {
    void storage.deletePrivateObject(caminho).catch(() => undefined);
    req.log.error({ err: String(err) }, "Erro ao salvar arquivo do estudio facial");
    res.status(500).json({ error: "Não foi possível guardar o arquivo. Ele continua só na prévia local." });
  }
});

router.patch("/clients/:id/estudio-facial/:arquivoId", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acesso(req, res); if (!a) return;
  const arquivoId = idDe(req.params.arquivoId);
  if (arquivoId === null) { res.status(400).json({ error: "Identificador inválido." }); return; }
  const { tomadaEm, origem } = (req.body ?? {}) as Record<string, unknown>;
  const set: { tomadaEm?: string | null; origem?: string } = {};
  if (tomadaEm !== undefined) { if (tomadaEm !== "" && !dataValida(tomadaEm)) { res.status(400).json({ error: "Data inválida." }); return; } set.tomadaEm = tomadaEm === "" ? null : (tomadaEm as string); }
  if (typeof origem === "string" && origem.trim()) set.origem = origem.trim().slice(0, 120);
  if (Object.keys(set).length === 0) { res.status(400).json({ error: "Nada para atualizar." }); return; }
  const [n] = await db.update(estudioFacialArquivosTable).set(set).where(and(
    eq(estudioFacialArquivosTable.id, arquivoId), eq(estudioFacialArquivosTable.clientId, a.clientId),
    eq(estudioFacialArquivosTable.empresaId, a.empresaId), isNull(estudioFacialArquivosTable.deletedAt))).returning(colunas);
  if (!n) { res.status(404).json({ error: "Arquivo não encontrado." }); return; }
  res.json(n);
});

router.delete("/clients/:id/estudio-facial/:arquivoId", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acesso(req, res); if (!a) return;
  const arquivoId = idDe(req.params.arquivoId);
  if (arquivoId === null) { res.status(400).json({ error: "Identificador inválido." }); return; }
  // Remoção lógica: o original permanece guardado.
  const [n] = await db.update(estudioFacialArquivosTable).set({ deletedAt: new Date() }).where(and(
    eq(estudioFacialArquivosTable.id, arquivoId), eq(estudioFacialArquivosTable.clientId, a.clientId),
    eq(estudioFacialArquivosTable.empresaId, a.empresaId), isNull(estudioFacialArquivosTable.deletedAt))).returning({ id: estudioFacialArquivosTable.id });
  if (!n) { res.status(404).json({ error: "Arquivo não encontrado." }); return; }
  res.json({ ok: true });
});

router.get("/clients/:id/estudio-facial/:arquivoId/arquivo", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acesso(req, res); if (!a) return;
  const arquivoId = idDe(req.params.arquivoId);
  if (arquivoId === null) { res.status(400).json({ error: "Identificador inválido." }); return; }
  const [f] = await db.select({ path: estudioFacialArquivosTable.storagePath, mime: estudioFacialArquivosTable.mime }).from(estudioFacialArquivosTable)
    .where(and(eq(estudioFacialArquivosTable.id, arquivoId), eq(estudioFacialArquivosTable.clientId, a.clientId),
      eq(estudioFacialArquivosTable.empresaId, a.empresaId), isNull(estudioFacialArquivosTable.deletedAt)));
  if (!f) { res.status(404).json({ error: "Arquivo não encontrado." }); return; }
  try {
    const buf = await storage.readPrivateObject(f.path);
    res.setHeader("Content-Type", f.mime);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(buf);
  } catch { res.status(404).json({ error: "Arquivo não encontrado no armazenamento." }); }
});

export default router;
