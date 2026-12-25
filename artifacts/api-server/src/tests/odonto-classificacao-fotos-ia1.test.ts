/** IA 1 classifica a vista de fotos já gravadas (ordem 25/12). Banco descartável, transporte simulado, imagens fictícias. Sem rede, sem custo. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { CONFIANCA_MINIMA_AUTO, classificarFotosComIa1, decidirProposta, validarClassificacao } from "../lib/odonto-ia/classificacao-fotos-ia1";
import type { ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";
import type { Transporte } from "../lib/odonto-ia/transportes";

const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const mem = new Map<string, Buffer>();
const arm: ArmazenamentoOdonto = { gravar: async (c, b) => { mem.set(c, b); }, ler: async (c) => { const b = mem.get(c); if (!b) throw new Error("ausente"); return b; } };
const exec = (q: any) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params) as any; };
const jpeg = (m: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`FICTICIA-${m}`.repeat(10))]);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const foto = (id: string, vista = "oclusal-superior", c = 92, amb = false, alt: string | null = null) => ({ id, vista, confianca: c, evidencia: "Superfície mastigatória e rafe palatina visíveis (descrição fictícia de teste).", ambigua: amb, alternativa: alt });
const duble = (fotos: unknown[], papel = "classificacao_vista"): Transporte => async () => ({ texto: JSON.stringify({ versaoContrato: 1, papel, fotos }), modeloResolvido: "duble", reciboId: "r-duble", tokensEntrada: 10, tokensSaida: 10 });

async function semear(client: number, n: number, subtipo: string | null = null): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = jpeg(`c${client}-${i}-${Math.random()}`), path = `odonto/1/${client}/fotos/${i}-${Math.random()}.jpg`; mem.set(path, b);
    const r = await pg.pool.query("INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, data_exame, subtipo) VALUES (1,$1,'photo','f',$2,$3,$4,$5,'2026-12-12',$6) RETURNING id", [client, `f${client}-${i}-${Math.random()}.jpeg`, path, b.length, sha(b), subtipo]);
    ids.push(Number(r.rows[0].id));
  }
  return ids;
}
beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("CREATE TABLE paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(1,'Sintetico B'),(1,'Sintetico C')");
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8"));
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS subtipo text, ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/pax-odonto-fotos-propostas-vista.sql", import.meta.url), "utf8"));
  await pg.pool.query("CREATE TABLE odonto_ia_config (papel text, servico text, modelo text, preco_entrada_usd_por_mtok numeric, preco_saida_usd_por_mtok numeric, max_tokens_saida int, timeout_ms int, ativo boolean)");
  await pg.pool.query("INSERT INTO odonto_ia_config VALUES ('visao','gemini','duble',3,15,8192,90000,true)");
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("determinístico: contrato e decisão", () => {
  it("valida formato exato, vista permitida, quantidade e evidência mínima", () => {
    expect(validarClassificacao({ versaoContrato: 1, papel: "classificacao_vista", fotos: [foto("foto-1"), foto("foto-2", "indefinida", 20, true, "frontal-oclusao")] }, 2)).toEqual([]);
    expect(validarClassificacao({ versaoContrato: 1, papel: "classificacao_vista", fotos: [foto("foto-1")] }, 2).join()).toMatch(/exatamente 2/);
    expect(validarClassificacao({ versaoContrato: 1, papel: "classificacao_vista", fotos: [foto("foto-1", "vista-inventada")] }, 1).join()).toMatch(/vista inválida/);
    expect(validarClassificacao({ versaoContrato: 1, papel: "classificacao_vista", fotos: [{ ...foto("foto-1"), fdi: 11 }] }, 1).join()).toMatch(/campo "fdi" não existe/);
    expect(validarClassificacao({ versaoContrato: 1, papel: "classificacao_vista", fotos: [{ ...foto("foto-1"), evidencia: "curta" }] }, 1).join()).toMatch(/evidencia/);
  });
  it(`só aplica sozinha com confiança >= ${CONFIANCA_MINIMA_AUTO}, sem ambiguidade e com vista definida`, () => {
    expect(decidirProposta(foto("foto-1", "oclusal-superior", 80))).toBe("aplicada_automatica");
    expect(decidirProposta(foto("foto-1", "oclusal-superior", 79))).toBe("revisao_humana");
    expect(decidirProposta(foto("foto-1", "oclusal-superior", 99, true, "frontal-oclusao"))).toBe("revisao_humana");
    expect(decidirProposta(foto("foto-1", "indefinida", 99))).toBe("revisao_humana");
  });
});

describe("semântico: persistência com evidência, revisão só dos ambíguos, sem sobrescrever decisão humana", () => {
  it("3 confiantes aplicam a vista na mesma linha; a ambígua fica para revisão e sem vista", async () => {
    const ids = await semear(1, 4), antes = Number((await pg.pool.query("SELECT count(*) FROM odonto_exames")).rows[0].count);
    const r = await classificarFotosComIa1({ exec, armazenamento: arm, transporteDuble: () => duble([foto("foto-1", "oclusal-superior", 95), foto("foto-2", "frontal-oclusao", 90), foto("foto-3", "lateral-direita", 85), foto("foto-4", "oclusal-inferior", 55, true, "oclusal-superior")]) }, { empresaId: 1, clientId: 1, exameIds: ids, criadoPor: "teste" });
    expect(r.resultados.map((x) => x.estado)).toEqual(["aplicada_automatica", "aplicada_automatica", "aplicada_automatica", "revisao_humana"]);
    const l = (await pg.pool.query("SELECT id, subtipo, notas FROM odonto_exames WHERE client_id=1 ORDER BY id")).rows;
    expect(l.map((x: any) => x.subtipo)).toEqual(["oclusal-superior", "frontal-oclusao", "lateral-direita", null]);
    expect(l[0].notas).toMatch(/IA 1 \(proposta com confianca 95%\)/);
    expect(Number((await pg.pool.query("SELECT count(*) FROM odonto_exames")).rows[0].count)).toBe(antes);
    const pr = (await pg.pool.query("SELECT vista_proposta, confianca, evidencia, ambigua, alternativa, estado, recibo FROM odonto_fotos_propostas_vista WHERE client_id=1 ORDER BY exame_id")).rows;
    expect(pr).toHaveLength(4); expect(pr[3]).toMatchObject({ ambigua: true, alternativa: "oclusal-superior", estado: "revisao_humana" }); expect(pr[3].evidencia.length).toBeGreaterThan(9); expect(pr[0].recibo[0].recibo).toBe("r-duble");
  });
  it("foto já classificada por humano nunca é enviada nem sobrescrita", async () => {
    const ids = await semear(2, 1, "frontal-oclusao"); let chamou = false;
    await expect(classificarFotosComIa1({ exec, armazenamento: arm, transporteDuble: () => async () => { chamou = true; throw new Error("não deveria"); } }, { empresaId: 1, clientId: 2, exameIds: ids, criadoPor: "t" })).rejects.toThrow(/decisão humana/);
    expect(chamou).toBe(false);
  });
  it("hash diferente do registro bloqueia antes de qualquer envio; foto de outro cliente é 404", async () => {
    const ids = await semear(3, 1); let chamou = false;
    await pg.pool.query("UPDATE odonto_exames SET sha256='0000' WHERE id=$1", [ids[0]]);
    const dep = { exec, armazenamento: arm, transporteDuble: () => async () => { chamou = true; throw new Error("x"); } } as any;
    await expect(classificarFotosComIa1(dep, { empresaId: 1, clientId: 3, exameIds: ids, criadoPor: "t" })).rejects.toThrow(/hash/);
    await expect(classificarFotosComIa1(dep, { empresaId: 1, clientId: 1, exameIds: ids, criadoPor: "t" })).rejects.toThrow(/não pertence/);
    expect(chamou).toBe(false);
  });
  it("saída fora do contrato (vista inventada, FDI) não grava nada", async () => {
    const ids = await semear(2, 2);
    await expect(classificarFotosComIa1({ exec, armazenamento: arm, transporteDuble: () => duble([foto("foto-1", "vista-inventada"), foto("foto-2")]) }, { empresaId: 1, clientId: 2, exameIds: ids, criadoPor: "t" })).rejects.toThrow();
    expect(Number((await pg.pool.query("SELECT count(*) FROM odonto_fotos_propostas_vista WHERE client_id=2")).rows[0].count)).toBe(0);
    expect((await pg.pool.query("SELECT subtipo FROM odonto_exames WHERE id = ANY($1)", [ids])).rows.every((x: any) => x.subtipo === null)).toBe(true);
  });
});
