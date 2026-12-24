/** PM-MED-02B — troca de e-mail: campo vazio nunca prova identidade comum. PG descartável, dados sintéticos. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url; process.env.SESSION_SECRET = "x".repeat(32);
let pool: any; let CAD: typeof import("../lib/cadastro-titular");
const email = async (id: number) => (await pool.query(`SELECT email FROM clients WHERE id=$1`, [id])).rows[0].email;

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text)`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, cpf text, birth_date text, email text, phone text, pais text, address text, complemento text, instagram text, empresa_id int, updated_at timestamptz, deleted_at timestamptz)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('A'),('B')`);
  await pool.query(`INSERT INTO clients (name,cpf,email,empresa_id) VALUES
    ('Pessoa Um Sintetica',NULL,'um@exemplo.invalid',1),('Pessoa Dois Sintetica',NULL,'dois@exemplo.invalid',2),
    ('Pessoa Tres Sintetica','52998224725','tres@exemplo.invalid',1),('Pessoa Quatro Sintetica','529.982.247-25','quatro@exemplo.invalid',2),
    ('Pessoa Cinco Sintetica','11144477735','cinco@exemplo.invalid',2),('Pessoa Seis Sintetica',NULL,'seis@exemplo.invalid',2),('Pessoa Sete Sintetica','52998224725',NULL,1)`);
  CAD = await import("../lib/cadastro-titular");
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

describe("alterarCadastroTitular: duplicidade de e-mail exige prova positiva", () => {
  it("ambos SEM CPF, empresas diferentes: recusa com mensagem neutra e não muda nenhum registro", async () => {
    const e = await CAD.alterarCadastroTitular(1, { email: "dois@exemplo.invalid" }).catch((x) => x);
    expect(e).toMatchObject({ http: 409 });
    expect(String(e.message)).not.toMatch(/dois@|Pessoa Dois|outro cadastro|cpf/i);          // não revela que existe nem de quem
    expect(await email(1)).toBe("um@exemplo.invalid"); expect(await email(2)).toBe("dois@exemplo.invalid");
  });
  it("só o outro tem CPF, ou só eu tenho: recusa (identificador faltando não prova nada)", async () => {
    expect(await CAD.alterarCadastroTitular(1, { email: "tres@exemplo.invalid" }).catch((x) => x)).toMatchObject({ http: 409 });
    expect(await CAD.alterarCadastroTitular(6, { email: "tres@exemplo.invalid" }).catch((x) => x)).toMatchObject({ http: 409 });
    expect(await CAD.alterarCadastroTitular(3, { email: "um@exemplo.invalid" }).catch((x) => x)).toMatchObject({ http: 409 });
  });
  it("CPFs distintos: recusa", async () => {
    expect(await CAD.alterarCadastroTitular(5, { email: "tres@exemplo.invalid" }).catch((x) => x)).toMatchObject({ http: 409 });
    expect(await email(5)).toBe("cinco@exemplo.invalid");
  });
  it("mesmo titular válido (mesmo CPF, mesmo formatado de outro jeito): permitido", async () => {
    const r = await CAD.alterarCadastroTitular(4, { email: "tres@exemplo.invalid" }); expect(r.campos.email).toBe("tres@exemplo.invalid");
    expect(await email(4)).toBe("tres@exemplo.invalid");
  });
  it("e-mail livre e regravar o próprio e-mail continuam funcionando", async () => {
    expect((await CAD.alterarCadastroTitular(1, { email: "livre@exemplo.invalid" })).campos.email).toBe("livre@exemplo.invalid");
    expect((await CAD.alterarCadastroTitular(1, { email: "livre@exemplo.invalid" })).campos.email).toBe("livre@exemplo.invalid");
  });
});
