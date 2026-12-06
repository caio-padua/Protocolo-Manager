/**
 * Domínio clínico dentro da organização Zoho: adicionar, obter o código de verificação e o DKIM EMITIDOS pelo Zoho,
 * aplicá-los no DNS (via dns-migracao) e pedir a verificação. Regras:
 *  - nada é inventado: código de verificação e chave DKIM só existem se o Zoho os devolveu;
 *  - sem credencial aceita pelo Zoho (região não confirmada) a etapa fica PENDENTE e nada é alegado;
 *  - `dominios.zoho_verificado` só vira verdadeiro quando o Zoho afirma a verificação;
 *  - escopo estrito (dominioEscopo): domínio tecnológico ou sem empresa nunca é tocado.
 * A forma exata da resposta do Zoho é lida de modo defensivo; campo ausente = pendente, nunca valor presumido.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { hostMailZoho } from "./zoho-regiao";
import { aplicarRegistrosDns, dominioEscopo, garantirDnsMigracao, regiaoZohoEfetiva, type RegistroDns, type RegiaoZoho } from "./dns-migracao";

export type RespZ<T> = { ok: true; valor: T } | { ok: false; tipo: "token" | "permissao" | "limite" | "recusado" | "indisponivel"; detalhe: string };
export interface DominioZoho { verificado: boolean; codigoVerificacao: string | null; dkim: { selector: string; chavePublica: string } | null; mxOk: boolean | null; spfOk: boolean | null; dkimOk: boolean | null }
export type ModoVerificacao = "verifyDomainByTXT" | "verifyMxRecord" | "verifySpfRecord" | "verifyDkimKey";

export interface PortaZohoDominio {
  obter(dominio: string): Promise<RespZ<DominioZoho | null>>;
  adicionar(dominio: string): Promise<RespZ<true>>;
  gerarDkim(dominio: string, selector: string): Promise<RespZ<true>>;
  verificar(dominio: string, modo: ModoVerificacao): Promise<RespZ<boolean>>;
}

async function cred(): Promise<{ org: string; token: string } | null> {
  try {
    const r = (await db.execute(sql`SELECT dados->>'zoho_org_id' AS o, dados->>'zoho_admin_token' AS t FROM registrador_credenciais WHERE registrador='zoho'`)).rows[0] as { o?: string; t?: string } | undefined;
    return r?.o && r?.t ? { org: r.o, token: r.t } : null;
  } catch { return null; }
}
const erro = (status: number, corpo: unknown): { ok: false; tipo: "token" | "permissao" | "limite" | "recusado" | "indisponivel"; detalhe: string } => {
  const d = JSON.stringify(corpo ?? {}).slice(0, 160).replace(/[A-Za-z0-9+/=_-]{24,}/g, "***");
  if (status === 401) return { ok: false, tipo: "token", detalhe: "token_expirado_ou_invalido" };
  if (status === 403) return { ok: false, tipo: "permissao", detalhe: "sem_permissao_administrativa" };
  if (status === 429) return { ok: false, tipo: "limite", detalhe: "limite_de_requisicoes" };
  return { ok: false, tipo: "recusado", detalhe: `zoho_${status}:${d}` };
};
async function zoho(metodo: string, caminho: string, corpo?: unknown): Promise<RespZ<{ status: number; j: any }>> {
  const c = await cred(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
  try {
    const r = await fetch(`https://${await hostMailZoho()}/api/organization/${encodeURIComponent(c.org)}${caminho}`, { method: metodo, headers: { Authorization: `Zoho-oauthtoken ${c.token}`, "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
    return { ok: true, valor: { status: r.status, j: await r.json().catch(() => ({})) } };
  } catch { return { ok: false, tipo: "indisponivel", detalhe: "zoho_sem_resposta" }; }
}
const bool = (v: unknown): boolean | null => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);

export const portaZohoDominioReal: PortaZohoDominio = {
  async obter(dominio) {
    const x = await zoho("GET", `/domains/${encodeURIComponent(dominio)}`); if (!x.ok) return x;
    if (x.valor.status === 404) return { ok: true, valor: null };
    if (x.valor.status !== 200) return erro(x.valor.status, x.valor.j);
    const d = x.valor.j?.data ?? {};
    const lista = Array.isArray(d.dkimDetailList) ? d.dkimDetailList : [];
    const k = lista.find((i: any) => i?.publicKey && i?.selector) ?? null;
    return { ok: true, valor: { verificado: bool(d.domainVerificationStatus ?? d.verificationStatus ?? d.isVerified) === true,
      codigoVerificacao: typeof d.CNAMEVerificationCode === "string" && d.CNAMEVerificationCode ? d.CNAMEVerificationCode : null,
      dkim: k ? { selector: String(k.selector), chavePublica: String(k.publicKey) } : null,
      mxOk: bool(d.mxstatus ?? d.mxStatus), spfOk: bool(d.spfstatus ?? d.spfStatus), dkimOk: k ? bool(k.dkimStatus ?? k.isVerified) : null } };
  },
  async adicionar(dominio) {
    const x = await zoho("POST", "/domains", { domainName: dominio }); if (!x.ok) return x;
    return x.valor.status >= 200 && x.valor.status < 300 ? { ok: true, valor: true } : erro(x.valor.status, x.valor.j);
  },
  async gerarDkim(dominio, selector) {
    const x = await zoho("PUT", `/domains/${encodeURIComponent(dominio)}`, { mode: "addDkimDetail", selector, keySize: 2048, isDefault: true }); if (!x.ok) return x;
    return x.valor.status >= 200 && x.valor.status < 300 ? { ok: true, valor: true } : erro(x.valor.status, x.valor.j);
  },
  async verificar(dominio, modo) {
    const x = await zoho("PUT", `/domains/${encodeURIComponent(dominio)}`, { mode: modo }); if (!x.ok) return x;
    if (x.valor.status < 200 || x.valor.status >= 300) return erro(x.valor.status, x.valor.j);
    // Só conta como verificado se o Zoho disser explicitamente; resposta ambígua = não verificado.
    return { ok: true, valor: bool(x.valor.j?.data?.status ?? x.valor.j?.data?.result) === true };
  },
};

export type EstadoZohoDominio = "aguardando_credencial_zoho" | "fora_do_escopo" | "erro" | "dominio_adicionado" | "verificado";
const SELETOR_DKIM = "zmail";

/** Idempotente: obtém antes de adicionar; nunca duplica. Persiste só o que o Zoho emitiu. */
export async function prepararZohoDominio(p: { dominioId: number; porta?: PortaZohoDominio; regiao?: RegiaoZoho; por?: number | null }):
  Promise<{ estado: EstadoZohoDominio; motivo?: string; verificado?: boolean; temCodigoVerificacao?: boolean; temDkim?: boolean; extras: RegistroDns[] }> {
  await garantirDnsMigracao();
  const esc = await dominioEscopo(p.dominioId);
  if (!esc.ok) return { estado: "fora_do_escopo", motivo: esc.motivo, extras: [] };
  const regiao = p.regiao ?? await regiaoZohoEfetiva();
  if (!regiao.confirmada) { await aud(p.dominioId, "zoho_dominio_aguardando_credencial"); return { estado: "aguardando_credencial_zoho", motivo: "credencial_zoho_nao_aceita_pelo_zoho", extras: [] }; }
  const porta = p.porta ?? portaZohoDominioReal;
  let d = await porta.obter(esc.dominio);
  if (!d.ok) { await aud(p.dominioId, `zoho_${d.tipo}`, { detalhe: d.detalhe }); return { estado: d.tipo === "token" ? "aguardando_credencial_zoho" : "erro", motivo: d.detalhe, extras: [] }; }
  if (d.valor === null) {
    const a = await porta.adicionar(esc.dominio);
    if (!a.ok) { await aud(p.dominioId, `zoho_${a.tipo}`, { detalhe: a.detalhe }); return { estado: a.tipo === "token" ? "aguardando_credencial_zoho" : "erro", motivo: a.detalhe, extras: [] }; }
    await aud(p.dominioId, "zoho_dominio_adicionado");
    d = await porta.obter(esc.dominio);
    if (!d.ok || d.valor === null) return { estado: "erro", motivo: d.ok ? "dominio_nao_apareceu_apos_adicionar" : d.detalhe, extras: [] };
  }
  let z = d.valor;
  if (z.verificado && !z.dkim) { const g = await porta.gerarDkim(esc.dominio, SELETOR_DKIM); if (g.ok) { const n = await porta.obter(esc.dominio); if (n.ok && n.valor) z = n.valor; } }
  await db.execute(sql`INSERT INTO dns_zoho_dominio (dominio_id,estado,codigo_verificacao,dkim_selector,dkim_publica,mx_ok,spf_ok,dkim_ok)
    VALUES (${p.dominioId},${z.verificado ? "verificado" : "dominio_adicionado"},${z.codigoVerificacao},${z.dkim?.selector ?? null},${z.dkim?.chavePublica ?? null},${z.mxOk},${z.spfOk},${z.dkimOk})
    ON CONFLICT (dominio_id) DO UPDATE SET estado=EXCLUDED.estado,codigo_verificacao=EXCLUDED.codigo_verificacao,dkim_selector=EXCLUDED.dkim_selector,dkim_publica=EXCLUDED.dkim_publica,mx_ok=EXCLUDED.mx_ok,spf_ok=EXCLUDED.spf_ok,dkim_ok=EXCLUDED.dkim_ok,atualizado_em=NOW()`);
  if (z.verificado) await db.execute(sql`UPDATE dominios SET zoho_verificado=TRUE,atualizado_em=NOW() WHERE id=${p.dominioId} AND zoho_verificado=FALSE`);
  const extras: RegistroDns[] = [];
  if (z.codigoVerificacao && !z.verificado) extras.push({ tipo: "TXT", nome: esc.dominio, conteudo: `zoho-verification=${z.codigoVerificacao}.zmverify.zoho.com` });
  if (z.dkim) extras.push({ tipo: "TXT", nome: `${z.dkim.selector}._domainkey.${esc.dominio}`, conteudo: z.dkim.chavePublica.startsWith("v=DKIM1") ? z.dkim.chavePublica : `v=DKIM1; k=rsa; p=${z.dkim.chavePublica}` });
  return { estado: z.verificado ? "verificado" : "dominio_adicionado", verificado: z.verificado, temCodigoVerificacao: Boolean(z.codigoVerificacao), temDkim: Boolean(z.dkim), extras };
}

/** Aplica no Cloudflare os valores emitidos pelo Zoho (sem sobrescrever o que já existe) e depois pede a verificação ao Zoho. */
export async function aplicarEVerificarZoho(p: { dominioId: number; porta?: PortaZohoDominio; regiao?: RegiaoZoho; aplicar?: typeof aplicarRegistrosDns; por?: number | null }) {
  const prep = await prepararZohoDominio({ dominioId: p.dominioId, porta: p.porta, regiao: p.regiao, por: p.por });
  if (prep.estado === "aguardando_credencial_zoho" || prep.estado === "fora_do_escopo" || prep.estado === "erro") return { ...prep, dns: null, verificacoes: {} as Record<string, boolean | string> };
  const dns = await (p.aplicar ?? aplicarRegistrosDns)({ dominioId: p.dominioId, regiao: p.regiao, extras: prep.extras, espelhar: true, por: p.por });
  const verificacoes: Record<string, boolean | string> = {};
  if (dns.estado === "concluido" && !prep.verificado) {
    const porta = p.porta ?? portaZohoDominioReal; const esc = await dominioEscopo(p.dominioId);
    if (esc.ok) {
      const v = await porta.verificar(esc.dominio, "verifyDomainByTXT");
      verificacoes["dominio"] = v.ok ? v.valor : v.detalhe;
      if (v.ok && v.valor) { const depois = await prepararZohoDominio({ dominioId: p.dominioId, porta: p.porta, regiao: p.regiao, por: p.por }); return { ...depois, dns, verificacoes }; }
    }
  }
  return { ...prep, dns, verificacoes };
}

const aud = (dominioId: number, evento: string, detalhe: Record<string, unknown> = {}) =>
  db.execute(sql`INSERT INTO dns_migracao_auditoria (dominio_id,evento,detalhe) VALUES (${dominioId},${evento},${JSON.stringify(detalhe)}::jsonb)`);
