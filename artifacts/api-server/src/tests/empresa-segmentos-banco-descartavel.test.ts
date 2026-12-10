/** Segmentos da empresa — SQL real em BANCO DESCARTAVEL (nunca toca DATABASE_URL), dados fictícios. */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { areaLegadaDerivada, categoriasDasEmpresas, habilitacaoAtendimentoDaEmpresa, migrarAreaLegadaParaCategoria, criarTabelasSegmentos, ErroSegmentos, listarCatalogo, listarSegmentosDaEmpresa, proporClassificacaoMedicina, salvarSegmentosDaEmpresa } from "../lib/empresa-segmentos";

const PG_BIN = process.env.PG_BIN_DIR ?? "/nix/store/bgwr5i8jf8jpg75rr53rz3fqv5k8yrwp-postgresql-16.10/bin";
let dir = "";
let proc: ChildProcess | null = null;
let pool: pg.Pool;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "pgseg-"));
  const dados = join(dir, "dados");
  execFileSync(join(PG_BIN, "initdb"), ["-D", dados, "-A", "trust", "-U", "teste"], { stdio: "ignore" });
  proc = spawn(join(PG_BIN, "postgres"), ["-D", dados, "-c", "listen_addresses=", "-k", dir], { stdio: "ignore" });
  for (let i = 0; i < 60; i++) { if (existsSync(join(dir, ".s.PGSQL.5432"))) break; await new Promise((r) => setTimeout(r, 250)); }
  pool = new pg.Pool({ host: dir, user: "teste", database: "postgres", max: 5 });
  for (let i = 0; i < 80; i++) { try { await pool.query("SELECT 1"); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  await pool.query("CREATE TABLE empresas (id SERIAL PRIMARY KEY, nome TEXT, tipo TEXT DEFAULT 'clinic', status TEXT DEFAULT 'ATIVO', ativa BOOLEAN DEFAULT TRUE, area_atuacao TEXT, is_platform_owner BOOLEAN DEFAULT FALSE)");
  await pool.query(`INSERT INTO empresas (nome, tipo, status, ativa, area_atuacao) VALUES
    ('Clinica Medica A','clinic','ATIVO',true,'medicina'),
    ('Clinica Medica B','clinic','ATIVO',true,'medicina'),
    ('Odontologia Fictícia','clinic','ATIVO',true,NULL),
    ('Arquivada','clinic','ARQUIVADA',false,'medicina'),
    ('Laboratorio Tecnico','genesis_seed','ATIVO',true,'medicina'),
    ('Clinica Teste Interno','clinic','ATIVO',true,'medicina'),
    ('Clinica Psico','clinic','ATIVO',true,'psicologia'),
    ('Clinica Medica Ja Classificada','clinic','ATIVO',true,'medicina')`);
  await criarTabelasSegmentos(pool);
  await criarTabelasSegmentos(pool); // idempotente
}, 60000);

afterAll(async () => {
  await pool?.end().catch(() => {});
  if (proc) { proc.kill("SIGINT"); await new Promise((r) => setTimeout(r, 800)); }
  if (dir.startsWith(join(tmpdir(), "pgseg-"))) rmSync(dir, { recursive: true, force: true });
});

const idSeg = async (slug: string) => (await listarCatalogo(pool)).find((s) => s.slug === slug)!;

describe("catálogo", () => {
  it("semeia 12 categorias e 63 especialidades com a contagem exata do CEO, sem duplicar ao repetir", async () => {
    const c = await listarCatalogo(pool);
    expect(c).toHaveLength(12);
    const contagem = Object.fromEntries(c.map((s) => [s.slug, s.especialidades.length]));
    expect(contagem).toEqual({
      medicina: 12, odontologia: 9, "educacao-fisica": 4, nutricao: 5, fisioterapia: 6, "biomedicina-estetica": 6,
      psicologia: 5, fonoaudiologia: 4, enfermagem: 4, farmacia: 2, "terapia-ocupacional": 2, "terapias-integrativas": 4,
    });
    expect(c.flatMap((s) => s.especialidades)).toHaveLength(63);
    expect((await pool.query("SELECT count(*)::int n FROM segmentos_especialidades")).rows[0].n).toBe(63);
  });
  it("mantém nomes, conselho de referência e tela planejada como metadado", async () => {
    const med = await idSeg("medicina");
    expect(med.conselho).toBe("CRM");
    expect(med.especialidades.find((e) => e.nome === "Medicina Integrativa")?.telaPlanejada).toBe("Anamnese Metabólica e Exames");
    expect(med.especialidades.find((e) => e.nome === "Dermatologia")?.telaPlanejada).toBe("Mapa Facial e Estética");
    const odo = await idSeg("odontologia");
    expect(odo.especialidades.find((e) => e.nome === "Estética Dental")?.descricao).toBe("Lentes e facetas.");
    expect(odo.especialidades.find((e) => e.nome === "Harmonização Orofacial (HOF)")?.telaPlanejada).toBe("Mapa Facial e Estética");
    expect((await idSeg("psicologia")).observacao).toMatch(/Sigilo Absoluto/);
    expect((await idSeg("terapias-integrativas")).conselho).toBeNull();
    expect((await idSeg("farmacia")).nome).toBe("Farmácia Clínica e Estética");
  });
  it("preserva edição do CEO ao repetir a semeadura", async () => {
    await pool.query("UPDATE segmentos_catalogo SET nome = 'Medicina Editada' WHERE slug = 'medicina'");
    await pool.query("UPDATE segmentos_especialidades SET tela_planejada = 'Outra' WHERE slug = 'dermatologia'");
    await criarTabelasSegmentos(pool);
    expect((await idSeg("medicina")).nome).toBe("Medicina Editada");
    expect((await idSeg("medicina")).especialidades.find((e) => e.slug === "dermatologia")?.telaPlanejada).toBe("Outra");
    await pool.query("UPDATE segmentos_catalogo SET nome = 'Medicina' WHERE slug = 'medicina'");
  });
});

describe("empresa em mais de um segmento", () => {
  it("grava Odontologia > Estética Dental e permite um segundo segmento", async () => {
    const odo = await idSeg("odontologia"); const med = await idSeg("medicina");
    const r = await salvarSegmentosDaEmpresa(pool, 3, [
      { segmentoId: odo.id, especialidadeId: odo.especialidades[0].id },
      { segmentoId: med.id, especialidadeId: null },
    ]);
    expect(r).toHaveLength(2);
    expect(await listarSegmentosDaEmpresa(pool, 3)).toEqual(r);
  });
  it("repetir o salvamento não duplica e substituir remove o que saiu", async () => {
    const odo = await idSeg("odontologia");
    const item = { segmentoId: odo.id, especialidadeId: odo.especialidades[0].id };
    await salvarSegmentosDaEmpresa(pool, 3, [item, item]);
    expect(await listarSegmentosDaEmpresa(pool, 3)).toEqual([item]);
    expect(await salvarSegmentosDaEmpresa(pool, 3, [])).toEqual([]);
  });
  it("segmento com especialidade dispensa a linha só-segmento", async () => {
    const odo = await idSeg("odontologia");
    const r = await salvarSegmentosDaEmpresa(pool, 3, [{ segmentoId: odo.id, especialidadeId: null }, { segmentoId: odo.id, especialidadeId: odo.especialidades[0].id }]);
    expect(r).toHaveLength(1);
    await salvarSegmentosDaEmpresa(pool, 3, []);
  });
  it("recusa especialidade de outro segmento, segmento inexistente e empresa inexistente — sem gravar nada", async () => {
    const odo = await idSeg("odontologia"); const med = await idSeg("medicina");
    await expect(salvarSegmentosDaEmpresa(pool, 3, [{ segmentoId: med.id, especialidadeId: odo.especialidades[0].id }])).rejects.toMatchObject({ codigo: "especialidade_invalida" });
    await expect(salvarSegmentosDaEmpresa(pool, 3, [{ segmentoId: 9999, especialidadeId: null }])).rejects.toBeInstanceOf(ErroSegmentos);
    await expect(salvarSegmentosDaEmpresa(pool, 9999, [{ segmentoId: med.id, especialidadeId: null }])).rejects.toMatchObject({ codigo: "empresa_inexistente" });
    expect(await listarSegmentosDaEmpresa(pool, 3)).toEqual([]);
  });
  it("lista inválida não apaga o que já existia", async () => {
    const med = await idSeg("medicina");
    await salvarSegmentosDaEmpresa(pool, 1, [{ segmentoId: med.id, especialidadeId: med.especialidades[0].id }]);
    await expect(salvarSegmentosDaEmpresa(pool, 1, "lixo")).rejects.toBeInstanceOf(ErroSegmentos);
    await expect(salvarSegmentosDaEmpresa(pool, 1, [{ segmentoId: "x" }])).rejects.toBeInstanceOf(ErroSegmentos);
    expect(await listarSegmentosDaEmpresa(pool, 1)).toHaveLength(1);
    await salvarSegmentosDaEmpresa(pool, 1, []);
  });
});

describe("proposta de classificação (somente leitura)", () => {
  it("só propõe médicas ativas, sem teste, técnicas, arquivadas, de outra área ou já classificadas — e não grava", async () => {
    const med = await idSeg("medicina");
    await salvarSegmentosDaEmpresa(pool, 8, [{ segmentoId: med.id, especialidadeId: null }]);
    const antes = (await pool.query("SELECT count(*)::int n FROM empresa_segmentos")).rows[0].n;
    const p = await proporClassificacaoMedicina(pool);
    expect(p.candidatas.map((c) => c.id)).toEqual([1, 2]);
    const motivo = (id: number) => p.excluidas.find((e) => e.id === id)?.motivo ?? "";
    expect(motivo(3)).toMatch(/não informada/);
    expect(motivo(4)).toMatch(/arquivada/);
    expect(motivo(5)).toMatch(/técnico/);
    expect(motivo(6)).toMatch(/teste/);
    expect(motivo(7)).toMatch(/psicologia/);
    expect(motivo(8)).toMatch(/já tem classificação/);
    expect((await pool.query("SELECT count(*)::int n FROM empresa_segmentos")).rows[0].n).toBe(antes);
  });
});

describe("fonte única: categorias derivadas, atendimento e migração do legado", () => {
  const limpar = () => pool.query("DELETE FROM empresa_segmentos");
  it("múltiplas categorias com especialidades por categoria; ausência de categoria devolve vazio (sem padrão medicina)", async () => {
    await limpar();
    const med = await idSeg("medicina"); const odo = await idSeg("odontologia"); const ef = await idSeg("educacao-fisica"); const psi = await idSeg("psicologia");
    const esp = (s: typeof med, nome: string) => s.especialidades.find((e) => e.nome === nome)!.id;
    await salvarSegmentosDaEmpresa(pool, 1, [
      { segmentoId: med.id, especialidadeId: esp(med, "Medicina Integrativa") }, { segmentoId: med.id, especialidadeId: esp(med, "Dermatologia") },
      { segmentoId: odo.id, especialidadeId: esp(odo, "Estética Dental") },
    ]);
    await salvarSegmentosDaEmpresa(pool, 2, [{ segmentoId: ef.id, especialidadeId: esp(ef, "Pilates") }, { segmentoId: psi.id, especialidadeId: null }]);
    const mapa = await categoriasDasEmpresas(pool, [1, 2, 3]);
    expect(mapa.get(1)!.map((c) => [c.slug, c.especialidades.map((e) => e.nome)])).toEqual([["medicina", ["Medicina Integrativa", "Dermatologia"]], ["odontologia", ["Estética Dental"]]]);
    expect(mapa.get(3)).toEqual([]);
    const h1 = await habilitacaoAtendimentoDaEmpresa(pool, 1);
    expect(h1.segmentos.sort()).toEqual(["medicina", "odontologia"]);
    expect(h1.especialidades).toEqual(["medicina/medicina-integrativa", "medicina/dermatologia", "odontologia/estetica-dental"]);
    const h2 = await habilitacaoAtendimentoDaEmpresa(pool, 2);
    expect(h2.segmentos).toEqual(["pilates"]); // Psicologia ainda não tem módulo de atendimento: não inventa segmento
    const h3 = await habilitacaoAtendimentoDaEmpresa(pool, 3);
    expect(h3.segmentos).toEqual([]);
    expect(h3.especialidades).toEqual([]);
  });
  it("isolamento: classificar uma empresa não altera a habilitação de outra", async () => {
    await limpar();
    const odo = await idSeg("odontologia"); const med = await idSeg("medicina");
    await salvarSegmentosDaEmpresa(pool, 3, [{ segmentoId: odo.id, especialidadeId: odo.especialidades[0].id }]);
    await salvarSegmentosDaEmpresa(pool, 1, [{ segmentoId: med.id, especialidadeId: null }]);
    expect((await habilitacaoAtendimentoDaEmpresa(pool, 3)).segmentos).toEqual(["odontologia"]);
    expect((await habilitacaoAtendimentoDaEmpresa(pool, 1)).segmentos).toEqual(["medicina"]);
    await salvarSegmentosDaEmpresa(pool, 1, []);
    expect((await habilitacaoAtendimentoDaEmpresa(pool, 3)).segmentos).toEqual(["odontologia"]);
    expect((await habilitacaoAtendimentoDaEmpresa(pool, 1)).segmentos).toEqual([]);
  });
  it("valor legado derivado da nova fonte, nunca independente", () => {
    expect(areaLegadaDerivada([])).toBeNull();
    expect(areaLegadaDerivada([{ slug: "odontologia" }, { slug: "medicina" }])).toBe("odontologia");
    expect(areaLegadaDerivada([{ slug: "farmacia" }])).toBe("outra");
  });
  it("migração do legado: só empresa SEM categoria e com valor exato; idempotente; relatório não grava", async () => {
    await limpar();
    const med = await idSeg("medicina");
    await salvarSegmentosDaEmpresa(pool, 8, [{ segmentoId: med.id, especialidadeId: med.especialidades[0].id }]); // já classificada: preservada
    const seco = await migrarAreaLegadaParaCategoria(pool, false);
    expect((await pool.query("SELECT count(*)::int n FROM empresa_segmentos")).rows[0].n).toBe(1);
    expect(seco.migradas.map((m) => m.id)).toEqual([1, 2, 4, 5, 6, 7]);
    const r = await migrarAreaLegadaParaCategoria(pool, true);
    expect(r.migradas.map((m) => m.id)).toEqual([1, 2, 4, 5, 6, 7]);
    expect(r.semEquivalente.map((m) => m.id)).toEqual([3]); // sem área legada / sem valor: nada inventado
    expect(r.jaClassificadas).toBe(1);
    const depois = await pool.query("SELECT empresa_id, especialidade_id FROM empresa_segmentos ORDER BY empresa_id");
    expect(depois.rows.find((x) => x.empresa_id === 8)!.especialidade_id).toBe(med.especialidades[0].id);
    expect(depois.rows.filter((x) => x.empresa_id !== 8).every((x) => x.especialidade_id === null)).toBe(true);
    const de_novo = await migrarAreaLegadaParaCategoria(pool, true);
    expect(de_novo.migradas).toEqual([]);
    expect((await pool.query("SELECT count(*)::int n FROM empresa_segmentos")).rows[0].n).toBe(7);
    // o campo legado não foi tocado
    expect((await pool.query("SELECT area_atuacao FROM empresas WHERE id=7")).rows[0].area_atuacao).toBe("psicologia");
  });
});
