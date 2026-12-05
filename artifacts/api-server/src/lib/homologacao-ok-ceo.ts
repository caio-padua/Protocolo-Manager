/**
 * PREPARAÇÃO (não ligada ao webhook): aprovação do CEO por "OK" recebido do WhatsApp autorizado do proprietário.
 * Correlação por código curto da rodada/caso/canal/resposta. Só o contato do CEO decide; "OK" de participante
 * (Dayana, Carlúcia) ou de paciente NUNCA vira aprovação e a mensagem segue o fluxo normal. Nada é homologado
 * por saída do provedor: a única porta para "aprovada/reprovada" é esta função.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { randomInt } from "node:crypto";
import { telefoneCanonico } from "./whatsapp-seguranca";

let pronto = false;
export async function garantirAprovacoesCeo(): Promise<void> {
  if (pronto) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS homologacao_aprovacoes_ceo (
    id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, rodada INTEGER NOT NULL, caso_id INTEGER NOT NULL, canal TEXT NOT NULL,
    resposta_ref TEXT NOT NULL, codigo TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','reprovada')),
    decidido_por TEXT, decidido_em TIMESTAMPTZ, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS homologacao_aprovacoes_ceo_caso ON homologacao_aprovacoes_ceo (empresa_id,rodada,caso_id,canal,resposta_ref)`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS homologacao_aprovacoes_ceo_codigo ON homologacao_aprovacoes_ceo (empresa_id,codigo)`);
  pronto = true;
}

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const gerar = () => Array.from({ length: 4 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");

/** Idempotente: a mesma rodada/caso/canal/resposta devolve o mesmo código. */
export async function abrirAprovacao(p: { empresaId: number; rodada: number; casoId: number; canal: string; respostaRef: string }): Promise<{ codigo: string; status: string }> {
  await garantirAprovacoesCeo();
  for (let i = 0; i < 20; i++) {
    const r = (await db.execute(sql`INSERT INTO homologacao_aprovacoes_ceo (empresa_id,rodada,caso_id,canal,resposta_ref,codigo)
      VALUES (${p.empresaId},${p.rodada},${p.casoId},${p.canal},${p.respostaRef},${gerar()}) ON CONFLICT DO NOTHING RETURNING codigo,status`)).rows[0] as { codigo: string; status: string } | undefined;
    if (r) return r;
    const ex = (await db.execute(sql`SELECT codigo,status FROM homologacao_aprovacoes_ceo WHERE empresa_id=${p.empresaId} AND rodada=${p.rodada} AND caso_id=${p.casoId} AND canal=${p.canal} AND resposta_ref=${p.respostaRef}`)).rows[0] as { codigo: string; status: string } | undefined;
    if (ex) return ex;
  }
  throw new Error("codigo_indisponivel");
}

export type ResultadoOk = { tratada: false; motivo: "formato_nao_reconhecido" | "remetente_nao_e_ceo" } | { tratada: true; resultado: "aprovada" | "reprovada" | "ja_decidida" | "codigo_desconhecido"; status?: string };
const FORMATO = /^\s*(ok|aprovado|aprovar|reprovado|reprovar|nao|não)\s+([a-z0-9]{4})\s*$/i;

/** Contato do CEO por clínica: app_settings 'homologacao.ceo.contato.<empresaId>' (telefone canônico). */
export async function tratarMensagemDoCeo(p: { empresaId: number; contato: string; texto: string }): Promise<ResultadoOk> {
  const m = FORMATO.exec(p.texto);
  if (!m) return { tratada: false, motivo: "formato_nao_reconhecido" };
  await garantirAprovacoesCeo();
  const cfg = (await db.execute(sql`SELECT value FROM app_settings WHERE key=${`homologacao.ceo.contato.${p.empresaId}`}`)).rows[0] as { value?: string } | undefined;
  const ceo = telefoneCanonico(cfg?.value ?? null);
  const quem = telefoneCanonico(p.contato);
  if (!ceo || !quem || ceo !== quem) return { tratada: false, motivo: "remetente_nao_e_ceo" };
  const codigo = m[2].toUpperCase();
  const aprovar = /^(ok|aprovado|aprovar)$/i.test(m[1]);
  const upd = (await db.execute(sql`UPDATE homologacao_aprovacoes_ceo SET status=${aprovar ? "aprovada" : "reprovada"},decidido_por=${`ceo:…${quem.slice(-4)}`},decidido_em=NOW()
    WHERE empresa_id=${p.empresaId} AND codigo=${codigo} AND status='pendente' RETURNING status`)).rows[0] as { status: string } | undefined;
  if (upd) return { tratada: true, resultado: upd.status as "aprovada" | "reprovada" };
  const ex = (await db.execute(sql`SELECT status FROM homologacao_aprovacoes_ceo WHERE empresa_id=${p.empresaId} AND codigo=${codigo}`)).rows[0] as { status: string } | undefined;
  return ex ? { tratada: true, resultado: "ja_decidida", status: ex.status } : { tratada: true, resultado: "codigo_desconhecido" };
}
