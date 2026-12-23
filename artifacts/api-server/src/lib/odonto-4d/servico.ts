// Serviço do PAX Odonto 4D (Cara e Coroa) em HOMOLOGAÇÃO: caso sintético persistente por empresa da sessão.
// Tabelas odonto4d_* criadas sob demanda (aditivas). Nenhum dado real é lido ou escrito. Sem cobrança real.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { calcularExtrato, type RegraMonetizacao } from "./monetizacao";
import { CasoOdonto, ConflitoDeVersao } from "./versoes";
import { conceder, pode, revogar, type Concessao } from "./acesso-laboratorio";
import { analisar, paraStlAscii, validacaoTecnicaAutomatica, type Tri } from "./malha";
import { metricas, type EventoPeca } from "./metricas";
import { interpretar } from "./pedido";
import { resolverProposta, CAMPO_POR_REGIAO } from "./ajuste";
import { paraGlb } from "./glb";
import { createHash } from "node:crypto";
import { motorIAReal, type MotorIA, type RevisaoIA } from "./ia-real";

let motorIA: MotorIA = motorIAReal;
/** Só para testes: substitui a chamada de IA (nunca usado em produção). */
export const trocarMotorIA = (m: MotorIA | null) => { motorIA = m ?? motorIAReal; };

export class ErroDemo extends Error { constructor(readonly status: number, m: string) { super(m); } }
export type Papel = "paciente" | "dentista" | "protetico" | "gestor" | "lab_b";
export const PAPEIS: Papel[] = ["paciente", "dentista", "protetico", "gestor", "lab_b"];
type Linha = Record<string, any>;
export const q = async (c: any, s: any): Promise<Linha[]> => (await c.execute(s)).rows as Linha[];

export const CUSTO_OPERACAO: Record<string, { creditos: number; custoRealCentavos: number; rotulo: string }> = {
  analisar_arcada: { creditos: 300, custoRealCentavos: 90, rotulo: "Analisar arcada inteira" },
  projetar_lente: { creditos: 150, custoRealCentavos: 45, rotulo: "Projetar lente (por dente)" },
};
export const SALDO_INICIAL = 10000;
export const NIVEIS: Record<string, { rotulo: string; multiplicadorCusto: number; creditosMes: number; precoCentavos: number; inclui: string }> = {
  essencial: { rotulo: "Essencial", multiplicadorCusto: 1, creditosMes: 1000, precoCentavos: 10000, inclui: "Revisão de parâmetros por IA, 1 passada" },
  avancado: { rotulo: "Avançado", multiplicadorCusto: 1.5, creditosMes: 3000, precoCentavos: 27000, inclui: "Revisão com mais critérios e prioridade de fila (valores de exemplo)" },
  premium: { rotulo: "Premium", multiplicadorCusto: 2, creditosMes: 8000, precoCentavos: 64000, inclui: "Revisão máxima e atendimento prioritário (valores de exemplo)" },
};
export const LABS: Record<string, { nome: string; precoPorPecaCentavos: number; prazoDias: number; capacidadeDia: number; materiais: string[] }> = {
  anderson: { nome: "Laboratório Anderson (fictício)", precoPorPecaCentavos: 60000, prazoDias: 5, capacidadeDia: 6, materiais: ["dissilicato de lítio", "resina cerâmica híbrida"] },
  b: { nome: "Laboratório B (fictício)", precoPorPecaCentavos: 52000, prazoDias: 8, capacidadeDia: 3, materiais: ["resina cerâmica híbrida"] },
};
const REGRA: RegraMonetizacao = { taxaClinicaBp: 300, retencaoLabBp: 500, vigenciaInicio: "2026-12-01", vigenciaFim: null, cancelamentoRetemTaxaBp: 0 };
const MAQUINA = { nome: "Fresadora demo FR-4 (fictícia)", espessuraMinimaMm: 0.3, materiais: ["dissilicato de lítio", "resina cerâmica híbrida"], capacidadeDia: 6, prazoBaseDias: 5 };

let esquemaOk = false;
export async function garantirEsquema() {
  if (esquemaOk) return;
  const ddl = [
    `CREATE TABLE IF NOT EXISTS odonto4d_casos (id serial PRIMARY KEY, empresa_id int NOT NULL, demo boolean NOT NULL DEFAULT true, paciente text NOT NULL, etapa text NOT NULL DEFAULT 'relato', criado_em timestamptz NOT NULL DEFAULT now())`,
    `CREATE UNIQUE INDEX IF NOT EXISTS odonto4d_casos_demo_uq ON odonto4d_casos (empresa_id) WHERE demo`,
    `CREATE TABLE IF NOT EXISTS odonto4d_relatos (id serial PRIMARY KEY, caso_id int NOT NULL REFERENCES odonto4d_casos(id) ON DELETE CASCADE, fdi int NOT NULL, relato text NOT NULL, tipo text, data_aprox text, material text, evidencia text, suspeita text, suspeita_motivo text, confirmacao text, elegivel boolean NOT NULL DEFAULT false, autor text NOT NULL, historico jsonb NOT NULL DEFAULT '[]', atualizado_em timestamptz NOT NULL DEFAULT now(), UNIQUE (caso_id, fdi))`,
    `CREATE TABLE IF NOT EXISTS odonto4d_pecas (id serial PRIMARY KEY, caso_id int NOT NULL REFERENCES odonto4d_casos(id) ON DELETE CASCADE, fdi int NOT NULL, tipo text NOT NULL, depende_de int[] NOT NULL DEFAULT '{}', UNIQUE (caso_id, fdi))`,
    `CREATE TABLE IF NOT EXISTS odonto4d_versoes (id serial PRIMARY KEY, peca_id int NOT NULL REFERENCES odonto4d_pecas(id) ON DELETE CASCADE, numero int NOT NULL, parametros jsonb NOT NULL, autor text NOT NULL, papel text NOT NULL, origem text NOT NULL, aprovacoes jsonb NOT NULL DEFAULT '{}', criada_em timestamptz NOT NULL DEFAULT now(), UNIQUE (peca_id, numero))`,
    `CREATE TABLE IF NOT EXISTS odonto4d_ordens (id serial PRIMARY KEY, caso_id int NOT NULL REFERENCES odonto4d_casos(id) ON DELETE CASCADE, lab text NOT NULL, status text NOT NULL, valor_centavos int NOT NULL, prazo_dias int NOT NULL, expira_em timestamptz NOT NULL, revogada_em timestamptz, anotacoes jsonb NOT NULL DEFAULT '[]', historico jsonb NOT NULL DEFAULT '[]', criada_em timestamptz NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS odonto4d_carteiras (id serial PRIMARY KEY, caso_id int NOT NULL REFERENCES odonto4d_casos(id) ON DELETE CASCADE, dono text NOT NULL, saldo int NOT NULL DEFAULT 0, reservado int NOT NULL DEFAULT 0, limite_por_profissional int, UNIQUE (caso_id, dono))`,
    `CREATE TABLE IF NOT EXISTS odonto4d_lancamentos (id serial PRIMARY KEY, carteira_id int NOT NULL REFERENCES odonto4d_carteiras(id) ON DELETE CASCADE, caso_id int NOT NULL, operacao text NOT NULL, tipo text NOT NULL, valor int NOT NULL, chave text NOT NULL UNIQUE, resultado jsonb, em timestamptz NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS odonto4d_eventos (id serial PRIMARY KEY, caso_id int NOT NULL REFERENCES odonto4d_casos(id) ON DELETE CASCADE, fdi int, tipo text NOT NULL, papel text NOT NULL, detalhe jsonb NOT NULL DEFAULT '{}', em timestamptz NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS odonto4d_planos (id serial PRIMARY KEY, caso_id int NOT NULL REFERENCES odonto4d_casos(id) ON DELETE CASCADE, nivel text NOT NULL, creditos_mes int NOT NULL, preco_centavos int NOT NULL, ativo boolean NOT NULL DEFAULT true, criado_em timestamptz NOT NULL DEFAULT now(), cancelado_em timestamptz)`,
  ];
  for (const d of ddl) await db.execute(sql.raw(d));
  esquemaOk = true;
}

// ---------- Cenário ----------
const DENTES_SORRISO = [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26];
export async function restaurar(empresaId: number) {
  await garantirEsquema();
  await db.execute(sql`DELETE FROM odonto4d_casos WHERE empresa_id = ${empresaId} AND demo`);
  const [c] = await q(db, sql`INSERT INTO odonto4d_casos (empresa_id, demo, paciente) VALUES (${empresaId}, true, 'Paciente Fictícia (demonstração)') RETURNING id`);
  const id = c!.id as number;
  const cart: [string, number, number | null][] = [["dentista", SALDO_INICIAL, null], ["paciente", 0, null], ["clinica", 0, 2000], ["protetico", 0, null], ["laboratorio", 0, null]];
  for (const [dono, saldo, lim] of cart) {
    const [w] = await q(db, sql`INSERT INTO odonto4d_carteiras (caso_id, dono, saldo, limite_por_profissional) VALUES (${id}, ${dono}, ${saldo}, ${lim}) RETURNING id`);
    if (saldo > 0) await db.execute(sql`INSERT INTO odonto4d_lancamentos (carteira_id, caso_id, operacao, tipo, valor, chave) VALUES (${w!.id}, ${id}, 'concessao_inicial', 'concessao', ${saldo}, ${"concessao-inicial:" + id + ":" + dono}) ON CONFLICT (chave) DO NOTHING`);
  }
  await evento(db, id, null, "cenario_restaurado", "gestor", {});
  return id;
}
export async function casoDemo(empresaId: number): Promise<number> {
  await garantirEsquema();
  const [c] = await q(db, sql`SELECT id FROM odonto4d_casos WHERE empresa_id = ${empresaId} AND demo`);
  return c ? (c.id as number) : restaurar(empresaId);
}
export const evento = (c: any, caso: number, fdi: number | null, tipo: string, papel: string, detalhe: object) =>
  c.execute(sql`INSERT INTO odonto4d_eventos (caso_id, fdi, tipo, papel, detalhe) VALUES (${caso}, ${fdi}, ${tipo}, ${papel}, ${JSON.stringify(detalhe)}::jsonb)`);
export function exigir(p: Papel, ...ok: Papel[]) { if (!ok.includes(p)) throw new ErroDemo(403, `O papel "${p}" não pode executar esta ação.`); }

// ---------- Relato de lentes/facetas ----------
export async function relatar(empresaId: number, papel: Papel, b: { fdi?: number; relato: "sim" | "nao" | "nao_sei" | "nao_lembro_onde"; dentes?: number[]; tipo?: string; dataAprox?: string; material?: string; evidencia?: string; texto?: string }) {
  exigir(papel, "paciente", "dentista");
  const caso = await casoDemo(empresaId);
  if (b.texto) { const i = interpretar(b.texto); if (i.tipo === "esclarecer" && /lente|faceta|coroa|implante/i.test(b.texto)) { /* relato livre: registra como dúvida */ } }
  const alvo = b.dentes ?? (b.fdi ? [b.fdi] : []);
  if (b.relato === "nao_lembro_onde") { await evento(db, caso, null, "relato_nao_lembro_onde", papel, {}); await db.execute(sql`UPDATE odonto4d_casos SET etapa = 'conferencia_em_lote' WHERE id = ${caso}`); return { ok: true, exigeConferencia: true }; }
  for (const fdi of alvo) {
    if (!DENTES_SORRISO.includes(fdi)) throw new ErroDemo(400, `Dente ${fdi} fora do sorriso ilustrado.`);
    const [ant] = await q(db, sql`SELECT relato, historico FROM odonto4d_relatos WHERE caso_id=${caso} AND fdi=${fdi}`);
    const hist = [...(ant?.historico ?? []), { em: new Date().toISOString(), autor: papel, relato: b.relato, tipo: b.tipo ?? null }];
    await db.execute(sql`INSERT INTO odonto4d_relatos (caso_id, fdi, relato, tipo, data_aprox, material, evidencia, autor, historico)
      VALUES (${caso}, ${fdi}, ${b.relato}, ${b.tipo ?? "lente"}, ${b.dataAprox ?? null}, ${b.material ?? null}, ${b.evidencia ?? null}, ${papel}, ${JSON.stringify(hist)}::jsonb)
      ON CONFLICT (caso_id, fdi) DO UPDATE SET relato=EXCLUDED.relato, tipo=EXCLUDED.tipo, data_aprox=EXCLUDED.data_aprox, material=EXCLUDED.material, evidencia=EXCLUDED.evidencia, autor=EXCLUDED.autor, historico=${JSON.stringify(hist)}::jsonb, atualizado_em=now()`);
    await evento(db, caso, fdi, "relato", papel, { relato: b.relato });
    if (ant && ant.relato !== b.relato) await reavaliarPropostas(caso, fdi, papel);
  }
  await db.execute(sql`UPDATE odonto4d_casos SET etapa = CASE WHEN etapa='relato' THEN 'confirmacao' ELSE etapa END WHERE id=${caso}`);
  return { ok: true, exigeConferencia: false };
}
/** Suspeita automática (SIMULADA: regra fixa sobre o relato; não é modelo validado e nunca é diagnóstico). */
export async function suspeitar(caso: number) {
  await db.execute(sql`UPDATE odonto4d_relatos SET suspeita='possivel_peca_previa', suspeita_motivo='Relato do paciente indica restauração prévia neste dente (regra fixa de demonstração; sem análise de imagem).' WHERE caso_id=${caso} AND relato='sim'`);
  await db.execute(sql`UPDATE odonto4d_relatos SET suspeita='indeterminado', suspeita_motivo='Paciente não sabe informar; a ausência de resposta NÃO significa ausência de lente.' WHERE caso_id=${caso} AND relato='nao_sei'`);
}
export async function confirmar(empresaId: number, papel: Papel, b: { fdi: number; confirmacao: "presente" | "ausente" | "indeterminado"; elegivel: boolean }) {
  exigir(papel, "dentista");
  const caso = await casoDemo(empresaId);
  await suspeitar(caso);
  const [r] = await q(db, sql`SELECT relato, historico, suspeita FROM odonto4d_relatos WHERE caso_id=${caso} AND fdi=${b.fdi}`);
  const relato = r?.relato ?? "sem_resposta";
  if (b.elegivel && (b.confirmacao !== "ausente" || relato === "sim" || relato === "nao_sei" || relato === "sem_resposta" && false)) {
    if (b.confirmacao !== "ausente") throw new ErroDemo(409, "Só dente com peça prévia confirmada como AUSENTE pelo dentista pode ser elegível a nova lente.");
  }
  if (b.elegivel && relato === "sim" && b.confirmacao === "ausente") { /* relato discordante da análise: dentista corrige; histórico preservado */ }
  const hist = [...(r?.historico ?? []), { em: new Date().toISOString(), autor: papel, confirmacao: b.confirmacao, elegivel: b.elegivel, relatoOriginal: relato }];
  await db.execute(sql`INSERT INTO odonto4d_relatos (caso_id, fdi, relato, autor, confirmacao, elegivel, historico) VALUES (${caso}, ${b.fdi}, ${relato}, ${papel}, ${b.confirmacao}, ${b.elegivel}, ${JSON.stringify(hist)}::jsonb)
    ON CONFLICT (caso_id, fdi) DO UPDATE SET confirmacao=${b.confirmacao}, elegivel=${b.elegivel}, historico=${JSON.stringify(hist)}::jsonb, atualizado_em=now()`);
  await evento(db, caso, b.fdi, "confirmacao_profissional", papel, { confirmacao: b.confirmacao, elegivel: b.elegivel });
  await reavaliarPropostas(caso, b.fdi, papel);
  return { ok: true };
}
/** Relato novo/alterado: suspende liberações da peça afetada (aprovações zeradas) sem apagar versões. */
async function reavaliarPropostas(caso: number, fdi: number, papel: string) {
  const [r] = await q(db, sql`SELECT elegivel, confirmacao FROM odonto4d_relatos WHERE caso_id=${caso} AND fdi=${fdi}`);
  const [p] = await q(db, sql`SELECT id FROM odonto4d_pecas WHERE caso_id=${caso} AND fdi=${fdi}`);
  if (!p) return;
  if (!r || !r.elegivel || r.confirmacao !== "ausente") {
    await db.execute(sql`UPDATE odonto4d_versoes SET aprovacoes='{}' WHERE peca_id=${p.id} AND numero=(SELECT max(numero) FROM odonto4d_versoes WHERE peca_id=${p.id})`);
    await evento(db, caso, fdi, "proposta_suspensa_por_relato", papel, {});
  }
}

// ---------- Créditos: reserva -> liquidação única / liberação ----------
async function carteiraAutorizada(papel: Papel, dono: string) {
  const mapa: Record<Papel, string[]> = { paciente: ["paciente"], dentista: ["dentista", "clinica"], protetico: ["protetico", "laboratorio"], gestor: [], lab_b: [] };
  if (!mapa[papel].includes(dono)) throw new ErroDemo(403, `O papel "${papel}" não pode usar a carteira "${dono}".`);
}
export async function processarComCreditos<T>(caso: number, papel: Papel, operacao: string, chave: string, carteiraDono: string, motor: () => Promise<T>, vezes = 1, nivelAtivo = "essencial"): Promise<{ resultado: T | null; reaproveitado: boolean; custo: number }> {
  await carteiraAutorizada(papel, carteiraDono);
  const unit = CUSTO_OPERACAO[operacao]; if (!unit) throw new ErroDemo(400, "Operação desconhecida.");
  const custo = Math.round(unit.creditos * vezes * (NIVEIS[nivelAtivo]?.multiplicadorCusto ?? 1));
  const [ja] = await q(db, sql`SELECT resultado FROM odonto4d_lancamentos WHERE chave=${"liquidacao:" + chave}`);
  if (ja) return { resultado: ja.resultado as T, reaproveitado: true, custo: 0 }; // reabrir resultado existente não cobra
  const reserva = await db.transaction(async (tx) => {
    const [w] = await q(tx, sql`SELECT id, saldo, reservado, limite_por_profissional FROM odonto4d_carteiras WHERE caso_id=${caso} AND dono=${carteiraDono} FOR UPDATE`);
    if (!w) throw new ErroDemo(404, "Carteira inexistente.");
    const [dup] = await q(tx, sql`SELECT 1 FROM odonto4d_lancamentos WHERE chave=${"reserva:" + chave}`);
    if (dup) throw new ErroDemo(409, "Processamento já em andamento para esta operação.");
    if (w.limite_por_profissional !== null && custo > w.limite_por_profissional) throw new ErroDemo(402, `Custo ${custo} acima do limite por profissional (${w.limite_por_profissional}).`);
    if (w.saldo - w.reservado < custo) throw new ErroDemo(402, `Saldo insuficiente: disponível ${w.saldo - w.reservado}, necessário ${custo}. Nenhum motor foi chamado.`);
    await tx.execute(sql`UPDATE odonto4d_carteiras SET reservado = reservado + ${custo} WHERE id=${w.id}`);
    await tx.execute(sql`INSERT INTO odonto4d_lancamentos (carteira_id, caso_id, operacao, tipo, valor, chave) VALUES (${w.id}, ${caso}, ${operacao}, 'reserva', ${custo}, ${"reserva:" + chave})`);
    return w.id as number;
  });
  try {
    const res = await motor();
    await db.transaction(async (tx) => {
      await tx.execute(sql`UPDATE odonto4d_carteiras SET reservado = reservado - ${custo}, saldo = saldo - ${custo} WHERE id=${reserva}`);
      await tx.execute(sql`INSERT INTO odonto4d_lancamentos (carteira_id, caso_id, operacao, tipo, valor, chave, resultado) VALUES (${reserva}, ${caso}, ${operacao}, 'liquidacao', ${custo}, ${"liquidacao:" + chave}, ${JSON.stringify(res ?? {})}::jsonb)`);
    });
    return { resultado: res, reaproveitado: false, custo };
  } catch (e) {
    await db.transaction(async (tx) => {
      await tx.execute(sql`UPDATE odonto4d_carteiras SET reservado = reservado - ${custo} WHERE id=${reserva}`);
      await tx.execute(sql`INSERT INTO odonto4d_lancamentos (carteira_id, caso_id, operacao, tipo, valor, chave) VALUES (${reserva}, ${caso}, ${operacao}, 'liberacao', ${custo}, ${"liberacao:" + chave + ":" + Date.now()})`);
      await tx.execute(sql`DELETE FROM odonto4d_lancamentos WHERE chave=${"reserva:" + chave}`); // permite nova tentativa
    });
    throw e;
  }
}

// ---------- Projeto das lentes ----------
const BASE: Record<number, Record<string, number | string>> = {
  11: { larguraMm: 8.6, comprimentoMm: 10.4, espessuraIncisalMm: 0.5, espessuraMeioMm: 0.4, espessuraCervicalMm: 0.15, margemDistalMm: 0.0, perfil: "convexo suave", cor: "BL2", translucidez: 0.55, textura: "micro-ranhura leve", material: "dissilicato de lítio" },
  21: { larguraMm: 8.4, comprimentoMm: 10.1, espessuraIncisalMm: 0.5, espessuraMeioMm: 0.4, espessuraCervicalMm: 0.35, margemDistalMm: 0.0, perfil: "plano-convexo", cor: "BL3", translucidez: 0.45, textura: "lisa polida", material: "dissilicato de lítio" },
};
export async function projetar(empresaId: number, papel: Papel, b: { chave: string; falharMotor?: boolean; nivel?: string; modo?: "simulado" | "ia_real" }) {
  exigir(papel, "dentista");
  const caso = await casoDemo(empresaId);
  await suspeitar(caso);
  const nivel = NIVEIS[b.nivel ?? ""] ? b.nivel! : "essencial";
  const el = await q(db, sql`SELECT fdi FROM odonto4d_relatos WHERE caso_id=${caso} AND elegivel AND confirmacao='ausente' ORDER BY fdi`);
  const alvo = el.map((r) => r.fdi as number);
  if (!alvo.length) throw new ErroDemo(409, "Nenhum dente confirmado e elegível pelo dentista. Ausência de resposta do paciente não vale como ausência de lente.");
  const pend = await q(db, sql`SELECT fdi FROM odonto4d_relatos WHERE caso_id=${caso} AND (confirmacao IS NULL OR confirmacao='indeterminado') AND relato IN ('sim','nao_sei')`);
  const excluidos = pend.map((r) => r.fdi as number);
  const out = await processarComCreditos(caso, papel, "projetar_lente", `${caso}:projetar:${b.chave}`, "dentista", async () => {
    if (b.falharMotor) throw new ErroDemo(502, "Falha simulada do motor de IA (demonstração).");
    const revisoes: Record<number, RevisaoIA> = {};
    if (b.modo === "ia_real") for (const fdi of alvo) revisoes[fdi] = await motorIA(fdi, BASE[fdi] ?? BASE[11]!, empresaId); // antes de gravar peças: falha => reserva liberada, nada criado nem cobrado
    const criadas: number[] = [];
    for (const fdi of alvo) {
      const [ex] = await q(db, sql`SELECT id FROM odonto4d_pecas WHERE caso_id=${caso} AND fdi=${fdi}`);
      if (ex) continue;
      const [p] = await q(db, sql`INSERT INTO odonto4d_pecas (caso_id, fdi, tipo) VALUES (${caso}, ${fdi}, 'lente') RETURNING id`);
      await db.execute(sql`INSERT INTO odonto4d_versoes (peca_id, numero, parametros, autor, papel, origem) VALUES (${p!.id}, 1, ${JSON.stringify(BASE[fdi] ?? BASE[11])}::jsonb, 'Proposta automática (SIMULADA)', 'dentista', 'proposta_ia_simulada')`);
      criadas.push(fdi);
    }
    return { criadas, nivel, modo: b.modo === "ia_real" ? "ia_real" : "simulado", revisoes };
  }, Math.max(1, alvo.length), nivel);
  await db.execute(sql`UPDATE odonto4d_casos SET etapa='projetado' WHERE id=${caso}`);
  await evento(db, caso, null, "projetar", papel, { alvo, excluidos, reaproveitado: out.reaproveitado });
  return { ...out, alvo, excluidosParaRevisao: excluidos };
}

// ---------- Edição versionada, aprovações ----------
async function carregar(caso: number, empresaId: number): Promise<CasoOdonto> {
  const c = new CasoOdonto(empresaId, caso);
  const ps = await q(db, sql`SELECT id, fdi, tipo, depende_de FROM odonto4d_pecas WHERE caso_id=${caso}`);
  for (const p of ps) {
    const vs = await q(db, sql`SELECT numero, parametros, autor, criada_em, aprovacoes FROM odonto4d_versoes WHERE peca_id=${p.id} ORDER BY numero`);
    const v0 = vs[0]!; c.adicionar(p.fdi, p.tipo, v0.parametros, v0.autor, String(v0.criada_em), p.depende_de ?? []);
    const pc = c.peca(p.fdi); pc.versoes = vs.map((v) => ({ numero: v.numero, parametros: v.parametros, autor: v.autor, criadaEm: String(v.criada_em), aprovacoes: v.aprovacoes ?? {} }));
  }
  return c;
}
export async function editarPeca(empresaId: number, papel: Papel, b: { fdi: number; versaoBase: number; mudanca: Record<string, number | string>; origem?: string }) {
  exigir(papel, "dentista");
  const caso = await casoDemo(empresaId);
  const c = await carregar(caso, empresaId);
  try { c.editar(b.fdi, b.versaoBase, b.mudanca, papel, new Date().toISOString()); }
  catch (e) { if (e instanceof ConflitoDeVersao) throw new ErroDemo(409, e.message); throw new ErroDemo(404, (e as Error).message); }
  await gravarPecas(caso, c, [b.fdi]);
  await evento(db, caso, b.fdi, "edicao", papel, { mudanca: b.mudanca });
  return { ok: true };
}
async function gravarPecas(caso: number, c: CasoOdonto, editadas: number[], origem = "edicao_manual", papel = "dentista") {
  for (const fdi of new Set(editadas)) {
    const [p] = await q(db, sql`SELECT id FROM odonto4d_pecas WHERE caso_id=${caso} AND fdi=${fdi}`);
    const vs = c.peca(fdi).versoes;
    for (const v of vs) await db.execute(sql`INSERT INTO odonto4d_versoes (peca_id, numero, parametros, autor, papel, origem, aprovacoes) VALUES (${p!.id}, ${v.numero}, ${JSON.stringify(v.parametros)}::jsonb, ${v.autor}, ${papel}, ${origem}, ${JSON.stringify(v.aprovacoes)}::jsonb)
      ON CONFLICT (peca_id, numero) DO UPDATE SET aprovacoes = EXCLUDED.aprovacoes`);
  }
}
export async function aprovar(empresaId: number, papel: Papel, b: { fdi: number; tipo: "estetica" | "clinica" | "tecnica" }) {
  const quem: Record<string, Papel> = { estetica: "paciente", clinica: "dentista", tecnica: "protetico" };
  exigir(papel, quem[b.tipo]!);
  const caso = await casoDemo(empresaId);
  const [ok] = await q(db, sql`SELECT 1 FROM odonto4d_relatos WHERE caso_id=${caso} AND fdi=${b.fdi} AND elegivel AND confirmacao='ausente'`);
  if (!ok) throw new ErroDemo(409, "Aprovação suspensa: dente não está confirmado e elegível.");
  const c = await carregar(caso, empresaId);
  c.aprovar(b.fdi, b.tipo, papel, new Date().toISOString());
  const [p] = await q(db, sql`SELECT id FROM odonto4d_pecas WHERE caso_id=${caso} AND fdi=${b.fdi}`);
  await db.execute(sql`UPDATE odonto4d_versoes SET aprovacoes=${JSON.stringify(c.atual(b.fdi).aprovacoes)}::jsonb WHERE peca_id=${p!.id} AND numero=${c.atual(b.fdi).numero}`);
  await evento(db, caso, b.fdi, `aprovacao_${b.tipo}`, papel, {});
  return { ok: true };
}

// ---------- Geometria paramétrica (simplificada) + conferência de fabricação ----------
export function malhaDaPeca(p: Record<string, any>): Tri[] {
  const w = Number(p.larguraMm), h = Number(p.comprimentoMm), t = Math.max(0.01, (Number(p.espessuraIncisalMm) + Number(p.espessuraMeioMm) + Number(p.espessuraCervicalMm)) / 3);
  const d = Number(p.margemDistalMm) || 0, wl = w + d; // margem distal desloca o limite lateral
  const V: [number, number, number][] = [[0, 0, 0], [wl, 0, 0], [wl, h, 0], [0, h, 0], [0, 0, t], [wl, 0, t], [wl, h, t], [0, h, t]];
  const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return F.map((f) => [V[f[0]!]!, V[f[1]!]!, V[f[2]!]!] as Tri);
}
export function conferirFabricacao(parametros: Record<string, any>) {
  const problemas: { regiao: string; mensagem: string; alternativas: string[]; impactoCustoCentavos: number; impactoPrazoDias: number }[] = [];
  for (const [reg, k] of [["incisal", "espessuraIncisalMm"], ["meio", "espessuraMeioMm"], ["cervical", "espessuraCervicalMm"]] as const) {
    const v = Number(parametros[k]);
    if (!Number.isFinite(v)) problemas.push({ regiao: reg, mensagem: `Espessura ${reg} não informada: NÃO VERIFICADO.`, alternativas: ["Informar a espessura."], impactoCustoCentavos: 0, impactoPrazoDias: 0 });
    else if (v < MAQUINA.espessuraMinimaMm) problemas.push({ regiao: reg, mensagem: `Espessura ${reg} de ${v.toFixed(2).replace(".", ",")} mm abaixo do limite validado de ${MAQUINA.espessuraMinimaMm.toFixed(2).replace(".", ",")} mm da ${MAQUINA.nome}.`, alternativas: [`Aumentar a região ${reg} para ${MAQUINA.espessuraMinimaMm.toFixed(2).replace(".", ",")} mm`, "Trocar para resina cerâmica híbrida impressa (outro laboratório/rota)"], impactoCustoCentavos: 0, impactoPrazoDias: 0 });
  }
  if (!MAQUINA.materiais.includes(String(parametros.material))) problemas.push({ regiao: "material", mensagem: `Material "${parametros.material}" não cadastrado para a máquina.`, alternativas: MAQUINA.materiais, impactoCustoCentavos: 5000, impactoPrazoDias: 2 });
  return { ok: problemas.length === 0, problemas, maquina: MAQUINA };
}
export async function conferir(empresaId: number, papel: Papel) {
  exigir(papel, "dentista", "protetico");
  const caso = await casoDemo(empresaId);
  const c = await carregar(caso, empresaId);
  const por: Record<number, ReturnType<typeof conferirFabricacao>> = {};
  for (const fdi of [...Array(0)] as number[]) void fdi;
  const ps = await q(db, sql`SELECT fdi FROM odonto4d_pecas WHERE caso_id=${caso} ORDER BY fdi`);
  for (const p of ps) por[p.fdi] = conferirFabricacao(c.atual(p.fdi).parametros);
  await evento(db, caso, null, "conferencia_fabricacao", papel, { ok: Object.values(por).every((r) => r.ok) });
  return por;
}

// ---------- Ordem e laboratório ----------
const lab = (p: Papel) => (p === "protetico" ? "Laboratório Anderson (fictício)" : "Laboratório B (fictício)");
async function ordemDe(caso: number) { return (await q(db, sql`SELECT * FROM odonto4d_ordens WHERE caso_id=${caso} ORDER BY id DESC LIMIT 1`))[0] ?? null; }
function acessoLab(o: Linha, papel: Papel): Concessao {
  const g = conceder(o.id, 0, o.lab === "anderson" ? 1 : 2, Date.now() - 1, 1); // laboratório concedido na ordem
  g.expiraEm = new Date(o.expira_em).getTime(); g.revogadaEm = o.revogada_em ? new Date(o.revogada_em).getTime() : null; return g;
}
export async function enviarOrdem(empresaId: number, papel: Papel, lab = "anderson") {
  exigir(papel, "dentista");
  const caso = await casoDemo(empresaId);
  const conf = await conferir(empresaId, "dentista");
  const falhas = Object.entries(conf).filter(([, r]) => !r.ok);
  if (!Object.keys(conf).length) throw new ErroDemo(409, "Não há peças projetadas.");
  if (falhas.length) throw new ErroDemo(409, `Incompatibilidade com a máquina em: ${falhas.map(([f]) => f).join(", ")}. Corrija antes de enviar.`);
  if (await ordemDe(caso)) throw new ErroDemo(409, "Ordem já enviada.");
  const L = LABS[lab]; if (!L) throw new ErroDemo(400, "Laboratório desconhecido.");
  const mats = new Set((await q(db, sql`SELECT v.parametros->>'material' AS m FROM odonto4d_pecas p JOIN LATERAL (SELECT parametros FROM odonto4d_versoes WHERE peca_id=p.id ORDER BY numero DESC LIMIT 1) v ON true WHERE p.caso_id=${caso}`)).map((r) => r.m as string));
  const incompat = [...mats].filter((m) => !L.materiais.includes(m));
  if (incompat.length) throw new ErroDemo(409, `${L.nome} não trabalha com: ${incompat.join(", ")}.`);
  const valor = Object.keys(conf).length * L.precoPorPecaCentavos;
  await db.execute(sql`INSERT INTO odonto4d_ordens (caso_id, lab, status, valor_centavos, prazo_dias, expira_em, historico) VALUES (${caso}, ${lab}, 'enviada', ${valor}, ${L.prazoDias}, now() + interval '7 days', ${JSON.stringify([{ em: new Date().toISOString(), evento: "enviada" }])}::jsonb)`);
  await db.execute(sql`UPDATE odonto4d_casos SET etapa='ordem_enviada' WHERE id=${caso}`);
  await evento(db, caso, null, "ordem_enviada", papel, { valor });
  return { ok: true };
}
async function ordemAutorizada(caso: number, papel: Papel) {
  const o = await ordemDe(caso);
  if (!o) throw new ErroDemo(404, "Ordem inexistente.");
  if (papel === "protetico" || papel === "lab_b") {
    if (!pode(acessoLab(o, papel), { ordemId: o.id, laboratorioId: papel === "protetico" ? 1 : 2 }, Date.now())) throw new ErroDemo(404, "Ordem inexistente.");
  }
  return o;
}
export async function anotar(empresaId: number, papel: Papel, b: { fdi: number; texto: string; regiao?: string; vista?: Record<string, number>; propostaMargemDistalMm?: number; propostaMm?: number }) {
  exigir(papel, "protetico", "lab_b");
  const caso = await casoDemo(empresaId);
  const o = await ordemAutorizada(caso, papel);
  const i = interpretar(b.texto);
  const temProposta = b.propostaMargemDistalMm !== undefined || b.propostaMm !== undefined;
  if (i.tipo === "esclarecer" && !temProposta) throw new ErroDemo(422, `Pedido ambíguo: ${i.perguntas.join(" ")}`);
  const regiao = b.regiao ?? (i.tipo === "ajuste" ? i.regiao : null);
  // A proposta é validada já na anotação: região sem campo, medida fora do intervalo ou número inválido não viram nota aceitável.
  const prop = resolverProposta({ regiao, propostaMm: b.propostaMm, propostaMargemDistalMm: b.propostaMargemDistalMm });
  if (!prop.ok) throw new ErroDemo(prop.status, prop.mensagem);
  const proposta = prop.semProposta ? null : { regiao: prop.regiao, campo: prop.campo, valorMm: prop.valorMm };
  const nota = { em: new Date().toISOString(), fdi: b.fdi, regiao: proposta?.regiao ?? regiao, texto: b.texto, vista: b.vista ?? { azimute: 30, elevacao: 10, corte: 0.5 },
    // Campo antigo preservado (só distal) para as telas e notas já gravadas; o contrato geral é "proposta".
    propostaMargemDistalMm: proposta?.campo === "margemDistalMm" ? proposta.valorMm : null, proposta, interpretado: i };
  await db.execute(sql`UPDATE odonto4d_ordens SET anotacoes = anotacoes || ${JSON.stringify([nota])}::jsonb WHERE id=${o.id}`);
  await evento(db, caso, b.fdi, "anotacao_laboratorio", papel, { regiao: nota.regiao });
  return { ok: true, nota };
}
export async function devolver(empresaId: number, papel: Papel) {
  exigir(papel, "protetico");
  const caso = await casoDemo(empresaId); const o = await ordemAutorizada(caso, papel);
  await db.execute(sql`UPDATE odonto4d_ordens SET status='devolvida', historico = historico || ${JSON.stringify([{ em: new Date().toISOString(), evento: "devolvida" }])}::jsonb WHERE id=${o.id}`);
  await evento(db, caso, null, "devolucao", papel, {});
  return { ok: true };
}
export async function decidirAjuste(empresaId: number, papel: Papel, b: { decisao: "aceitar" | "pedir_ajuste"; notaIndice: number }) {
  exigir(papel, "dentista");
  const caso = await casoDemo(empresaId); const o = await ordemAutorizada(caso, papel);
  const nota = (o.anotacoes as any[])[b.notaIndice];
  if (!nota) throw new ErroDemo(404, "Anotação inexistente.");
  if (b.decisao === "pedir_ajuste") { await evento(db, caso, nota.fdi, "ajuste_recusado", papel, {}); return { ok: true }; }
  // Notas novas trazem "proposta"; notas antigas só têm a margem distal. As duas formas continuam valendo.
  const antiga = nota.propostaMargemDistalMm === null || nota.propostaMargemDistalMm === undefined ? null : { regiao: "distal", campo: "margemDistalMm", valorMm: Number(nota.propostaMargemDistalMm) };
  const proposta = (nota.proposta ?? antiga) as { regiao: string; campo: string; valorMm: number } | null;
  if (!proposta) throw new ErroDemo(422, "A anotação não traz medida proposta; peça esclarecimento ao laboratório. Nenhuma medida foi inventada.");
  // Reconferência na hora de decidir: o mapa região -> campo e os limites podem ter mudado desde a anotação.
  const def = CAMPO_POR_REGIAO[proposta.regiao];
  if (!def || def.campo !== proposta.campo) throw new ErroDemo(422, `A região "${proposta.regiao}" não tem campo aplicável no modelo atual da peça; nada foi alterado.`);
  const conf = resolverProposta({ regiao: proposta.regiao, propostaMm: proposta.valorMm });
  if (!conf.ok) throw new ErroDemo(conf.status, conf.mensagem);
  const c = await carregar(caso, empresaId);
  c.editar(nota.fdi, c.atual(nota.fdi).numero, { [proposta.campo]: proposta.valorMm }, "dentista (aceitou proposta do laboratório)", new Date().toISOString());
  await gravarPecas(caso, c, [nota.fdi], "proposta_laboratorio_aceita");
  await db.execute(sql`UPDATE odonto4d_ordens SET status='ajuste_aceito' WHERE id=${o.id}`);
  await evento(db, caso, nota.fdi, "ajuste_aceito", papel, { regiao: proposta.regiao, campo: proposta.campo, valorMm: proposta.valorMm, ...(proposta.campo === "margemDistalMm" ? { margemDistalMm: proposta.valorMm } : {}) });
  return { ok: true };
}
export async function revogarAcesso(empresaId: number, papel: Papel) {
  exigir(papel, "dentista", "gestor");
  const caso = await casoDemo(empresaId); const o = await ordemDe(caso);
  if (!o) throw new ErroDemo(404, "Ordem inexistente.");
  const g = acessoLab(o, "protetico"); revogar(g, Date.now());
  await db.execute(sql`UPDATE odonto4d_ordens SET revogada_em=now() WHERE id=${o.id}`);
  await evento(db, caso, null, "acesso_revogado", papel, {});
  return { ok: true };
}

// ---------- Pacote ----------
export async function pacote(empresaId: number, papel: Papel) {
  exigir(papel, "dentista", "protetico", "gestor");
  const caso = await casoDemo(empresaId);
  if (papel === "protetico") await ordemAutorizada(caso, papel);
  const c = await carregar(caso, empresaId);
  const ps = await q(db, sql`SELECT fdi FROM odonto4d_pecas WHERE caso_id=${caso} ORDER BY fdi`);
  const pecas = ps.map((p) => {
    const par = c.atual(p.fdi).parametros; const tris = malhaDaPeca(par); const r = analisar(tris); const v = validacaoTecnicaAutomatica(r);
    const lib = c.liberadaParaFabricacao(p.fdi);
    return { fdi: p.fdi, versao: c.atual(p.fdi).numero, relatorio: r, pendenciasTecnicas: v.pendencias, aprovacoes: lib, liberavelParaFabricacao: lib.ok && v.ok, stl: paraStlAscii(`lente_${p.fdi}_v${c.atual(p.fdi).numero}`, tris), glb: paraGlb(tris, `lente_${p.fdi}_v${c.atual(p.fdi).numero}`) };
  });
  const md = [`# Relatório de revisão — caso demonstrativo (SINTÉTICO)`, ``, `Geometria paramétrica simplificada (caixa), NÃO anatômica. Não liberada para fabricação real.`, ``,
    ...pecas.map((p) => `## Dente ${p.fdi} (versão ${p.versao})\n- Malha fechada: ${p.relatorio.fechada ? "sim" : "NÃO"}\n- Volume: ${p.relatorio.volumeMm3.toFixed(3).replace(".", ",")} mm³\n- Caixa (mm): ${p.relatorio.caixa.x.toFixed(2)} x ${p.relatorio.caixa.y.toFixed(2)} x ${p.relatorio.caixa.z.toFixed(2)}\n- Aprovações faltantes: ${p.aprovacoes.faltam.join(", ") || "nenhuma"}\n- Pendências: ${p.pendenciasTecnicas.join("; ") || "nenhuma"}\n- Liberável: ${p.liberavelParaFabricacao ? "sim" : "NÃO"}`)].join("\n");
  const sha = (x: string | Buffer) => createHash("sha256").update(x).digest("hex");
  const manifesto = { gerado: new Date().toISOString(), aviso: "Geometria paramétrica simplificada (caixa), NÃO anatômica; não liberada para fabricação real.", arquivos: pecas.flatMap((p) => [{ nome: `lente_${p.fdi}_v${p.versao}.stl`, bytes: p.stl.length, sha256: sha(p.stl) }, { nome: `lente_${p.fdi}_v${p.versao}.glb`, bytes: p.glb.length, sha256: sha(p.glb) }]) };
  return { pecas: pecas.map(({ stl, glb, ...r }) => ({ ...r, stlBytes: stl.length, glbBytes: glb.length })), markdown: md, manifesto, stl: Object.fromEntries(pecas.map((p) => [p.fdi, p.stl])), glb: Object.fromEntries(pecas.map((p) => [p.fdi, p.glb])) };
}

// ---------- Estado completo ----------
export async function estado(empresaId: number, papel: Papel) {
  const caso = await casoDemo(empresaId);
  await suspeitar(caso);
  const [cs] = await q(db, sql`SELECT * FROM odonto4d_casos WHERE id=${caso}`);
  let relatos = await q(db, sql`SELECT fdi, relato, tipo, data_aprox, material, evidencia, suspeita, suspeita_motivo, confirmacao, elegivel, autor, historico FROM odonto4d_relatos WHERE caso_id=${caso} ORDER BY fdi`);
  const c = await carregar(caso, empresaId);
  const pecas = (await q(db, sql`SELECT fdi, tipo FROM odonto4d_pecas WHERE caso_id=${caso} ORDER BY fdi`)).map((p) => {
    const ps = c.peca(p.fdi); const at = c.atual(p.fdi); const m = analisar(malhaDaPeca(at.parametros));
    return { fdi: p.fdi, tipo: p.tipo, versaoAtual: at.numero, versoes: ps.versoes, medidas: { volumeMm3: m.volumeMm3, fechada: m.fechada, caixa: m.caixa }, liberacao: c.liberadaParaFabricacao(p.fdi), fabricacao: conferirFabricacao(at.parametros) };
  });
  let ordem: Linha | null = await ordemDe(caso);
  if ((papel === "protetico" || papel === "lab_b") && ordem) { try { await ordemAutorizada(caso, papel); } catch { ordem = null; } }
  if (papel === "paciente") ordem = ordem ? { id: ordem.id, status: ordem.status } : null;
  const carteiras = await q(db, sql`SELECT id, dono, saldo, reservado, limite_por_profissional FROM odonto4d_carteiras WHERE caso_id=${caso} ORDER BY id`);
  const visiveis = papel === "gestor" ? carteiras : carteiras.filter((w) => ({ paciente: ["paciente"], dentista: ["dentista", "clinica"], protetico: ["protetico", "laboratorio"], lab_b: [] } as any)[papel]?.includes(w.dono));
  const extrato = await q(db, sql`SELECT l.operacao, l.tipo, l.valor, l.em, w.dono FROM odonto4d_lancamentos l JOIN odonto4d_carteiras w ON w.id=l.carteira_id WHERE l.caso_id=${caso} ORDER BY l.id DESC LIMIT 40`);
  const eventos = await q(db, sql`SELECT fdi, tipo, papel, detalhe, em FROM odonto4d_eventos WHERE caso_id=${caso} ORDER BY id`);
  const ex = ordem && (papel === "gestor" || papel === "dentista" || papel === "protetico") ? calcularExtrato(Array(Math.max(1, pecas.length)).fill(ordem.valor_centavos / Math.max(1, pecas.length)), REGRA) : null;
  const evs: EventoPeca[] = [];
  const dono = (papel === "gestor") ? {
    custos: Object.entries(CUSTO_OPERACAO).map(([k, v]) => ({ operacao: k, rotulo: v.rotulo, creditos: v.creditos, custoRealCentavos: v.custoRealCentavos, preco200Centavos: v.custoRealCentavos * 3, preco300Centavos: v.custoRealCentavos * 4 })),
    pacoteSimulado: { creditos: 100, precoCentavos: 1000, custoCentavos: 333, acrescimoPadraoPercentual: 200, observacao: "Custo de R$ 10,00 vira preço de R$ 30,00 com acréscimo de 200%. Valores de exemplo editáveis; sem cobrança real." },
    consumoLiquidado: extrato.filter((e) => e.tipo === "liquidacao").reduce((a, e) => a + e.valor, 0),
  } : null;
  const liqs = await q(db, sql`SELECT resultado, em FROM odonto4d_lancamentos WHERE caso_id=${caso} AND tipo='liquidacao' ORDER BY id`);
  const revisoesIA: { fdi: number; observacoes: any[]; medicao: any }[] = [];
  for (const l of liqs) for (const [fdi, r] of Object.entries((l.resultado?.revisoes ?? {}) as Record<string, RevisaoIA>)) revisoesIA.push({ fdi: Number(fdi), observacoes: r.observacoes, medicao: r.medicao });
  const medidoIA = { chamadasReais: revisoesIA.length, tokensEntrada: revisoesIA.reduce((a, r) => a + r.medicao.tokensEntrada, 0), tokensSaida: revisoesIA.reduce((a, r) => a + r.medicao.tokensSaida, 0), latenciaMediaMs: revisoesIA.length ? Math.round(revisoesIA.reduce((a, r) => a + r.medicao.latenciaMs, 0) / revisoesIA.length) : null, modelos: [...new Set(revisoesIA.map((r) => r.medicao.modelo))] };
  void evs; void metricas;
  return { casoId: caso, etapa: cs!.etapa, paciente: cs!.paciente, papel, dentesSorriso: DENTES_SORRISO, relatos: papel === "lab_b" || papel === "protetico" ? [] : relatos, pecas: papel === "lab_b" ? [] : pecas, ordem, extratoMonetario: ex, regraMonetizacao: REGRA, carteiras: visiveis, extrato: papel === "lab_b" ? [] : extrato, eventos: papel === "lab_b" ? [] : eventos, custoOperacoes: CUSTO_OPERACAO, dono, revisoesIA: papel === "lab_b" ? [] : revisoesIA, medidoIA: papel === "lab_b" ? null : medidoIA,
    transparencia: { ia: revisoesIA.length ? `REAL nas revisões de parâmetros (${medidoIA.modelos.join(", ")}; texto estruturado sem imagem; tokens e latência medidos). A suspeita de lente prévia e a proposta de geometria continuam SIMULADAS. Preço por token não verificado: custo em reais não calculado.` : "SIMULADA: nenhuma chamada a modelo foi feita nesta demonstração", geometria: "paramétrica simplificada (caixa); geometria anatômica do DRESTEVES ainda não portada", movimentoMandibular: "NÃO DISPONÍVEL: sem registro de captura; não há simulação inventada", tomografia: "NÃO DISPONÍVEL", cobranca: "nenhuma cobrança real" } };
}

// ---------- Cotação entre laboratórios (fictícios) ----------
export async function cotar(empresaId: number, papel: Papel) {
  exigir(papel, "dentista", "gestor");
  const caso = await casoDemo(empresaId);
  const ps = await q(db, sql`SELECT p.fdi, v.parametros->>'material' AS material FROM odonto4d_pecas p JOIN LATERAL (SELECT parametros FROM odonto4d_versoes WHERE peca_id=p.id ORDER BY numero DESC LIMIT 1) v ON true WHERE p.caso_id=${caso} ORDER BY p.fdi`);
  if (!ps.length) throw new ErroDemo(409, "Não há peças para cotar.");
  return Object.entries(LABS).map(([id, L]) => {
    const incompativeis = ps.filter((p) => !L.materiais.includes(p.material)).map((p) => p.fdi as number);
    const pecas = ps.length;
    return { lab: id, nome: L.nome, atende: incompativeis.length === 0, motivo: incompativeis.length ? `Não trabalha com o material das peças ${incompativeis.join(", ")}.` : null,
      totalCentavos: pecas * L.precoPorPecaCentavos, prazoDias: L.prazoDias + Math.max(0, Math.ceil(pecas / L.capacidadeDia) - 1), observacao: "Tabela fictícia de demonstração; não é cotação real." };
  });
}

// ---------- Planos recorrentes, renovação, estorno ----------
export async function assinarPlano(empresaId: number, papel: Papel, nivel: string) {
  exigir(papel, "dentista");
  const N = NIVEIS[nivel]; if (!N) throw new ErroDemo(400, "Nível desconhecido.");
  const caso = await casoDemo(empresaId);
  await db.execute(sql`UPDATE odonto4d_planos SET ativo=false, cancelado_em=now() WHERE caso_id=${caso} AND ativo`);
  await db.execute(sql`INSERT INTO odonto4d_planos (caso_id, nivel, creditos_mes, preco_centavos) VALUES (${caso}, ${nivel}, ${N.creditosMes}, ${N.precoCentavos})`);
  await evento(db, caso, null, "plano_assinado", papel, { nivel });
  return { ok: true, observacao: "Assinatura de demonstração: nenhuma cobrança real." };
}
export async function renovarPlano(empresaId: number, papel: Papel, competencia: string) {
  exigir(papel, "dentista", "gestor");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) throw new ErroDemo(400, "Competência inválida (use AAAA-MM).");
  const caso = await casoDemo(empresaId);
  const [pl] = await q(db, sql`SELECT id, nivel, creditos_mes FROM odonto4d_planos WHERE caso_id=${caso} AND ativo`);
  if (!pl) throw new ErroDemo(409, "Não há plano ativo.");
  return db.transaction(async (tx) => {
    const [w] = await q(tx, sql`SELECT id FROM odonto4d_carteiras WHERE caso_id=${caso} AND dono='dentista' FOR UPDATE`);
    const chave = `renovacao:${caso}:${pl.id}:${competencia}`;
    const [ja] = await q(tx, sql`SELECT 1 FROM odonto4d_lancamentos WHERE chave=${chave}`);
    if (ja) return { ok: true, concedido: 0, motivo: "Competência já renovada; nada foi duplicado." };
    await tx.execute(sql`UPDATE odonto4d_carteiras SET saldo = saldo + ${pl.creditos_mes} WHERE id=${w!.id}`);
    await tx.execute(sql`INSERT INTO odonto4d_lancamentos (carteira_id, caso_id, operacao, tipo, valor, chave) VALUES (${w!.id}, ${caso}, 'renovacao_plano', 'concessao', ${pl.creditos_mes}, ${chave})`);
    return { ok: true, concedido: pl.creditos_mes as number, motivo: null };
  });
}
export async function cancelarPlano(empresaId: number, papel: Papel) {
  exigir(papel, "dentista");
  const caso = await casoDemo(empresaId);
  const r = await q(db, sql`UPDATE odonto4d_planos SET ativo=false, cancelado_em=now() WHERE caso_id=${caso} AND ativo RETURNING id`);
  if (!r.length) throw new ErroDemo(409, "Não há plano ativo.");
  await evento(db, caso, null, "plano_cancelado", papel, {});
  return { ok: true, observacao: "Créditos já concedidos permanecem; sem cobrança futura." };
}
/** Estorno/refação: devolve ao dentista os créditos de UMA liquidação, no máximo uma vez. */
export async function estornar(empresaId: number, papel: Papel, chaveOperacao: string, motivo: string) {
  exigir(papel, "dentista", "gestor");
  if (!motivo.trim()) throw new ErroDemo(400, "Informe o motivo do estorno.");
  const caso = await casoDemo(empresaId);
  return db.transaction((tx) => estornarNoTx(tx, caso, chaveOperacao, motivo));
}
/** Corpo do estorno dentro de uma transação já aberta (usado também pela refação, para que tudo valha junto ou nada valha). */
export async function estornarNoTx(tx: any, caso: number, chaveOperacao: string, motivo: string) {
  const [liq] = await q(tx, sql`SELECT carteira_id, valor, operacao FROM odonto4d_lancamentos WHERE caso_id=${caso} AND chave=${"liquidacao:" + chaveOperacao}`);
  if (!liq) throw new ErroDemo(404, "Operação liquidada inexistente.");
  await q(tx, sql`SELECT id FROM odonto4d_carteiras WHERE id=${liq.carteira_id} FOR UPDATE`);
  const ch = `estorno:${chaveOperacao}`;
  const [ja] = await q(tx, sql`SELECT 1 FROM odonto4d_lancamentos WHERE chave=${ch}`);
  if (ja) throw new ErroDemo(409, "Esta operação já foi estornada.");
  await tx.execute(sql`UPDATE odonto4d_carteiras SET saldo = saldo + ${liq.valor} WHERE id=${liq.carteira_id}`);
  await tx.execute(sql`INSERT INTO odonto4d_lancamentos (carteira_id, caso_id, operacao, tipo, valor, chave, resultado) VALUES (${liq.carteira_id}, ${caso}, ${liq.operacao}, 'estorno', ${liq.valor}, ${ch}, ${JSON.stringify({ motivo })}::jsonb)`);
  return { ok: true, devolvido: liq.valor as number };
}

// ---------- Anotação por áudio (gravada no navegador; SEM transcrição automática) ----------
export const AUDIO_MAX_BYTES = 300_000;
export async function anotarAudio(empresaId: number, papel: Papel, b: { fdi: number; mime: string; base64: string; regiao?: string; vista?: Record<string, number> }) {
  exigir(papel, "protetico", "lab_b");
  if (!/^audio\/(webm|ogg|mp4|mpeg|wav)(;.*)?$/.test(b.mime)) throw new ErroDemo(415, "Formato de áudio não aceito.");
  const bytes = Buffer.from(b.base64, "base64");
  if (!bytes.length) throw new ErroDemo(400, "Áudio vazio.");
  if (bytes.length > AUDIO_MAX_BYTES) throw new ErroDemo(413, `Áudio maior que ${AUDIO_MAX_BYTES / 1000} KB.`);
  const caso = await casoDemo(empresaId);
  const o = await ordemAutorizada(caso, papel);
  const nota = { em: new Date().toISOString(), fdi: b.fdi, regiao: b.regiao ?? null, texto: "(anotação em áudio, sem transcrição automática)", audio: { mime: b.mime, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), base64: b.base64 }, vista: b.vista ?? { azimute: 30, elevacao: 10, corte: 0.5 }, propostaMargemDistalMm: null, interpretado: { tipo: "audio" } };
  await db.execute(sql`UPDATE odonto4d_ordens SET anotacoes = anotacoes || ${JSON.stringify([nota])}::jsonb WHERE id=${o.id}`);
  await evento(db, caso, b.fdi, "anotacao_audio", papel, { bytes: bytes.length });
  return { ok: true };
}
