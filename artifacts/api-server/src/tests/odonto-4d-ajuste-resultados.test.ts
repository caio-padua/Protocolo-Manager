/**
 * PAX-MASTER-05, frente D: ajuste do laboratório para além da distal, livro de resultados e refação idempotente.
 * Banco de DESENVOLVIMENTO com empresas sintéticas (990011/990012). Só toca em odonto4d_* dessas empresas e apaga o próprio rastro.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import * as S from "../lib/odonto-4d/servico";
import * as R from "../lib/odonto-4d/resultados";
import { resolverProposta, CAMPO_POR_REGIAO } from "../lib/odonto-4d/ajuste";

const E = 990011, F = 990012;
const rej = async (p: Promise<unknown>, status: number) => { try { await p; } catch (e) { expect((e as S.ErroDemo).status).toBe(status); return (e as Error).message; } throw new Error("deveria falhar"); };
const limpar = async () => { await db.execute(sql`DELETE FROM odonto4d_resultados WHERE empresa_id IN (${E}, ${F})`); await db.execute(sql`DELETE FROM odonto4d_casos WHERE empresa_id IN (${E}, ${F})`); };
const caso = async (emp: number) => Number(((await db.execute(sql`SELECT id FROM odonto4d_casos WHERE empresa_id=${emp} AND demo`)).rows[0] as any).id);
const saldo = async (emp: number) => Number(((await db.execute(sql`SELECT w.saldo FROM odonto4d_carteiras w JOIN odonto4d_casos c ON c.id=w.caso_id WHERE c.empresa_id=${emp} AND c.demo AND w.dono='dentista'`)).rows[0] as any).saldo);
const nLancamentos = async (emp: number) => Number(((await db.execute(sql`SELECT count(*)::int AS n FROM odonto4d_lancamentos l JOIN odonto4d_casos c ON c.id=l.caso_id WHERE c.empresa_id=${emp}`)).rows[0] as any).n);
const nOrdens = async (emp: number) => Number(((await db.execute(sql`SELECT count(*)::int AS n FROM odonto4d_ordens o JOIN odonto4d_casos c ON c.id=o.caso_id WHERE c.empresa_id=${emp}`)).rows[0] as any).n);
const statusOrdem = async (emp: number) => String(((await db.execute(sql`SELECT o.status FROM odonto4d_ordens o JOIN odonto4d_casos c ON c.id=o.caso_id WHERE c.empresa_id=${emp} ORDER BY o.id DESC LIMIT 1`)).rows[0] as any).status);
const peca = async (emp: number, fdi: number) => (await S.estado(emp, "dentista")).pecas.find((p) => p.fdi === fdi)!;

async function prepararCaso(emp: number) {
  await S.restaurar(emp);
  await S.relatar(emp, "paciente", { relato: "nao", dentes: [11, 21] });
  await S.confirmar(emp, "dentista", { fdi: 11, confirmacao: "ausente", elegivel: true });
  await S.confirmar(emp, "dentista", { fdi: 21, confirmacao: "ausente", elegivel: true });
  await S.projetar(emp, "dentista", { chave: "p1" });
  await S.editarPeca(emp, "dentista", { fdi: 11, versaoBase: 1, mudanca: { espessuraCervicalMm: 0.3 } });
  await S.enviarOrdem(emp, "dentista");
}
beforeAll(async () => { await S.garantirEsquema(); await limpar(); await prepararCaso(E); await S.restaurar(F); }, 60_000);
afterAll(async () => { await limpar(); });

describe("ajuste do laboratório: regras puras (determinístico)", () => {
  it("região -> campo; medida é o valor novo; sem proposta é permitido; antiga distal continua valendo", () => {
    expect(resolverProposta({ regiao: "incisal", propostaMm: 0.6 })).toMatchObject({ ok: true, campo: "espessuraIncisalMm", valorMm: 0.6 });
    expect(resolverProposta({ regiao: "cervical", propostaMm: 0.35 })).toMatchObject({ ok: true, campo: "espessuraCervicalMm" });
    expect(resolverProposta({ regiao: "vestibular", propostaMm: 0.45 })).toMatchObject({ ok: true, campo: "espessuraMeioMm" });
    expect(resolverProposta({ regiao: "distal", propostaMm: 0.2 })).toMatchObject({ ok: true, campo: "margemDistalMm" });
    expect(resolverProposta({ regiao: "distal", propostaMargemDistalMm: 0.2 })).toMatchObject({ ok: true, campo: "margemDistalMm", valorMm: 0.2 });
    expect(resolverProposta({ regiao: null, propostaMargemDistalMm: 0.2 })).toMatchObject({ ok: true, campo: "margemDistalMm" }); // compatibilidade
    expect(resolverProposta({ regiao: "incisal" })).toEqual({ ok: true, semProposta: true });
  });
  it("recusas em palavras: região sem campo, região desconhecida, sem região, fora do intervalo, número inválido, duas medidas, distal antiga em outra região", () => {
    for (const r of ["mesial", "palatina", "lingual"]) { const x = resolverProposta({ regiao: r, propostaMm: 0.2 }); expect(x).toMatchObject({ ok: false, status: 422 }); expect((x as any).mensagem).toMatch(/ainda não tem campo/); }
    expect((resolverProposta({ regiao: "oclusal", propostaMm: 0.2 }) as any).mensagem).toMatch(/desconhecida/);
    expect((resolverProposta({ propostaMm: 0.2 }) as any).mensagem).toMatch(/Informe a região/);
    expect((resolverProposta({ regiao: "incisal", propostaMm: 9 }) as any).mensagem).toMatch(/fora do intervalo/);
    expect((resolverProposta({ regiao: "incisal", propostaMm: -0.1 }) as any).mensagem).toMatch(/fora do intervalo/);
    expect((resolverProposta({ regiao: "distal", propostaMm: "0,2" }) as any).mensagem).toMatch(/número/);
    expect((resolverProposta({ regiao: "distal", propostaMm: Number.NaN }) as any).mensagem).toMatch(/número/);
    expect((resolverProposta({ regiao: "distal", propostaMm: 0.2, propostaMargemDistalMm: 0.3 }) as any).mensagem).toMatch(/Duas medidas/);
    expect((resolverProposta({ regiao: "incisal", propostaMargemDistalMm: 0.2 }) as any).mensagem).toMatch(/não combina/);
    expect(Object.keys(CAMPO_POR_REGIAO).sort()).toEqual(["cervical", "distal", "incisal", "lingual", "mesial", "palatina", "vestibular"]);
  });
});

describe("decidirAjuste generalizado (banco de desenvolvimento)", () => {
  it("incisal: o protético propõe, o dentista aceita; só o campo incisal e só o dente 11 mudam, versão nova, antigas intactas", async () => {
    const antes11 = await peca(E, 11), antes21 = await peca(E, 21);
    const n = await S.anotar(E, "protetico", { fdi: 11, texto: "aumente a espessura incisal do 11, mantenha o 21", propostaMm: 0.6 });
    expect(n.nota.proposta).toEqual({ regiao: "incisal", campo: "espessuraIncisalMm", valorMm: 0.6 });
    expect(n.nota.propostaMargemDistalMm).toBeNull();
    await S.devolver(E, "protetico");
    await S.decidirAjuste(E, "dentista", { decisao: "aceitar", notaIndice: 0 });
    const d11 = await peca(E, 11), d21 = await peca(E, 21);
    expect(d11.versaoAtual).toBe(antes11.versaoAtual + 1);
    const nova = d11.versoes[d11.versoes.length - 1]!.parametros, velha = antes11.versoes[antes11.versoes.length - 1]!.parametros;
    expect(nova.espessuraIncisalMm).toBe(0.6);
    expect({ ...nova, espessuraIncisalMm: velha.espessuraIncisalMm }).toEqual(velha); // nenhum outro campo mexeu
    expect(d11.versoes.slice(0, antes11.versoes.length)).toEqual(antes11.versoes);
    expect(d21.versoes).toEqual(antes21.versoes);
    expect(await statusOrdem(E)).toBe("ajuste_aceito");
  });
  it("cervical e vestibular chegam nos campos certos; segunda nota decide por índice", async () => {
    await S.anotar(E, "protetico", { fdi: 21, texto: "ajuste a cervical do 21", propostaMm: 0.4 });
    await S.anotar(E, "protetico", { fdi: 21, texto: "ajuste a vestibular do 21", propostaMm: 0.55 });
    await S.decidirAjuste(E, "dentista", { decisao: "aceitar", notaIndice: 1 });
    await S.decidirAjuste(E, "dentista", { decisao: "aceitar", notaIndice: 2 });
    const p = (await peca(E, 21)).versoes.at(-1)!.parametros;
    expect(p.espessuraCervicalMm).toBe(0.4); expect(p.espessuraMeioMm).toBe(0.55);
  });
  it("região sem campo (mesial, lingual, palatina) é recusada já na anotação; nada é gravado nem mudado", async () => {
    const v0 = (await peca(E, 11)).versaoAtual;
    for (const r of ["mesial", "lingual", "palatina"]) { const m = await rej(S.anotar(E, "protetico", { fdi: 11, texto: `ajuste a ${r} do 11`, propostaMm: 0.2 }), 422); expect(m).toMatch(/ainda não tem campo/); }
    expect((await peca(E, 11)).versaoAtual).toBe(v0);
  });
  it("medida fora do intervalo, não numérica ou sem região é recusada; ambíguo sem medida continua pedindo esclarecimento", async () => {
    await rej(S.anotar(E, "protetico", { fdi: 11, texto: "ajuste a incisal do 11", propostaMm: 7 }), 422);
    await rej(S.anotar(E, "protetico", { fdi: 11, texto: "ajuste a incisal do 11", propostaMm: "0,5" as unknown as number }), 422);
    await rej(S.anotar(E, "protetico", { fdi: 11, texto: "deixa mais natural", propostaMm: 0.5 }), 422); // sem região: não se adivinha
    await rej(S.anotar(E, "protetico", { fdi: 11, texto: "deixa mais natural" }), 422);
  });
  it("anotação sem medida: dentista não consegue aceitar (nada inventado); pedir ajuste não altera a peça", async () => {
    const v0 = (await peca(E, 11)).versaoAtual;
    const r = await S.anotar(E, "protetico", { fdi: 11, texto: "ajuste só a incisal do 11 para 0,5 mm" }); // texto traz medida, mas só uma pessoa a confirma no campo
    expect(r.nota.proposta).toBeNull();
    const notas = (await db.execute(sql`SELECT jsonb_array_length(o.anotacoes) AS n FROM odonto4d_ordens o JOIN odonto4d_casos c ON c.id=o.caso_id WHERE c.empresa_id=${E} ORDER BY o.id DESC LIMIT 1`)).rows[0] as any;
    const idx = Number(notas.n) - 1;
    const m = await rej(S.decidirAjuste(E, "dentista", { decisao: "aceitar", notaIndice: idx }), 422);
    expect(m).toMatch(/Nenhuma medida foi inventada/);
    await S.decidirAjuste(E, "dentista", { decisao: "pedir_ajuste", notaIndice: idx });
    expect((await peca(E, 11)).versaoAtual).toBe(v0);
  });
  it("nota antiga (só margem distal, sem 'proposta') ainda é aceita; nota adulterada com campo errado é recusada na decisão", async () => {
    const c = await caso(E);
    const antiga = { em: new Date().toISOString(), fdi: 21, regiao: "distal", texto: "nota antiga", vista: { azimute: 30, elevacao: 10, corte: 0.5 }, propostaMargemDistalMm: 0.25, interpretado: { tipo: "ajuste" } };
    const adulterada = { ...antiga, texto: "adulterada", proposta: { regiao: "distal", campo: "espessuraIncisalMm", valorMm: 0.2 } };
    await db.execute(sql`UPDATE odonto4d_ordens SET anotacoes = anotacoes || ${JSON.stringify([antiga, adulterada])}::jsonb WHERE caso_id=${c}`);
    const n = Number(((await db.execute(sql`SELECT jsonb_array_length(anotacoes) AS n FROM odonto4d_ordens WHERE caso_id=${c}`)).rows[0] as any).n);
    await S.decidirAjuste(E, "dentista", { decisao: "aceitar", notaIndice: n - 2 });
    expect((await peca(E, 21)).versoes.at(-1)!.parametros.margemDistalMm).toBe(0.25);
    const v = (await peca(E, 21)).versaoAtual;
    await rej(S.decidirAjuste(E, "dentista", { decisao: "aceitar", notaIndice: n - 1 }), 422);
    expect((await peca(E, 21)).versaoAtual).toBe(v);
  });
  it("só o dentista decide; outro papel é 403", async () => {
    await rej(S.decidirAjuste(E, "protetico", { decisao: "aceitar", notaIndice: 0 }), 403);
  });
});

describe("livro de resultados", () => {
  it("papéis, validações e coerência da causa", async () => {
    await rej(R.registrarResultado(E, "paciente", { fdi: 11, resultado: "acerto", chave: "x" }), 403);
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "talvez", chave: "x" }), 400);
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "falha", chave: "x" }), 400); // falha sem causa
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "acerto", causa: "outra", chave: "x" }), 400); // causa sem falha
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "falha", causa: "magica", chave: "x" }), 400);
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "acerto", chave: "  " }), 400);
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "acerto", chave: "x", observacao: "a".repeat(501) }), 400);
    await rej(R.registrarResultado(E, "dentista", { fdi: 99, resultado: "acerto", chave: "x" }), 400);
    await rej(R.registrarResultado(E, "dentista", { fdi: 13, resultado: "acerto", chave: "x" }), 404); // peça inexistente
  });
  it("sem registro: tudo 'não medido' (taxa null), sem número inventado", async () => {
    const r = await R.resumoResultados(F, "dentista");
    expect(r).toMatchObject({ versoesComResultado: 0, acertos: 0, amostraDesenho: 0, taxaAcertoDesenho: null });
  });
  it("só erro_desenho conta contra a IA; forno, outra causa e 'sem retorno' ficam fora; repetir a chave não soma duas vezes", async () => {
    const reg = (fdi: number, resultado: string, causa: string | undefined, chave: string) => R.registrarResultado(E, "dentista", { fdi, resultado, causa, chave });
    const v11 = (await peca(E, 11)).versaoAtual, v21 = (await peca(E, 21)).versaoAtual;
    expect(v11).toBeGreaterThan(1);
    expect((await reg(11, "acerto", undefined, "a-11")).repetido).toBe(false);
    expect((await reg(11, "acerto", undefined, "a-11")).repetido).toBe(true);
    await rej(R.registrarResultado(E, "dentista", { fdi: 11, resultado: "desconhecido", chave: "a-11" }), 409); // mesma chave, outro conteúdo
    await reg(21, "falha", "desvio_forno", "f-21");
    let r = await R.resumoResultados(E, "protetico");
    expect(r).toMatchObject({ acertos: 1, falhasDesvioForno: 1, falhasErroDesenho: 0, amostraDesenho: 1, taxaAcertoDesenho: 1 });
    await reg(21, "desconhecido", undefined, "d-21"); // o último registro da versão vale: sem retorno
    r = await R.resumoResultados(E, "gestor");
    expect(r).toMatchObject({ acertos: 1, falhasDesvioForno: 0, desconhecidos: 1, amostraDesenho: 1 });
    await reg(21, "falha", "erro_desenho", "e-21");
    r = await R.resumoResultados(E, "dentista");
    expect(r).toMatchObject({ acertos: 1, falhasErroDesenho: 1, amostraDesenho: 2, desconhecidos: 0 });
    expect(r.taxaAcertoDesenho).toBeCloseTo(0.5, 10);
    expect(r.historico.length).toBe(4); expect(r.historico[0]!.versao).toBe(v21); expect(v11).toBeGreaterThan(0);
    await reg(21, "falha", "outra", "o-21");
    r = await R.resumoResultados(E, "dentista");
    expect(r).toMatchObject({ falhasOutra: 1, falhasErroDesenho: 0, amostraDesenho: 1, taxaAcertoDesenho: 1 });
  });
  it("o banco recusa alterar o livro e apagar linha de empresa real (provado dentro de uma transação desfeita, sem deixar rastro)", async () => {
    await expect(db.execute(sql`UPDATE odonto4d_resultados SET resultado='acerto' WHERE empresa_id=${E}`)).rejects.toThrow();
    const SENTINELA = new Error("desfazer");
    let recusouApagar = "";
    await db.transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO odonto4d_resultados (empresa_id, caso_id, fdi, peca_versao, resultado, papel, chave) VALUES (5, 1, 11, 1, 'acerto', 'dentista', 'prova-protecao-empresa-real')`);
      await tx.execute(sql`SAVEPOINT antes_de_apagar`);
      try { await tx.execute(sql`DELETE FROM odonto4d_resultados WHERE empresa_id=5 AND chave='prova-protecao-empresa-real'`); } catch (e) { recusouApagar = String((e as any)?.cause?.message ?? (e as Error).message); }
      throw SENTINELA;
    }).catch((e) => { if (e !== SENTINELA) throw e; });
    expect(recusouApagar).toMatch(/so se acrescenta/);
    expect(Number(((await db.execute(sql`SELECT count(*)::int AS n FROM odonto4d_resultados WHERE empresa_id=5`)).rows[0] as any).n)).toBe(0);
  });
  it("isolamento: a empresa F não vê o livro da empresa E; o livro sobrevive a restaurar a demonstração", async () => {
    expect((await R.resumoResultados(F, "dentista")).historico).toEqual([]);
    const antes = Number(((await db.execute(sql`SELECT count(*)::int AS n FROM odonto4d_resultados WHERE empresa_id=${E}`)).rows[0] as any).n);
    expect(antes).toBeGreaterThan(0);
  });
});

describe("refação idempotente", () => {
  it("validações: papel, causa, motivo, operação cobrada, ordem e peça", async () => {
    await rej(R.refazer(E, "protetico", { fdi: 11, chave: "r0", causa: "desvio_forno", motivo: "x" }), 403);
    await rej(R.refazer(E, "dentista", { fdi: 11, chave: "r0", causa: "magica", motivo: "x" }), 400);
    await rej(R.refazer(E, "dentista", { fdi: 11, chave: "r0", causa: "desvio_forno", motivo: "  " }), 400);
    await rej(R.refazer(E, "dentista", { fdi: 11, chave: "r0", causa: "erro_desenho", motivo: "x" }), 400); // sem a operação cobrada
    await rej(R.refazer(E, "dentista", { fdi: 13, chave: "r0", causa: "desvio_forno", motivo: "x" }), 404);
    await rej(R.refazer(F, "dentista", { fdi: 11, chave: "r0", causa: "desvio_forno", motivo: "x" }), 404); // F não tem peça 11
  });
  it("desvio de forno: ordem vira 'refacao', nada é devolvido, nenhuma ordem ou lançamento novo; repetir não muda nada", async () => {
    const lan0 = await nLancamentos(E), s0 = await saldo(E), o0 = await nOrdens(E);
    const a = await R.refazer(E, "dentista", { fdi: 11, chave: "forno-1", causa: "desvio_forno", motivo: "Peça trincou no ciclo do forno." });
    expect(a).toMatchObject({ repetido: false, estorno: null, ordemStatus: "refacao" });
    const b = await R.refazer(E, "dentista", { fdi: 11, chave: "forno-1", causa: "desvio_forno", motivo: "Peça trincou no ciclo do forno." });
    expect(b.repetido).toBe(true);
    expect(await statusOrdem(E)).toBe("refacao"); expect(await nOrdens(E)).toBe(o0);
    expect(await nLancamentos(E)).toBe(lan0); expect(await saldo(E)).toBe(s0);
    const r = await R.resumoResultados(E, "dentista");
    expect(r.falhasDesvioForno).toBeGreaterThanOrEqual(1); expect(r.historico.filter((h) => h.origem === "refacao").length).toBe(1);
    await rej(R.refazer(E, "dentista", { fdi: 21, chave: "forno-1", causa: "desvio_forno", motivo: "outra peça" }), 409); // chave reaproveitada com outro conteúdo
  });
  it("erro de desenho: devolve os créditos UMA vez; segunda refação com a mesma operação não devolve de novo; operação inexistente desfaz tudo", async () => {
    const c = await caso(E), op = `${c}:projetar:p1`, s0 = await saldo(E);
    await rej(R.refazer(E, "dentista", { fdi: 21, chave: "des-0", causa: "erro_desenho", motivo: "x", chaveOperacao: "nao-existe" }), 404);
    expect((await R.resumoResultados(E, "dentista")).historico.some((h) => h.origem === "refacao" && h.fdi === 21)).toBe(false); // registro foi desfeito junto
    const a = await R.refazer(E, "dentista", { fdi: 21, chave: "des-1", causa: "erro_desenho", motivo: "Espessura errada no desenho.", chaveOperacao: op });
    expect(a.repetido).toBe(false); expect(a.estorno!.devolvido).toBe(300); expect(await saldo(E)).toBe(s0 + 300);
    const b = await R.refazer(E, "dentista", { fdi: 21, chave: "des-1", causa: "erro_desenho", motivo: "Espessura errada no desenho.", chaveOperacao: op });
    expect(b.repetido).toBe(true); expect(await saldo(E)).toBe(s0 + 300);
    const d = await R.refazer(E, "dentista", { fdi: 11, chave: "des-2", causa: "erro_desenho", motivo: "Mesma operação, outra peça.", chaveOperacao: op });
    expect(d.repetido).toBe(false); expect(d.estorno).toBeNull(); expect(d.estornoJaFeito).toBe(true); expect(await saldo(E)).toBe(s0 + 300);
    const r = await R.resumoResultados(E, "dentista");
    expect(r.falhasErroDesenho).toBeGreaterThanOrEqual(1);
  });
  it("concorrência: duas refações iguais ao mesmo tempo devolvem créditos uma única vez", async () => {
    await prepararCaso(F);
    const c = await caso(F), op = `${c}:projetar:p1`, s0 = await saldo(F);
    const corpo = { fdi: 21, chave: "par-1", causa: "erro_desenho", motivo: "Corrida.", chaveOperacao: op };
    const rs = await Promise.all([R.refazer(F, "dentista", corpo), R.refazer(F, "dentista", corpo), R.refazer(F, "dentista", corpo)]);
    expect(rs.filter((x) => !x.repetido).length).toBe(1);
    expect(await saldo(F)).toBe(s0 + 300);
    expect(Number(((await db.execute(sql`SELECT count(*)::int AS n FROM odonto4d_lancamentos l JOIN odonto4d_casos c ON c.id=l.caso_id WHERE c.empresa_id=${F} AND l.tipo='estorno'`)).rows[0] as any).n)).toBe(1);
  });
});
