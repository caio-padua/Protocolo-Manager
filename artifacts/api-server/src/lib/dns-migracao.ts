/**
 * Preparação da troca do provedor DNS autoritativo (Registro.br -> Cloudflare) de UM domínio clínico.
 * O domínio PERMANECE registrado no Registro.br: só o provedor de DNS muda. Regras:
 *  - escopo estrito: só domínio VINCULADO a uma empresa e que não seja domínio tecnológico; nenhum outro domínio é tocado;
 *  - token do Cloudflare lido SOMENTE do cofre (registrador_credenciais.cloudflare); nunca devolvido, registrado ou exportado;
 *  - nada é inventado: servidores de nomes vêm do Cloudflare; MX/SPF vêm do provedor e da região Zoho EFETIVOS; DKIM e
 *    verificação do domínio só existem depois que o Zoho os emitir;
 *  - registros existentes nunca são sobrescritos sem autorização por grupo (mx, spf) e auditoria do valor anterior;
 *  - NS e DS no Registro.br são ações humanas: este módulo não as executa nem finge executá-las.
 */
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { DOMINIOS_TECNOLOGICOS } from "./email-departamentos";
import { descobrirRegiaoZoho } from "./zoho-regiao";

export type TipoDns = "A" | "AAAA" | "CNAME" | "MX" | "TXT" | "CAA";
export interface RegistroDns { tipo: TipoDns; nome: string; conteudo: string; prioridade?: number; grupo?: "mx" | "spf" }
export interface RegistroRemoto extends RegistroDns { id: string }
export type RespCf<T> = { ok: true; valor: T } | { ok: false; tipo: "token" | "permissao" | "limite" | "recusado" | "indisponivel"; detalhe: string };
export interface Zona { id: string; nome: string; status: string; nameServers: string[] }
export type EstadoToken = "ausente" | "invalido" | "valido" | "indisponivel";

export interface PortaCloudflare {
  token(): Promise<EstadoToken>;
  buscarZona(nome: string): Promise<RespCf<Zona | null>>;
  criarZona(nome: string): Promise<RespCf<Zona>>;
  listarRegistros(zoneId: string): Promise<RespCf<RegistroRemoto[]>>;
  criarRegistro(zoneId: string, r: RegistroDns): Promise<RespCf<string>>;
  apagarRegistro(zoneId: string, id: string): Promise<RespCf<true>>;
}
export interface LeitorPublico {
  dns(nome: string, tipo: string): Promise<string[] | null>;
  rdap(dominio: string): Promise<{ status: string[]; expiracao: string | null; nameservers: string[]; dnssecAtivo: boolean; ds: Array<{ keyTag: number; algorithm: number; digestType: number; digest: string }> } | null>;
}

// ───────────── persistência aditiva ─────────────
let pronto: Promise<void> | null = null;
export function garantirDnsMigracao(): Promise<void> {
  pronto ??= (async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(19872033)");
      await c.query(`CREATE TABLE IF NOT EXISTS dns_zonas (dominio_id INTEGER PRIMARY KEY, zone_id TEXT NOT NULL, status TEXT NOT NULL, name_servers TEXT[] NOT NULL DEFAULT '{}', atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`CREATE TABLE IF NOT EXISTS dns_zoho_dominio (dominio_id INTEGER PRIMARY KEY, org_ref TEXT, estado TEXT NOT NULL, codigo_verificacao TEXT, dkim_selector TEXT, dkim_publica TEXT, mx_ok BOOLEAN, spf_ok BOOLEAN, dkim_ok BOOLEAN, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`CREATE TABLE IF NOT EXISTS dns_migracao_auditoria (id BIGSERIAL PRIMARY KEY, dominio_id INTEGER NOT NULL, evento TEXT NOT NULL, detalhe JSONB NOT NULL DEFAULT '{}'::jsonb, por INTEGER, em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK").catch(() => undefined); pronto = null; throw e; } finally { c.release(); }
  })();
  return pronto;
}
const aud = (dominioId: number, evento: string, detalhe: Record<string, unknown> = {}, por: number | null = null) =>
  db.execute(sql`INSERT INTO dns_migracao_auditoria (dominio_id,evento,detalhe,por) VALUES (${dominioId},${evento},${JSON.stringify(detalhe)}::jsonb,${por})`);

// ───────────── escopo e cadastro ─────────────
export type Escopo = { ok: true; id: number; dominio: string; empresaId: number } | { ok: false; motivo: string };
export async function dominioEscopo(dominioId: number): Promise<Escopo> {
  const d = (await db.execute(sql`SELECT id,dominio,empresa_id FROM dominios WHERE id=${dominioId}`)).rows[0] as { id: number; dominio: string; empresa_id: number | null } | undefined;
  if (!d) return { ok: false, motivo: "dominio_inexistente" };
  const dom = d.dominio.toLowerCase();
  if (DOMINIOS_TECNOLOGICOS.includes(dom)) return { ok: false, motivo: "dominio_tecnologico_fora_do_escopo" };
  if (d.empresa_id === null) return { ok: false, motivo: "dominio_sem_vinculo_com_empresa_fora_do_escopo" };
  return { ok: true, id: d.id, dominio: dom, empresaId: d.empresa_id };
}

export interface CadastroDominio { empresaId: number; dominio: string; expiraEm?: string | null; dataRegistro?: string | null; ns?: string[]; notas?: string }
/** Idempotente. Nunca marca Zoho verificado nem Cloudflare conectado: isso só nasce de evidência real. */
export async function cadastrarDominioClinico(p: CadastroDominio): Promise<{ id: number; criado: boolean; motivo?: string }> {
  await garantirDnsMigracao();
  const dom = p.dominio.trim().toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(dom)) throw new Error("dominio_invalido");
  if (DOMINIOS_TECNOLOGICOS.includes(dom)) throw new Error("dominio_tecnologico_nao_e_dominio_clinico");
  const ja = (await db.execute(sql`SELECT id,empresa_id FROM dominios WHERE dominio=${dom}`)).rows[0] as { id: number; empresa_id: number | null } | undefined;
  if (ja) {
    if (ja.empresa_id !== null && ja.empresa_id !== p.empresaId) return { id: ja.id, criado: false, motivo: "dominio_ja_vinculado_a_outra_empresa" };
    if (ja.empresa_id === null) { await db.execute(sql`UPDATE dominios SET empresa_id=${p.empresaId},atualizado_em=NOW() WHERE id=${ja.id} AND empresa_id IS NULL`); await aud(ja.id, "dominio_vinculado", { empresaId: p.empresaId }); }
    return { id: ja.id, criado: false };
  }
  const ns = p.ns ?? [];
  const r = (await db.execute(sql`INSERT INTO dominios (dominio,registrador,status,expira_em,data_registro,empresa_id,notas,ns1,ns2,dns_provider,zoho_verificado)
    VALUES (${dom},'registrobr','ativo',${p.expiraEm ?? null},${p.dataRegistro ?? null},${p.empresaId},${p.notas ?? null},${ns[0] ?? null},${ns[1] ?? null},'registrobr',FALSE)
    ON CONFLICT (dominio) DO NOTHING RETURNING id`)).rows[0] as { id: number } | undefined;
  if (!r) return cadastrarDominioClinico(p);
  await aud(r.id, "dominio_cadastrado", { empresaId: p.empresaId, registrador: "registrobr", zohoVerificado: false, cloudflareConectado: false });
  return { id: r.id, criado: true };
}

// ───────────── Cloudflare real (token só do cofre) ─────────────
async function credCloudflare(): Promise<{ token: string; accountId: string | null } | null> {
  try {
    const r = (await db.execute(sql`SELECT dados->>'api_token' AS t, dados->>'account_id' AS a FROM registrador_credenciais WHERE registrador='cloudflare'`)).rows[0] as { t?: string; a?: string } | undefined;
    return r?.t ? { token: r.t, accountId: r.a || null } : null;
  } catch { return null; }
}
const CF = "https://api.cloudflare.com/client/v4";
type CfJson = { success?: boolean; result?: unknown; errors?: Array<{ code?: number; message?: string }> };
async function cf(c: { token: string }, metodo: string, caminho: string, corpo?: unknown): Promise<{ status: number; j: CfJson } | null> {
  try {
    const r = await fetch(`${CF}${caminho}`, { method: metodo, headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
    return { status: r.status, j: (await r.json().catch(() => ({}))) as CfJson };
  } catch { return null; }
}
const erroCf = (x: { status: number; j: CfJson } | null): { ok: false; tipo: "token" | "permissao" | "limite" | "recusado" | "indisponivel"; detalhe: string } => {
  if (!x) return { ok: false, tipo: "indisponivel", detalhe: "cloudflare_sem_resposta" };
  const cod = x.j.errors?.[0]?.code;
  if (x.status === 401 || cod === 1000 || cod === 9109) return { ok: false, tipo: "token", detalhe: "token_invalido_ou_expirado" };
  if (x.status === 403) return { ok: false, tipo: "permissao", detalhe: "token_sem_permissao_zone_edit_ou_read" };
  if (x.status === 429) return { ok: false, tipo: "limite", detalhe: "limite_de_requisicoes" };
  return { ok: false, tipo: "recusado", detalhe: `cloudflare_${x.status}:${(x.j.errors?.[0]?.message ?? "").slice(0, 120).replace(/[A-Za-z0-9+/=_-]{24,}/g, "***")}` };
};
const paraZona = (z: { id: string; name: string; status: string; name_servers?: string[] }): Zona => ({ id: z.id, nome: z.name, status: z.status, nameServers: z.name_servers ?? [] });
const paraRemoto = (r: { id: string; type: TipoDns; name: string; content: string; priority?: number }): RegistroRemoto =>
  ({ id: r.id, tipo: r.type, nome: r.name.toLowerCase(), conteudo: normalizar(r.type, r.content), prioridade: r.priority });

export const portaCloudflareReal: PortaCloudflare = {
  async token() {
    const c = await credCloudflare(); if (!c) return "ausente";
    // Token de USUÁRIO valida em /user/tokens/verify; token de CONTA (prefixo cfat_) só valida em /accounts/{id}/tokens/verify.
    // Usar o endpoint errado devolve "Invalid API Token" mesmo com token bom; por isso tentamos os dois caminhos.
    let x = await cf(c, "GET", "/user/tokens/verify");
    if (x && !x.j.success) {
      let conta = c.accountId;
      if (!conta && c.token.startsWith("cfat_")) {
        const a = await cf(c, "GET", "/accounts?per_page=5");
        const lista = (a?.j.result as Array<{ id: string }> | undefined) ?? [];
        if (a?.j.success && lista.length === 1) conta = lista[0].id;
      }
      if (conta) x = await cf(c, "GET", `/accounts/${encodeURIComponent(conta)}/tokens/verify`);
    }
    if (!x) return "indisponivel";
    return x.j.success ? "valido" : "invalido";
  },
  async buscarZona(nome) {
    const c = await credCloudflare(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    const x = await cf(c, "GET", `/zones?name=${encodeURIComponent(nome)}`);
    if (!x || !x.j.success) return erroCf(x);
    const z = (x.j.result as Array<{ id: string; name: string; status: string; name_servers?: string[] }>)[0];
    return { ok: true, valor: z ? paraZona(z) : null };
  },
  async criarZona(nome) {
    const c = await credCloudflare(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    let conta = c.accountId;
    if (!conta) {
      const a = await cf(c, "GET", "/accounts?per_page=5");
      const lista = (a?.j.result as Array<{ id: string }> | undefined) ?? [];
      if (!a?.j.success) return erroCf(a);
      if (lista.length !== 1) return { ok: false, tipo: "recusado", detalhe: lista.length ? "varias_contas_informe_account_id_no_cofre" : "nenhuma_conta_acessivel" };
      conta = lista[0].id;
    }
    const x = await cf(c, "POST", "/zones", { name: nome, account: { id: conta }, type: "full" });
    if (!x || !x.j.success) return erroCf(x);
    return { ok: true, valor: paraZona(x.j.result as { id: string; name: string; status: string; name_servers?: string[] }) };
  },
  async listarRegistros(zoneId) {
    const c = await credCloudflare(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    const todos: RegistroRemoto[] = [];
    for (let pagina = 1; pagina <= 10; pagina++) {
      const x = await cf(c, "GET", `/zones/${encodeURIComponent(zoneId)}/dns_records?per_page=100&page=${pagina}`);
      if (!x || !x.j.success) return erroCf(x);
      const lote = x.j.result as Array<{ id: string; type: TipoDns; name: string; content: string; priority?: number }>;
      todos.push(...lote.map(paraRemoto));
      if (lote.length < 100) break;
    }
    return { ok: true, valor: todos };
  },
  async criarRegistro(zoneId, r) {
    const c = await credCloudflare(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    const x = await cf(c, "POST", `/zones/${encodeURIComponent(zoneId)}/dns_records`, { type: r.tipo, name: r.nome, content: r.conteudo, ttl: 3600, ...(r.tipo === "MX" ? { priority: r.prioridade ?? 10 } : {}) });
    if (!x || !x.j.success) return erroCf(x);
    return { ok: true, valor: String((x.j.result as { id?: string }).id ?? "") };
  },
  async apagarRegistro(zoneId, id) {
    const c = await credCloudflare(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    const x = await cf(c, "DELETE", `/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(id)}`);
    if (!x || !x.j.success) return erroCf(x);
    return { ok: true, valor: true };
  },
};

/** Leitura de verificação do token (sem imprimir o token): diz o que falta, em linguagem concreta. */
export async function diagnosticarTokenCloudflare(dominio: string): Promise<{ token: EstadoToken; contaInformada: boolean; leituraDeZonas: "ok" | "sem_permissao" | "token_recusado" | "indisponivel" | "nao_testada"; zonaExiste: boolean | null; orientacao: string }> {
  const c = await credCloudflare();
  if (!c) return { token: "ausente", contaInformada: false, leituraDeZonas: "nao_testada", zonaExiste: null, orientacao: "Cofre sem token do Cloudflare. Cole o token no cofre do sistema (Domínios > Credenciais dos registradores > Cloudflare), nunca no chat." };
  const token = await portaCloudflareReal.token();
  if (token !== "valido") return { token, contaInformada: Boolean(c.accountId), leituraDeZonas: token === "indisponivel" ? "indisponivel" : "token_recusado", zonaExiste: null, orientacao: token === "invalido" ? "O Cloudflare recusou o token guardado (inválido, expirado ou revogado). Crie outro e substitua no cofre." : "O Cloudflare não respondeu; tente novamente." };
  const x = await cf(c, "GET", `/zones?name=${encodeURIComponent(dominio)}`);
  if (!x) return { token, contaInformada: Boolean(c.accountId), leituraDeZonas: "indisponivel", zonaExiste: null, orientacao: "O Cloudflare não respondeu à leitura de zonas." };
  if (x.status === 403) return { token, contaInformada: Boolean(c.accountId), leituraDeZonas: "sem_permissao", zonaExiste: null, orientacao: "Token válido, mas sem a permissão Zone > Zone > Read. Acrescente essa permissão." };
  if (!x.j.success) return { token, contaInformada: Boolean(c.accountId), leituraDeZonas: "token_recusado", zonaExiste: null, orientacao: "Leitura de zonas recusada." };
  const existe = ((x.j.result as unknown[]) ?? []).length > 0;
  return { token, contaInformada: Boolean(c.accountId), leituraDeZonas: "ok", zonaExiste: existe,
    orientacao: !c.accountId ? "Token aceito. Informe também o account_id no cofre para o sistema não depender de descoberta automática da conta." : existe ? "Token aceito e a zona já existe. Troque este token por outro restrito apenas à zona (permissões Zone Read e DNS Edit)." : "Token aceito. Falta criar a zona (botão Criar zona no Cloudflare)." };
}

// ───────────── leitura pública (somente leitura) ─────────────
export const leitorPublicoReal: LeitorPublico = {
  async dns(nome, tipo) {
    try {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(nome)}&type=${tipo}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) return null;
      const j = await r.json() as { Answer?: Array<{ data: string }> };
      return (j.Answer ?? []).map((a) => a.data);
    } catch { return null; }
  },
  async rdap(dominio) {
    try {
      const r = await fetch(`https://rdap.registro.br/domain/${encodeURIComponent(dominio)}`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) return null;
      const j = await r.json() as { status?: string[]; events?: Array<{ eventAction: string; eventDate: string }>; nameservers?: Array<{ ldhName: string }>; secureDNS?: { delegationSigned?: boolean; dsData?: Array<{ keyTag: number; algorithm: number; digestType: number; digest: string }> } };
      return { status: j.status ?? [], expiracao: j.events?.find((e) => e.eventAction === "expiration")?.eventDate?.slice(0, 10) ?? null, nameservers: (j.nameservers ?? []).map((n) => n.ldhName),
        dnssecAtivo: Boolean(j.secureDNS?.delegationSigned), ds: j.secureDNS?.dsData ?? [] };
    } catch { return null; }
  },
};

export const normalizar = (tipo: string, v: string): string => {
  const x = v.trim();
  if (tipo === "TXT") return x.replace(/^"(.*)"$/s, "$1");
  return x === "." ? "." : x.toLowerCase().replace(/\.$/, "");
};
const grupoDe = (tipo: string, nome: string, dominio: string, conteudo: string): "mx" | "spf" | undefined =>
  tipo === "MX" && nome === dominio ? "mx" : tipo === "TXT" && nome === dominio && /^v=spf1\b/i.test(conteudo) ? "spf" : undefined;

/** DNS público ATUAL do domínio, no formato de registros (somente leitura). */
export async function lerDnsAtual(dominio: string, leitor: LeitorPublico): Promise<{ registros: RegistroDns[]; falhas: string[] }> {
  const registros: RegistroDns[] = []; const falhas: string[] = [];
  const consultas: Array<[string, TipoDns | "NS" | "DS"]> = [[dominio, "A"], [dominio, "AAAA"], [dominio, "MX"], [dominio, "TXT"], [dominio, "CAA"], [`_dmarc.${dominio}`, "TXT"], [`www.${dominio}`, "A"], [`www.${dominio}`, "CNAME"]];
  for (const [nome, tipo] of consultas) {
    const v = await leitor.dns(nome, tipo);
    if (v === null) { falhas.push(`${tipo} ${nome}`); continue; }
    for (const dado of v) {
      if (tipo === "MX") { const [p, ...h] = dado.split(" "); registros.push({ tipo: "MX", nome, conteudo: normalizar("MX", h.join(" ")), prioridade: Number(p), grupo: nome === dominio ? "mx" : undefined }); }
      else { const c = normalizar(tipo, dado); registros.push({ tipo: tipo as TipoDns, nome, conteudo: c, grupo: grupoDe(tipo, nome, dominio, c) }); }
    }
  }
  return { registros, falhas };
}

// ───────────── Zoho: valores a partir do provedor e da região EFETIVOS ─────────────
const REGIOES: Record<string, { mx: [string, string, string]; spf: string }> = {
  com: { mx: ["mx.zoho.com", "mx2.zoho.com", "mx3.zoho.com"], spf: "zoho.com" },
  eu: { mx: ["mx.zoho.eu", "mx2.zoho.eu", "mx3.zoho.eu"], spf: "zoho.eu" },
  in: { mx: ["mx.zoho.in", "mx2.zoho.in", "mx3.zoho.in"], spf: "zoho.in" },
  "com.au": { mx: ["mx.zoho.com.au", "mx2.zoho.com.au", "mx3.zoho.com.au"], spf: "zoho.com.au" },
  jp: { mx: ["mx.zoho.jp", "mx2.zoho.jp", "mx3.zoho.jp"], spf: "zoho.jp" },
  sa: { mx: ["mx.zoho.sa", "mx2.zoho.sa", "mx3.zoho.sa"], spf: "zoho.sa" },
  ca: { mx: ["mx.zohocloud.ca", "mx2.zohocloud.ca", "mx3.zohocloud.ca"], spf: "zohocloud.ca" },
};
export interface RegiaoZoho { codigo: string; confirmada: boolean }
/** Região só é "confirmada" quando o Zoho responde 200 para a organização no endereço de ALGUMA região (todas são sondadas). */
export async function regiaoZohoEfetiva(sonda?: () => Promise<boolean>): Promise<RegiaoZoho> {
  if (sonda) return { codigo: "com", confirmada: await sonda() };
  const d = await descobrirRegiaoZoho();
  return { codigo: d.regiao ?? "com", confirmada: d.regiao !== null };
}

export function planejarRegistrosZoho(dominio: string, regiao: RegiaoZoho): RegistroDns[] {
  const r = REGIOES[regiao.codigo]; if (!r) return [];
  return [
    ...r.mx.map((h, i): RegistroDns => ({ tipo: "MX", nome: dominio, conteudo: h, prioridade: [10, 20, 50][i], grupo: "mx" })),
    { tipo: "TXT", nome: dominio, conteudo: `v=spf1 include:${r.spf} ~all`, grupo: "spf" },
  ];
}

// ───────────── Zona e registros ─────────────
export async function criarZonaCloudflare(p: { dominioId: number; porta?: PortaCloudflare; por?: number | null }):
  Promise<{ estado: "aguardando_credencial" | "zona_criada" | "zona_ja_existia" | "erro" | "fora_do_escopo"; motivo?: string; zona?: Zona }> {
  await garantirDnsMigracao();
  const porta = p.porta ?? portaCloudflareReal;
  const esc = await dominioEscopo(p.dominioId);
  if (!esc.ok) return { estado: "fora_do_escopo", motivo: esc.motivo };
  const t = await porta.token();
  if (t !== "valido") { await aud(esc.id, "zona_aguardando_credencial", { token: t }, p.por ?? null); return { estado: "aguardando_credencial", motivo: `token_${t}` }; }
  const existente = await porta.buscarZona(esc.dominio);
  if (!existente.ok) { await aud(esc.id, `cloudflare_${existente.tipo}`, { detalhe: existente.detalhe }, p.por ?? null); return { estado: existente.tipo === "token" ? "aguardando_credencial" : "erro", motivo: existente.detalhe }; }
  let zona = existente.valor; let jaExistia = true;
  if (!zona) {
    const novo = await porta.criarZona(esc.dominio);
    if (!novo.ok) { await aud(esc.id, `cloudflare_${novo.tipo}`, { detalhe: novo.detalhe }, p.por ?? null); return { estado: novo.tipo === "token" ? "aguardando_credencial" : "erro", motivo: novo.detalhe }; }
    zona = novo.valor; jaExistia = false;
  }
  await db.execute(sql`INSERT INTO dns_zonas (dominio_id,zone_id,status,name_servers) VALUES (${esc.id},${zona.id},${zona.status},${`{${zona.nameServers.map((n) => `"${n}"`).join(",")}}`}::text[])
    ON CONFLICT (dominio_id) DO UPDATE SET zone_id=EXCLUDED.zone_id,status=EXCLUDED.status,name_servers=EXCLUDED.name_servers,atualizado_em=NOW()`);
  await db.execute(sql`UPDATE dominios SET cloudflare_zone_id=${zona.id},atualizado_em=NOW() WHERE id=${esc.id}`);
  await aud(esc.id, jaExistia ? "zona_ja_existia" : "zona_criada", { zonaId: zona.id.slice(0, 4) + "***", status: zona.status, nameServers: zona.nameServers }, p.por ?? null);
  return { estado: jaExistia ? "zona_ja_existia" : "zona_criada", zona };
}

export type Situacao = "criado" | "ja_existe" | "conflito_exige_autorizacao" | "substituido" | "regiao_zoho_nao_confirmada" | "erro";
export interface ResultadoRegistro { chave: string; situacao: Situacao; detalhe?: string }
const chaveDe = (r: RegistroDns) => `${r.tipo} ${r.nome}${r.tipo === "MX" ? ` ${r.prioridade ?? ""}` : ""} ${r.conteudo}`.trim();
const mesmo = (a: RegistroDns, b: RegistroDns) => a.tipo === b.tipo && a.nome === b.nome && normalizar(a.tipo, a.conteudo) === normalizar(b.tipo, b.conteudo) && (a.tipo !== "MX" || (a.prioridade ?? 0) === (b.prioridade ?? 0));

export async function aplicarRegistrosDns(p: { dominioId: number; porta?: PortaCloudflare; leitor?: LeitorPublico; regiao?: RegiaoZoho; espelhar?: boolean; substituir?: Array<"mx" | "spf">; extras?: RegistroDns[]; por?: number | null }):
  Promise<{ estado: "aguardando_credencial" | "aguardando_zona" | "concluido" | "erro" | "fora_do_escopo"; motivo?: string; resultados: ResultadoRegistro[] }> {
  await garantirDnsMigracao();
  const porta = p.porta ?? portaCloudflareReal; const leitor = p.leitor ?? leitorPublicoReal;
  const esc = await dominioEscopo(p.dominioId);
  if (!esc.ok) return { estado: "fora_do_escopo", motivo: esc.motivo, resultados: [] };
  const t = await porta.token();
  if (t !== "valido") { await aud(esc.id, "registros_aguardando_credencial", { token: t }, p.por ?? null); return { estado: "aguardando_credencial", motivo: `token_${t}`, resultados: [] }; }
  const z = await porta.buscarZona(esc.dominio);
  if (!z.ok) return { estado: z.tipo === "token" ? "aguardando_credencial" : "erro", motivo: z.detalhe, resultados: [] };
  if (!z.valor) return { estado: "aguardando_zona", motivo: "zona_nao_criada", resultados: [] };
  const lista = await porta.listarRegistros(z.valor.id);
  if (!lista.ok) return { estado: lista.tipo === "token" ? "aguardando_credencial" : "erro", motivo: lista.detalhe, resultados: [] };
  const existentes = [...lista.valor];
  const substituir = p.substituir ?? [];
  const regiao = p.regiao ?? await regiaoZohoEfetiva();
  const resultados: ResultadoRegistro[] = [];
  const desejados: RegistroDns[] = [];
  if (p.espelhar) desejados.push(...(await lerDnsAtual(esc.dominio, leitor)).registros.filter((r) => !(r.grupo && substituir.includes(r.grupo))));
  const zoho = planejarRegistrosZoho(esc.dominio, regiao);
  if (regiao.confirmada) desejados.push(...zoho); else for (const r of zoho) resultados.push({ chave: chaveDe(r), situacao: "regiao_zoho_nao_confirmada", detalhe: "MX e SPF do Zoho só são aplicados depois que a região da organização for confirmada pelo Zoho" });
  // Registros emitidos pelo Zoho (verificação do domínio, DKIM): só entram se o chamador os trouxe da organização correta.
  if (regiao.confirmada) desejados.push(...(p.extras ?? []).map((x) => ({ ...x, nome: x.nome.toLowerCase(), conteudo: normalizar(x.tipo, x.conteudo) })));
  const apagados = new Set<string>();
  for (const r of desejados) {
    const chave = chaveDe(r);
    if (existentes.some((e) => mesmo(e, r))) { resultados.push({ chave, situacao: "ja_existe" }); continue; }
    // Política DMARC já existente nunca é sobreposta nem duplicada (dois registros DMARC invalidam a política).
    if (r.tipo === "TXT" && r.nome.startsWith("_dmarc.") && /^v=DMARC1/i.test(r.conteudo)) {
      const dm = existentes.filter((e) => e.tipo === "TXT" && e.nome === r.nome && /^v=DMARC1/i.test(e.conteudo));
      if (dm.length) { resultados.push({ chave, situacao: "conflito_exige_autorizacao", detalhe: `existe ${dm.map((c) => c.conteudo).join(" | ")}; mantido` }); continue; }
    }
    let houveSubstituicao = false;
    if (r.grupo) {
      const aDesejar = zoho.filter((x) => x.grupo === r.grupo);
      const conflitantes = existentes.filter((e) => e.nome === esc.dominio && ((r.grupo === "mx" && e.tipo === "MX") || (r.grupo === "spf" && e.tipo === "TXT" && /^v=spf1\b/i.test(e.conteudo))) && !aDesejar.some((x) => mesmo(x, e)));
      if (conflitantes.length) {
        if (!substituir.includes(r.grupo)) { resultados.push({ chave, situacao: "conflito_exige_autorizacao", detalhe: `existe ${conflitantes.map((c) => `${c.tipo} ${c.conteudo}`).join(" | ")}` }); continue; }
        for (const c of conflitantes) {
          if (apagados.has(c.id)) continue;
          const ap = await porta.apagarRegistro(z.valor.id, c.id);
          if (!ap.ok) { resultados.push({ chave, situacao: "erro", detalhe: ap.detalhe }); if (ap.tipo === "token" || ap.tipo === "permissao" || ap.tipo === "limite") return { estado: "erro", motivo: ap.detalhe, resultados }; continue; }
          apagados.add(c.id); existentes.splice(existentes.indexOf(c), 1);
          await aud(esc.id, "registro_substituido_anterior", { anterior: { tipo: c.tipo, nome: c.nome, conteudo: c.conteudo, prioridade: c.prioridade ?? null }, grupo: r.grupo }, p.por ?? null);
        }
        houveSubstituicao = true;
      }
    }
    const cr = await porta.criarRegistro(z.valor.id, r);
    if (!cr.ok) { resultados.push({ chave, situacao: "erro", detalhe: cr.detalhe }); await aud(esc.id, `cloudflare_${cr.tipo}`, { detalhe: cr.detalhe }, p.por ?? null); if (cr.tipo === "token" || cr.tipo === "permissao" || cr.tipo === "limite") return { estado: "erro", motivo: cr.detalhe, resultados }; continue; }
    existentes.push({ ...r, id: cr.valor });
    resultados.push({ chave, situacao: houveSubstituicao ? "substituido" : "criado" });
    await aud(esc.id, "registro_criado", { tipo: r.tipo, nome: r.nome, conteudo: r.conteudo }, p.por ?? null);
  }
  return { estado: "concluido", resultados };
}

// ───────────── Painel de pré-migração ─────────────
const PAPEIS = [
  { sistema: "Registro.br", papel: "Titularidade do domínio (continua sendo o registro oficial)" },
  { sistema: "Cloudflare", papel: "Somente DNS: a lista de endereços do domínio. Não guarda caixas de e-mail." },
  { sistema: "Zoho Mail", papel: "As caixas de e-mail e aliases" },
  { sistema: "CAM (Central de Atendimento)", papel: "Atendimento: lê os e-mails recebidos, classifica por departamento e responde pela identidade do departamento" },
];
export async function painelPreMigracao(dominioId: number, deps: { porta?: PortaCloudflare; leitor?: LeitorPublico; regiao?: RegiaoZoho } = {}) {
  await garantirDnsMigracao();
  const porta = deps.porta ?? portaCloudflareReal; const leitor = deps.leitor ?? leitorPublicoReal;
  const esc = await dominioEscopo(dominioId);
  if (!esc.ok) return { ok: false as const, motivo: esc.motivo };
  const d = (await db.execute(sql`SELECT dominio,empresa_id,registrador,expira_em,zoho_verificado,dns_provider FROM dominios WHERE id=${dominioId}`)).rows[0] as { dominio: string; empresa_id: number; registrador: string | null; expira_em: string | null; zoho_verificado: boolean; dns_provider: string | null };
  const [atual, rdap, token, zonaDb] = await Promise.all([
    lerDnsAtual(esc.dominio, leitor), leitor.rdap(esc.dominio), porta.token(),
    db.execute(sql`SELECT zone_id,status,name_servers FROM dns_zonas WHERE dominio_id=${dominioId}`),
  ]);
  let zona: Zona | null = null; let registrosNaZona: RegistroRemoto[] | null = null; let erroZona: string | null = null;
  if (token === "valido") {
    const z = await porta.buscarZona(esc.dominio);
    if (z.ok) { zona = z.valor; if (zona) { const l = await porta.listarRegistros(zona.id); if (l.ok) registrosNaZona = l.valor; else erroZona = l.detalhe; } } else erroZona = z.detalhe;
  }
  const zdb = zonaDb.rows[0] as { zone_id: string; status: string; name_servers: string[] } | undefined;
  const diagZoho = deps.regiao ? null : await descobrirRegiaoZoho();
  const regiao: RegiaoZoho = deps.regiao ?? { codigo: diagZoho!.regiao ?? "com", confirmada: diagZoho!.regiao !== null };
  const credZoho = ((await db.execute(sql`SELECT (dados ? 'zoho_org_id') AND (dados ? 'zoho_admin_token') AS ok FROM registrador_credenciais WHERE registrador='zoho'`)).rows[0] as { ok?: boolean } | undefined)?.ok === true;
  const planejados = planejarRegistrosZoho(esc.dominio, regiao).map((r) => {
    const conflito = atual.registros.filter((a) => a.nome === r.nome && a.grupo === r.grupo && !mesmo(a, r));
    return { ...r, situacaoHoje: atual.registros.some((a) => mesmo(a, r)) ? "ja_existe" : conflito.length ? "conflito_exige_autorizacao" : "a_criar", conflitaCom: conflito.map((c) => `${c.tipo} ${c.conteudo}`), aplicavel: regiao.confirmada };
  });
  const deptos = (await db.execute(sql`SELECT departamento_codigo,endereco,estado FROM email_departamento_enderecos WHERE empresa_id=${esc.empresaId} ORDER BY id`).catch(() => ({ rows: [] }))).rows;
  const acoes: Array<{ quem: "titular" | "sistema"; acao: string }> = [];
  if (token !== "valido") acoes.push({ quem: "titular", acao: "Colar o token do Cloudflare no cofre: tela Domínios > Credenciais dos registradores > Cloudflare > campos api_token e account_id (permissões Zone:Edit e Zone:Read)" });
  if (!zona) acoes.push({ quem: "sistema", acao: "Criar a zona no Cloudflare (aguardando token válido)" });
  if (!credZoho || !regiao.confirmada) acoes.push({ quem: "titular", acao: "Renovar a credencial administrativa do Zoho no cofre (a atual não é aceita pelo Zoho)" });
  if (rdap?.dnssecAtivo) acoes.push({ quem: "titular", acao: "No Registro.br: remover o registro DS (DNSSEC) ANTES de trocar os servidores de nomes" });
  acoes.push({ quem: "titular", acao: "No Registro.br: trocar os servidores de nomes para os que o Cloudflare atribuir (o domínio continua registrado no Registro.br)" });
  acoes.push({ quem: "sistema", acao: "Auditar registros, aplicar MX/SPF do Zoho com autorização por grupo e adicionar o domínio no Zoho" });
  acoes.push({ quem: "titular", acao: "Opcional: ativar DNSSEC no Cloudflare e colocar o novo DS no Registro.br" });
  const zz = (await db.execute(sql`SELECT estado,codigo_verificacao IS NOT NULL AS tem_codigo,dkim_publica IS NOT NULL AS tem_dkim,mx_ok,spf_ok,dkim_ok FROM dns_zoho_dominio WHERE dominio_id=${dominioId}`)).rows[0] as { estado: string; tem_codigo: boolean; tem_dkim: boolean; mx_ok: boolean | null; spf_ok: boolean | null; dkim_ok: boolean | null } | undefined;
  const nsCf = zona?.nameServers ?? zdb?.name_servers ?? [];
  const nsAtuais = (rdap?.nameservers ?? []).map((n) => n.toLowerCase());
  const delegado = nsCf.length > 0 && nsCf.every((n) => nsAtuais.includes(n.toLowerCase()));
  const dsAtivo = rdap?.dnssecAtivo === true;
  const nCaixas = deptos.filter((x) => ["criado", "duplicado_existente"].includes(String((x as { estado: string }).estado))).length;
  type Et = { ordem: number; etapa: string; dono: "titular" | "sistema"; estado: "concluida" | "pendente" | "bloqueada"; bloqueadaPor?: string };
  const etapas: Et[] = [
    { ordem: 1, etapa: "Token válido do Cloudflare (somente DNS) no cofre", dono: "titular", estado: token === "valido" ? "concluida" : "pendente" },
    { ordem: 2, etapa: "Zona criada no Cloudflare", dono: "sistema", estado: zona || zdb ? "concluida" : token === "valido" ? "pendente" : "bloqueada", bloqueadaPor: token === "valido" ? undefined : "token_cloudflare" },
    { ordem: 3, etapa: "Registros atuais importados para a zona (MX, SPF, DMARC)", dono: "sistema", estado: (registrosNaZona?.length ?? 0) > 0 ? "concluida" : zona ? "pendente" : "bloqueada", bloqueadaPor: zona ? undefined : "zona" },
    { ordem: 4, etapa: "Remover o DS (DNSSEC) no Registro.br", dono: "titular", estado: delegado || !dsAtivo ? "concluida" : "pendente" },
    { ordem: 5, etapa: "Trocar os dois servidores de nomes no Registro.br", dono: "titular", estado: delegado ? "concluida" : !zona && !zdb ? "bloqueada" : dsAtivo ? "bloqueada" : "pendente",
      bloqueadaPor: delegado ? undefined : !zona && !zdb ? "servidores_de_nomes_do_cloudflare_ainda_nao_existem" : dsAtivo ? "ds_antigo_ainda_ativo" : undefined },
    { ordem: 6, etapa: "Credencial administrativa do Zoho aceita pelo Zoho", dono: "titular", estado: credZoho && regiao.confirmada ? "concluida" : "pendente" },
    { ordem: 7, etapa: "Domínio adicionado no Zoho e código de verificação emitido", dono: "sistema", estado: zz?.tem_codigo || d.zoho_verificado ? "concluida" : regiao.confirmada ? "pendente" : "bloqueada", bloqueadaPor: regiao.confirmada ? undefined : "credencial_zoho" },
    { ordem: 8, etapa: "Domínio verificado pelo Zoho", dono: "sistema", estado: d.zoho_verificado ? "concluida" : zz?.tem_codigo && delegado ? "pendente" : "bloqueada", bloqueadaPor: d.zoho_verificado ? undefined : !zz?.tem_codigo ? "codigo_de_verificacao" : "delegacao_para_o_cloudflare" },
    { ordem: 9, etapa: "MX, SPF e DKIM do Zoho aplicados e conferidos", dono: "sistema", estado: zz?.mx_ok && zz?.spf_ok && zz?.dkim_ok ? "concluida" : d.zoho_verificado ? "pendente" : "bloqueada", bloqueadaPor: d.zoho_verificado ? undefined : "dominio_nao_verificado_no_zoho" },
    { ordem: 10, etapa: "Caixas atendimento/financeiro/ouvidoria e aliases documentos/agendamento/administrativo criados", dono: "sistema", estado: nCaixas >= 6 ? "concluida" : d.zoho_verificado ? "pendente" : "bloqueada", bloqueadaPor: d.zoho_verificado ? undefined : "dominio_nao_verificado_no_zoho" },
    { ordem: 11, etapa: "Teste real de entrada e saída de e-mail", dono: "titular", estado: "pendente" },
  ];
  const evid: Record<number, string> = {
    1: `Estado do token no cofre: ${token}`, 2: zona || zdb ? `Zona ${(zona?.status ?? zdb?.status)}` : "Nenhuma zona criada", 3: `${registrosNaZona?.length ?? 0} registros na zona`,
    4: rdap ? `RDAP do Registro.br: DS ${dsAtivo ? "ATIVO" : "ausente"}` : "RDAP do Registro.br não consultado", 5: `Servidores no Registro.br: ${nsAtuais.join(", ") || "não consultado"}`,
    6: `Região Zoho ${regiao.confirmada ? regiao.codigo + " confirmada" : "não confirmada"}; credencial ${credZoho ? "presente" : "ausente"}`, 7: zz?.tem_codigo ? "Código emitido pelo Zoho" : "Zoho ainda não emitiu código",
    8: `dominios.zoho_verificado=${d.zoho_verificado}`, 9: `MX ${zz?.mx_ok ?? "?"} / SPF ${zz?.spf_ok ?? "?"} / DKIM ${zz?.dkim_ok ?? "?"} (respostas do Zoho)`,
    10: `${nCaixas} de 6 endereços criados (provado por resposta do Zoho)`, 11: "Nenhum teste real registrado",
  };
  const etapasComEvidencia = etapas.map((e) => ({ ...e, evidencia: evid[e.ordem] ?? "" }));
  const diagCf = deps.porta ? null : await diagnosticarTokenCloudflare(esc.dominio);
  const preparados = deptos.filter((x) => (x as { endereco: string | null }).endereco).length;
  return { ok: true as const, etapas: etapasComEvidencia, papeis: PAPEIS, diagnosticoCloudflare: diagCf, diagnosticoZoho: diagZoho,
    vinculo: { empresaId: esc.empresaId, dominioVinculadoAEmpresa: true, departamentosEsperados: 6, departamentosComEnderecoPreparado: preparados, departamentosCriadosNoZoho: nCaixas },
    servidoresDeNomesDoCloudflare: nsCf, trocaDeServidoresLiberada: !dsAtivo && nsCf.length > 0 && !delegado, dominio: esc.dominio, dominioId, empresaId: esc.empresaId,
    registro: { registrador: d.registrador, expiraEm: rdap?.expiracao ?? d.expira_em, status: rdap?.status ?? null, permanece: "O domínio continua registrado no Registro.br; só o provedor de DNS muda" },
    dnsAtual: { registros: atual.registros, falhasDeConsulta: atual.falhas, nameserversNoRegistro: rdap?.nameservers ?? null, provedorAtual: d.dns_provider },
    dnssec: { ativo: rdap?.dnssecAtivo ?? null, ds: rdap?.ds ?? [], aviso: rdap?.dnssecAtivo ? "DS ativo: remover no Registro.br antes de trocar os servidores de nomes, senão o domínio falha na validação" : null },
    cloudflare: { token, zona: zona ? { id: `${zona.id.slice(0, 4)}***`, status: zona.status, nameserversAtribuidos: zona.nameServers } : zdb ? { id: `${zdb.zone_id.slice(0, 4)}***`, status: zdb.status, nameserversAtribuidos: zdb.name_servers, origem: "ultimo_registro_local" } : null, registrosNaZona: registrosNaZona?.length ?? null, erro: erroZona },
    zoho: { credenciais: credZoho, regiao, dominioVerificado: d.zoho_verificado, dkim: "pendente: o Zoho só emite a chave depois que o domínio é adicionado; não é inventada", verificacaoDoDominio: "pendente: valor emitido pelo Zoho" },
    registrosPlanejados: planejados,
    departamentos: deptos, acoesPendentes: acoes };
}
