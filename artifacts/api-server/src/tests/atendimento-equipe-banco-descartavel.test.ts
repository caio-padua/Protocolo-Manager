/**
 * Prova em PostgreSQL descartável (dados sintéticos): equipe por clínica/unidade, profissional em duas unidades,
 * responsável técnico, permissão de assinatura por clínica e recusa de assinatura cruzada.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let dir = "";
let eq: typeof import("../lib/atendimento-equipe");
let pool: { query: (q: string, v?: unknown[]) => Promise<{ rows: any[] }>; end: () => Promise<void> };

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "pg-equipe-"));
  const data = join(dir, "data");
  execFileSync("initdb", ["-D", data, "-A", "trust", "-U", "teste"], { stdio: "ignore" });
  execFileSync("pg_ctl", ["-D", data, "-o", `-c listen_addresses='' -k ${dir}`, "-l", join(dir, "log"), "-w", "start"], { stdio: "ignore" });
  execFileSync("createdb", ["-h", dir, "-U", "teste", "t"], { stdio: "ignore" });
  process.env.DATABASE_URL = `postgresql://teste@/t?host=${encodeURIComponent(dir)}`;
  const dbmod = await import("@workspace/db");
  pool = dbmod.pool as unknown as typeof pool;
  await pool.query(`CREATE TABLE empresas (id serial PRIMARY KEY, nome text)`);
  await pool.query(`CREATE TABLE professionals (id serial PRIMARY KEY, name text, category text, professional_type text,
    registration_council text, registration_number text, crm text, active boolean DEFAULT true, empresa_id int)`);
  await pool.query(`CREATE TABLE professional_empresas (id serial PRIMARY KEY, professional_id int, empresa_id int, ordem int, created_at timestamptz DEFAULT now())`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Clinica Sintetica A'),('Clinica Sintetica B')`);
  await pool.query(`INSERT INTO professionals (name,category,registration_council,empresa_id) VALUES
    ('Medico A','medico','CRM',1),('Dentista B','odontologia','CRO',2),('Nutri B','nutricao','CRN',2)`);
  eq = await import("../lib/atendimento-equipe");
}, 120_000);

afterAll(async () => {
  try { await pool?.end(); } catch { /* ignora */ }
  try { execFileSync("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "stop"], { stdio: "ignore" }); } catch { /* ignora */ }
});

describe("equipe da clínica/unidade", () => {
  it("origem assina na própria clínica; profissional de outra clínica é recusado (assinatura cruzada)", async () => {
    expect((await eq.podeAssinarNaClinica(1, 1)).ok).toBe(true);
    const cruzada = await eq.podeAssinarNaClinica(1, 2);
    expect(cruzada).toEqual({ ok: false, motivo: "profissional_sem_vinculo_com_a_clinica" });
  });

  it("vínculo sozinho não dá permissão de assinar; permissão explícita dá; revogar tira", async () => {
    expect(await eq.vincular(1, 2)).toBe("ok");
    expect((await eq.podeAssinarNaClinica(1, 2)).motivo).toBe("sem_permissao_de_assinatura_nesta_clinica");
    expect(await eq.definirPermissao(1, 2, { podeAssinar: true, responsavelTecnico: true }, 1)).toBe(true);
    expect((await eq.podeAssinarNaClinica(1, 2)).ok).toBe(true);
    await eq.desvincular(1, 2);
    expect((await eq.podeAssinarNaClinica(1, 2)).ok).toBe(false);
  });

  it("clínica com dois profissionais e profissional em duas unidades, sem duplicar cadastro", async () => {
    await eq.vincular(2, 1);
    await eq.vincular(1, 2);
    const equipeB = await eq.equipeDaClinica(2) as Array<{ id: number }>;
    expect(equipeB.map((x) => x.id).sort()).toEqual([1, 2, 3]);
    const equipeA = await eq.equipeDaClinica(1) as Array<{ id: number; unidades_vinculadas: string[] }>;
    expect(equipeA.map((x) => x.id).sort()).toEqual([1, 2]);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM professionals`)).rows[0].n).toBe(3);
    expect(equipeA.find((x) => x.id === 2)!.unidades_vinculadas).toHaveLength(2);
  });

  it("permissão explícita negada vale até para a origem; origem não se desvincula; vínculo inexistente é recusado", async () => {
    await eq.definirPermissao(2, 3, { podeAssinar: false }, 1);
    expect((await eq.podeAssinarNaClinica(2, 3)).motivo).toBe("assinatura_negada_nesta_clinica");
    expect(await eq.desvincular(2, 3)).toBe("e_origem");
    expect(await eq.definirPermissao(1, 3, { podeAssinar: true }, 1)).toBe(false);
    expect(await eq.vincular(1, 999)).toBe("inexistente");
  });
});
