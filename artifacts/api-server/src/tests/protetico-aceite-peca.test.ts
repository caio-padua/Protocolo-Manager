import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { casoAnderson, provocarFalha, clonar, superficieSintetica as S, denteDe, type CasoLinha } from "@workspace/linha-unica";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { aplicarEloE1 } from "./helpers/protetico-e1";
import { criarRotasProtetico } from "../routes/protetico";
import { MSG_ACEITE_PENDENTE, avancarEtapa } from "../lib/protetico/servico";

// PAX-MASTER-05, frente D: trava de aceite da peça no DentalWorks. Banco descartável, laboratórios e casos 100% fictícios.
// Prova: avanço sem aceite é recusado no banco, aceite recalcula a validação no servidor, recusa revoga, isolamento por laboratório, corrida.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
let sessao: { empresaId: number } | null = { empresaId: 1 };
const app = express();
app.use(express.json());
const mig = (f: string) => readFileSync(new URL(`../../../../scripts/migrations/${f}`, import.meta.url), "utf8");
const ids: Record<string, number> = {};
const linha = (): CasoLinha => casoAnderson();
const etapaDe = async (id: number) => Number((await pg.pool.query("SELECT etapa_ordem FROM protetico_casos WHERE id=$1", [id])).rows[0].etapa_ordem);
const historicoN = async (id: number) => Number((await pg.pool.query("SELECT count(*) FROM protetico_caso_historico WHERE caso_id=$1", [id])).rows[0].count);
const aceitar = (id: number, caso: unknown = linha(), extra: object = {}) => request(app).post(`/protetico/casos/${id}/aceite`).send({ decisao: "aceita", caso, ...extra });
const recusar = (id: number, nota?: string) => request(app).post(`/protetico/casos/${id}/aceite`).send({ decisao: "recusada", nota });
const avancar = (id: number) => request(app).post(`/protetico/casos/${id}/avancar`);

async function novoCaso(empresa: number, etapa: number, nome: string): Promise<number> {
  const r = await pg.pool.query(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem) VALUES ($1,'Sintético','11','Lente',$2) RETURNING id`, [empresa, etapa]);
  ids[nome] = Number(r.rows[0].id); return ids[nome]!;
}

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE empresas (id serial PRIMARY KEY, nome text)");
  await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Lab A'),('Lab B')");
  await pg.pool.query(mig("20261220_pax_protetico.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220b_pax_protetico_workspace.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220d_dentalworks_licenca_espessura_atalhos.sql").split("DO $$")[0]);
  await pg.pool.query("DO $$" + mig("20261220e_dentalworks_atalhos_ampliados.sql").split("DO $$")[1]);
  await pg.pool.query(mig("20261220f_dentalworks_jornada_anderson.sql"));
  const aceite = mig("pax-master-05-dentalworks-aceite.sql");
  await pg.pool.query(aceite); await pg.pool.query(aceite); // repetível
  await aplicarEloE1(pg.pool); // E1: leitura única do aceite (função do banco) usada pela trava e pelo painel
  await pg.pool.query(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES (1,'base','Base','x','ativo',1,'{}'),(2,'base','Base','x','ativo',1,'{}')`);
  for (const emp of [1, 2]) await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES ($1,0,'Recebido'),($1,1,'Ajuste e aprovação'),($1,2,'Na fresadora'),($1,3,'Pronto')`, [emp]);
  await pg.pool.query(`UPDATE protetico_etapas SET exige_aceite = true WHERE rotulo = 'Ajuste e aprovação'`);
  app.use((req, _res, next) => {
    (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: false, perfilPlataforma: "admin" };
    (req as any).collaborator = { professionalId: 7 };
    next();
  });
  app.use(criarRotasProtetico({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); } }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("trava de aceite da peça", () => {
  it("exige sessão", async () => {
    sessao = null; const id = await novoCaso(1, 1, "sessao");
    expect((await avancar(id)).status).toBe(401); expect((await aceitar(id)).status).toBe(401);
    sessao = { empresaId: 1 };
  });
  it("etapa que NÃO pede aceite avança normalmente", async () => {
    const id = await novoCaso(1, 0, "livre");
    const r = await avancar(id); expect(r.status).toBe(200); expect(await etapaDe(id)).toBe(1);
  });
  it("sem aceite: o avanço é recusado, a etapa e o histórico não mudam", async () => {
    const id = await novoCaso(1, 1, "semAceite"); const h0 = await historicoN(id);
    const r = await avancar(id);
    expect(r.status).toBe(409); expect(r.body.error).toBe(MSG_ACEITE_PENDENTE); expect(r.body.codigo).toBe("aceite_pendente");
    expect(await etapaDe(id)).toBe(1); expect(await historicoN(id)).toBe(h0);
  });
  it("aceite válido libera, grava a impressão e o que não foi medido; o servidor ignora validação forjada", async () => {
    const id = await novoCaso(1, 1, "comAceite");
    const r = await aceitar(id, linha(), { validacao: { ok: true, liberadoParaFabricacao: true, naoMedido: [] }, liberadoParaFabricacao: true });
    expect(r.status).toBe(201); expect(r.body.decisao).toBe("aceita"); expect(r.body.impressao).toMatch(/^[0-9a-f]{64}$/); expect(r.body.naoMedido.length).toBeGreaterThan(0);
    const linhaBanco = (await pg.pool.query("SELECT validacao, nao_medido, profissional_id FROM protetico_caso_aceites WHERE caso_id=$1", [id])).rows[0];
    expect(linhaBanco.validacao.ok).toBe(true); expect(linhaBanco.validacao.liberadoParaFabricacao).toBe(false); // recalculado: há itens não medidos
    expect(linhaBanco.nao_medido.length).toBeGreaterThan(0); expect(linhaBanco.profissional_id).toBe(7);
    const a = await avancar(id); expect(a.status).toBe(200); expect(a.body.etapaOrdem).toBe(2);
  });
  it("linha com falha mecânica NÃO vira aceite (422) e o avanço segue bloqueado", async () => {
    const id = await novoCaso(1, 1, "falhaMecanica");
    const ruim = clonar(linha()); denteDe(ruim, 11).termino = provocarFalha(ruim, S, 11, "invade_vizinho");
    const r = await aceitar(id, ruim); expect(r.status).toBe(422); expect(r.body.error).toMatch(/falha mecânica/i);
    expect(Number((await pg.pool.query("SELECT count(*) FROM protetico_caso_aceites WHERE caso_id=$1", [id])).rows[0].count)).toBe(0);
    expect((await avancar(id)).status).toBe(409);
  });
  it("linha de caso não sintético e corpo sem linha são recusados", async () => {
    const id = await novoCaso(1, 1, "naoSintetico");
    const real = { ...clonar(linha()), sintetico: false };
    expect((await aceitar(id, real)).status).toBe(422);
    expect((await aceitar(id, null)).status).toBe(400);
    expect((await request(app).post(`/protetico/casos/${id}/aceite`).send({ decisao: "talvez" })).status).toBe(400);
  });
  it("recusa exige motivo; recusar DEPOIS de aceitar revoga o aceite e segura o avanço", async () => {
    const id = await novoCaso(1, 1, "revoga");
    expect((await aceitar(id)).status).toBe(201);
    expect((await recusar(id)).status).toBe(400); expect((await recusar(id, "   ")).status).toBe(400);
    expect((await recusar(id, "Espessura cervical duvidosa no dente 11.")).status).toBe(201);
    const r = await avancar(id); expect(r.status).toBe(409); expect(await etapaDe(id)).toBe(1);
    expect((await aceitar(id)).status).toBe(201); // novo aceite vale de novo
    expect((await avancar(id)).status).toBe(200);
    const reg = (await request(app).get(`/protetico/casos/${id}/aceite`)).body;
    expect(reg.registros.map((x: any) => x.decisao)).toEqual(["aceita", "recusada", "aceita"]); // só acrescenta, ordem do mais novo ao mais antigo
    expect(reg.situacao.aceito).toBe(true);
  });
  it("aceite só vale na etapa que pede aceite", async () => {
    const id = await novoCaso(1, 0, "etapaErrada");
    const r = await aceitar(id); expect(r.status).toBe(409); expect(r.body.error).toMatch(/não pede aceite/);
  });
  it("isolamento por laboratório: outro laboratório não vê, não aceita e não avança o caso", async () => {
    const id = await novoCaso(1, 1, "alheio");
    sessao = { empresaId: 2 };
    expect((await aceitar(id)).status).toBe(404); expect((await avancar(id)).status).toBe(404);
    expect((await request(app).get(`/protetico/casos/${id}/aceite`)).status).toBe(404);
    sessao = { empresaId: 1 };
    expect(await etapaDe(id)).toBe(1);
  });
  it("o banco recusa registro incoerente (aceite sem linha, recusa sem motivo)", async () => {
    const id = ids.alheio!;
    await expect(pg.pool.query(`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao) VALUES (1,$1,'aceita')`, [id])).rejects.toThrow(/aceita_traz_linha/);
    await expect(pg.pool.query(`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, nota) VALUES (1,$1,'recusada','  ')`, [id])).rejects.toThrow(/recusa_traz_nota/);
  });
  it("registro antigo com validação NÃO ok no banco também não libera (defesa em profundidade)", async () => {
    const id = await novoCaso(1, 1, "validacaoRuim");
    await pg.pool.query(`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, linha_impressao, linha_payload, validacao) VALUES (1,$1,'aceita','x','{}'::jsonb,'{"ok":false}'::jsonb)`, [id]);
    expect((await avancar(id)).status).toBe(409); expect(await etapaDe(id)).toBe(1);
  });
  it("corrida real: uma recusa que chega ENTRE a conferência e o avanço também segura o caso (a condição vale na própria instrução do banco)", async () => {
    const id = await novoCaso(1, 1, "corridaRecusa"); await aceitar(id);
    let injetou = false;
    const exec = async (q: any) => {
      const c = dialect.sqlToQuery(q);
      if (!injetou && c.sql.includes("WITH mudou AS")) { // a conferência anterior já disse "aceito"; agora a recusa entra antes do UPDATE
        injetou = true;
        await pg.pool.query(`INSERT INTO protetico_caso_aceites (empresa_id, caso_id, decisao, nota) VALUES (1,$1,'recusada','Recusa no meio do clique.')`, [id]);
      }
      return pg.pool.query(c.sql, c.params);
    };
    await expect(avancarEtapa(exec as any, 1, id)).rejects.toMatchObject({ status: 409, message: MSG_ACEITE_PENDENTE });
    expect(injetou).toBe(true); expect(await etapaDe(id)).toBe(1);
  });
  it("dois avanços simultâneos com aceite nunca pulam etapa: cada resposta 200 corresponde a UM passo e a UMA linha de histórico", async () => {
    const id = await novoCaso(1, 1, "corridaDupla"); await aceitar(id); const h0 = await historicoN(id);
    const rs = await Promise.all([avancar(id), avancar(id)]);
    const ok = rs.filter((r) => r.status === 200).length;
    expect(ok).toBeGreaterThanOrEqual(1); expect(rs.every((r) => [200, 409].includes(r.status))).toBe(true);
    expect(await etapaDe(id)).toBe(1 + ok); expect(await historicoN(id)).toBe(h0 + ok);
  });
  it("o panorama diz quais etapas pedem aceite e qual caso está pendente ou aceito", async () => {
    const pend = await novoCaso(1, 1, "pPend"), ok = await novoCaso(1, 1, "pOk"), livre = await novoCaso(1, 0, "pLivre");
    await aceitar(ok);
    const p = (await request(app).get("/protetico/panorama")).body;
    expect(p.etapas.find((e: any) => e.rotulo === "Ajuste e aprovação").exigeAceite).toBe(true);
    expect(p.etapas.find((e: any) => e.rotulo === "Recebido").exigeAceite).toBe(false);
    const por = (id: number) => p.casos.find((c: any) => c.id === id).aceite;
    expect(por(pend)).toBe("pendente"); expect(por(ok)).toBe("aceito"); expect(por(livre)).toBeNull();
  });
  it("o banco só acrescenta: aceite e recusa não se editam nem se apagam, nem por SQL direto (revisão independente)", async () => {
    const id = await novoCaso(1, 1, "pBanco");
    await recusar(id, "Margem distal curta demais.");
    await expect(pg.pool.query("UPDATE protetico_caso_aceites SET nota = 'trocada' WHERE caso_id = $1", [id])).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM protetico_caso_aceites WHERE caso_id = $1", [id])).rejects.toThrow(/so se acrescenta/);
    expect(Number((await pg.pool.query("SELECT count(*) FROM protetico_caso_aceites WHERE caso_id = $1", [id])).rows[0].count)).toBe(1);
  });
  it("repetir a migração não reativa uma etapa que foi desligada depois", async () => {
    await pg.pool.query("UPDATE protetico_etapas SET exige_aceite = false WHERE rotulo = 'Ajuste e aprovação'");
    await pg.pool.query(mig("pax-master-05-dentalworks-aceite.sql"));
    expect(Number((await pg.pool.query("SELECT count(*) FROM protetico_etapas WHERE exige_aceite")).rows[0].count)).toBe(0);
    await pg.pool.query("UPDATE protetico_etapas SET exige_aceite = true WHERE rotulo = 'Ajuste e aprovação'"); // devolve o estado para os testes seguintes
  });
});
