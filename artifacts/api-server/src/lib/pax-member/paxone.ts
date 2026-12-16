/**
 * PAXONE — círculo exclusivo dentro do PAX MEMBER. Regras:
 *  - ser PAX Member NÃO dá acesso ao PAXONE;
 *  - entra só quem (1) é membro ativo, (2) tem a ZapSign ASSINADA, (3) foi convidado pelo PAXCARE e (4) aceitou o convite;
 *  - o convite é feito pelo titular da plataforma (rota protegida); abrir a mensagem não é aceite; convite expira;
 *  - revogar a adesão ao PAX MEMBER encerra o PAXONE junto; o membro pode sair do PAXONE sem sair do PAX MEMBER.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./schema";
import { ErroMember, cpfValido, evento, hashCpf, soDigitos } from "./servico";

type Linhas<T> = { rows: T[] };
const todas = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;
const um = async <T>(q: ReturnType<typeof sql>): Promise<T | undefined> => (await todas<T>(q))[0];

let pronto: Promise<void> | null = null;
export function garantirPaxOne(): Promise<void> {
  pronto ??= (async () => {
    await garantirPaxMember();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_one_convites (
      id SERIAL PRIMARY KEY, identidade_id INTEGER NOT NULL REFERENCES pax_member_identidades(id), estado TEXT NOT NULL DEFAULT 'pendente',
      convidado_por TEXT NOT NULL, expira_em TIMESTAMPTZ NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      decidido_em TIMESTAMPTZ, encerrado_em TIMESTAMPTZ, sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      CONSTRAINT poc_estado_ck CHECK (estado IN ('pendente','aceito','recusado','saiu','encerrado','cancelado')))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS poc_aberto_unico ON pax_one_convites (identidade_id) WHERE estado IN ('pendente','aceito')`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

type Idt = { id: number; pax_id: string; estado: string; sintetico: boolean };
async function identidadePorCpf(cpf: string): Promise<Idt | undefined> {
  const d = soDigitos(cpf);
  return cpfValido(d) ? um<Idt>(sql`SELECT id, pax_id, estado, sintetico FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)}`) : undefined;
}
async function identidadeDoCliente(clientId: number): Promise<Idt | undefined> {
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${clientId}`);
  return identidadePorCpf(c?.cpf ?? "");
}
async function zapsignAssinada(identidadeId: number): Promise<boolean> {
  return !!(await um(sql`SELECT 1 FROM pax_member_formalizacoes WHERE identidade_id=${identidadeId} AND status='ASSINADO' LIMIT 1`));
}
const MSG_NAO = "Não foi possível convidar esta pessoa para o PAXONE.";

/** Convite do PAXCARE (titular da plataforma já validado pela rota). Exige membro ativo + ZapSign assinada. */
export async function convidar(p: { cpf: string; por: string }) {
  await garantirPaxOne();
  const idt = await identidadePorCpf(p.cpf);
  if (!idt || idt.estado !== "ativa") throw new ErroMember(422, "nao_membro", "Esta pessoa não é PAX Member ativa.");
  if (!(await zapsignAssinada(idt.id))) throw new ErroMember(422, "zapsign", "A ZapSign do PAX Member ainda não foi assinada. Sem ela não há convite para o PAXONE.");
  const ins = await todas<{ id: number }>(sql`INSERT INTO pax_one_convites (identidade_id, convidado_por, expira_em, sintetico) VALUES (${idt.id}, ${p.por}, NOW() + interval '7 days', ${idt.sintetico})
    ON CONFLICT (identidade_id) WHERE estado IN ('pendente','aceito') DO NOTHING RETURNING id`);
  if (!ins[0]) throw new ErroMember(409, "ja_convidado", "Esta pessoa já tem convite pendente ou já está no PAXONE.");
  await db.execute(sql`INSERT INTO pax_member_outbox (tipo, canal, texto) VALUES ('convite_paxone', 'paxcare', 'Você foi convidado(a) para o PAXONE, o círculo exclusivo do PAX Member. Abra o PAXCARE para aceitar ou recusar. A escolha é sua.')`);
  await evento("paxone_convite", p.por, { identidadeId: idt.id, detalhe: {} });
  return { conviteId: ins[0].id, paxId: idt.pax_id, estado: "pendente" };
}

export async function listarConvites() {
  await garantirPaxOne();
  const r = await todas<{ id: number; pax_id: string; cpf_mascarado: string; estado: string; expira_em: string; vencido: boolean; criado_em: string; sintetico: boolean }>(sql`
    SELECT c.id, i.pax_id, i.cpf_mascarado, c.estado, c.expira_em, (c.expira_em < NOW()) AS vencido, c.criado_em, c.sintetico
    FROM pax_one_convites c JOIN pax_member_identidades i ON i.id=c.identidade_id ORDER BY c.id DESC LIMIT 100`);
  return r.map((x) => ({ id: x.id, paxId: x.pax_id, cpfMascarado: x.cpf_mascarado, estado: x.estado === "pendente" && x.vencido ? "expirado" : x.estado, expiraEm: x.expira_em, criadoEm: x.criado_em, sintetico: x.sintetico }));
}

export async function cancelarConvite(id: number, por: string) {
  await garantirPaxOne();
  const r = await todas<{ identidade_id: number }>(sql`UPDATE pax_one_convites SET estado='cancelado', encerrado_em=NOW() WHERE id=${id} AND estado='pendente' RETURNING identidade_id`);
  if (!r[0]) throw new ErroMember(404, "convite", "Convite pendente não encontrado.");
  await evento("paxone_convite_cancelado", por, { identidadeId: r[0].identidade_id });
  return { ok: true };
}

/** Visão do titular autenticado. Quem não foi convidado só vê que o círculo existe por convite. */
export async function estadoDoTitular(clientId: number) {
  await garantirPaxOne();
  const base = { descricao: "PAXONE é o círculo exclusivo do PAX Member, por convite do PAXCARE. Ser PAX Member não dá acesso automático." };
  const idt = await identidadeDoCliente(clientId);
  if (!idt || idt.estado !== "ativa") return { ...base, situacao: "NAO_MEMBRO" as const, convite: null };
  const c = await um<{ id: number; estado: string; expira_em: string; vencido: boolean; decidido_em: string | null }>(sql`
    SELECT id, estado, expira_em, (expira_em < NOW()) AS vencido, decidido_em FROM pax_one_convites WHERE identidade_id=${idt.id} ORDER BY id DESC LIMIT 1`);
  const assinada = await zapsignAssinada(idt.id);
  if (!c) return { ...base, situacao: "SEM_CONVITE" as const, convite: null, zapsignAssinada: assinada };
  if (c.estado === "pendente" && !c.vencido) return { ...base, situacao: "CONVITE_PENDENTE" as const, convite: { id: c.id, expiraEm: c.expira_em }, zapsignAssinada: assinada };
  if (c.estado === "aceito") return { ...base, situacao: "NO_PAXONE" as const, convite: { id: c.id, desde: c.decidido_em }, zapsignAssinada: assinada };
  return { ...base, situacao: "SEM_CONVITE" as const, convite: null, zapsignAssinada: assinada };
}

export async function decidirConvite(p: { clientId: number; conviteId: number; decisao: "SIM" | "NAO" }) {
  await garantirPaxOne();
  const idt = await identidadeDoCliente(p.clientId);
  if (!idt || idt.estado !== "ativa") throw new ErroMember(404, "identidade", "Adesão ativa não encontrada.");
  if (p.decisao === "SIM" && !(await zapsignAssinada(idt.id))) throw new ErroMember(422, "zapsign", "Para entrar no PAXONE a ZapSign do PAX Member precisa estar assinada.");
  const novo = p.decisao === "SIM" ? "aceito" : "recusado";
  const r = await todas<{ id: number }>(sql`UPDATE pax_one_convites SET estado=${novo}, decidido_em=NOW() WHERE id=${p.conviteId} AND identidade_id=${idt.id} AND estado='pendente' AND expira_em > NOW() RETURNING id`);
  if (!r[0]) throw new ErroMember(409, "ja_decidido", "Convite inexistente, expirado ou já respondido.");
  await evento(p.decisao === "SIM" ? "paxone_aceito" : "paxone_recusado", "titular_paxcare", { identidadeId: idt.id, clientId: p.clientId });
  return { estado: novo };
}

export async function sairDoPaxOne(clientId: number) {
  await garantirPaxOne();
  const idt = await identidadeDoCliente(clientId);
  const r = idt ? await todas<{ id: number }>(sql`UPDATE pax_one_convites SET estado='saiu', encerrado_em=NOW() WHERE identidade_id=${idt.id} AND estado='aceito' RETURNING id`) : [];
  if (!r[0]) throw new ErroMember(404, "paxone", "Você não está no PAXONE.");
  await evento("paxone_saiu", "titular_paxcare", { identidadeId: idt!.id, clientId });
  return { ok: true };
}

/** Chamado quando a adesão ao PAX MEMBER é revogada: encerra o PAXONE junto. */
export async function encerrarPorRevogacao(identidadeId: number) {
  await garantirPaxOne();
  await db.execute(sql`UPDATE pax_one_convites SET estado='encerrado', encerrado_em=NOW() WHERE identidade_id=${identidadeId} AND estado IN ('pendente','aceito')`);
}

export const _MSG = MSG_NAO;
