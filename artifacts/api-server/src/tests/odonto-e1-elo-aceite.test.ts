import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { casoAnderson } from "@workspace/linha-unica";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { aplicarEloE1 } from "./helpers/protetico-e1";
import { cubo, stlBinario } from "./helpers/stl-sintetico";
import { criarRotasProtetico } from "../routes/protetico";
import { registrarExame, type ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";

/**
 * PX-ODONTO-08 (E1), item 3: aceite por clínica + laboratório vinculado + ordem + dente (FDI) + versão + hash.
 * Banco PostgreSQL descartável, armazenamento em memória, dados 100% sintéticos (caso Anderson, dentes 11, 21, 12 e 22; duas clínicas; dois laboratórios).
 * Determinístico: estados, versões, hashes, isolamento, atomicidade. Nenhuma IA, nenhum serviço externo.
 */
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = {
  gravar: async (c, b) => { memoria.set(c, b); },
  ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; },
};
const exec = (q: Parameters<typeof dialect.sqlToQuery>[0]) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); };
let sessao: { empresaId: number; dono?: boolean } | null = { empresaId: 1 };
const app = express(); app.use(express.json());
const mig = (f: string) => readFileSync(new URL(`../../../../scripts/migrations/${f}`, import.meta.url), "utf8");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

const LAB = 1, AURORA = 2, BETA = 3, LAB_OUTRO = 4;
const como = (empresaId: number, dono = false) => { sessao = { empresaId, dono }; };
const linha = () => casoAnderson();
const stl = { v11: stlBinario(cubo([0, 0, 0], 8)), v21: stlBinario(cubo([9, 0, 0], 8)), v12: stlBinario(cubo([-9, 0, 0], 6)), v22: stlBinario(cubo([18, 0, 0], 6)), v21b: stlBinario(cubo([9, 0, 0], 8.4)), v21c: stlBinario(cubo([9, 0, 0], 8.8)), v11b: stlBinario(cubo([0, 0, 0], 8.2)) };
const ex: Record<string, number> = {};
const exame = async (empresa: number, cliente: number, nome: string, bytes: Buffer) => (await registrarExame(exec, armazenamento, empresa, { clientId: cliente, nomeArquivo: `${nome}.stl`, bytes })).id;
const remessa = (corpo: object) => request(app).post("/protetico/remessas").send(corpo);
const corpoRemessa = (ordemRef: string, extra: object = {}) => ({
  laboratorioEmpresaId: LAB, ordemRef, clienteRef: "Anderson M. (sintético)", servico: "Lente de contato",
  pecas: [{ fdi: 11, exameId: ex.v11, dependeDe: [21] }, { fdi: 21, exameId: ex.v21, dependeDe: [11] }, { fdi: 12, exameId: ex.v12 }, { fdi: 22, exameId: ex.v22 }], ...extra,
});
const aceitar = (caso: number, fdi: number, versao: number, extra: object = {}) => request(app).post(`/protetico/casos/${caso}/aceite`).send({ decisao: "aceita", caso: linha(), fdi, versao, ...extra });
const recusar = (caso: number, fdi: number, versao: number, nota = "Margem fina demais") => request(app).post(`/protetico/casos/${caso}/aceite`).send({ decisao: "recusada", fdi, versao, nota });
const novaVersao = (caso: number, fdi: number, exameId: number, extra: object = {}) => request(app).post(`/protetico/casos/${caso}/pecas/${fdi}/versoes`).send({ exameId, ...extra });
const avancar = (caso: number) => request(app).post(`/protetico/casos/${caso}/avancar`);
const painel = async (caso: number) => (await request(app).get(`/protetico/casos/${caso}/aceite`)).body;
const estados = async (caso: number): Promise<Record<number, string>> => Object.fromEntries((await painel(caso)).situacao.pecas.map((p: any) => [p.fdi, p.estado]));
const n = async (consulta: string, p: unknown[] = []) => Number((await pg.pool.query(consulta, p)).rows[0].n);

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE IF NOT EXISTS paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')"); // PM-MED-01: a visibilidade do cofre consulta o vínculo PaxCare
  await pg.pool.query("CREATE TABLE empresas (id serial PRIMARY KEY, nome text)");
  await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Instituto Anderson (laboratório sintético)'),('Clínica Aurora (sintética)'),('Clínica Beta (sintética)'),('Laboratório Outro (sintético)')");
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (2,'Cliente Aurora sintético'),(3,'Cliente Beta sintético')");
  await pg.pool.query(mig("odonto-atlas-projetos.sql"));
  await pg.pool.query(mig("20261214_odonto_motor.sql"));
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  await pg.pool.query(mig("20261220_pax_protetico.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220b_pax_protetico_workspace.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220d_dentalworks_licenca_espessura_atalhos.sql").split("DO $$")[0]);
  await pg.pool.query("DO $$" + mig("20261220e_dentalworks_atalhos_ampliados.sql").split("DO $$")[1]);
  await pg.pool.query(mig("20261220f_dentalworks_jornada_anderson.sql"));
  await pg.pool.query(mig("pax-master-05-dentalworks-aceite.sql"));
  await aplicarEloE1(pg.pool, { criarExamesMinimos: false });
  for (const emp of [LAB, LAB_OUTRO]) {
    await pg.pool.query(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES ($1,'base','Base','x','ativo',1,'{}')`, [emp]);
    await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES ($1,0,'Recebido'),($1,1,'Ajuste e aprovação'),($1,2,'Na fresadora'),($1,3,'Pronto')`, [emp]);
    await pg.pool.query(`UPDATE protetico_etapas SET exige_aceite = true WHERE empresa_id = $1 AND ordem = 1`, [emp]);
  }
  await pg.pool.query(`UPDATE protetico_etapas SET exige_peca_vinculada = true WHERE empresa_id = ${LAB} AND ordem = 1`); // só o laboratório 1 liga a regra por peça
  ex.v11 = await exame(AURORA, 1, "dente11-v1", stl.v11); ex.v21 = await exame(AURORA, 1, "dente21-v1", stl.v21);
  ex.v12 = await exame(AURORA, 1, "dente12-v1", stl.v12); ex.v22 = await exame(AURORA, 1, "dente22-v1", stl.v22);
  ex.v21b = await exame(AURORA, 1, "dente21-v2", stl.v21b); ex.v21c = await exame(AURORA, 1, "dente21-v3", stl.v21c); ex.v11b = await exame(AURORA, 1, "dente11-v2", stl.v11b);
  ex.beta = await exame(BETA, 2, "dente11-beta", stlBinario(cubo([50, 0, 0], 8)));
  app.use((req, _res, next) => {
    // Cabeçalho de teste: fixa a empresa DESTA requisição (corridas entre duas sessões diferentes); sem ele vale a sessão global do teste.
    const fixa = req.headers["x-teste-empresa"] === undefined ? null : Number(req.headers["x-teste-empresa"]);
    (req as any).tenantContext = fixa !== null ? { authenticated: true, empresaId: fixa, isPlatformOwner: false, perfilPlataforma: "admin" }
      : sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: sessao.dono === true, perfilPlataforma: "admin" };
    (req as any).collaborator = { professionalId: 7 };
    next();
  });
  app.use(criarRotasProtetico({ exec, armazenamento }));
}, 120_000);
afterAll(async () => { await pg?.stop(); });

describe("vínculo e remessa (clínica -> laboratório)", () => {
  it("só o dono da plataforma cria vínculo; repetir não duplica", async () => {
    como(LAB);
    expect((await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: AURORA })).status).toBe(403);
    como(1, true);
    const a = await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: AURORA });
    const b = await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: AURORA });
    expect(a.status).toBe(201); expect(b.body.id).toBe(a.body.id);
    expect(await n("SELECT count(*) AS n FROM protetico_clinica_vinculos")).toBe(1);
    expect((await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: LAB })).status).toBe(400);
    expect((await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: 999 })).status).toBe(404);
  });
  it("clínica sem vínculo não manda nada e nada é criado", async () => {
    como(BETA);
    const r = await remessa({ ...corpoRemessa("SEM-VINCULO"), pecas: [{ fdi: 11, exameId: ex.beta }] });
    expect(r.status).toBe(403); expect(r.body.codigo).toBe("sem_vinculo");
    expect(await n("SELECT count(*) AS n FROM protetico_casos WHERE ordem_ref = 'SEM-VINCULO'")).toBe(0);
  });
  it("exame de OUTRA clínica não vira peça (404) e nenhum caso nasce", async () => {
    como(AURORA);
    const r = await remessa({ ...corpoRemessa("EXAME-ALHEIO"), pecas: [{ fdi: 11, exameId: ex.beta }] });
    expect(r.status).toBe(404);
    expect(await n("SELECT count(*) AS n FROM protetico_casos WHERE ordem_ref = 'EXAME-ALHEIO'")).toBe(0);
  });
  it("remessa válida cria UM caso com as 4 peças em versão 1; o hash gravado é o do arquivo (calculado fora do sistema)", async () => {
    como(AURORA);
    const r = await remessa(corpoRemessa("OS-2026-0001"));
    expect(r.status).toBe(201); expect(r.body.repetido).toBe(false);
    const esperado: Record<number, string> = { 11: sha(stl.v11), 21: sha(stl.v21), 12: sha(stl.v12), 22: sha(stl.v22) };
    for (const p of r.body.pecas) { expect(p.versao).toBe(1); expect(p.sha256).toBe(esperado[p.fdi]); }
    const caso = (await pg.pool.query("SELECT * FROM protetico_casos WHERE id = $1", [r.body.casoId])).rows[0];
    expect(caso).toMatchObject({ empresa_id: LAB, clinica_empresa_id: AURORA, ordem_ref: "OS-2026-0001", etapa_ordem: 0, valor_centavos: 0, dente: "11, 12, 21, 22", quantidade: 4 });
    expect(caso.clinica_origem_nome).toContain("Aurora");
    const dep = (await pg.pool.query("SELECT fdi, depende_de FROM protetico_caso_pecas WHERE caso_id = $1 ORDER BY fdi", [r.body.casoId])).rows;
    expect(dep).toEqual([{ fdi: 11, depende_de: [21] }, { fdi: 12, depende_de: [] }, { fdi: 21, depende_de: [11] }, { fdi: 22, depende_de: [] }]);
    ex.caso = r.body.casoId;
  });
  it("reenviar a mesma remessa devolve o mesmo caso: sem segunda ordem, sem peça duplicada, sem cobrança duplicada", async () => {
    como(AURORA);
    const r = await remessa(corpoRemessa("OS-2026-0001"));
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ repetido: true, casoId: ex.caso });
    expect(await n("SELECT count(*) AS n FROM protetico_casos WHERE ordem_ref = 'OS-2026-0001'")).toBe(1);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_pecas WHERE caso_id = $1", [ex.caso])).toBe(4);
    expect(await n("SELECT coalesce(sum(valor_centavos),0) AS n FROM protetico_casos WHERE ordem_ref = 'OS-2026-0001'")).toBe(0);
  });
  it("reenvio SIMULTÂNEO da mesma ordem também cria um único caso", async () => {
    como(AURORA);
    const rs = await Promise.all([1, 2, 3].map(() => remessa(corpoRemessa("OS-CORRIDA"))));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(rs.map((r) => r.body.casoId)).size).toBe(1);
    expect(await n("SELECT count(*) AS n FROM protetico_casos WHERE ordem_ref = 'OS-CORRIDA'")).toBe(1);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_pecas p JOIN protetico_casos c ON c.id = p.caso_id WHERE c.ordem_ref = 'OS-CORRIDA'")).toBe(4);
  });
  it("mesma ordem com OUTRO arquivo para o 11 é recusada (mudar peça = nova versão, não nova remessa)", async () => {
    como(AURORA);
    const r = await remessa({ ...corpoRemessa("OS-2026-0001"), pecas: [{ fdi: 11, exameId: ex.v11b }, { fdi: 21, exameId: ex.v21 }, { fdi: 12, exameId: ex.v12 }, { fdi: 22, exameId: ex.v22 }] });
    expect(r.status).toBe(409); expect(r.body.codigo).toBe("ordem_existente");
  });
  it("dado inválido: dente repetido, dependência fora da ordem, FDI inexistente e STL gravado com defeito", async () => {
    como(AURORA);
    expect((await remessa({ ...corpoRemessa("X1"), pecas: [{ fdi: 11, exameId: ex.v11 }, { fdi: 11, exameId: ex.v21 }] })).status).toBe(400);
    expect((await remessa({ ...corpoRemessa("X2"), pecas: [{ fdi: 11, exameId: ex.v11, dependeDe: [48] }] })).status).toBe(400);
    expect((await remessa({ ...corpoRemessa("X3"), pecas: [{ fdi: 99, exameId: ex.v11 }] })).status).toBe(400);
    // Defesa em profundidade: um STL sem face que tenha entrado no cofre por outro caminho não vira peça.
    const ruim = Buffer.from("solid x\nendsolid x\n"), caminho = "odonto/2/1/ruim.stl";
    memoria.set(caminho, ruim);
    const id = Number((await pg.pool.query(`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256) VALUES (2,1,'scan','ruim','ruim.stl',$1,$2,$3) RETURNING id`, [caminho, ruim.length, sha(ruim)])).rows[0].id);
    const r = await remessa({ ...corpoRemessa("X4"), pecas: [{ fdi: 11, exameId: id }] });
    expect(r.status).toBe(422); expect(r.body.codigo).toBe("stl_invalido");
    expect(await n("SELECT count(*) AS n FROM protetico_casos WHERE ordem_ref IN ('X1','X2','X3','X4')")).toBe(0);
  });
});

describe("antes (caso antigo sem peça vinculada) continua como era", () => {
  it("aceite sem dente, trava e avanço da regra antiga", async () => {
    como(LAB);
    const c = await pg.pool.query(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem) VALUES ($1,'Antigo sintético','11','Lente',1) RETURNING id`, [LAB]);
    const id = Number(c.rows[0].id);
    const bloq = await avancar(id); expect(bloq.status).toBe(409); expect(bloq.body.codigo).toBe("aceite_pendente");
    const a = await request(app).post(`/protetico/casos/${id}/aceite`).send({ decisao: "aceita", caso: linha() });
    expect(a.status).toBe(201);
    expect((await avancar(id)).status).toBe(200);
    expect(await n("SELECT etapa_ordem AS n FROM protetico_casos WHERE id = $1", [id])).toBe(2);
  });
  it("outro laboratório (regra por peça desligada) segue igual", async () => {
    como(LAB_OUTRO);
    const c = await pg.pool.query(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem) VALUES ($1,'Antigo sintético','21','Lente',1) RETURNING id`, [LAB_OUTRO]);
    const id = Number(c.rows[0].id);
    expect((await avancar(id)).status).toBe(409);
    expect((await request(app).post(`/protetico/casos/${id}/aceite`).send({ decisao: "aceita", caso: linha() })).status).toBe(201);
    expect((await avancar(id)).status).toBe(200);
  });
});

describe("depois: aceite por dente, versão e hash", () => {
  it("caso vinculado: avanço bloqueado, aceite sem dente recusado, estado inicial pendente em todos os dentes", async () => {
    como(LAB);
    expect((await avancar(ex.caso)).status).toBe(200); // etapa 0 (Recebido) não pede aceite
    expect(await n("SELECT etapa_ordem AS n FROM protetico_casos WHERE id = $1", [ex.caso])).toBe(1);
    const b = await avancar(ex.caso); expect(b.status).toBe(409); expect(b.body.codigo).toBe("aceite_pendente");
    const sem = await request(app).post(`/protetico/casos/${ex.caso}/aceite`).send({ decisao: "aceita", caso: linha() });
    expect(sem.status).toBe(400); expect(sem.body.codigo).toBe("aceite_por_peca");
    expect(await estados(ex.caso)).toEqual({ 11: "pendente", 12: "pendente", 21: "pendente", 22: "pendente" });
    const p = await painel(ex.caso);
    expect(p.situacao).toMatchObject({ vinculado: true, porPeca: true, pendente: true, aceito: false, ordemRef: "OS-2026-0001" });
    expect(p.situacao.clinicaNome).toContain("Aurora");
    expect(p.situacao.pecas.find((x: any) => x.fdi === 11)).toMatchObject({ versao: 1, sha256: sha(stl.v11), hashCurto: sha(stl.v11).slice(0, 12) });
  });
  it("o painel de pendência acompanha a trava: panorama diz 'pendente'", async () => {
    como(LAB);
    const r = await request(app).get("/protetico/panorama");
    expect(r.status).toBe(200);
    expect(r.body.casos.find((c: any) => c.id === ex.caso).aceite).toBe("pendente");
  });
  it("hash forjado pelo navegador, versão errada e dente fora da ordem (48 no lugar do 11) são recusados e nada é gravado", async () => {
    como(LAB);
    const antes = await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1", [ex.caso]);
    const h = await aceitar(ex.caso, 11, 1, { sha256: sha(stl.v21) }); expect(h.status).toBe(409); expect(h.body.codigo).toBe("hash_diferente");
    const v = await aceitar(ex.caso, 11, 2); expect(v.status).toBe(409); expect(v.body.codigo).toBe("versao_obsoleta");
    const f = await aceitar(ex.caso, 48, 1); expect(f.status).toBe(400); expect(f.body.codigo).toBe("dente_fora_da_ordem");
    expect((await aceitar(ex.caso, 11, 1, { sha256: "ZZ" })).status).toBe(400);
    const semDente = await request(app).post(`/protetico/casos/${ex.caso}/aceite`).send({ decisao: "aceita", fdi: 11, versao: 1, caso: { ...linha(), dentes: linha().dentes.filter((d) => d.fdi !== 11) } });
    expect([400, 422]).toContain(semDente.status); // linha sem o dente 11 nunca vira aceite do 11 (a validação da linha ou a conferência do dente recusa)
    expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1", [ex.caso])).toBe(antes);
  });
  it("aceitar os 4 dentes libera o caso; repetir o clique não acumula registro", async () => {
    como(LAB);
    for (const f of [11, 21, 12, 22]) { const r = await aceitar(ex.caso, f, 1); expect(r.status).toBe(201); expect(r.body).toMatchObject({ decisao: "aceita", fdi: f, versao: 1, repetido: false }); }
    const total = await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1", [ex.caso]);
    const rep = await aceitar(ex.caso, 11, 1); expect(rep.status).toBe(200); expect(rep.body.repetido).toBe(true);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1", [ex.caso])).toBe(total);
    expect(await estados(ex.caso)).toEqual({ 11: "aceito", 12: "aceito", 21: "aceito", 22: "aceito" });
    expect((await painel(ex.caso)).situacao).toMatchObject({ pendente: false, aceito: true });
    expect((await request(app).get("/protetico/panorama")).body.casos.find((c: any) => c.id === ex.caso).aceite).toBe("aceito");
  });
  it("V2 do 21 (papila/contato mudou): o 21 volta a exigir aceite, o 11 revalida (depende do 21), o 12 e o 22 independentes continuam aceitos", async () => {
    como(AURORA);
    const r = await novaVersao(ex.caso, 21, ex.v21b);
    expect(r.status).toBe(201); expect(r.body).toMatchObject({ versao: 2, sha256: sha(stl.v21b), repetido: false });
    como(LAB);
    expect(await estados(ex.caso)).toEqual({ 11: "dependencia_mudou", 12: "aceito", 21: "obsoleto", 22: "aceito" });
    const b = await avancar(ex.caso); expect(b.status).toBe(409); expect(b.body.codigo).toBe("aceite_pendente");
    expect((await painel(ex.caso)).situacao).toMatchObject({ pendente: true, aceito: false });
    expect((await request(app).get("/protetico/panorama")).body.casos.find((c: any) => c.id === ex.caso).aceite).toBe("pendente");
    // histórico preservado: o aceite da V1 continua gravado.
    expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 21 AND peca_versao = 1", [ex.caso])).toBe(1);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_pecas WHERE caso_id = $1 AND fdi = 21", [ex.caso])).toBe(2);
  });
  it("mesmo arquivo reenviado como V2 não cria versão nova (idempotência)", async () => {
    como(AURORA);
    const r = await novaVersao(ex.caso, 21, ex.v21b);
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ versao: 2, repetido: true });
    expect(await n("SELECT count(*) AS n FROM protetico_caso_pecas WHERE caso_id = $1 AND fdi = 21", [ex.caso])).toBe(2);
  });
  it("duas abas: quem ainda vê a V1 não consegue aceitar nem recusar; a V2 validada pode ser aceita", async () => {
    como(LAB);
    const velha = await aceitar(ex.caso, 21, 1); expect(velha.status).toBe(409); expect(velha.body).toMatchObject({ codigo: "versao_obsoleta", versaoAtiva: 2 });
    expect((await recusar(ex.caso, 21, 1)).status).toBe(409);
    const nova = await aceitar(ex.caso, 21, 2); expect(nova.status).toBe(201);
    expect(await estados(ex.caso)).toEqual({ 11: "dependencia_mudou", 12: "aceito", 21: "aceito", 22: "aceito" });
    expect((await avancar(ex.caso)).status).toBe(409); // o 11 ainda precisa revalidar
  });
  it("revalidar o 11 (mesmo arquivo, novo retrato das dependências) libera o avanço sem tocar nos vizinhos independentes", async () => {
    como(LAB);
    const aceites12e22 = await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi IN (12, 22)", [ex.caso]);
    const r = await aceitar(ex.caso, 11, 1); expect(r.status).toBe(201); expect(r.body.repetido).toBe(false);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi IN (12, 22)", [ex.caso])).toBe(aceites12e22);
    expect(await estados(ex.caso)).toEqual({ 11: "aceito", 12: "aceito", 21: "aceito", 22: "aceito" });
    const h0 = await n("SELECT count(*) AS n FROM protetico_caso_historico WHERE caso_id = $1", [ex.caso]);
    const a = await avancar(ex.caso); expect(a.status).toBe(200);
    expect(await n("SELECT etapa_ordem AS n FROM protetico_casos WHERE id = $1", [ex.caso])).toBe(2);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_historico WHERE caso_id = $1", [ex.caso])).toBe(h0 + 1);
  });
});

describe("recusa, arquivo trocado, isolamento e corridas (casos novos)", () => {
  let caso = 0;
  it("preparar: nova ordem da mesma clínica, no passo de aprovação", async () => {
    como(AURORA);
    const r = await remessa(corpoRemessa("OS-2026-0002")); expect(r.status).toBe(201); caso = r.body.casoId;
    como(LAB); expect((await avancar(caso)).status).toBe(200);
  });
  it("recusa de um dente trava o caso; aceitar de novo depois destrava", async () => {
    como(LAB);
    for (const f of [11, 21, 22]) expect((await aceitar(caso, f, 1)).status).toBe(201);
    expect((await recusar(caso, 12, 1, "")).status).toBe(400); // motivo obrigatório
    expect((await recusar(caso, 12, 1)).status).toBe(201);
    expect((await estados(caso))[12]).toBe("recusada");
    expect((await avancar(caso)).status).toBe(409);
    expect((await aceitar(caso, 12, 1)).status).toBe(201);
    expect((await estados(caso))[12]).toBe("aceito");
  });
  it("arquivo trocado no armazenamento depois do envio: o aceite é recusado (o servidor relê e recalcula o hash)", async () => {
    como(LAB);
    const caminho = (await pg.pool.query("SELECT storage_path FROM odonto_exames WHERE id = $1", [ex.v11])).rows[0].storage_path as string;
    const original = memoria.get(caminho)!;
    memoria.set(caminho, stlBinario(cubo([0, 0, 0], 9))); // arquivo diferente, STL válido
    try {
      const r = await recusar(caso, 11, 1); expect(r.status).toBe(201); // recusar não exige reler; aceitar exige
      const a = await aceitar(caso, 11, 1); expect(a.status).toBe(409); expect(a.body.codigo).toBe("arquivo_alterado");
      expect((await estados(caso))[11]).toBe("recusada");
    } finally { memoria.set(caminho, original); }
    expect((await aceitar(caso, 11, 1)).status).toBe(201); // arquivo íntegro de novo: vale
  });
  it("outra clínica não cria versão na ordem alheia e não lê a situação; outro laboratório não vê nem decide", async () => {
    como(BETA);
    expect((await novaVersao(caso, 11, ex.beta)).status).toBe(404);
    como(LAB_OUTRO);
    expect((await request(app).get(`/protetico/casos/${caso}/aceite`)).status).toBe(404);
    expect((await aceitar(caso, 11, 1)).status).toBe(404);
    expect((await avancar(caso)).status).toBe(404);
    como(AURORA);
    expect([403, 404]).toContain((await aceitar(caso, 11, 1)).status); // a clínica não decide aceite: sem módulo do laboratório (403) ou caso que não é da empresa da sessão (404)
    expect((await novaVersao(caso, 48, ex.v11b)).body.codigo).toBe("dente_fora_da_ordem");
    expect((await novaVersao(caso, 11, ex.beta)).status).toBe(404); // exame de outra clínica
  });
  it("V2 chegando durante o aceite: nunca sobra aceite 'valendo' para versão que deixou de ser a ativa", async () => {
    como(AURORA);
    expect((await novaVersao(caso, 21, ex.v21b)).status).toBe(201);
    const [a, v] = await Promise.all([
      request(app).post(`/protetico/casos/${caso}/aceite`).set("x-teste-empresa", String(LAB)).send({ decisao: "aceita", caso: linha(), fdi: 21, versao: 2 }),
      request(app).post(`/protetico/casos/${caso}/pecas/21/versoes`).set("x-teste-empresa", String(AURORA)).send({ exameId: ex.v21c }),
    ]);
    como(LAB); // o painel é do laboratório
    expect([201, 409]).toContain(a.status); expect([201, 409]).toContain(v.status);
    const ativa = Number((await pg.pool.query("SELECT max(versao) AS v FROM protetico_caso_pecas WHERE caso_id = $1 AND fdi = 21", [caso])).rows[0].v);
    const st = (await estados(caso))[21];
    if (ativa === 3) expect(st).toBe("obsoleto"); // o aceite da V2 existe, mas a ativa é a V3
    else expect(["aceito", "pendente"]).toContain(st);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_pecas WHERE caso_id = $1 AND fdi = 21 AND versao = 2", [caso])).toBe(1);
    expect(v.status).toBe(201); // a V3 da clínica nunca é impedida pelo aceite do laboratório
  });
  it("cliques simultâneos em 'avançar' no passo de aprovação avançam UMA vez só", async () => {
    como(AURORA);
    const r = await remessa({ ...corpoRemessa("OS-2026-0003"), pecas: [{ fdi: 11, exameId: ex.v11 }] }); expect(r.status).toBe(201);
    como(LAB);
    expect((await avancar(r.body.casoId)).status).toBe(200);
    expect((await aceitar(r.body.casoId, 11, 1)).status).toBe(201);
    const h0 = await n("SELECT count(*) AS n FROM protetico_caso_historico WHERE caso_id = $1", [r.body.casoId]);
    const rs = await Promise.all([avancar(r.body.casoId), avancar(r.body.casoId), avancar(r.body.casoId)]);
    expect(rs.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_historico WHERE caso_id = $1", [r.body.casoId])).toBe(h0 + 1);
    expect(await n("SELECT etapa_ordem AS n FROM protetico_casos WHERE id = $1", [r.body.casoId])).toBe(2);
  });
  it("parâmetro reversível: com a regra por peça desligada na etapa, o caso volta ao aceite por caso; ligada de novo, volta a exigir dente", async () => {
    como(AURORA);
    const r = await remessa({ ...corpoRemessa("OS-2026-0004"), pecas: [{ fdi: 11, exameId: ex.v11 }] }); expect(r.status).toBe(201);
    como(LAB); expect((await avancar(r.body.casoId)).status).toBe(200);
    await pg.pool.query(`UPDATE protetico_etapas SET exige_peca_vinculada = false WHERE empresa_id = ${LAB} AND ordem = 1`);
    try {
      expect((await avancar(r.body.casoId)).status).toBe(409);
      expect((await request(app).post(`/protetico/casos/${r.body.casoId}/aceite`).send({ decisao: "aceita", caso: linha() })).status).toBe(201);
    } finally { await pg.pool.query(`UPDATE protetico_etapas SET exige_peca_vinculada = true WHERE empresa_id = ${LAB} AND ordem = 1`); }
    expect((await painel(r.body.casoId)).situacao.pendente).toBe(true); // o aceite por caso não vale mais com a regra por peça ligada
  });
  it("tabelas só-acrescentam: peça e aceite não se alteram nem se apagam", async () => {
    await expect(pg.pool.query("UPDATE protetico_caso_pecas SET arquivo_sha256 = $1 WHERE caso_id = $2", [sha(Buffer.from("x")), ex.caso])).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM protetico_caso_pecas WHERE caso_id = $1", [ex.caso])).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("UPDATE protetico_caso_aceites SET nota = 'x' WHERE caso_id = $1", [ex.caso])).rejects.toThrow(/so se acrescenta/);
  });
  it("sem sessão: 401 em todas as rotas novas", async () => {
    sessao = null;
    expect((await remessa(corpoRemessa("Z"))).status).toBe(401);
    expect((await novaVersao(1, 11, 1)).status).toBe(401);
    expect((await request(app).get("/protetico/vinculos")).status).toBe(401);
    como(LAB);
  });
});
