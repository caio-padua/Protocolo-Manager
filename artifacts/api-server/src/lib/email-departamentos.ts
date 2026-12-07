/**
 * E-mails departamentais por clínica (ex.: ouvidoria@<domínio da clínica>), reaproveitando a API Zoho Admin já usada em
 * routes/dominios.ts (credenciais em registrador_credenciais.zoho). Regras:
 *  - o domínio só vale se estiver VINCULADO À EMPRESA no cadastro (dominios.empresa_id), com verificação Zoho marcada;
 *    nenhum domínio é deduzido; domínios de tecnologia (paxmed, paxcare, pawards, parxis, padaxor) nunca são domínio clínico;
 *  - idempotente: reexecutar nunca duplica nem apaga; estado por endereço; nada é "criado" sem resposta afirmativa do Zoho;
 *  - a senha de caixa individual nasce aleatória no servidor, vai só ao Zoho e NÃO é guardada nem registrada em log
 *    (o acesso humano é definido por redefinição de senha no próprio Zoho).
 */
import { randomBytes, randomInt } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";

import { hostMailZoho } from "./zoho-regiao";
export type ModoEndereco = "caixa" | "alias";
export type EstadoEndereco = "pendente_dominio" | "pendente_provisionamento" | "criado" | "duplicado_existente" | "erro" | "recusado";
export interface DepartamentoPadrao { codigo: string; rotulo: string; modo: ModoEndereco; categoria: string; prioridadeHumana: boolean; slaHoras: number; permiteDocumentos: string[] }

export const DOMINIOS_TECNOLOGICOS = ["paxmed.com.br", "paxcare.com.br", "pawards.com.br", "parxis.com.br", "padaxor.com.br", "paxter.com.br"];

/** Aliases compartilhados apontam para a caixa ATENDIMENTO; ouvidoria e financeiro têm caixa própria (responsabilidade separada). */
export const DEPARTAMENTOS_PADRAO: DepartamentoPadrao[] = [
  { codigo: "atendimento", rotulo: "Atendimento", modo: "caixa", categoria: "informacoes", prioridadeHumana: false, slaHoras: 24, permiteDocumentos: [] },
  { codigo: "financeiro", rotulo: "Financeiro", modo: "caixa", categoria: "financeiro", prioridadeHumana: false, slaHoras: 24, permiteDocumentos: ["nota_fiscal"] },
  { codigo: "ouvidoria", rotulo: "Ouvidoria", modo: "caixa", categoria: "ouvidoria", prioridadeHumana: true, slaHoras: 4, permiteDocumentos: [] },
  { codigo: "documentos", rotulo: "Documentos", modo: "alias", categoria: "documentos", prioridadeHumana: false, slaHoras: 24, permiteDocumentos: ["protocolo", "receita", "exame", "atestado", "encaminhamento", "carta_tratamento", "plano"] },
  { codigo: "agendamento", rotulo: "Agendamento", modo: "alias", categoria: "agenda", prioridadeHumana: false, slaHoras: 8, permiteDocumentos: [] },
  { codigo: "administrativo", rotulo: "Administrativo", modo: "alias", categoria: "administrativo", prioridadeHumana: false, slaHoras: 48, permiteDocumentos: [] },
];

let pronto: Promise<void> | null = null;
export function garantirEmailDepartamentos(): Promise<void> {
  pronto ??= (async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(19872032)");
      await c.query(`CREATE TABLE IF NOT EXISTS email_departamentos (
        id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, codigo TEXT NOT NULL, rotulo TEXT NOT NULL, modo TEXT NOT NULL CHECK (modo IN ('caixa','alias')),
        categoria TEXT NOT NULL, prioridade_humana BOOLEAN NOT NULL DEFAULT FALSE, sla_horas INTEGER NOT NULL DEFAULT 24, permite_documentos TEXT[] NOT NULL DEFAULT '{}',
        ativo BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (empresa_id, codigo))`);
      await c.query(`CREATE TABLE IF NOT EXISTS email_departamento_enderecos (
        id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, departamento_codigo TEXT NOT NULL, dominio_id INTEGER, endereco TEXT, modo TEXT NOT NULL,
        estado TEXT NOT NULL DEFAULT 'pendente_dominio', zoho_ref TEXT, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (empresa_id, departamento_codigo))`);
      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS email_departamento_endereco_unico ON email_departamento_enderecos (lower(endereco)) WHERE endereco IS NOT NULL`);
      await c.query(`CREATE TABLE IF NOT EXISTS email_departamento_auditoria (
        id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, departamento_codigo TEXT, evento TEXT NOT NULL, detalhe JSONB NOT NULL DEFAULT '{}'::jsonb,
        por INTEGER, em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`CREATE TABLE IF NOT EXISTS email_departamento_solicitacoes (
        id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, departamento_codigo TEXT, pedido TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'aberta',
        solicitante INTEGER, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK").catch(() => undefined); pronto = null; throw e; } finally { c.release(); }
  })();
  return pronto;
}

const aud = (empresaId: number, depto: string | null, evento: string, detalhe: Record<string, unknown> = {}, por: number | null = null) =>
  db.execute(sql`INSERT INTO email_departamento_auditoria (empresa_id,departamento_codigo,evento,detalhe,por) VALUES (${empresaId},${depto},${evento},${JSON.stringify(detalhe)}::jsonb,${por})`);

export const mascarar = (v: string | null | undefined): string | null => (v ? `${v.slice(0, 2)}***${v.slice(-3)}` : null);

// ───────────── Porta Zoho ─────────────
export type ResultadoZoho = { ok: true; ref: string | null } | { ok: false; tipo: "token" | "permissao" | "duplicado" | "limite" | "recusado" | "indisponivel"; detalhe: string };
export interface PortaZoho {
  credenciais(): Promise<boolean>;
  criarCaixa(p: { endereco: string; nomeExibicao: string; senha: string }): Promise<ResultadoZoho>;
  criarAlias(p: { endereco: string; contaBase: string }): Promise<ResultadoZoho>;
  /** Somente leitura: identificador da caixa existente (para alias e para reconhecer duplicado). */
  buscarConta(endereco: string): Promise<{ id: string } | null | "indisponivel">;
}

function classificar(status: number, corpo: unknown): ResultadoZoho {
  const detalhe = JSON.stringify(corpo ?? {}).slice(0, 200);
  if (status === 401) return { ok: false, tipo: "token", detalhe: "token_expirado_ou_invalido" };
  if (status === 403) return { ok: false, tipo: "permissao", detalhe: "sem_permissao_administrativa" };
  if (status === 409) return { ok: false, tipo: "duplicado", detalhe: "endereco_ja_existe" };
  if (status === 429) return { ok: false, tipo: "limite", detalhe: "limite_de_requisicoes_ou_licencas" };
  return { ok: false, tipo: "recusado", detalhe: `zoho_${status}:${detalhe.replace(/[A-Za-z0-9+/=_-]{24,}/g, "***")}` };
}

export const portaZohoReal: PortaZoho = {
  async credenciais() { return (await credZoho()) !== null; },
  async criarCaixa(p) {
    const c = await credZoho(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    try {
      const r = await fetch(`https://${await hostMailZoho()}/api/organization/${c.orgId}/accounts`, { method: "POST", headers: { Authorization: `Zoho-oauthtoken ${c.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ primaryEmailAddress: p.endereco, displayName: p.nomeExibicao, password: p.senha, accountName: p.endereco }), signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({})) as { data?: { accountId?: string; zuid?: string } };
      return r.ok ? { ok: true, ref: String(j.data?.accountId ?? j.data?.zuid ?? "") || null } : classificar(r.status, j);
    } catch { return { ok: false, tipo: "indisponivel", detalhe: "zoho_sem_resposta" }; }
  },
  async criarAlias(p) {
    const c = await credZoho(); if (!c) return { ok: false, tipo: "token", detalhe: "sem_credenciais" };
    try {
      const r = await fetch(`https://${await hostMailZoho()}/api/organization/${c.orgId}/accounts/${encodeURIComponent(p.contaBase)}`, { method: "PUT", headers: { Authorization: `Zoho-oauthtoken ${c.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "addEmailAlias", emailAlias: [p.endereco] }), signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      return r.ok ? { ok: true, ref: p.contaBase } : classificar(r.status, j);
    } catch { return { ok: false, tipo: "indisponivel", detalhe: "zoho_sem_resposta" }; }
  },
  async buscarConta(endereco) {
    const c = await credZoho(); if (!c) return "indisponivel";
    try {
      const r = await fetch(`https://${await hostMailZoho()}/api/organization/${c.orgId}/accounts?limit=200`, { headers: { Authorization: `Zoho-oauthtoken ${c.token}` }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return "indisponivel";
      const j = await r.json() as { data?: Array<{ accountId?: string; primaryEmailAddress?: string; emailAddress?: Array<{ mailId?: string }> }> };
      const a = (j.data ?? []).find((x) => x.primaryEmailAddress?.toLowerCase() === endereco.toLowerCase() || x.emailAddress?.some((m) => m.mailId?.toLowerCase() === endereco.toLowerCase()));
      return a?.accountId ? { id: String(a.accountId) } : null;
    } catch { return "indisponivel"; }
  },
};

/** Transporte interno do adaptador CAM: nunca devolve credenciais nem segue um endereço externo recebido do cliente. */
export async function requisitarZohoCam(caminho: string, init?: { method?: "GET" | "POST"; body?: string | Uint8Array; contentType?: string }): Promise<unknown> {
  if (caminho !== "/organizacao" && !/^\/api\/accounts(?:\/|\?|$)/.test(caminho)) throw new Error("zoho_caminho_nao_permitido");
  const c = await credZoho();
  if (!c) throw new Error("zoho_credenciais_ausentes");
  const { descobrirRegiaoZoho } = await import("./zoho-regiao");
  const regiao = await descobrirRegiaoZoho();
  if (!regiao.regiao || !regiao.hostMail) throw new Error("zoho_organizacao_ou_regiao_nao_validada");
  const url = new URL(caminho === "/organizacao" ? `/api/organization/${encodeURIComponent(c.orgId)}` : caminho, `https://${regiao.hostMail}`);
  if (url.hostname !== regiao.hostMail || !url.pathname.startsWith("/api/")) throw new Error("zoho_caminho_nao_permitido");
  const r = await fetch(url, { method: init?.method ?? "GET", redirect: "error",
    headers: { Authorization: `Zoho-oauthtoken ${c.token}`, Accept: "application/json", ...(init?.contentType ? { "Content-Type": init.contentType } : {}) },
    body: init?.body, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`zoho_http_${r.status}`);
  const j = await r.json() as { status?: { code?: number }; data?: unknown };
  if (j.status?.code !== 200 || j.data == null) throw new Error("zoho_resposta_nao_confirmada");
  return j.data;
}

async function credZoho(): Promise<{ orgId: string; token: string } | null> {
  try {
    const r = (await db.execute(sql`SELECT dados->>'zoho_org_id' AS org_id, dados->>'zoho_admin_token' AS token FROM registrador_credenciais WHERE registrador='zoho'`)).rows[0] as { org_id?: string; token?: string } | undefined;
    return r?.org_id && r?.token ? { orgId: r.org_id, token: r.token } : null;
  } catch { return null; }
}

// ───────────── Preparação (configuração pronta; nunca finge criação) ─────────────
export async function prepararDepartamentos(empresaId: number, por: number | null, padrao: DepartamentoPadrao[] = DEPARTAMENTOS_PADRAO): Promise<number> {
  await garantirEmailDepartamentos();
  let novos = 0;
  for (const d of padrao) {
    const r = await db.execute(sql`INSERT INTO email_departamentos (empresa_id,codigo,rotulo,modo,categoria,prioridade_humana,sla_horas,permite_documentos)
      VALUES (${empresaId},${d.codigo},${d.rotulo},${d.modo},${d.categoria},${d.prioridadeHumana},${d.slaHoras},${`{${d.permiteDocumentos.join(",")}}`}::text[]) ON CONFLICT (empresa_id,codigo) DO NOTHING RETURNING id`);
    if (r.rows.length) novos++;
    await db.execute(sql`INSERT INTO email_departamento_enderecos (empresa_id,departamento_codigo,modo) VALUES (${empresaId},${d.codigo},${d.modo}) ON CONFLICT (empresa_id,departamento_codigo) DO NOTHING`);
  }
  if (novos) await aud(empresaId, null, "departamentos_preparados", { novos }, por);
  return novos;
}

/** Define os endereços de cada departamento como PENDENTE DE PROVISIONAMENTO (nenhuma chamada ao Zoho; não exige verificação). */
export async function atribuirEnderecosPendentes(empresaId: number, dominioId: number, por: number | null): Promise<{ ok: true; dominio: string } | { ok: false; motivo: string }> {
  await garantirEmailDepartamentos();
  const d = (await db.execute(sql`SELECT dominio,empresa_id,status FROM dominios WHERE id=${dominioId}`)).rows[0] as { dominio: string; empresa_id: number | null; status: string } | undefined;
  if (!d) return { ok: false, motivo: "dominio_inexistente" };
  const dom = d.dominio.toLowerCase();
  if (DOMINIOS_TECNOLOGICOS.includes(dom)) return { ok: false, motivo: "dominio_tecnologico_nao_e_dominio_clinico" };
  if (d.empresa_id !== empresaId) return { ok: false, motivo: "dominio_nao_vinculado_a_esta_empresa" };
  await prepararDepartamentos(empresaId, por);
  for (const x of (await db.execute(sql`SELECT codigo FROM email_departamentos WHERE empresa_id=${empresaId} AND ativo`)).rows as Array<{ codigo: string }>) {
    const end = `${x.codigo}@${dom}`;
    await db.execute(sql`UPDATE email_departamento_enderecos SET dominio_id=${dominioId},endereco=${end},estado='pendente_provisionamento',erro='aguardando_zoho_e_dns'
      WHERE empresa_id=${empresaId} AND departamento_codigo=${x.codigo} AND estado='pendente_dominio'`);
  }
  await aud(empresaId, null, "enderecos_pendentes_atribuidos", { dominio: dom }, por);
  return { ok: true, dominio: dom };
}

export async function validarDominioDaEmpresa(empresaId: number, dominioId: number): Promise<{ ok: true; dominio: string } | { ok: false; motivo: string }> {
  const d = (await db.execute(sql`SELECT dominio,empresa_id,zoho_verificado,status FROM dominios WHERE id=${dominioId}`)).rows[0] as { dominio: string; empresa_id: number | null; zoho_verificado: boolean; status: string } | undefined;
  if (!d) return { ok: false, motivo: "dominio_inexistente" };
  const dom = d.dominio.toLowerCase();
  if (DOMINIOS_TECNOLOGICOS.includes(dom)) return { ok: false, motivo: "dominio_tecnologico_nao_e_dominio_clinico" };
  if (d.empresa_id !== empresaId) return { ok: false, motivo: "dominio_nao_vinculado_a_esta_empresa" };
  if (d.status !== "ativo") return { ok: false, motivo: "dominio_inativo" };
  if (!d.zoho_verificado) return { ok: false, motivo: "dominio_nao_verificado_no_zoho" };
  return { ok: true, dominio: dom };
}

const senhaForte = (): string => {
  const g = (s: string) => s[randomInt(s.length)];
  const base = [g("ABCDEFGHJKLMNPQRSTUVWXYZ"), g("abcdefghijkmnpqrstuvwxyz"), g("23456789"), g("!#$%*?")].join("") + randomBytes(12).toString("base64url");
  return base.split("").sort(() => randomInt(3) - 1).join("");
};

export interface ResultadoProvisionamento { dominio: string | null; motivoBloqueio: string | null; enderecos: Array<{ departamento: string; endereco: string | null; estado: EstadoEndereco; erro?: string | null }> }

export async function provisionarDepartamentos(p: { empresaId: number; dominioId: number | null; por: number | null; porta?: PortaZoho; prefixos?: Record<string, string> }): Promise<ResultadoProvisionamento> {
  await garantirEmailDepartamentos();
  const porta = p.porta ?? portaZohoReal;
  await prepararDepartamentos(p.empresaId, p.por);
  const listar = async () => (await db.execute(sql`SELECT e.departamento_codigo AS departamento,e.endereco,e.estado,e.erro,e.modo FROM email_departamento_enderecos e WHERE e.empresa_id=${p.empresaId} ORDER BY e.id`)).rows as ResultadoProvisionamento["enderecos"] & Array<{ modo: ModoEndereco }>;
  const bloquear = async (motivo: string, dominio: string | null) => {
    await db.execute(sql`UPDATE email_departamento_enderecos SET estado='pendente_dominio',erro=${motivo},atualizado_em=NOW() WHERE empresa_id=${p.empresaId} AND estado IN ('pendente_dominio','pendente_provisionamento')`);
    await aud(p.empresaId, null, "provisionamento_bloqueado", { motivo }, p.por);
    return { dominio, motivoBloqueio: motivo, enderecos: await listar() } as ResultadoProvisionamento;
  };
  if (p.dominioId === null) return bloquear("nenhum_dominio_clinico_vinculado", null);
  const v = await validarDominioDaEmpresa(p.empresaId, p.dominioId);
  if (!v.ok) return bloquear(v.motivo, null);
  // Endereços do departamento com o domínio validado: ainda NÃO criados.
  for (const d of (await db.execute(sql`SELECT codigo FROM email_departamentos WHERE empresa_id=${p.empresaId} AND ativo`)).rows as Array<{ codigo: string }>) {
    const end = `${p.prefixos?.[d.codigo] ?? d.codigo}@${v.dominio}`;
    await db.execute(sql`UPDATE email_departamento_enderecos SET dominio_id=${p.dominioId},endereco=${end},estado=CASE WHEN estado='pendente_dominio' THEN 'pendente_provisionamento' ELSE estado END,erro=CASE WHEN estado='pendente_dominio' THEN NULL ELSE erro END
      WHERE empresa_id=${p.empresaId} AND departamento_codigo=${d.codigo} AND (endereco IS NULL OR lower(endereco)=lower(${end}))`);
  }
  if (!(await porta.credenciais())) { await aud(p.empresaId, null, "provisionamento_sem_credenciais", {}, p.por); return { dominio: v.dominio, motivoBloqueio: "credenciais_zoho_ausentes", enderecos: await listar() }; }
  // Caixas primeiro (aliases dependem de uma caixa-base: ATENDIMENTO).
  const linhas = ((await listar()) as unknown as Array<ResultadoProvisionamento["enderecos"][number] & { modo: ModoEndereco }>).sort((a, b) => Number(a.modo === "alias") - Number(b.modo === "alias"));
  let base: string | null = null;
  const marcar = (dep: string, estado: EstadoEndereco, erro: string | null, ref?: string | null) =>
    db.execute(sql`UPDATE email_departamento_enderecos SET estado=${estado},erro=${erro},zoho_ref=COALESCE(${ref ?? null},zoho_ref),tentativas=tentativas+1,atualizado_em=NOW() WHERE empresa_id=${p.empresaId} AND departamento_codigo=${dep}`);
  for (const l of linhas) {
    if (!l.endereco || l.estado === "criado" || l.estado === "duplicado_existente") { if (l.departamento === "atendimento" && l.estado !== "pendente_provisionamento") base = base ?? await refBase(p.empresaId); continue; }
    if (l.estado !== "pendente_provisionamento" && l.estado !== "erro" && l.estado !== "recusado") continue;
    // Reconhece o que já existe no Zoho antes de criar (idempotência entre execuções e entre processos).
    const ja = await porta.buscarConta(l.endereco);
    if (ja && ja !== "indisponivel") { await marcar(l.departamento, "duplicado_existente", null, ja.id); await aud(p.empresaId, l.departamento, "ja_existia_no_zoho", { ref: mascarar(ja.id) }, p.por); if (l.departamento === "atendimento") base = ja.id; continue; }
    let r: ResultadoZoho;
    if (l.modo === "caixa") r = await porta.criarCaixa({ endereco: l.endereco, nomeExibicao: `${(await nomeEmpresa(p.empresaId))} - ${l.departamento.toUpperCase()}`, senha: senhaForte() });
    else { base ??= await refBase(p.empresaId); r = base ? await porta.criarAlias({ endereco: l.endereco, contaBase: base }) : { ok: false, tipo: "recusado", detalhe: "caixa_base_atendimento_inexistente" }; }
    if (r.ok) { await marcar(l.departamento, "criado", null, r.ref); if (l.departamento === "atendimento") base = r.ref; await aud(p.empresaId, l.departamento, "criado_no_zoho", { ref: mascarar(r.ref) }, p.por); continue; }
    await marcar(l.departamento, r.tipo === "duplicado" ? "duplicado_existente" : r.tipo === "recusado" ? "recusado" : "erro", r.detalhe);
    await aud(p.empresaId, l.departamento, `zoho_${r.tipo}`, { detalhe: r.detalhe }, p.por);
    if (r.tipo === "token" || r.tipo === "permissao" || r.tipo === "limite") break; // não insistir: o erro vale para todos
  }
  return { dominio: v.dominio, motivoBloqueio: null, enderecos: await listar() };
}
const refBase = async (e: number): Promise<string | null> => ((await db.execute(sql`SELECT zoho_ref FROM email_departamento_enderecos WHERE empresa_id=${e} AND departamento_codigo='atendimento' AND estado IN ('criado','duplicado_existente')`)).rows[0] as { zoho_ref?: string } | undefined)?.zoho_ref ?? null;
const nomeEmpresa = async (e: number): Promise<string> => ((await db.execute(sql`SELECT nome FROM empresas WHERE id=${e}`)).rows[0] as { nome?: string } | undefined)?.nome ?? `Clinica ${e}`;

// ───────────── Roteamento de recebidos ─────────────
export interface RotaDepartamento { departamento: string | null; empresaId: number; prioridadeHumana: boolean; slaHoras: number | null; permiteDocumentos: string[]; categoria: string | null; endereco: string | null }

/** Endereço de destino → departamento DA EMPRESA da conta Gmail. Só endereços criados/reconhecidos contam; outro tenant nunca casa. */
export async function rotearPorDestinatarios(empresaId: number, destinatarios: string[]): Promise<RotaDepartamento> {
  await garantirEmailDepartamentos();
  const lista = [...new Set(destinatarios.map((x) => x.toLowerCase()))];
  const triagem: RotaDepartamento = { departamento: null, empresaId, prioridadeHumana: true, slaHoras: 24, permiteDocumentos: [], categoria: "triagem", endereco: null };
  if (!lista.length) return triagem;
  const r = (await db.execute(sql`SELECT e.departamento_codigo,e.endereco,d.prioridade_humana,d.sla_horas,d.permite_documentos,d.categoria FROM email_departamento_enderecos e
    JOIN email_departamentos d ON d.empresa_id=e.empresa_id AND d.codigo=e.departamento_codigo AND d.ativo
    WHERE e.empresa_id=${empresaId} AND e.estado IN ('criado','duplicado_existente') AND lower(e.endereco)=ANY(${`{${lista.map((x) => `"${x.replace(/["\\]/g, "")}"`).join(",")}}`}::text[])`)).rows as Array<{ departamento_codigo: string; endereco: string; prioridade_humana: boolean; sla_horas: number; permite_documentos: string[]; categoria: string }>;
  if (!r.length) return triagem;
  // Vários departamentos no mesmo e-mail: o mais restritivo (prioridade humana) prevalece.
  const x = r.find((q) => q.prioridade_humana) ?? r[0];
  return { departamento: x.departamento_codigo, empresaId, prioridadeHumana: x.prioridade_humana, slaHoras: x.sla_horas, permiteDocumentos: x.permite_documentos, categoria: x.categoria, endereco: x.endereco };
}

export async function painelEmailDepartamentos(empresaId: number) {
  await garantirEmailDepartamentos();
  const [deps, ends, aud_, solic] = await Promise.all([
    db.execute(sql`SELECT codigo,rotulo,modo,categoria,prioridade_humana,sla_horas,ativo FROM email_departamentos WHERE empresa_id=${empresaId} ORDER BY id`),
    db.execute(sql`SELECT departamento_codigo,endereco,modo,estado,erro,dominio_id,zoho_ref IS NOT NULL AS tem_ref FROM email_departamento_enderecos WHERE empresa_id=${empresaId} ORDER BY id`),
    db.execute(sql`SELECT departamento_codigo,evento,em FROM email_departamento_auditoria WHERE empresa_id=${empresaId} ORDER BY id DESC LIMIT 30`),
    db.execute(sql`SELECT id,departamento_codigo,pedido,status,criado_em FROM email_departamento_solicitacoes WHERE empresa_id=${empresaId} ORDER BY id DESC LIMIT 20`),
  ]);
  const metricas = await db.execute(sql`SELECT departamento,count(*)::int AS total FROM gmail_mensagens WHERE empresa_id=${empresaId} GROUP BY departamento`).catch(() => ({ rows: [] }));
  const dominios = (await db.execute(sql`SELECT id,dominio,zoho_verificado FROM dominios WHERE empresa_id=${empresaId} ORDER BY id`)).rows;
  return { departamentos: deps.rows, enderecos: ends.rows, auditoria: aud_.rows, solicitacoes: solic.rows, metricas: metricas.rows, dominiosDaEmpresa: dominios };
}

export async function solicitarAlteracao(empresaId: number, departamento: string | null, pedido: string, por: number | null): Promise<number> {
  await garantirEmailDepartamentos();
  const t = pedido.trim();
  if (t.length < 5 || t.length > 500) throw new Error("pedido_invalido");
  const r = (await db.execute(sql`INSERT INTO email_departamento_solicitacoes (empresa_id,departamento_codigo,pedido,solicitante) VALUES (${empresaId},${departamento},${t},${por}) RETURNING id`)).rows[0] as { id: number };
  await aud(empresaId, departamento, "alteracao_solicitada", { solicitacao: r.id }, por);
  return r.id;
}
