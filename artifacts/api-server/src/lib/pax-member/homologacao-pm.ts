/**
 * PM-MED-01 — homologação em DEV com 3 perfis SINTÉTICOS e 3 clínicas SINTÉTICAS (nunca em produção).
 * Os estados nascem pelos MESMOS caminhos reais (registrarMedida, conceder, revogarVinculoAtomico, vincularOuReativar).
 * A autenticação do titular continua sendo o token real do PAXCARE; aqui só se emite token para os 3 clientes do registro.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import * as PM from "./cadastro-progressivo";

type Linhas<T> = { rows: T[] };
const ler = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as Linhas<T>).rows;

const EMPRESAS = { origem: "Clínica Origem PM-MED", horizonte: "Clínica Horizonte", aurora: "Clínica Aurora" } as const;
const NOMES_ANTIGOS: Record<string, string> = { origem: "Clínica Origem (SINTÉTICA PM-MED-01)", horizonte: "Clínica Horizonte (SINTÉTICA PM-MED-01)", aurora: "Clínica Aurora (SINTÉTICA PM-MED-01)" };
const PERFIS = [
  { chave: "marina", nome: "Marina Alves Duarte", base: "900200301", nasc: "1988-03-14", email: "marina.sintetica@exemplo.invalid", phone: "11900000101", pais: "Brasil", address: "Rua Sintética 100, São Paulo, SP" },
  { chave: "rafael", nome: "Rafael Lima", base: "900200302", nasc: "1991-07-02", email: "rafael.sintetico@exemplo.invalid", phone: null, pais: "Brasil", address: null },
  { chave: "elisa", nome: "Elisa Costa", base: "900200303", nasc: "1979-11-23", email: "elisa.sintetica@exemplo.invalid", phone: "11900000103", pais: "Brasil", address: "Avenida Sintética 300, Campinas, SP" },
] as const;

function cpfSintetico(base9: string): string {
  const dv = (s: string) => { let t = 0; for (let i = 0; i < s.length; i++) t += Number(s[i]) * (s.length + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(base9); return base9 + d1 + dv(base9 + d1);
}
/** Autorização explícita e fechada por padrão: ambiente development/test E variável PM_HOMOLOGACAO_ATIVA=1. Se PM_HOMOLOGACAO_CHAVE existir, a rota também exige o cabeçalho. */
export function homologacaoAutorizada(): boolean {
  const env = process.env["NODE_ENV"];
  return (env === "development" || env === "test") && process.env["PM_HOMOLOGACAO_ATIVA"] === "1";
}
const bloqueado = () => { if (!homologacaoAutorizada()) throw new PM.ErroPM(404, "homologacao", "Não encontrado."); };

async function garantirRegistro() {
  await PM.garantirCadastroProgressivo();
  await db.execute(sql`CREATE TABLE IF NOT EXISTS pm_homologacao (chave TEXT PRIMARY KEY, tipo TEXT NOT NULL, ref_id INTEGER NOT NULL, nome TEXT NOT NULL, estado_semeado BOOLEAN NOT NULL DEFAULT FALSE)`);
}
async function registro(chave: string) { return (await ler<{ ref_id: number; nome: string; estado_semeado: boolean }>(sql`SELECT ref_id, nome, estado_semeado FROM pm_homologacao WHERE chave=${chave}`))[0]; }

async function empresa(chave: keyof typeof EMPRESAS): Promise<number> {
  const k = `empresa:${chave}`; const r = await registro(k);
  const nome = EMPRESAS[chave];
  if (r) { await db.execute(sql`UPDATE empresas SET nome=${nome} WHERE id=${r.ref_id} AND nome=${NOMES_ANTIGOS[chave]!}`); await db.execute(sql`UPDATE pm_homologacao SET nome=${nome} WHERE chave=${k}`); return r.ref_id; }
  // Nome NÃO é identidade: nunca se procura empresa por nome. Só vale o registro sintético comprovado (pm_homologacao).
  // Sem registro: cria empresa PRÓPRIA e registra a referência na MESMA transação, sob trava de concorrência.
  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`pm_homologacao:${k}`}))`);
    const ja = ((await tx.execute(sql`SELECT ref_id FROM pm_homologacao WHERE chave=${k}`)) as Linhas<{ ref_id: number }>).rows[0];
    if (ja) return ja.ref_id;
    const id = ((await tx.execute(sql`INSERT INTO empresas (nome, tipo, status, ativa, tipo_licenciamento, tipo_relacionamento, pode_sublicenciar, is_platform_owner)
      VALUES (${nome}, 'clinic', 'ATIVO', TRUE, 'independente', 'independente', FALSE, FALSE) RETURNING id`)) as Linhas<{ id: number }>).rows[0]!.id;
    const ins = ((await tx.execute(sql`INSERT INTO pm_homologacao (chave, tipo, ref_id, nome) VALUES (${k}, 'empresa', ${id}, ${nome}) ON CONFLICT DO NOTHING RETURNING ref_id`)) as Linhas<{ ref_id: number }>).rows[0];
    if (!ins) throw new PM.ErroPM(409, "registro", "Conflito ao registrar a empresa de homologação; nada foi criado.");   // falha fechada; o rollback desfaz a empresa
    return id;
  });
}
async function profissional(chave: "horizonte" | "aurora", empresaId: number): Promise<number> {
  const k = `profissional:${chave}`; const r = await registro(k); if (r) return r.ref_id;
  const nome = `Dr(a). ${chave === "horizonte" ? "Horizonte" : "Aurora"} Sintético(a) PM-MED-01`;
  const id = (await ler<{ id: number }>(sql`INSERT INTO professionals (name, professional_type, active, empresa_id, role) VALUES (${nome}, 'medico', TRUE, ${empresaId}, 'executor') RETURNING id`))[0]!.id;
  await db.execute(sql`INSERT INTO pm_homologacao (chave, tipo, ref_id, nome) VALUES (${k}, 'profissional', ${id}, ${nome}) ON CONFLICT DO NOTHING`);
  return id;
}

// Semeadura serializada no processo (chamadas simultâneas esperam a primeira); entre processos, a empresa usa trava no banco.
let fila: Promise<void> = Promise.resolve();
function semear(): Promise<void> { const p = fila.then(semearAgora); fila = p.catch(() => undefined); return p; }
async function semearAgora(): Promise<void> {
  bloqueado(); await garantirRegistro();
  const origem = await empresa("origem"); const hor = await empresa("horizonte"); const aur = await empresa("aurora");
  await profissional("horizonte", hor); await profissional("aurora", aur);
  const unico = (campo: string, v: string, d: string, un: string) => ({ campo, valor: v, unidade: un, data: d });
  for (const p of PERFIS) {
    const k = `cliente:${p.chave}`; let r = await registro(k);
    if (!r) {
      const cpf = cpfSintetico(p.base);
      const id = (await ler<{ id: number }>(sql`INSERT INTO clients (name, cpf, birth_date, email, phone, pais, address, empresa_id, status)
        VALUES (${p.nome}, ${cpf}, ${p.nasc}, ${p.email}, ${p.phone}, ${p.pais}, ${p.address}, ${origem}, 'active') RETURNING id`))[0]!.id;
      await db.execute(sql`INSERT INTO pm_homologacao (chave, tipo, ref_id, nome) VALUES (${k}, 'cliente', ${id}, ${p.nome})`);
      r = await registro(k);
    }
    if (r!.estado_semeado) continue;
    const id = r!.ref_id; const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const nenhum = { historico: false, exames: false, documentos: false };
    const med = async (c: string, v: string, un: string) => PM.registrarMedida(id, unico(c, v, hoje, un));
    if (p.chave === "marina") { await med("altura", "1,68", "m"); await PM.vincularOuReativar(id, hor, nenhum); }
    if (p.chave === "rafael") {
      await med("altura", "175", "cm"); await med("peso", "82", "kg"); await med("cintura", "96", "cm");
      const v = await PM.vincularOuReativar(id, hor, nenhum);
      await PM.conceder(id, { empresaId: hor, finalidade: "med_acompanhamento_corporal", campos: ["altura", "peso"], recusados: ["cintura"], versoesDados: { altura: 1, peso: 1 }, validadeDias: 90, versaoVinculo: v.versao, chaveIdem: `homolog-rafael-${id}` });
    }
    if (p.chave === "elisa") {
      await med("altura", "162", "cm"); await med("peso", "68", "kg"); await med("cintura", "80", "cm");
      const v = await PM.vincularOuReativar(id, hor, nenhum);
      await PM.conceder(id, { empresaId: hor, finalidade: "med_acompanhamento_corporal", campos: ["altura", "peso", "cintura"], versoesDados: { altura: 1, peso: 1, cintura: 1 }, validadeDias: 90, versaoVinculo: v.versao, chaveIdem: `homolog-elisa-hor-${id}` });
      const va = await PM.vincularOuReativar(id, aur, nenhum);
      await PM.conceder(id, { empresaId: aur, finalidade: "med_acompanhamento_corporal", campos: ["altura"], versoesDados: { altura: 1 }, validadeDias: 90, versaoVinculo: va.versao, chaveIdem: `homolog-elisa-aur-${id}` });
      await PM.revogarVinculoAtomico(id, v.id);                 // revogar de verdade
      await PM.vincularOuReativar(id, hor, nenhum);             // reativar sem novo aceite: deve ficar ZERO
    }
    await db.execute(sql`UPDATE pm_homologacao SET estado_semeado=TRUE WHERE chave=${k}`);
  }
}

export async function perfis() {
  await semear();
  const out = [];
  for (const p of PERFIS) {
    const r = (await registro(`cliente:${p.chave}`))!;
    out.push({ chave: p.chave, nome: r.nome, clientId: r.ref_id, descricao: p.chave === "marina" ? "Revisão e dados que faltam" : p.chave === "rafael" ? "Só e-mail; altura e peso aceitos, cintura recusada" : "Revogou e reativou: zero campos" });
  }
  return { perfis: out.map(({ clientId: _c, ...o }) => o), clinicas: [{ chave: "horizonte", nome: EMPRESAS.horizonte }, { chave: "aurora", nome: EMPRESAS.aurora }] };
}
export async function perfilPorChave(chave: string): Promise<{ chave: string; clientId: number; nome: string } | null> {
  await semear();
  const p = PERFIS.find((x) => x.chave === chave); if (!p) return null;
  const r = (await registro(`cliente:${p.chave}`))!; return { chave: p.chave, clientId: r.ref_id, nome: r.nome };
}
export async function sessaoProfissional(clinica: string): Promise<{ nome: string; sessao: PM.SessaoClinica } | null> {
  await semear();
  if (clinica !== "horizonte" && clinica !== "aurora") return null;
  const e = (await registro(`empresa:${clinica}`))!; const p = (await registro(`profissional:${clinica}`))!;
  return { nome: e.nome, sessao: { empresaId: e.ref_id, profissionalId: p.ref_id, empresasDoProfissional: new Set([e.ref_id]) } };
}

/** Recomeça SOMENTE os 3 clientes do registro sintético (nunca outro cadastro). */
export async function reiniciar() {
  bloqueado(); await semear();
  const ids = (await ler<{ ref_id: number }>(sql`SELECT ref_id FROM pm_homologacao WHERE tipo='cliente'`)).map((x) => x.ref_id);
  if (ids.length !== 3) throw new PM.ErroPM(409, "registro", "Registro sintético inconsistente.");
  const lista = sql.raw(ids.join(","));
  await db.transaction(async (tx) => {
    for (const t of ["pm_autorizacoes_hist", "pm_leituras"]) await tx.execute(sql`DELETE FROM ${sql.raw(t)} WHERE client_id IN (${lista})`);
    await tx.execute(sql`DELETE FROM pm_autorizacoes WHERE client_id IN (${lista})`);
    await tx.execute(sql`DELETE FROM pm_recibos WHERE client_id IN (${lista})`);
    for (const t of ["pm_medidas", "pm_contatos", "pm_preferencias_atendimento", "pm_rascunhos"]) await tx.execute(sql`DELETE FROM ${sql.raw(t)} WHERE client_id IN (${lista})`);
    await tx.execute(sql`DELETE FROM paxcare_vinculos WHERE client_id IN (${lista})`);
    await tx.execute(sql`UPDATE pm_homologacao SET estado_semeado=FALSE WHERE tipo='cliente'`);
  });
  await semear();
  return { ok: true, clientes: 3 };
}
