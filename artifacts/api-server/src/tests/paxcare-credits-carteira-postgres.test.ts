/** Banco descartável e valores sintéticos: nenhuma operação toca dinheiro real. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

let pg: ReturnType<typeof iniciarPgDescartavel> | undefined;
let pool: typeof import("@workspace/db").pool;
let movimentar: typeof import("../lib/paxcare-credits-carteira").movimentarCredits;
const a = { contaId: 1, entidadeId: 11, ambiente: "teste" as const };
const b = { contaId: 2, entidadeId: 11, ambiente: "teste" as const };
const outraEntidade = { contaId: 1, entidadeId: 12, ambiente: "teste" as const };
const c = { contaId: 3, entidadeId: 11, ambiente: "teste" as const };
const limite = { contaId: 4, entidadeId: 11, ambiente: "teste" as const };

beforeAll(async () => {
  pg = iniciarPgDescartavel();
  process.env.DATABASE_URL = pg.url;
  pool = (await import("@workspace/db")).pool;
  movimentar = (await import("../lib/paxcare-credits-carteira")).movimentarCredits;
  await pool.query("CREATE TABLE empresas(id INTEGER PRIMARY KEY); CREATE TABLE paxcare_contas(id INTEGER PRIMARY KEY)");
  await pool.query("INSERT INTO empresas VALUES(11),(12); INSERT INTO paxcare_contas VALUES(1),(2),(3),(4)");
  const migracao = readFileSync(resolve(process.cwd(), "../../scripts/migrations/20261207_paxcare_credits_carteira_base.sql"), "utf8");
  await pool.query(migracao);
  await pool.query(migracao); // idempotência da instalação
  await pool.query(`INSERT INTO paxcare_credits_carteiras(conta_id,entidade_id,ambiente,disponivel_centavos)
    VALUES (1,11,'teste',100),(2,11,'teste',100),(1,12,'teste',100),(1,11,'real',100),(3,11,'teste',100)`);
  await pool.query(`INSERT INTO paxcare_credits_carteiras(conta_id,entidade_id,ambiente,disponivel_centavos,reservado_centavos)
    VALUES (4,11,'teste',100,2147483647)`);
}, 60_000);
afterAll(async () => { await pool?.end(); pg?.parar(); });

describe("carteira de cliente isolada e transacional", () => {
  it("duas reservas simultâneas não gastam o mesmo saldo", async () => {
    const [x, y] = await Promise.all([
      movimentar({ ...a, natureza: "reserva", chave: "a1", valorCentavos: 70 }),
      movimentar({ ...a, natureza: "reserva", chave: "a2", valorCentavos: 70 }),
    ]);
    expect([x, y].filter(r => r.ok)).toHaveLength(1);
    expect([x, y].filter(r => !r.ok && r.motivo === "SALDO_INSUFICIENTE")).toHaveLength(1);
    const linha = (await pool.query("SELECT disponivel_centavos,reservado_centavos FROM paxcare_credits_carteiras WHERE conta_id=1 AND entidade_id=11 AND ambiente='teste'")).rows[0];
    expect(linha).toEqual({ disponivel_centavos: "30", reservado_centavos: "70" });
  });
  it("repetição da mesma reserva é idempotente e valor diferente é conflito", async () => {
    const resultados = await Promise.all(Array.from({ length: 8 }, () =>
      movimentar({ ...b, natureza: "reserva", chave: "mesma", valorCentavos: 30 })));
    expect(resultados.filter(r => r.ok && !r.repetido)).toHaveLength(1);
    expect(resultados.filter(r => r.ok && r.repetido)).toHaveLength(7);
    expect(await movimentar({ ...b, natureza: "reserva", chave: "mesma", valorCentavos: 31 }))
      .toEqual({ ok: false, motivo: "CONFLITO_CHAVE" });
  });
  it("liquida e estorna exatamente uma vez, sem atravessar identidade ou entidade", async () => {
    const reserva = await movimentar({ ...outraEntidade, natureza: "reserva", chave: "reservar", valorCentavos: 40 });
    expect(reserva.ok).toBe(true);
    if (!reserva.ok) throw new Error("Reserva sintética falhou");
    expect(await movimentar({ ...b, natureza: "liquidacao", chave: "fora", reservaId: reserva.reservaId }))
      .toEqual({ ok: false, motivo: "RESERVA_INEXISTENTE" });
    expect(await movimentar({ ...a, natureza: "liquidacao", chave: "outra-entidade", reservaId: reserva.reservaId }))
      .toEqual({ ok: false, motivo: "RESERVA_INEXISTENTE" });
    expect(await movimentar({ ...outraEntidade, natureza: "liquidacao", chave: "liquidar", reservaId: reserva.reservaId }))
      .toMatchObject({ ok: true, disponivelCentavos: 60, reservadoCentavos: 0 });
    const estorno = { ...outraEntidade, natureza: "estorno" as const, chave: "estornar", reservaId: reserva.reservaId };
    const tentativas = await Promise.all([movimentar(estorno), movimentar(estorno)]);
    expect(tentativas.filter(r => r.ok && !r.repetido)).toHaveLength(1);
    expect(tentativas.filter(r => r.ok && r.repetido)).toHaveLength(1);
    expect(await movimentar({ ...estorno, chave: "outro-estorno" })).toEqual({ ok: false, motivo: "ESTADO_INVALIDO" });
    const saldo = (await pool.query("SELECT disponivel_centavos FROM paxcare_credits_carteiras WHERE conta_id=1 AND entidade_id=12")).rows[0];
    expect(saldo.disponivel_centavos).toBe("100");
  });
  it("libera falha e não permite liquidar depois", async () => {
    const r = await movimentar({ ...b, natureza: "reserva", chave: "nova", valorCentavos: 20 });
    if (!r.ok) throw new Error("Reserva sintética falhou");
    expect(await movimentar({ ...b, natureza: "liberacao", chave: "liberar", reservaId: r.reservaId }))
      .toMatchObject({ ok: true, disponivelCentavos: 70, reservadoCentavos: 30 });
    expect(await movimentar({ ...b, natureza: "liquidacao", chave: "atrasada", reservaId: r.reservaId }))
      .toEqual({ ok: false, motivo: "ESTADO_INVALIDO" });
  });
  it("impede alteração ou exclusão de movimento e separa ambiente", async () => {
    await expect(pool.query("UPDATE paxcare_credits_movimentos SET valor_centavos=1")).rejects.toThrow();
    await expect(pool.query("DELETE FROM paxcare_credits_movimentos")).rejects.toThrow();
    await expect(pool.query("TRUNCATE paxcare_credits_movimentos")).rejects.toThrow();
    expect(await movimentar({ ...a, ambiente: "real", natureza: "reserva", chave: "real-bloqueado", valorCentavos: 1 }))
      .toEqual({ ok: false, motivo: "OPERACAO_REAL_BLOQUEADA" });
    const saldoReal = (await pool.query("SELECT disponivel_centavos,reservado_centavos FROM paxcare_credits_carteiras WHERE conta_id=1 AND entidade_id=11 AND ambiente='real'")).rows[0];
    expect(saldoReal).toEqual({ disponivel_centavos: "100", reservado_centavos: "0" });
  });
  it("rejeita chaves e valores inválidos", async () => {
    expect(await movimentar({ ...b, natureza: "reserva", chave: " ", valorCentavos: 10 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(await movimentar({ ...b, natureza: "reserva", chave: "vazio", valorCentavos: 0 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
  });
  it("liquidação e liberação concorrentes só permitem uma transição", async () => {
    const r = await movimentar({ ...c, natureza: "reserva", chave: "concorrencia", valorCentavos: 30 });
    if (!r.ok) throw new Error("Reserva sintética falhou");
    expect(await movimentar({ ...c, natureza: "liquidacao", chave: "concorrencia", reservaId: r.reservaId }))
      .toEqual({ ok: false, motivo: "CONFLITO_CHAVE" });
    const resultados = await Promise.all([
      movimentar({ ...c, natureza: "liquidacao", chave: "ganha-liquida", reservaId: r.reservaId }),
      movimentar({ ...c, natureza: "liberacao", chave: "ganha-libera", reservaId: r.reservaId }),
    ]);
    expect(resultados.filter(x => x.ok)).toHaveLength(1);
    expect(resultados.filter(x => !x.ok && x.motivo === "ESTADO_INVALIDO")).toHaveLength(1);
    const saldo = (await pool.query("SELECT reservado_centavos FROM paxcare_credits_carteiras WHERE conta_id=3")).rows[0];
    expect(saldo.reservado_centavos).toBe("0");
  });
  it("estornos com chaves diferentes devolvem dinheiro apenas uma vez", async () => {
    const r = await movimentar({ ...c, natureza: "reserva", chave: "outra-reserva", valorCentavos: 10 });
    if (!r.ok) throw new Error("Reserva sintética falhou");
    await movimentar({ ...c, natureza: "liquidacao", chave: "liquidacao-final", reservaId: r.reservaId });
    const resultados = await Promise.all([
      movimentar({ ...c, natureza: "estorno", chave: "estorno-1", reservaId: r.reservaId }),
      movimentar({ ...c, natureza: "estorno", chave: "estorno-2", reservaId: r.reservaId }),
    ]);
    expect(resultados.filter(x => x.ok)).toHaveLength(1);
    expect(resultados.filter(x => !x.ok && x.motivo === "ESTADO_INVALIDO")).toHaveLength(1);
  });
  it("rejeita reserva quando o saldo reservado já está no limite", async () => {
    expect(await movimentar({ ...limite, natureza: "reserva", chave: "limite", valorCentavos: 1 }))
      .toEqual({ ok: false, motivo: "VALOR_FORA_LIMITE" });
  });
});
