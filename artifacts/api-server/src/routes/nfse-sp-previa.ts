import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { ObjectStorageService } from "../lib/objectStorage";
import { getJsonSetting, getSecret } from "../lib/secure-settings";
import { pendenciasRps, assinarRps, xmlPedidoRps, type RpsEntrada } from "../lib/nfse-sp";

// NFS-e São Paulo, fase 1: PRÉVIA. Monta e assina o RPS, mas NÃO envia à prefeitura e NÃO grava nota.
const router: IRouter = Router();
const storage = new ObjectStorageService();
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

router.post("/ceo/empresas/:empresaId/nfse/previa", requireCollaborator, async (req, res): Promise<void> => {
  if (req.tenantContext?.perfilPlataforma !== "platform_owner") { res.status(403).json({ error: "Somente o CEO da PaxMed vê a prévia da nota." }); return; }
  const id = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  const emp = (await db.execute(sql`SELECT cnpj, inscricao_municipal AS ccm, nfe_aliquota_iss AS aliq FROM empresas WHERE id = ${id}`)).rows[0] as
    { cnpj: string | null; ccm: string | null; aliq: string | number | null } | undefined;
  if (!emp) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const b = req.body ?? {};
  const aliqPct = b.aliquotaPercentual !== undefined ? Number(b.aliquotaPercentual) : Number(emp.aliq ?? NaN);
  const rps: Partial<RpsEntrada> = {
    inscricaoPrestador: dig(emp.ccm), cnpjPrestador: dig(emp.cnpj), serie: String(b.serie ?? "A"),
    numero: Number.isInteger(b.numero) ? b.numero : 1,
    dataEmissao: typeof b.dataEmissao === "string" ? b.dataEmissao : new Date().toISOString().slice(0, 10),
    valorCentavos: Number(b.valorCentavos), codigoServico: String(b.codigoServico ?? ""),
    aliquota: aliqPct > 1 ? aliqPct / 100 : aliqPct, issRetido: b.issRetido === true,
    tomadorDocumento: b.tomadorDocumento ? dig(b.tomadorDocumento) : null, tomadorNome: String(b.tomadorNome ?? ""),
    tomadorEmail: b.tomadorEmail ? String(b.tomadorEmail) : null, discriminacao: String(b.discriminacao ?? ""),
  };
  const pendencias = pendenciasRps(rps);
  if (pendencias.length) { res.json({ pronto: false, pendencias, enviado: false }); return; }
  const g = await getJsonSetting<{ objectPath: string }>(`certificate.empresa.${id}.meta`);
  const senha = await getSecret(`certificate.empresa.${id}.password`);
  if (!g?.objectPath || !senha) { res.json({ pronto: false, pendencias: ["Certificado e-CNPJ da empresa não encontrado."], enviado: false }); return; }
  try {
    const assinatura = assinarRps(rps as RpsEntrada, await storage.readPrivateObject(g.objectPath), senha);
    res.json({ pronto: true, pendencias: [], enviado: false, aviso: "PRÉVIA DE TESTE: nada foi enviado à prefeitura nem gravado.", xml: xmlPedidoRps(rps as RpsEntrada, assinatura) });
  } catch (e) {
    res.status(422).json({ error: "Não foi possível assinar o RPS com o certificado guardado.", detalhe: e instanceof Error ? e.message : String(e) });
  }
});

export default router;
