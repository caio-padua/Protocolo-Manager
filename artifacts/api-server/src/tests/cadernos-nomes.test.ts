import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, text } from "drizzle-orm/pg-core";
import { nomesCadernosCorrespondem, normalizarNomeCaderno } from "../lib/cadernos-nomes";
import { resolverCodigosCadernos } from "../lib/cadernos-resolver";

describe("Chaves de nomes dos cadernos", () => {
  it.each([
    ["tirzepatida", "Tirzepatida"],
    ["ESTRADIOL", "Estradiol"],
    ["Acido alfa lipoico", "Ácido alfa lipóico"],
    ["ÁCIDO FÓLICO", "acido folico"],
    ["A\u0301cido fo\u0301lico", "Ácido fólico"],
  ])("%s corresponde a %s", (enviado, cadastrado) => {
    expect(normalizarNomeCaderno(enviado)).toBe(normalizarNomeCaderno(cadastrado));
  });

  it("não elimina doses ou pontuação que distinguem cadastros", () => {
    expect(normalizarNomeCaderno("Estradiol 50 mg")).not.toBe(normalizarNomeCaderno("Estradiol 100 mg"));
    expect(normalizarNomeCaderno("Vitamina B-12")).not.toBe(normalizarNomeCaderno("Vitamina B12"));
  });
});

// Somente cluster descartável local, nunca DATABASE_URL da aplicação.
const socket = process.env.PAXTER_CADERNOS_TEST_SOCKET;
describe.skipIf(!socket)("Busca de cadernos no PostgreSQL isolado", () => {
  const pool = new Pool({
    host: socket, port: 55448, user: "runner", database: "cadernos_test",
  });
  const db = drizzle(pool);
  const catalogo = pgTable("cadernos_catalogo_teste", {
    name: text("name").notNull(),
    procedureType: text("procedure_type"),
    categoryType: text("category_type"),
    viaUso: text("via_uso"),
  });
  beforeAll(async () => {
    const { rows } = await pool.query("SELECT current_database() AS name");
    if (!socket?.startsWith("/tmp/") || rows[0].name !== "cadernos_test") {
      throw new Error("O teste exige banco descartável e socket local em /tmp.");
    }
    await pool.query(`CREATE TABLE cadernos_catalogo_teste (
      name text NOT NULL, procedure_type text, category_type text, via_uso text
    )`);
    await db.insert(catalogo).values([
      { name: "Estradiól", procedureType: "implant" },
      { name: "Tirzepatida", procedureType: "sc" },
      { name: "Ácido Fólico", procedureType: "im", categoryType: "formula", viaUso: "IM" },
      { name: "Acido Alfa Lipoico", procedureType: "iv" },
      { name: "Vitamina C 10%", procedureType: "iv" },
      { name: "Vitamina C 100%", procedureType: "im" },
    ]);
  });
  afterAll(async () => { await pool.end(); });

  it.each([
    ["ESTRADIOL", "implant", "CIMP"],
    ["estradio\u0301l", "implant", "CIMP"],
    ["tirzepatida", "sc", "CINC"],
    ["ACIDO FOLICO", "im", "CFOR"],
    ["ácido alfa lipóico", "iv", "CEND"],
  ])("recupera cadastro e caderno para %s", async (nome, tipo, codigo) => {
    const rows = await db.select().from(catalogo)
      .where(nomesCadernosCorrespondem(catalogo.name, [nome]));
    const porNome = new Map(rows.map(row => [normalizarNomeCaderno(row.name), row]));
    const cadastro = porNome.get(normalizarNomeCaderno(nome));
    expect(cadastro?.procedureType).toBe(tipo);
    const resultado = resolverCodigosCadernos([{
      nome,
      procedureType: cadastro?.procedureType,
      categoryType: cadastro?.categoryType,
      viaCadastro: cadastro?.viaUso,
    }]);
    expect(resultado.codigos.has(codigo)).toBe(true);
    expect(resultado.revisao).toEqual([]);
  });

  it("não interpreta porcentagem como curinga ou confunde doses", async () => {
    const rows = await db.select().from(catalogo)
      .where(nomesCadernosCorrespondem(catalogo.name, ["vitamina c 10%"]));
    expect(rows.map(row => row.name)).toEqual(["Vitamina C 10%"]);
  });

  it("nome inexistente não toma via emprestada e exige revisão", async () => {
    const rows = await db.select().from(catalogo)
      .where(nomesCadernosCorrespondem(catalogo.name, ["Substância inexistente"]));
    expect(rows).toEqual([]);
    expect(resolverCodigosCadernos([{ nome: "Substância inexistente" }]).revisao)
      .toEqual([{ nome: "Substância inexistente", motivo: "via_nao_identificada" }]);
  });

  it("lista vazia não recupera o catálogo inteiro", async () => {
    expect(await db.select().from(catalogo)
      .where(nomesCadernosCorrespondem(catalogo.name, []))).toEqual([]);
  });
});
