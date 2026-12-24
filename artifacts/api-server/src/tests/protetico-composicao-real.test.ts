import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { aplicarEloE1 } from "./helpers/protetico-e1";

// PAX DentalWorks na composição REAL: tenantContextMiddleware verdadeiro + rotas verdadeiras + banco descartável.
// Os testes antigos do laboratório simulavam o tenantContext; por isso não viam que o dono da plataforma, ao escolher uma
// clínica (x-empresa-id ou ?empresaId=), já chega com a empresa trocada e passava pela guarda "só grava na própria empresa".
const state = vi.hoisted(() => ({ pool: null as any, db: null as any }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  return { ...schema, get pool() { return state.pool; }, get db() { return state.db; } };
});

import { createCollaboratorToken } from "../lib/collaborator-auth";
import { tenantContextMiddleware } from "../middleware/tenantContext";
import { criarRotasProtetico } from "../routes/protetico";

const app = express().use(express.json(), tenantContextMiddleware, criarRotasProtetico());
let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const q = (sql: string, p?: unknown[]) => state.pool.query(sql, p);
const auth = (id: number) => `Bearer ${createCollaboratorToken({ professionalId: id, role: "admin" })}`;
// Profissionais fictícios: 1 = dono da plataforma (clínica 3); 2 = administrador do Lab A; 3 = recepção do Lab A; 4 = administrador do Lab B.
const DONO = 1, ADMIN_A = 2, RECEPCAO_A = 3, ADMIN_B = 4;
let casoA = 0, casoB = 0, estoqueA = 0, loteA = 0, equipA = 0;

beforeAll(async () => {
  banco = await startIsolatedPostgres();
  state.pool = banco.pool;
  const schema = await import("@workspace/db/schema");
  state.db = drizzle(state.pool, { schema });
  await q(`
    CREATE TABLE empresas(id integer PRIMARY KEY, ativa boolean, status text, nome text);
    INSERT INTO empresas VALUES (1,true,'ATIVO','Lab A'),(2,true,'ATIVO','Lab B'),(3,true,'ATIVO','Clínica comum');
    CREATE TABLE professionals(id integer PRIMARY KEY, role text, category text, active boolean,
      credential_version integer, empresa_id integer, is_platform_owner boolean);
    INSERT INTO professionals VALUES (1,'admin','medico',true,0,3,true),(2,'admin','admin',true,0,1,false),
      (3,'executor','recepcao',true,0,1,false),(4,'admin','admin',true,0,2,false);
    CREATE TABLE locations(id integer PRIMARY KEY, empresa_id integer, active text);
    CREATE TABLE location_professionals(id integer PRIMARY KEY, professional_id integer, location_id integer);
    CREATE TABLE professional_empresas(id integer PRIMARY KEY, professional_id integer, empresa_id integer);
  `);
  const bloco = (f: string) => readFileSync(new URL(`../../../../scripts/migrations/${f}`, import.meta.url), "utf8");
  for (const f of ["20261220_pax_protetico.sql", "20261220b_pax_protetico_workspace.sql", "20261220d_dentalworks_licenca_espessura_atalhos.sql"]) await q(bloco(f).split("DO $$")[0]);
  await q("DO $$" + bloco("20261220e_dentalworks_atalhos_ampliados.sql").split("DO $$")[1]);
  // Jornada do paciente Anderson: arquivo inteiro (aqui não existe a empresa 143, então só a coluna quantidade e a restrição entram).
  await q(bloco("20261220f_dentalworks_jornada_anderson.sql"));
  await q(bloco("pax-master-05-dentalworks-aceite.sql"));
  await aplicarEloE1(state.pool);
  await q(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES
    (1,'base','Base do laboratório','x','ativo',1,'{}'),(1,'maquinas','Máquinas e forno','x','ativo',3,'{}'),(1,'estoque','Estoque e compras','x','ativo',4,'{}'),
    (1,'financeiro','Financeiro','x','ativo',5,'{admin}'),(2,'base','Base do laboratório','x','ativo',1,'{}')`);
  await q(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (1,0,'Recebido'),(1,1,'Conferido'),(2,0,'Recebido'),(2,1,'Pronto')`);
  casoA = (await q(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem, valor_centavos) VALUES (1,'Caso A','11','Lente',0,50000) RETURNING id`)).rows[0].id;
  casoB = (await q(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem, valor_centavos) VALUES (2,'Caso B','21','Coroa',0,70000) RETURNING id`)).rows[0].id;
  estoqueA = (await q(`INSERT INTO protetico_estoque (empresa_id, item, quantidade, minimo) VALUES (1,'Pastilha',2,5) RETURNING id`)).rows[0].id;
  loteA = (await q(`INSERT INTO protetico_forno_lotes (empresa_id, programa, casos, duracao_min) VALUES (1,'Parado',1,25) RETURNING id`)).rows[0].id;
  equipA = (await q(`INSERT INTO protetico_equipamentos (empresa_id, tipo, nome) VALUES (1,'fresadora','Fresa A') RETURNING id`)).rows[0].id;
}, 90_000);
afterAll(async () => { if (banco) await banco.stop(); }, 60_000);

const contagens = async () => (await q(`SELECT
  (SELECT count(*) FROM protetico_casos)::int AS casos, (SELECT count(*) FROM protetico_atalhos)::int AS atalhos,
  (SELECT count(*) FROM protetico_espessura_minima)::int AS espessuras, (SELECT count(*) FROM protetico_caso_historico)::int AS historico,
  (SELECT count(*) FROM protetico_estoque_mov)::int AS movimentos, (SELECT sum(quantidade) FROM protetico_estoque)::float AS saldo,
  (SELECT count(*) FROM protetico_forno_lotes WHERE iniciado_em IS NOT NULL)::int AS fornos,
  (SELECT count(*) FROM protetico_rotulos)::int AS rotulos`)).rows[0];

describe("PAX DentalWorks — composição real: dono da plataforma só lê a clínica escolhida (determinístico)", () => {
  it("dono lê o laboratório escolhido por ?empresaId= e por x-empresa-id", async () => {
    const porQuery = await request(app).get("/protetico/panorama").query({ empresaId: 1 }).set("Authorization", auth(DONO));
    expect(porQuery.status).toBe(200);
    expect(porQuery.body.empresaId).toBe(1);
    expect(porQuery.body.casos.map((c: any) => c.clienteRef)).toEqual(["Caso A"]);
    const porCabecalho = await request(app).get("/protetico/panorama").set("Authorization", auth(DONO)).set("x-empresa-id", "2");
    expect(porCabecalho.status).toBe(200);
    expect(porCabecalho.body.empresaId).toBe(2);
    expect(porCabecalho.body.casos.map((c: any) => c.clienteRef)).toEqual(["Caso B"]);
  });

  it("dono sem escolher clínica usa a própria (clínica comum, sem o módulo base): 403 na leitura", async () => {
    const r = await request(app).get("/protetico/panorama").set("Authorization", auth(DONO));
    expect(r.status).toBe(403);
  });

  it("dono NÃO grava na clínica escolhida: as 8 rotas de gravação respondem 403 e nada muda no banco", async () => {
    const antes = await contagens();
    const escolhas: Array<(r: request.Test) => request.Test> = [
      (r) => r.query({ empresaId: 1 }).set("Authorization", auth(DONO)),
      (r) => r.set("x-empresa-id", "1").set("Authorization", auth(DONO)),
    ];
    for (const escolher of escolhas) {
      const chamadas: Array<[string, request.Test]> = [
        ["registrar caso", escolher(request(app).post("/protetico/casos").send({ clienteRef: "X", dente: "11", servico: "Lente", valorCentavos: 100 }))],
        ["avançar etapa", escolher(request(app).post(`/protetico/casos/${casoA}/avancar`))],
        ["trocar rótulo", escolher(request(app).put("/protetico/rotulos/botao_recepcao").send({ valor: "Nome do dono" }))],
        ["salvar atalho", escolher(request(app).put("/protetico/atalhos/1").send({ substitui: "bioimpedancia", atalho: "fresadora", rotulo: "Fresadora", ativo: true }))],
        ["salvar espessura", escolher(request(app).put("/protetico/espessuras").send({ material: "Zircônia", indicacao: "Coroa", minimoMm: 0.5 }))],
        ["entrada de estoque", escolher(request(app).post(`/protetico/estoque/${estoqueA}/entrada`).send({ quantidade: 5 }))],
        ["iniciar forno", escolher(request(app).post(`/protetico/forno/${loteA}/iniciar`))],
        ["status da máquina", escolher(request(app).put(`/protetico/equipamentos/${equipA}`).send({ status: "manutencao" }))],
      ];
      for (const [nome, req] of chamadas) {
        const r = await req;
        expect(r.status, nome).toBe(403);
        expect(r.body.error, nome).toBe("Gravação só na própria empresa.");
      }
    }
    expect(await contagens()).toEqual(antes);
  });

  it("administrador do laboratório grava na própria empresa, inclusive escolhendo-a pelo cabeçalho", async () => {
    const semEscolha = await request(app).put("/protetico/atalhos/1").set("Authorization", auth(ADMIN_A))
      .send({ substitui: "bioimpedancia", atalho: "producao_3d", rotulo: "Produção 3D", ativo: true });
    expect(semEscolha.status).toBe(200);
    const comCabecalho = await request(app).put("/protetico/atalhos/1").set("Authorization", auth(ADMIN_A)).set("x-empresa-id", "1")
      .send({ substitui: "bioimpedancia", atalho: "producao_3d", rotulo: "Produção 3D", ativo: false });
    expect(comCabecalho.status).toBe(200);
    expect((await q(`SELECT ativo FROM protetico_atalhos WHERE empresa_id=1 AND slot=1`)).rows[0].ativo).toBe(false);
    expect((await q(`SELECT count(*)::int AS n FROM protetico_atalhos WHERE empresa_id=2`)).rows[0].n).toBe(0);
  });

  it("administrador de um laboratório não escolhe nem lê outro: 403 no vínculo e 404 no caso alheio", async () => {
    const escolheu = await request(app).get("/protetico/panorama").set("Authorization", auth(ADMIN_A)).set("x-empresa-id", "2");
    expect(escolheu.status).toBe(403);
    const porQuery = await request(app).get("/protetico/panorama").query({ empresaId: 2 }).set("Authorization", auth(ADMIN_A));
    expect(porQuery.status).toBe(403);
    const alheio = await request(app).post(`/protetico/casos/${casoB}/avancar`).set("Authorization", auth(ADMIN_A));
    expect(alheio.status).toBe(404);
    const proprio = await request(app).get("/protetico/panorama").set("Authorization", auth(ADMIN_B));
    expect(proprio.body.casos.map((c: any) => c.clienteRef)).toEqual(["Caso B"]);
    expect((await q(`SELECT etapa_ordem FROM protetico_casos WHERE id=$1`, [casoB])).rows[0].etapa_ordem).toBe(0);
  });

  it("sem sessão: 401 na leitura e na gravação", async () => {
    expect((await request(app).get("/protetico/panorama")).status).toBe(401);
    expect((await request(app).post("/protetico/casos").send({})).status).toBe(401);
  });

  it("perfil sem permissão no financeiro: o servidor não envia valores; administrador recebe", async () => {
    const recepcao = await request(app).get("/protetico/panorama").set("Authorization", auth(RECEPCAO_A));
    expect(recepcao.status).toBe(200);
    expect(recepcao.body.financeiro).toBeNull();
    expect(recepcao.body.casos[0].valorCentavos).toBeNull();
    expect(recepcao.body.acessos.financeiro).toEqual({ liberado: false, motivo: "sem_permissao" });
    const admin = await request(app).get("/protetico/panorama").set("Authorization", auth(ADMIN_A));
    expect(admin.body.casos[0].valorCentavos).toBe(50000);
    expect(admin.body.acessos.financeiro.liberado).toBe(true);
    const labB = await request(app).get("/protetico/panorama").set("Authorization", auth(ADMIN_B));
    expect(labB.body.acessos.maquinas).toEqual({ liberado: false, motivo: "nao_contratado" });
    expect(labB.body.forno).toEqual([]);
  });

  it("ordem de várias peças: o administrador do laboratório grava e lê 4 x R$ 650,00; a recepção não recebe nenhum valor; Lab B não enxerga", async () => {
    const criou = await request(app).post("/protetico/casos").set("Authorization", auth(ADMIN_A))
      .send({ clienteRef: "Anderson M.", dente: "12, 11, 21, 22", servico: "Lente", quantidade: 4, valorCentavos: 260000, clinicaOrigemNome: "Clínica Odontológica Aurora" });
    expect(criou.status).toBe(201);
    const id = criou.body.id as number;
    const admin = (await request(app).get("/protetico/panorama").set("Authorization", auth(ADMIN_A))).body;
    const caso = admin.casos.find((c: any) => c.id === id);
    expect(caso).toMatchObject({ quantidade: 4, valorCentavos: 260000, clienteRef: "Anderson M." });
    expect(caso.valorCentavos / caso.quantidade).toBe(65000);
    expect(admin.financeiro.valorTotalCentavos).toBe(admin.casos.reduce((a: number, c: any) => a + c.valorCentavos, 0));
    expect(admin.clinicas.reduce((a: number, c: any) => a + c.valorCentavos, 0)).toBe(admin.financeiro.valorTotalCentavos);
    const recepcao = (await request(app).get("/protetico/panorama").set("Authorization", auth(RECEPCAO_A))).body;
    const visto = recepcao.casos.find((c: any) => c.id === id);
    expect(visto.valorCentavos).toBeNull();
    expect(JSON.stringify(recepcao)).not.toMatch(/260000|65000/); // nem o total nem o unitário saem do servidor sem permissão
    const labB = (await request(app).get("/protetico/panorama").set("Authorization", auth(ADMIN_B))).body;
    expect(labB.casos.some((c: any) => c.clienteRef === "Anderson M.")).toBe(false);
    const hist = (await request(app).get(`/protetico/casos/${id}/historico`).set("Authorization", auth(ADMIN_A))).body;
    expect(hist.map((e: any) => [e.de, e.para])).toEqual([[null, "Recebido"]]);
    expect((await request(app).get(`/protetico/casos/${id}/historico`).set("Authorization", auth(ADMIN_B))).status).toBe(404);
    const dono = await request(app).post("/protetico/casos").set("Authorization", auth(DONO)).query({ empresaId: 1 }).send({ clienteRef: "Z", dente: "11", servico: "Lente", quantidade: 2 });
    expect(dono.status).toBe(403); // prévia do CEO continua somente leitura
  });
});
