/**
 * PAX Member: vitrines e avaliações demonstrativas (somente desenvolvimento).
 * PostgreSQL descartável, dados sintéticos. Prova: escolha determinística, idempotência, Regra de Ouro (nada sobrescrito),
 * e que o resultado aparece de fato nas recomendações do titular.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";
import { criarEsquemaMinimo, semearBase } from "./helpers/pax-member-esquema-teste";

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "segredo-de-teste-pax-member";

let pool: any;
let D: typeof import("../lib/pax-member/vitrine-demonstracao");
let VT: typeof import("../lib/pax-member/vitrine");

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await criarEsquemaMinimo(pool);
  D = await import("../lib/pax-member/vitrine-demonstracao");
  VT = await import("../lib/pax-member/vitrine");
  await (await import("../lib/pax-member/vitrine-schema")).garantirVitrine();
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });
beforeEach(async () => { await semearBase(pool); });

describe("demonstração: funções puras (determinístico)", () => {
  const c = (id: number, estado: string, slug: string) => ({ id, estado, slug });
  it("escolhe no máximo 2 por categoria, em estados diferentes, e sempre inclui as fixas que existem (a fixa não ocupa vaga)", () => {
    const cand = [c(1, "SP", "medicina"), c(2, "SP", "medicina"), c(3, "RJ", "medicina"), c(4, "MG", "medicina"), c(10, "PR", "odontologia"), c(11, "PR", "odontologia"), c(12, "BA", "odontologia")];
    const r = D.escolherClinicas(cand, [2], 2);
    expect(r).toContain(2); // fixa (SP)
    expect(r.filter((id) => [1, 2, 3, 4].includes(id))).toEqual([1, 2, 3]); // medicina: fixa 2 + duas outras de estados diferentes (1 SP e 3 RJ); a 4 (MG) fica fora
    expect(r.filter((id) => [10, 11, 12].includes(id))).toEqual([10, 12]); // odontologia: PR e BA, nunca dois PR
  });
  it("fixa inexistente é ignorada, e a escolha repete igual (determinística)", () => {
    const cand = [c(1, "SP", "medicina")];
    expect(D.escolherClinicas(cand, [999], 2)).toEqual([1]);
    expect(D.escolherClinicas(cand, [999], 2)).toEqual(D.escolherClinicas(cand, [999], 2));
  });
  it("avaliações: notas de 1 a 5, comentário curto, sempre as mesmas por clínica e algumas clínicas sem nenhuma", () => {
    for (let id = 1; id <= 60; id++) {
      const l = D.avaliacoesDemonstrativas(id);
      expect(l).toEqual(D.avaliacoesDemonstrativas(id));
      for (const a of l) { expect(a.atendimento).toBeGreaterThanOrEqual(1); expect(a.atendimento).toBeLessThanOrEqual(5); expect(a.qualidade).toBeGreaterThanOrEqual(1); expect(a.qualidade).toBeLessThanOrEqual(5); expect(a.comentario.length).toBeLessThanOrEqual(500); }
    }
    expect(D.avaliacoesDemonstrativas(3)).toEqual([]);
    expect(D.avaliacoesDemonstrativas(4).length).toBeGreaterThan(0);
  });
  it("todo texto de demonstração cabe nos limites do servidor (a vitrine seria aceita para publicar)", () => {
    for (const t of [...Object.values(D.TEXTOS)]) {
      expect(t.chamada.length).toBeLessThanOrEqual(VT.LIMITES.chamada); expect(t.diferencial.length).toBeLessThanOrEqual(VT.LIMITES.diferencial);
      expect(t.sobre.length).toBeLessThanOrEqual(VT.LIMITES.sobre); expect(t.destaques.length).toBeLessThanOrEqual(VT.LIMITES.destaques);
      for (const d of t.destaques) expect(d.length).toBeLessThanOrEqual(VT.LIMITES.destaque);
      expect(() => VT.validarConteudo({ ...t, publicada: true })).not.toThrow();
    }
  });
});

describe("demonstração: banco (determinístico + Regra de Ouro)", () => {
  it("publica só clínicas ativas do tipo clínica, marca como sintético, liga o módulo e não cria empresa", async () => {
    const antes = (await pool.query(`SELECT COUNT(*)::int n FROM empresas`)).rows[0].n;
    const r = await D.semearVitrinesDemonstracao();
    expect(r.clinicas).toEqual([1, 3, 4]); // 2 é da mesma categoria e mesmo estado que 1; 5 inativa e 6 laboratório ficam de fora
    expect(r.vitrinesNovas).toEqual([1, 3, 4]); expect(r.vitrinesJaExistentes).toEqual([]);
    const v = (await pool.query(`SELECT empresa_id, modulo_ativo, publicada, sintetico, modulo_ativado_por, chamada, diferencial FROM empresa_vitrine ORDER BY empresa_id`)).rows;
    expect(v.map((x: any) => x.empresa_id)).toEqual([1, 3, 4]);
    for (const x of v) { expect(x.modulo_ativo).toBe(true); expect(x.publicada).toBe(true); expect(x.sintetico).toBe(true); expect(x.modulo_ativado_por).toBe("demonstracao-dev"); expect(x.chamada).not.toBe(""); expect(x.diferencial).not.toBe(""); }
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresas`)).rows[0].n).toBe(antes);
    const av = (await pool.query(`SELECT empresa_id, client_id, sintetico FROM empresa_avaliacoes`)).rows;
    expect(av.length).toBe(r.avaliacoesNovas); expect(av.length).toBeGreaterThan(0);
    for (const a of av) { expect(a.client_id).toBeNull(); expect(a.sintetico).toBe(true); }
  });

  it("repetir não duplica vitrine nem avaliação", async () => {
    await D.semearVitrinesDemonstracao();
    const n1 = (await pool.query(`SELECT COUNT(*)::int n FROM empresa_avaliacoes`)).rows[0].n;
    const r2 = await D.semearVitrinesDemonstracao();
    expect(r2.vitrinesNovas).toEqual([]); expect(r2.vitrinesJaExistentes).toEqual([1, 3, 4]); expect(r2.avaliacoesNovas).toBe(0);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresa_avaliacoes`)).rows[0].n).toBe(n1);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresa_vitrine`)).rows[0].n).toBe(3);
  });

  it("Regra de Ouro: vitrine que a clínica já escreveu (ou que o titular desligou) NUNCA é sobrescrita", async () => {
    await VT.salvarVitrine(1, { chamada: "Chamada própria da clínica", diferencial: "Diferencial próprio", publicada: false });
    await VT.definirModulo(1, false, "titular_1");
    await D.semearVitrinesDemonstracao();
    const v = (await pool.query(`SELECT modulo_ativo, publicada, chamada, diferencial, sintetico FROM empresa_vitrine WHERE empresa_id=1`)).rows[0];
    expect(v.chamada).toBe("Chamada própria da clínica"); expect(v.diferencial).toBe("Diferencial próprio");
    expect(v.publicada).toBe(false); expect(v.modulo_ativo).toBe(false); expect(v.sintetico).toBe(false);
  });

  it("o resultado aparece de verdade nas recomendações do titular, com nota onde há avaliação e sem nota onde não há", async () => {
    await D.semearVitrinesDemonstracao();
    // cliente 3 (sem adesão) não é cliente por nenhuma origem em 3 e 4; empresa 1 é a casa dele (origem do cadastro) e some da lista
    const r = await VT.recomendacoesDoTitular(3, {});
    const ids = r.recomendacoes.map((x) => x.empresaId).sort((a, b) => a - b);
    expect(ids).not.toContain(1); expect(ids).toEqual(expect.arrayContaining([3, 4]));
    const c3 = r.recomendacoes.find((x) => x.empresaId === 3)!; const c4 = r.recomendacoes.find((x) => x.empresaId === 4)!;
    expect(c3.nota.total).toBe(0); expect(c3.nota.geral).toBeNull(); // empresa 3: sem avaliações de propósito
    expect(c4.nota.total).toBeGreaterThan(0); expect(c4.nota.geral).not.toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/client_id|clientId|cpf/i);
  });
});
