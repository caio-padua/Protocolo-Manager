import { createHmac, createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { ObjectStorageService } from "../objectStorage";
import { brtDateTime } from "../brt";
import { semAcento, type Rigor } from "./conferencia-identidade";
import { montarTermo, VERSAO_TERMO, type TermoMontado } from "./termo";
import { gerarTermoPdf } from "./termo-pdf";

const storage = new ObjectStorageService();
const rows = <T>(r: unknown): T[] => (r as { rows: T[] }).rows;
export interface ClienteTermo { id: number; name: string; cpf: string | null; empresaId: number }
export interface Vigente { id: number; aceito_em: string }

export const mesmoNome = (a: string, b: string): boolean => semAcento(a).replace(/\s+/g, " ").trim() === semAcento(b).replace(/\s+/g, " ").trim();

export async function nomeDaClinica(empresaId: number): Promise<string> {
  const r = rows<{ nome: string }>(await db.execute(sql`SELECT nome FROM empresas WHERE id = ${empresaId}`));
  return r[0]?.nome ?? "CLÍNICA";
}
export async function termoDoCliente(c: ClienteTermo, rigor: Rigor): Promise<TermoMontado> {
  return montarTermo({ rigor, nome: c.name, cpf: c.cpf, clinica: await nomeDaClinica(c.empresaId) });
}
/** Termo já assinado para este nível e esta versão: vale para os envios seguintes, sem assinar de novo. */
export async function assinaturaVigente(clientId: number, rigor: Rigor): Promise<Vigente | null> {
  const r = rows<Vigente>(await db.execute(sql`SELECT id, aceito_em::text AS aceito_em FROM exame_upload_consentimento
    WHERE client_id = ${clientId} AND rigor_aplicado = ${rigor} AND versao_termo = ${VERSAO_TERMO} AND pdf_path IS NOT NULL ORDER BY id DESC LIMIT 1`));
  return r[0] ?? null;
}

const SEGREDO = process.env.SESSION_SECRET || "dev-selo-cofre";
export const codigoAutenticidade = (id: number, hash: string, nome: string, quando: string): string =>
  createHmac("sha256", SEGREDO).update(`${id}|${hash}|${nome}|${quando}`).digest("hex").slice(0, 20).toUpperCase().replace(/(.{5})/g, "$1-").slice(0, -1);

export async function assinarTermo(o: { cliente: ClienteTermo; perfil: string; rigor: Rigor; origemRegra: string; nomeDigitado: string; ip: string | null; dispositivo: string | null }): Promise<number> {
  const termo = await termoDoCliente(o.cliente, o.rigor);
  const hash = createHash("sha256").update(termo.texto).digest("hex");
  const ins = rows<{ id: number; aceito_em: string }>(await db.execute(sql`INSERT INTO exame_upload_consentimento
    (client_id, empresa_id, perfil, rigor_aplicado, origem_regra, versao_termo, texto_termo, texto_hash, ip, user_agent, nome_digitado)
    VALUES (${o.cliente.id}, ${o.cliente.empresaId}, ${o.perfil}, ${o.rigor}, ${o.origemRegra}, ${VERSAO_TERMO}, ${termo.texto}, ${hash}, ${o.ip}, ${o.dispositivo}, ${o.nomeDigitado}) RETURNING id, aceito_em::text AS aceito_em`));
  const id = Number(ins[0].id);
  try {
    const quando = brtDateTime(new Date(ins[0].aceito_em));
    const codigo = codigoAutenticidade(id, hash, o.nomeDigitado, ins[0].aceito_em);
    const cpf = (o.cliente.cpf ?? "").replace(/\D/g, "");
    const pdf = await gerarTermoPdf(termo, {
      consentimentoId: id, nomeDigitado: o.nomeDigitado, nomeCadastro: o.cliente.name,
      cpf: cpf.length === 11 ? `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` : null,
      quando, ip: o.ip, dispositivo: o.dispositivo, hashTexto: hash, codigo, clinica: await nomeDaClinica(o.cliente.empresaId),
    });
    const caminho = `cofre-termos/${o.cliente.empresaId}/${o.cliente.id}/${randomUUID()}.pdf`;
    await storage.savePrivateObject(caminho, pdf, "application/pdf");
    await db.execute(sql`UPDATE exame_upload_consentimento SET pdf_path = ${caminho}, pdf_sha256 = ${createHash("sha256").update(pdf).digest("hex")}, codigo_autenticidade = ${codigo} WHERE id = ${id}`);
    return id;
  } catch (e) {
    // Termo sem via assinada guardada não vale: remove só este registro recém-criado e propaga o erro.
    await db.execute(sql`DELETE FROM exame_upload_consentimento WHERE id = ${id} AND pdf_path IS NULL`);
    throw e;
  }
}

export async function listarTermos(clientId: number, empresaId: number | null) {
  return rows<{ id: number; rigor_aplicado: string; versao_termo: string; aceito_em: string; nome_digitado: string | null; codigo_autenticidade: string | null }>(await db.execute(sql`
    SELECT id, rigor_aplicado, versao_termo, aceito_em::text AS aceito_em, nome_digitado, codigo_autenticidade FROM exame_upload_consentimento
    WHERE client_id = ${clientId} AND pdf_path IS NOT NULL ${empresaId === null ? sql`` : sql`AND empresa_id = ${empresaId}`} ORDER BY id DESC LIMIT 100`));
}
export async function lerPdfTermo(id: number, clientId: number, empresaId: number | null): Promise<{ pdf: Buffer; nome: string } | null> {
  const r = rows<{ pdf_path: string; rigor_aplicado: string; aceito_em: string }>(await db.execute(sql`SELECT pdf_path, rigor_aplicado, aceito_em::text AS aceito_em FROM exame_upload_consentimento
    WHERE id = ${id} AND client_id = ${clientId} AND pdf_path IS NOT NULL ${empresaId === null ? sql`` : sql`AND empresa_id = ${empresaId}`}`));
  if (!r[0]) return null;
  return { pdf: await storage.readPrivateObject(r[0].pdf_path), nome: `TERMO COFRE NIVEL ${r[0].rigor_aplicado.toUpperCase()} ${r[0].aceito_em.slice(0, 10)} REGISTRO ${id}.pdf` };
}
