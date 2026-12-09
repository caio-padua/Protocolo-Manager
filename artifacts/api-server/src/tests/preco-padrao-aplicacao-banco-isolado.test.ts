import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));

import { cadastrarItemPadrao, confirmarClinica, ErroPrecoPadrao, gravarPrecoFixo, type ItemPadrao } from "../lib/preco-padrao-aplicacao";
import { aplicarAgora, salvarConfiguracao, PARAMETROS_ZERO } from "../lib/precificacao";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);

const ITENS: ItemPadrao[] = [
  { nome: "IGF-BP3", doseTotal: "10 UI", forma: "ampola", precoCentavos: 30000, categoria: "GERAL", tipoCategoria: "Hormonio" },
  { nome: "TESTOSTERONA BIOIDENTICA TIME RELEASE", doseTotal: "250 mg", forma: "frasco", precoCentavos: 19000, categoria: "GERAL", tipoCategoria: "Hormonio" },
  { nome: "POOL TRIMETILADOR", doseTotal: "2,5 mg + 3,5 mg + 30 mg", forma: "ampola", precoCentavos: 19500, categoria: "ORTOMOLECULAR", tipoCategoria: "Blend",
    mistura: { componentes: [{ nome: "METILCOBALAMINA", dose: 2.5, unidade: "mg" }, { nome: "METILFOLATO", dose: 3.5, unidade: "mg" }, { nome: "PIRIDOXAL-5-FOSFATO", dose: 30, unidade: "mg" }] } },
  { nome: "SOMATROPINA LIBERACAO LENTA", doseTotal: "5 UI", forma: "frasco", precoCentavos: 25000, categoria: "GERAL", tipoCategoria: "Hormonio" },
];

beforeAll(async () => {
  banco = await startIsolatedPostgres();
  state.pool = banco.pool;
  await q(`
    CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean);
    INSERT INTO empresas VALUES (1,'Instituto Pádua',true),(2,'Outra Clínica',true),(3,'Instituto Pádua',false);
    CREATE TABLE professionals(id integer PRIMARY KEY);
    CREATE TABLE substances(id serial PRIMARY KEY, name text NOT NULL, via_uso text, price_per_unit real NOT NULL DEFAULT 0,
      category text NOT NULL, is_blend boolean NOT NULL DEFAULT false, composicao text, disponivel boolean,
      antioxidante boolean NOT NULL DEFAULT false, color text NOT NULL, procedure_type text NOT NULL DEFAULT 'iv', category_type text, sub_categoria text, default_dose text);
    CREATE TABLE substance_blend_components(id serial PRIMARY KEY, substance_id integer, component_substance_id integer, sort_order integer,
      component_name text, dose_value real, dose_unit text);
    INSERT INTO substances(id,name,category,color,price_per_unit) VALUES (10,'COENZIMA','GERAL','#000',77);
    SELECT setval(pg_get_serial_sequence('substances','id'), 100);
    CREATE TABLE budget_catalog(id serial PRIMARY KEY, name text, unit_price_cents integer NOT NULL DEFAULT 0,
      active boolean NOT NULL DEFAULT true, substance_id integer, updated_at timestamptz DEFAULT now());
    INSERT INTO budget_catalog(name, unit_price_cents, substance_id) VALUES ('Coenzima', 7700, 10);
    CREATE TABLE stock_items(id serial PRIMARY KEY, substance_id integer NOT NULL, quantity real NOT NULL DEFAULT 0,
      unit text NOT NULL DEFAULT 'amp', minimum_stock real NOT NULL DEFAULT 0, lot text, expiration_date text,
      empresa_id integer, updated_at timestamptz NOT NULL DEFAULT now());
  `);
  for (const m of ["20261111-fornecedores-cadastrados.sql", "20261111-substance-variantes.sql", "20261119-precificacao-estoque.sql", "20261119-matriz-vias-produto-fonte.sql", "20261209-preco-padrao-aplicacao.sql"]) await q(migracao(m));
  await q(migracao("20261209-preco-padrao-aplicacao.sql")); // idempotente
  await q(`INSERT INTO substance_variantes(empresa_id,substance_id,dose_total,forma,vias_fonte) VALUES (2,10,'100 mg','ampola','IM')`);
  await q(`INSERT INTO preco_publicado(empresa_id,variante_id,preco_centavos,origem) VALUES (2,1,12345,'auto')`);
}, 90_000);
afterAll(async () => { if (banco) await banco.stop(); }, 60_000);

const snapshotGlobal = async () => ({
  subs: (await q(`SELECT id,name,price_per_unit FROM substances WHERE id=10`)).rows,
  orc: (await q(`SELECT * FROM budget_catalog ORDER BY id`)).rows,
  outra: (await q(`SELECT * FROM preco_publicado WHERE empresa_id=2`)).rows,
});

describe("preço-padrão fixo por aplicação", () => {
  it("cadastra os 4 itens só na clínica certa, sem tocar globais nem outra clínica", async () => {
    const antes = await snapshotGlobal();
    for (const i of ITENS) { const r = await cadastrarItemPadrao(state.pool, 1, 7, i); expect(r.substanciaNova && r.varianteNova && r.alterado).toBe(true); }
    expect(await snapshotGlobal()).toEqual(antes);
    const pp = (await q(`SELECT s.name, v.dose_total, p.preco_centavos, p.origem FROM preco_publicado p JOIN substance_variantes v ON v.id=p.variante_id AND v.empresa_id=p.empresa_id JOIN substances s ON s.id=v.substance_id WHERE p.empresa_id=1 ORDER BY p.preco_centavos`)).rows;
    expect(pp.map((r: any) => [r.name, r.dose_total, r.preco_centavos, r.origem])).toEqual([
      ["TESTOSTERONA BIOIDENTICA TIME RELEASE", "250 mg", 19000, "padrao_comercial"],
      ["POOL TRIMETILADOR", "2,5 mg + 3,5 mg + 30 mg", 19500, "padrao_comercial"],
      ["SOMATROPINA LIBERACAO LENTA", "5 UI", 25000, "padrao_comercial"],
      ["IGF-BP3", "10 UI", 30000, "padrao_comercial"]]);
    expect((await q(`SELECT count(*)::int n FROM preco_publicado WHERE empresa_id=2`)).rows[0].n).toBe(1);
    expect((await q(`SELECT count(*)::int n FROM substance_variantes WHERE empresa_id=2`)).rows[0].n).toBe(1);
  });
  it("nasce indisponível (não publica) e o pool guarda os 3 componentes", async () => {
    expect((await q(`SELECT count(*)::int n FROM substances WHERE id>100 AND disponivel IS NOT FALSE`)).rows[0].n).toBe(0);
    expect((await q(`SELECT component_name,dose_value,dose_unit FROM substance_blend_components ORDER BY sort_order`)).rows.map((r: any) => `${r.component_name} ${r.dose_value}${r.dose_unit}`))
      .toEqual(["METILCOBALAMINA 2.5mg", "METILFOLATO 3.5mg", "PIRIDOXAL-5-FOSFATO 30mg"]);
  });
  it("cálculo por aplicação: total = preço x número de aplicações, em centavos inteiros", async () => {
    const ps = (await q(`SELECT preco_centavos p FROM preco_publicado WHERE empresa_id=1 ORDER BY preco_centavos`)).rows.map((r: any) => r.p);
    expect(ps.map((p: number) => p * 4)).toEqual([76000, 78000, 100000, 120000]);
  });
  it("repetir não duplica nada nem gera histórico novo", async () => {
    const h0 = (await q(`SELECT count(*)::int n FROM preco_publicado_historico`)).rows[0].n;
    for (const i of ITENS) { const r = await cadastrarItemPadrao(state.pool, 1, 7, i); expect(r.substanciaNova || r.varianteNova || r.alterado).toBe(false); }
    expect((await q(`SELECT count(*)::int n FROM substances WHERE id>100`)).rows[0].n).toBe(4);
    expect((await q(`SELECT count(*)::int n FROM substance_variantes WHERE empresa_id=1`)).rows[0].n).toBe(4);
    expect((await q(`SELECT count(*)::int n FROM preco_publicado_historico`)).rows[0].n).toBe(h0);
  });
  it("10 UI e 5 UI do mesmo nome são apresentações separadas; 250 mg não vira 200 mg", async () => {
    const r1 = await cadastrarItemPadrao(state.pool, 1, 7, { ...ITENS[0], doseTotal: "5 UI", precoCentavos: 11100 });
    expect(r1.varianteNova).toBe(true); expect(r1.substanciaNova).toBe(false);
    const v10 = (await q(`SELECT p.preco_centavos p FROM preco_publicado p JOIN substance_variantes v ON v.id=p.variante_id WHERE v.dose_total='10 UI' AND p.empresa_id=1`)).rows[0].p;
    expect(v10).toBe(30000);
    const r2 = await cadastrarItemPadrao(state.pool, 1, 7, { ...ITENS[1], doseTotal: "200 mg", precoCentavos: 17000 });
    expect(r2.varianteNova).toBe(true);
    expect((await q(`SELECT preco_centavos p FROM preco_publicado p JOIN substance_variantes v ON v.id=p.variante_id WHERE v.dose_total='250 mg' AND p.empresa_id=1`)).rows[0].p).toBe(19000);
  });
  it("isolamento: clínica 2 não grava preço em apresentação da clínica 1", async () => {
    const v = (await q(`SELECT id FROM substance_variantes WHERE empresa_id=1 LIMIT 1`)).rows[0].id;
    await expect(gravarPrecoFixo(state.pool, 2, v, 1, null)).rejects.toMatchObject({ status: 404 });
    expect((await q(`SELECT preco_centavos p FROM preco_publicado WHERE empresa_id=2`)).rows).toEqual([{ p: 12345 }]);
  });
  it("preço inválido é recusado", async () => {
    for (const p of [0, -5, 1.5, NaN, "300" as any]) await expect(gravarPrecoFixo(state.pool, 1, 1, p, null)).rejects.toBeInstanceOf(ErroPrecoPadrao);
  });
  it("prova da clínica: nome diferente ou inativa bloqueia", async () => {
    await expect(confirmarClinica(state.pool, 2, "Instituto Pádua")).rejects.toMatchObject({ status: 409 });
    await expect(confirmarClinica(state.pool, 3, "Instituto Pádua")).rejects.toMatchObject({ status: 409 });
    await expect(confirmarClinica(state.pool, 99, "Instituto Pádua")).rejects.toMatchObject({ status: 404 });
    await expect(confirmarClinica(state.pool, 1, "instituto padua")).resolves.toBeUndefined();
  });
  it("a precificação automática por custo não sobrescreve preço-padrão", async () => {
    const v = (await q(`SELECT v.id FROM substance_variantes v JOIN substances s ON s.id=v.substance_id WHERE v.empresa_id=1 AND s.name='IGF-BP3' AND v.dose_total='10 UI'`)).rows[0].id;
    await q(`INSERT INTO fornecedores_cadastrados(empresa_id,nome) VALUES (1,'Lab X')`);
    const f = (await q(`SELECT id FROM fornecedores_cadastrados WHERE empresa_id=1 LIMIT 1`)).rows[0].id;
    await q(`INSERT INTO substance_ofertas(empresa_id,variante_id,fornecedor_id,posicao,origem_chave,documento,pagina,linha,embalagem_original,fonte_texto,quantidade_embalagem,custo_unitario_centavos,custo_embalagem_centavos)
      VALUES (1,$1,$2,1,'kx','doc',1,1,'cx','t',1,5000,5000)`, [v, f]);
    await aplicarAgora(state.pool, 1, 7, ["IM", "SC", "IMPLANTE", "OUTRAS", "SEM_VIA"]);
    expect((await q(`SELECT preco_centavos p, origem o FROM preco_publicado WHERE empresa_id=1 AND variante_id=$1`, [v])).rows[0]).toEqual({ p: 30000, o: "padrao_comercial" });
  });
});
