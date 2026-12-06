/**
 * Região (data center) real do Zoho Mail da organização. O Zoho tem um endereço por região e uma credencial só vale na região
 * onde a organização foi criada. Este módulo sonda TODAS as regiões (somente leitura), nunca assume "com", nunca devolve o
 * token e explica o motivo concreto quando nenhuma região aceita a credencial. Nunca diz que "basta trocar o token".
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

export const REGIOES_ZOHO: Array<{ codigo: string; mail: string; oauth: string }> = [
  { codigo: "com", mail: "mail.zoho.com", oauth: "accounts.zoho.com" },
  { codigo: "eu", mail: "mail.zoho.eu", oauth: "accounts.zoho.eu" },
  { codigo: "in", mail: "mail.zoho.in", oauth: "accounts.zoho.in" },
  { codigo: "com.au", mail: "mail.zoho.com.au", oauth: "accounts.zoho.com.au" },
  { codigo: "jp", mail: "mail.zoho.jp", oauth: "accounts.zoho.jp" },
  { codigo: "ca", mail: "mail.zohocloud.ca", oauth: "accounts.zohocloud.ca" },
  { codigo: "sa", mail: "mail.zoho.sa", oauth: "accounts.zoho.sa" },
];
export interface TentativaRegiao { regiao: string; host: string; status: number | null; leitura: string }
export interface DiagnosticoZoho {
  credenciais: boolean; regiao: string | null; hostMail: string | null; hostOauth: string | null;
  tentativas: TentativaRegiao[]; conclusao: string; proximoPasso: string | null;
}
export type Buscador = (url: string, token: string) => Promise<number | null>;

const leitura = (s: number | null): string =>
  s === 200 ? "organização encontrada e acessível" :
  s === 401 ? "credencial recusada nesta região (expirada, de outra região ou sem o escopo de administração de organização)" :
  s === 403 ? "credencial aceita, mas a conta não é administradora da organização" :
  s === 404 ? "organização não encontrada nesta região/URL (conta pessoal sem organização, identificador de organização errado ou outra região)" :
  s === null ? "sem resposta do Zoho" : `resposta inesperada ${s}`;

const buscadorReal: Buscador = async (url, token) => {
  try { return (await fetch(url, { headers: { Authorization: `Zoho-oauthtoken ${token}` }, signal: AbortSignal.timeout(15000) })).status; } catch { return null; }
};

async function credZoho(): Promise<{ org: string; token: string } | null> {
  try {
    const r = (await db.execute(sql`SELECT dados->>'zoho_org_id' AS o, dados->>'zoho_admin_token' AS t FROM registrador_credenciais WHERE registrador='zoho'`)).rows[0] as { o?: string; t?: string } | undefined;
    return r?.o && r?.t ? { org: r.o, token: r.t } : null;
  } catch { return null; }
}

let cache: { host: string; codigo: string; ate: number } | null = null;
export const limparCacheRegiaoZoho = () => { cache = null; };

export function resumirTentativas(t: TentativaRegiao[]): { conclusao: string; proximoPasso: string | null } {
  const ok = t.find((x) => x.status === 200);
  if (ok) return { conclusao: `Organização Zoho encontrada na região ${ok.regiao} (${ok.host}).`, proximoPasso: null };
  const st = t.map((x) => x.status);
  if (st.every((s) => s === null)) return { conclusao: "O Zoho não respondeu em nenhuma região (falha de rede).", proximoPasso: "Tentar de novo mais tarde; nenhuma credencial foi julgada." };
  if (st.some((s) => s === 403)) return { conclusao: `Credencial aceita em ${t.find((x) => x.status === 403)!.host}, porém sem papel de administrador da organização.`, proximoPasso: "No Zoho, usar um usuário com papel de Super Administrador da organização do domínio." };
  if (st.every((s) => s === 401 || s === null)) return { conclusao: "Todas as regiões recusaram a credencial (401). Pode estar expirada (token de acesso do Zoho dura cerca de 1 hora) ou não ter o escopo de administração do Zoho Mail.", proximoPasso: "Gerar credencial OAuth do Zoho Mail com escopo de administração de organização e guardar no cofre. Sem refresh token o sistema não consegue renovar sozinho." };
  return { conclusao: "Nenhuma região reconheceu a organização informada: o identificador da organização pode estar errado ou a conta ser Zoho pessoal (sem organização administrável).", proximoPasso: "Conferir no Zoho Mail Admin Console o identificador da organização e a região do data center; só então atualizar o cofre." };
}

export async function descobrirRegiaoZoho(o: { buscar?: Buscador; usarCache?: boolean } = {}): Promise<DiagnosticoZoho> {
  const c = await credZoho();
  if (!c) return { credenciais: false, regiao: null, hostMail: null, hostOauth: null, tentativas: [], conclusao: "Sem credencial do Zoho no cofre.", proximoPasso: "Guardar zoho_org_id e zoho_admin_token da organização no cofre." };
  if (o.usarCache !== false && cache && cache.ate > Date.now()) {
    const r = REGIOES_ZOHO.find((x) => x.codigo === cache!.codigo)!;
    return { credenciais: true, regiao: r.codigo, hostMail: r.mail, hostOauth: r.oauth, tentativas: [], conclusao: `Organização Zoho encontrada na região ${r.codigo} (${r.mail}).`, proximoPasso: null };
  }
  const buscar = o.buscar ?? buscadorReal;
  const tentativas: TentativaRegiao[] = [];
  for (const r of REGIOES_ZOHO) {
    const status = await buscar(`https://${r.mail}/api/organization/${encodeURIComponent(c.org)}`, c.token);
    tentativas.push({ regiao: r.codigo, host: r.mail, status, leitura: leitura(status) });
    if (status === 200) break;
  }
  const ok = tentativas.find((t) => t.status === 200);
  const r = ok ? REGIOES_ZOHO.find((x) => x.codigo === ok.regiao)! : null;
  if (r) cache = { host: r.mail, codigo: r.codigo, ate: Date.now() + 5 * 60_000 };
  return { credenciais: true, regiao: r?.codigo ?? null, hostMail: r?.mail ?? null, hostOauth: r?.oauth ?? null, tentativas, ...resumirTentativas(tentativas) };
}

/** Host do Zoho Mail para as chamadas administrativas: o da região confirmada; sem confirmação, o padrão global (as chamadas já são bloqueadas antes). */
export async function hostMailZoho(): Promise<string> {
  const d = await descobrirRegiaoZoho(); return d.hostMail ?? "mail.zoho.com";
}
