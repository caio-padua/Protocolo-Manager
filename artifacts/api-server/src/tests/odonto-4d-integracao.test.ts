/**
 * PAX Odonto 4D — integração com o banco de DESENVOLVIMENTO usando empresas sintéticas (ids 990001/990002).
 * Só toca em odonto4d_* dessas empresas; apaga o próprio rastro no fim. Sem IA real, sem cobrança real.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import * as S from "../lib/odonto-4d/servico";

const A = 990001, B = 990002;
const rej = async (p: Promise<unknown>, status: number) => { try { await p; } catch (e) { expect((e as S.ErroDemo).status).toBe(status); return (e as Error).message; } throw new Error("deveria falhar"); };
const carteira = async (emp: number, dono: string) => {
  const r = await db.execute(sql`SELECT w.saldo, w.reservado FROM odonto4d_carteiras w JOIN odonto4d_casos c ON c.id=w.caso_id WHERE c.empresa_id=${emp} AND c.demo AND w.dono=${dono}`);
  return r.rows[0] as { saldo: number; reservado: number };
};
const limpar = async () => { await db.execute(sql`DELETE FROM odonto4d_casos WHERE empresa_id IN (${A}, ${B})`); };
beforeAll(async () => { await S.garantirEsquema(); await limpar(); await S.restaurar(A); await S.restaurar(B); });
afterAll(async () => { await limpar(); });

describe("créditos", () => {
  it("carteira do dentista nasce com 10.000, uma única vez, sem duplicar ao recarregar", async () => {
    expect((await carteira(A, "dentista")).saldo).toBe(10000);
    await S.estado(A, "dentista"); await S.estado(A, "dentista");
    expect((await carteira(A, "dentista")).saldo).toBe(10000);
    const n = await db.execute(sql`SELECT count(*)::int AS n FROM odonto4d_lancamentos l JOIN odonto4d_casos c ON c.id=l.caso_id WHERE c.empresa_id=${A} AND l.tipo='concessao'`);
    expect((n.rows[0] as any).n).toBe(1);
  });
  it("saldo insuficiente bloqueia ANTES do motor; falha libera a reserva; sucesso liquida uma vez; repetição não cobra", async () => {
    const [{ id: caso }] = (await db.execute(sql`SELECT id FROM odonto4d_casos WHERE empresa_id=${B} AND demo`)).rows as any[];
    let chamou = 0;
    await db.execute(sql`UPDATE odonto4d_carteiras SET saldo=100 WHERE caso_id=${caso} AND dono='dentista'`);
    await rej(S.processarComCreditos(caso, "dentista", "projetar_lente", "t:semsaldo", "dentista", async () => { chamou++; return {}; }), 402);
    expect(chamou).toBe(0);
    await db.execute(sql`UPDATE odonto4d_carteiras SET saldo=1000 WHERE caso_id=${caso} AND dono='dentista'`);
    await rej(S.processarComCreditos(caso, "dentista", "projetar_lente", "t:falha", "dentista", async () => { throw new S.ErroDemo(502, "falha"); }), 502);
    expect(await carteira(B, "dentista")).toEqual({ saldo: 1000, reservado: 0 });
    const r1 = await S.processarComCreditos(caso, "dentista", "projetar_lente", "t:ok", "dentista", async () => { chamou++; return { x: 1 }; });
    const r2 = await S.processarComCreditos(caso, "dentista", "projetar_lente", "t:ok", "dentista", async () => { chamou++; return { x: 2 }; });
    expect(r1.reaproveitado).toBe(false); expect(r2.reaproveitado).toBe(true); expect(chamou).toBe(1);
    expect(await carteira(B, "dentista")).toEqual({ saldo: 850, reservado: 0 });
  });
  it("concorrência: duas operações simultâneas com saldo para uma só: exatamente uma passa", async () => {
    const [{ id: caso }] = (await db.execute(sql`SELECT id FROM odonto4d_casos WHERE empresa_id=${B} AND demo`)).rows as any[];
    await db.execute(sql`UPDATE odonto4d_carteiras SET saldo=200, reservado=0 WHERE caso_id=${caso} AND dono='dentista'`);
    const run = (k: string) => S.processarComCreditos(caso, "dentista", "projetar_lente", k, "dentista", async () => { await new Promise((r) => setTimeout(r, 150)); return {}; }).then(() => "ok", (e: S.ErroDemo) => `erro${e.status}`);
    const res = await Promise.all([run("c:1"), run("c:2")]);
    expect(res.sort()).toEqual(["erro402", "ok"]);
    expect(await carteira(B, "dentista")).toEqual({ saldo: 50, reservado: 0 });
  });
  it("carteira de outro papel é recusada", async () => {
    const [{ id: caso }] = (await db.execute(sql`SELECT id FROM odonto4d_casos WHERE empresa_id=${A} AND demo`)).rows as any[];
    await rej(S.processarComCreditos(caso, "protetico", "projetar_lente", "t:x", "dentista", async () => ({})), 403);
  });
});

describe("jornada 11 e 21 (empresa A)", () => {
  it("relato: 12 tem lente, 22 não sabe; 11 e 21 'não'; dentista confirma só 11 e 21; propõe só 11 e 21", async () => {
    await S.relatar(A, "paciente", { relato: "sim", dentes: [12], tipo: "lente" });
    await S.relatar(A, "paciente", { relato: "nao_sei", dentes: [22] });
    await S.relatar(A, "paciente", { relato: "nao", dentes: [11, 21] });
    await rej(S.projetar(A, "dentista", { chave: "j1" }), 409); // ainda sem confirmação profissional
    await rej(S.confirmar(A, "paciente", { fdi: 11, confirmacao: "ausente", elegivel: true }), 403);
    await S.confirmar(A, "dentista", { fdi: 11, confirmacao: "ausente", elegivel: true });
    await S.confirmar(A, "dentista", { fdi: 21, confirmacao: "ausente", elegivel: true });
    await rej(S.confirmar(A, "dentista", { fdi: 12, confirmacao: "presente", elegivel: true }), 409);
    const r = await S.projetar(A, "dentista", { chave: "j1" });
    expect(r.alvo).toEqual([11, 21]); expect(r.excluidosParaRevisao.sort()).toEqual([12, 22]);
    const e = await S.estado(A, "dentista");
    expect(e.pecas.map((p) => p.fdi)).toEqual([11, 21]);
    expect(e.relatos.find((x) => x.fdi === 22)!.suspeita).toBe("indeterminado");
    expect((await carteira(A, "dentista")).saldo).toBe(10000 - 300);
    await S.projetar(A, "dentista", { chave: "j1" });
    expect((await carteira(A, "dentista")).saldo).toBe(10000 - 300);
  });
  it("lentes são distintas e a geometria muda com o parâmetro", async () => {
    const e = await S.estado(A, "dentista");
    const [p11, p21] = [e.pecas[0]!, e.pecas[1]!];
    expect(p11.versoes[0]!.parametros).not.toEqual(p21.versoes[0]!.parametros);
    expect(p11.medidas.fechada).toBe(true);
  });
  it("conferência acusa incompatibilidade só no 11 (cervical 0,15 mm), envio é bloqueado; corrige e repete", async () => {
    const c = await S.conferir(A, "dentista");
    expect(c[11]!.ok).toBe(false); expect(c[11]!.problemas[0]!.regiao).toBe("cervical"); expect(c[21]!.ok).toBe(true);
    await rej(S.enviarOrdem(A, "dentista"), 409);
    await S.editarPeca(A, "dentista", { fdi: 11, versaoBase: 1, mudanca: { espessuraCervicalMm: 0.3 } });
    await rej(S.editarPeca(A, "dentista", { fdi: 11, versaoBase: 1, mudanca: { espessuraCervicalMm: 0.31 } }), 409); // concorrente
    expect((await S.conferir(A, "dentista"))[11]!.ok).toBe(true);
  });
  it("aprovações separadas por papel; relato novo suspende liberação", async () => {
    await rej(S.aprovar(A, "protetico", { fdi: 11, tipo: "clinica" }), 403);
    await S.aprovar(A, "dentista", { fdi: 21, tipo: "clinica" }); await S.aprovar(A, "paciente", { fdi: 21, tipo: "estetica" });
    let e = await S.estado(A, "dentista"); expect(e.pecas.find((p) => p.fdi === 21)!.liberacao.faltam).toEqual(["tecnica"]);
    await S.relatar(A, "dentista", { relato: "sim", dentes: [21] }); await S.relatar(A, "dentista", { relato: "nao", dentes: [21] });
    await S.confirmar(A, "dentista", { fdi: 21, confirmacao: "indeterminado", elegivel: false });
    e = await S.estado(A, "dentista"); expect(e.pecas.find((p) => p.fdi === 21)!.liberacao.faltam).toHaveLength(3);
    await S.confirmar(A, "dentista", { fdi: 21, confirmacao: "ausente", elegivel: true });
  });
  it("ordem: laboratório B não vê nada; Anderson anota (ambíguo recusado), devolve; dentista aceita só o 11", async () => {
    await S.enviarOrdem(A, "dentista");
    await rej(S.enviarOrdem(A, "dentista"), 409);
    expect((await S.estado(A, "lab_b")).ordem).toBeNull();
    await rej(S.anotar(A, "lab_b", { fdi: 11, texto: "ajuste a distal do 11" }), 404);
    await rej(S.anotar(A, "protetico", { fdi: 11, texto: "deixa mais natural" }), 422);
    const n = await S.anotar(A, "protetico", { fdi: 11, texto: "ajuste só a distal do 11, mantenha o 21", propostaMargemDistalMm: 0.2, vista: { azimute: 120, elevacao: 15, corte: 0.6 } });
    expect(n.nota.interpretado).toMatchObject({ tipo: "ajuste", fdi: 11, regiao: "distal", manter: [21] });
    await S.devolver(A, "protetico");
    const antes21 = (await S.estado(A, "dentista")).pecas.find((p) => p.fdi === 21)!;
    await S.decidirAjuste(A, "dentista", { decisao: "aceitar", notaIndice: 0 });
    const e = await S.estado(A, "dentista");
    const p11 = e.pecas.find((p) => p.fdi === 11)!, p21 = e.pecas.find((p) => p.fdi === 21)!;
    expect(p11.versaoAtual).toBe(3); expect(p11.versoes[1]!.parametros.margemDistalMm).toBe(0);
    expect(p11.versoes[2]!.parametros.margemDistalMm).toBe(0.2);
    expect(p21.versaoAtual).toBe(1); expect(p21.versoes).toEqual(antes21.versoes);
    expect(p11.medidas.caixa.x).toBeCloseTo(8.8, 6);
    expect(e.extratoMonetario).toMatchObject({ clinicaPagaCentavos: 123600, laboratorioRecebeCentavos: 114000, plataformaBrutoCentavos: 9600 });
  });
  it("revogação imediata: Anderson perde acesso; histórico e métricas permanecem", async () => {
    await S.revogarAcesso(A, "dentista");
    expect((await S.estado(A, "protetico")).ordem).toBeNull();
    await rej(S.anotar(A, "protetico", { fdi: 11, texto: "ajuste a distal do 11" }), 404);
    expect((await S.estado(A, "dentista")).eventos.length).toBeGreaterThan(8);
  });
  it("pacote: STL fecha e reabre; sem as três aprovações e verificações de bancada NÃO é liberável", async () => {
    const pk = await S.pacote(A, "dentista");
    expect(pk.pecas.every((p) => p.relatorio.fechada)).toBe(true);
    expect(pk.pecas.every((p) => !p.liberavelParaFabricacao)).toBe(true);
    expect(pk.markdown).toContain("NÃO anatômica");
  });
});

describe("isolamento e persistência", () => {
  it("empresa B não enxerga peças, ordens ou relatos da empresa A", async () => {
    const eb = await S.estado(B, "dentista");
    expect(eb.pecas).toEqual([]); expect(eb.ordem).toBeNull(); expect(eb.relatos).toEqual([]);
  });
  it("persistência: dados voltam de leitura limpa do banco; restaurar apaga só o demo da própria empresa", async () => {
    const antes = await S.estado(A, "dentista");
    expect(antes.pecas).toHaveLength(2);
    await S.restaurar(B);
    expect((await S.estado(A, "dentista")).pecas).toHaveLength(2);
    await S.restaurar(A);
    const dep = await S.estado(A, "dentista");
    expect(dep.pecas).toEqual([]); expect(dep.carteiras.find((w: any) => w.dono === "dentista")!.saldo).toBe(10000);
  });
});

describe("IA na projeção (etapa B)", () => {
  const preparar = async (emp: number) => {
    await S.restaurar(emp);
    await S.relatar(emp, "dentista", { relato: "nao", dentes: [11] });
    await S.confirmar(emp, "dentista", { fdi: 11, confirmacao: "ausente", elegivel: true });
  };
  afterAll(() => S.trocarMotorIA(null));
  it("falha da IA: nada é cobrado, reserva liberada, nenhuma peça criada, nova tentativa funciona", async () => {
    await preparar(B);
    S.trocarMotorIA(async () => { throw new Error("IA fora do ar"); });
    await expect(S.projetar(B, "dentista", { chave: "ia1", modo: "ia_real" })).rejects.toThrow("IA fora do ar");
    expect(await carteira(B, "dentista")).toEqual({ saldo: 10000, reservado: 0 });
    expect((await S.estado(B, "dentista")).pecas).toEqual([]);
    S.trocarMotorIA(async () => ({ observacoes: [{ regiao: "cervical", severidade: "critico", texto: "0,15 mm abaixo de 0,30 mm" }], medicao: { modelo: "teste", tokensEntrada: 100, tokensSaida: 20, latenciaMs: 50, modo: "real" } }));
    await S.projetar(B, "dentista", { chave: "ia1", modo: "ia_real" });
    expect(await carteira(B, "dentista")).toEqual({ saldo: 9850, reservado: 0 });
    await S.projetar(B, "dentista", { chave: "ia1", modo: "ia_real" }); // repetir não cobra nem chama de novo
    expect(await carteira(B, "dentista")).toEqual({ saldo: 9850, reservado: 0 });
    const e = await S.estado(B, "gestor");
    expect(e.medidoIA!).toMatchObject({ chamadasReais: 1, tokensEntrada: 100, tokensSaida: 20 });
    expect(e.transparencia.ia).toContain("REAL");
    expect((await S.estado(B, "lab_b")).revisoesIA).toEqual([]);
  });
  it("IA REAL (integração Anthropic): mede modelo, tokens e latência com parâmetros sintéticos", async () => {
    S.trocarMotorIA(null);
    await preparar(A);
    let r;
    try { r = await S.projetar(A, "dentista", { chave: "real1", modo: "ia_real" }); }
    catch (e) { console.log("IA_REAL_INDISPONIVEL:", (e as Error).message); expect(await carteira(A, "dentista")).toEqual({ saldo: 10000, reservado: 0 }); return; }
    const e = await S.estado(A, "gestor");
    console.log("IA_REAL_MEDIDO", JSON.stringify(e.medidoIA), JSON.stringify(e.revisoesIA[0]?.observacoes?.slice(0, 2)));
    expect(e.medidoIA!.chamadasReais).toBe(1);
    expect(e.medidoIA!.tokensEntrada).toBeGreaterThan(0);
    expect(e.revisoesIA[0]!.medicao.modo).toBe("real");
    expect(await carteira(A, "dentista")).toEqual({ saldo: 9850, reservado: 0 });
    void r;
  }, 60000);
});

describe("etapa C: cotação, planos, estorno, áudio, pacote", () => {
  const dois = async (emp: number) => {
    await S.restaurar(emp);
    await S.relatar(emp, "dentista", { relato: "nao", dentes: [11, 21] });
    await S.confirmar(emp, "dentista", { fdi: 11, confirmacao: "ausente", elegivel: true });
    await S.confirmar(emp, "dentista", { fdi: 21, confirmacao: "ausente", elegivel: true });
  };
  const corrigir = async (emp: number) => S.editarPeca(emp, "dentista", { fdi: 11, versaoBase: 1, mudanca: { espessuraCervicalMm: 0.3 } });
  it("nível Premium custa o dobro; nível desconhecido cai em Essencial; estorno devolve uma única vez (mesmo concorrente)", async () => {
    await dois(B);
    await S.projetar(B, "dentista", { chave: "p1", nivel: "premium" });
    expect(await carteira(B, "dentista")).toEqual({ saldo: 10000 - 600, reservado: 0 });
    const r = await Promise.allSettled([S.estornar(B, "dentista", `${(await db.execute(sql`SELECT id FROM odonto4d_casos WHERE empresa_id=${B} AND demo`)).rows[0]!.id}:projetar:p1`, "refação"), S.estornar(B, "dentista", `${(await db.execute(sql`SELECT id FROM odonto4d_casos WHERE empresa_id=${B} AND demo`)).rows[0]!.id}:projetar:p1`, "refação")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await carteira(B, "dentista")).toEqual({ saldo: 10000, reservado: 0 });
    await rej(S.estornar(B, "dentista", "inexistente", "x"), 404);
    await rej(S.estornar(B, "dentista", "qualquer", " "), 400);
    await rej(S.estornar(B, "paciente", "qualquer", "x"), 403);
  });
  it("plano: renovação por competência não duplica, nem em paralelo; cancelar mantém créditos; sem plano recusa", async () => {
    await rej(S.renovarPlano(B, "dentista", "2026-12"), 409);
    await S.assinarPlano(B, "dentista", "avancado");
    const rs = await Promise.all([S.renovarPlano(B, "dentista", "2026-12"), S.renovarPlano(B, "dentista", "2026-12")]);
    expect(rs.map((x) => x.concedido).sort((a, b) => a - b)).toEqual([0, 3000]);
    expect((await carteira(B, "dentista")).saldo).toBe(13000);
    expect((await S.renovarPlano(B, "gestor", "2027-01")).concedido).toBe(3000);
    await rej(S.renovarPlano(B, "dentista", "2026-13"), 400);
    await S.cancelarPlano(B, "dentista");
    await rej(S.renovarPlano(B, "dentista", "2027-02"), 409);
    expect((await carteira(B, "dentista")).saldo).toBe(16000);
  });
  it("cotação: Laboratório B não trabalha com dissilicato; escolher B é recusado e Anderson funciona; pacote traz GLB e manifesto com hashes", async () => {
    await dois(A); await S.projetar(A, "dentista", { chave: "c1" }); await corrigir(A);
    const cot = await S.cotar(A, "dentista");
    const and = cot.find((c) => c.lab === "anderson")!, lb = cot.find((c) => c.lab === "b")!;
    expect(and).toMatchObject({ atende: true, totalCentavos: 120000, prazoDias: 5 });
    expect(lb.atende).toBe(false); expect(lb.motivo).toContain("11, 21");
    await rej(S.enviarOrdem(A, "dentista", "b"), 409);
    await rej(S.enviarOrdem(A, "dentista", "zzz"), 400);
    await S.enviarOrdem(A, "dentista", "anderson");
    const pk = await S.pacote(A, "dentista");
    expect(pk.manifesto.arquivos).toHaveLength(4);
    expect(pk.manifesto.arquivos.every((x) => /^[0-9a-f]{64}$/.test(x.sha256))).toBe(true);
    expect(pk.glb[11]!.subarray(0, 4).toString()).toBe("glTF");
  });
  it("áudio: Anderson grava, tamanho e formato validados, laboratório B e revogação barram; hash confere", async () => {
    const audio = Buffer.from("audio-sintetico-teste").toString("base64");
    await rej(S.anotarAudio(A, "lab_b", { fdi: 11, mime: "audio/webm", base64: audio }), 404);
    await rej(S.anotarAudio(A, "protetico", { fdi: 11, mime: "video/mp4", base64: audio }), 415);
    await rej(S.anotarAudio(A, "protetico", { fdi: 11, mime: "audio/webm", base64: "" }), 400);
    await rej(S.anotarAudio(A, "protetico", { fdi: 11, mime: "audio/webm", base64: Buffer.alloc(S.AUDIO_MAX_BYTES + 1).toString("base64") }), 413);
    await rej(S.anotarAudio(A, "dentista", { fdi: 11, mime: "audio/webm", base64: audio }), 403);
    await S.anotarAudio(A, "protetico", { fdi: 11, mime: "audio/webm;codecs=opus", base64: audio, regiao: "distal", vista: { azimute: 120, elevacao: 15, corte: 0.6 } });
    const n = (await S.estado(A, "dentista")).ordem!.anotacoes.at(-1);
    expect(n.audio.bytes).toBe(21); expect(n.vista.azimute).toBe(120); expect(n.audio.sha256).toHaveLength(64);
    await S.revogarAcesso(A, "dentista");
    await rej(S.anotarAudio(A, "protetico", { fdi: 11, mime: "audio/webm", base64: audio }), 404);
  });
});
