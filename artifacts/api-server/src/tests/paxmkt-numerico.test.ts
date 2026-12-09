// Correções da segunda revisão: ids bigint, centavos, janela de 1 dia, mediana, título Kaizen e imutabilidade da proposta.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
const state = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));
import { comEmpresa } from "../lib/paxmkt";
import { lancarCredito, agendaDaEmpresa, medianaOrdenada } from "../lib/paxmkt-v11";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO'); INSERT INTO empresas VALUES (1,'A',true);
    CREATE TABLE professionals(id integer PRIMARY KEY, empresa_id integer, active boolean DEFAULT true); CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer); CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text);
    CREATE TABLE sessions(id serial PRIMARY KEY, empresa_id integer, scheduled_date text, status text, agenda_archived boolean NOT NULL DEFAULT false);
    INSERT INTO sessions(empresa_id,scheduled_date,status) VALUES (1,'2026-12-09','agendada'),(1,'2026-12-10','agendada'),(1,'2026-12-11','agendada');`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql", "20261209-paxmkt-v1.sql", "20261209-paxmkt-v11.sql", "20261209-paxmkt-credits.sql", "20261209-paxmkt-kaizen.sql", "20261209-paxmkt-agenda.sql"]) await q(migracao(n));
}, 90_000);
afterAll(async () => { if (banco) await banco.stop(); }, 60_000);
const emp = <T>(f: (db: any) => Promise<T>) => comEmpresa(state.pool, 1, f);

describe("correções numéricas", () => {
  it("mediana de quantidade par é a média dos centrais", () => { expect(medianaOrdenada([10, 20, 30, 100])).toBe(25); expect(medianaOrdenada([1, 2, 3])).toBe(2); });
  it("consumo de 0,001 é recusado; 0,01 e 12,34 passam", async () => {
    const base = { kind: "consumo", center: "geral", description: "t" };
    await expect(emp((db) => lancarCredito(db, 1, { ...base, key: "chave-0001-a", amount: 0.001 }, 6))).rejects.toMatchObject({ status: 400 });
    await expect(emp((db) => lancarCredito(db, 1, { ...base, key: "chave-0001-b", amount: 0.004 }, 6))).rejects.toMatchObject({ status: 400 });
    expect((await emp((db) => lancarCredito(db, 1, { ...base, key: "chave-0001-c", amount: 0.01 }, 6))).amount).toBe(0.01);
    expect((await emp((db) => lancarCredito(db, 1, { ...base, key: "chave-0001-d", amount: 12.34 }, 6))).amount).toBe(12.34);
  });
  it("ids bigint acima de 2^53 não colidem no estorno", async () => {
    await q(`SELECT setval('paxmkt_credito_lancamento_id_seq', 9007199254740991)`);
    const base = { kind: "consumo", center: "geral", description: "t" };
    const a = await emp((db) => lancarCredito(db, 1, { ...base, key: "chave-big-a", amount: 1 }, 6)); // ...992
    const b = await emp((db) => lancarCredito(db, 1, { ...base, key: "chave-big-b", amount: 2 }, 6)); // ...993
    expect([a.id, b.id]).toEqual(["9007199254740992", "9007199254740993"]);
    const e = await emp((db) => lancarCredito(db, 1, { kind: "estorno", center: "geral", description: "e", key: "chave-big-e", reversesId: b.id }, 6));
    expect(e.reversesId).toBe("9007199254740993"); expect(e.amount).toBe(2); // estornou o 993, não o 992
  });
  it("agenda: 1 dia = só a data de hoje; 2 dias = hoje e amanhã", async () => {
    const um = await emp((db) => agendaDaEmpresa(db, 1, "1", "2026-12-09"));
    expect([um.from, um.to, um.total]).toEqual(["2026-12-09", "2026-12-09", 1]);
    const dois = await emp((db) => agendaDaEmpresa(db, 1, "2", "2026-12-09"));
    expect([dois.to, dois.total]).toEqual(["2026-12-10", 2]);
  });
  it("proposta pendente: evidência e origem também são imutáveis no banco", async () => {
    await q(`INSERT INTO paxmkt_proposta_kaizen(empresa_id,chave,modulo,origem,titulo,evidencia,acao) VALUES (1,'regra:teste-0001','crm','regra','t','ev','a')`);
    for (const set of ["evidencia='outra'", "origem='manual'", "criado_por=5"]) await expect(q(`UPDATE paxmkt_proposta_kaizen SET ${set} WHERE chave='regra:teste-0001'`)).rejects.toThrow();
    await q(`UPDATE paxmkt_proposta_kaizen SET status='aprovada', decidido_em=now() WHERE chave='regra:teste-0001'`);
  });
});
