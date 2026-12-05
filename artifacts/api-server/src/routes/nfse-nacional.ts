import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { ObjectStorageService } from "../lib/objectStorage";
import { getJsonSetting, getSecret } from "../lib/secure-settings";
import { gerarDanfse } from "../lib/danfse-nacional";
import { emitirNacional, proximoNumero, garantirTabelaNacional, type AmbienteNfse, type DpsEntrada } from "../lib/nfse-nacional";

// NFS-e Padrão Nacional: motor próprio, paralelo ao da prefeitura de São Paulo. Somente o CEO da plataforma.
const router: IRouter = Router();
const storage = new ObjectStorageService();
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const linkConsulta = (chave: string) => `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`;

function soCeo(req: Request, res: Response): boolean {
  if (req.tenantContext?.perfilPlataforma !== "platform_owner") { res.status(403).json({ error: "Somente o CEO da PaxMed emite nota pelo motor nacional." }); return false; }
  return true;
}
async function certificado(empresaId: number) {
  const g = await getJsonSetting<{ objectPath: string }>(`certificate.empresa.${empresaId}.meta`);
  const senha = await getSecret(`certificate.empresa.${empresaId}.password`);
  if (!g?.objectPath || !senha) return null;
  return { pfx: await storage.readPrivateObject(g.objectPath), senha };
}

router.post("/ceo/empresas/:empresaId/nfse-nacional/emitir", requireCollaborator, async (req, res): Promise<void> => {
  if (!soCeo(req, res)) return;
  const empresaId = Number(req.params.empresaId);
  const b = req.body ?? {};
  const ambiente: AmbienteNfse = b.ambiente === "producao" ? "producao" : "homologacao";
  if (!Number.isSafeInteger(empresaId)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  if (ambiente === "producao" && b.confirmarProducao !== true) { res.status(400).json({ error: "Emissão real exige confirmarProducao=true." }); return; }
  const valorCentavos = Number(b.valorCentavos), clientId = Number(b.clientId);
  const descricao = String(b.descricao ?? "").trim();
  if (!Number.isInteger(valorCentavos) || valorCentavos <= 0) { res.status(400).json({ error: "Valor inválido (informe em centavos inteiros)." }); return; }
  if (!Number.isSafeInteger(clientId) || !descricao) { res.status(400).json({ error: "Informe o cliente (tomador) e a descrição do serviço." }); return; }
  const emp = (await db.execute(sql`SELECT cnpj, inscricao_municipal AS im, regime_tributario AS regime, codigo_ibge AS ibge FROM empresas WHERE id=${empresaId}`)).rows[0] as { cnpj: string | null; im: string | null; regime: string | null; ibge: string | null } | undefined;
  if (!emp || dig(emp.cnpj).length !== 14) { res.status(404).json({ error: "Empresa sem CNPJ válido." }); return; }
  const cli = (await db.execute(sql`SELECT name AS nome, cpf, email FROM clients WHERE id=${clientId}`)).rows[0] as { nome: string; cpf: string | null; email: string | null } | undefined;
  if (!cli || ![11, 14].includes(dig(cli.cpf).length)) { res.status(422).json({ error: "Cliente sem CPF/CNPJ válido para ser tomador." }); return; }
  const cert = await certificado(empresaId);
  if (!cert) { res.status(422).json({ error: "Certificado e-CNPJ da empresa não encontrado." }); return; }
  const serie = String(b.serie ?? "1");
  const hoje = new Date();
  const e: DpsEntrada = {
    cnpjPrestador: dig(emp.cnpj), inscricaoMunicipal: b.inscricaoMunicipal ? dig(b.inscricaoMunicipal) : undefined,
    codigoMunicipioIbge: String(b.codigoMunicipioIbge ?? emp.ibge ?? ""), opSimpNac: emp.regime === "simples_nacional" ? 3 : 1, regApTribSN: 1,
    serie, numero: await proximoNumero(empresaId, ambiente, serie),
    dataCompetencia: new Date(hoje.getTime() - 3 * 3600e3).toISOString().slice(0, 10), valorCentavos,
    codigoTribNacional: String(b.codigoTribNacional ?? ""), descricao, tomadorDocumento: dig(cli.cpf), tomadorNome: cli.nome, tomadorEmail: cli.email,
    aliquotaIssPercentual: b.aliquotaIssPercentual != null ? Number(b.aliquotaIssPercentual) : undefined, percTotalTribSN: b.percTotalTribSN != null ? Number(b.percTotalTribSN) : undefined,
    ambiente, agora: hoje,
  };
  if (!/^\d{7}$/.test(e.codigoMunicipioIbge)) { res.status(422).json({ error: "Informe codigoMunicipioIbge (7 dígitos, ex.: 3550308) — a empresa não tem esse dado cadastrado." }); return; }
  if (!/^\d{6}$/.test(e.codigoTribNacional)) { res.status(422).json({ error: "Informe codigoTribNacional (6 dígitos, ex.: 040101)." }); return; }
  try {
    const r = await emitirNacional(e, empresaId, clientId, cert.pfx, cert.senha);
    if (!r.ok || !r.chave) { res.status(422).json({ emitiu: false, httpStatus: r.httpStatus, resposta: r.resposta, erroRede: r.erroRede }); return; }
    if (ambiente === "producao") await registrarNaCentral(empresaId, clientId, r.chave, r.numero, valorCentavos, descricao, e.dataCompetencia);
    res.status(201).json({ emitiu: true, ambiente, numero: r.numero, chaveAcesso: r.chave, linkConsulta: linkConsulta(r.chave) });
  } catch (err) {
    res.status(500).json({ error: "Falha ao montar, assinar ou enviar a nota.", detalhe: err instanceof Error ? err.message : String(err) });
  }
});

/** Liga a nota real ao catálogo documental (tabela notas_fiscais); idempotente pela chave de acesso. */
export async function registrarNaCentral(empresaId: number, clientId: number, chave: string, numero: string | null, valorCentavos: number, descricao: string, data: string) {
  await db.execute(sql`INSERT INTO notas_fiscais (client_id, empresa_id, asaas_invoice_id, status, valor_centavos, data_emissao, descricao, numero, pdf_url)
    VALUES (${clientId},${empresaId},${"nacional:" + chave},'emitida',${valorCentavos},${data},${descricao},${numero},${linkConsulta(chave)})
    ON CONFLICT (asaas_invoice_id) DO NOTHING`);
}

router.get("/ceo/nfse-nacional/notas", requireCollaborator, async (req, res): Promise<void> => {
  if (!soCeo(req, res)) return;
  await garantirTabelaNacional();
  const r = await db.execute(sql`SELECT n.id, n.empresa_id AS "empresaId", e.nome AS "empresaNome", n.client_id AS "clientId", c.name AS "clienteNome", n.ambiente, n.status,
      n.numero_nfse AS numero, n.chave_acesso AS chave, n.valor_centavos AS "valorCentavos", n.criado_em AS "criadoEm"
    FROM nfse_nacional_emissoes n LEFT JOIN empresas e ON e.id=n.empresa_id LEFT JOIN clients c ON c.id=n.client_id
    WHERE n.status='emitida' ORDER BY n.criado_em DESC, n.id DESC LIMIT 200`);
  res.json({ notas: r.rows });
});

// PDF da nota (DANFSe com brasão), gerado do XML autorizado guardado. ?baixar=1 força download.
router.get("/ceo/empresas/:empresaId/nfse-nacional/:chave/pdf", requireCollaborator, async (req, res): Promise<void> => {
  if (!soCeo(req, res)) return;
  const empresaId = Number(req.params.empresaId), chave = dig(req.params.chave);
  await garantirTabelaNacional();
  const x = (await db.execute(sql`SELECT xml_nfse FROM nfse_nacional_emissoes WHERE empresa_id=${empresaId} AND chave_acesso=${chave} AND status='emitida'`)).rows[0] as { xml_nfse: string | null } | undefined;
  if (!x?.xml_nfse) { res.status(404).json({ error: "Nota não encontrada para esta empresa." }); return; }
  const pdf = await gerarDanfse(x.xml_nfse, chave);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${req.query.baixar === "1" ? "attachment" : "inline"}; filename="NFSe-${chave.slice(-12)}.pdf"`);
  res.send(pdf);
});

export default router;
