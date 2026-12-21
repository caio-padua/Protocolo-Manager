/**
 * PAX Member: rotas de vínculo de clínica, vitrine, recomendações e nota, montadas no roteador REAL sobre PostgreSQL descartável.
 * A autenticação do colaborador é simulada por cabeçalho (só ela); a do titular usa o token real do PAXCARE. Nenhuma mensagem real é enviada.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";
import { CPF_A, CPF_B, NASC, criarEsquemaMinimo, criarIdentidade, semearBase } from "./helpers/pax-member-esquema-teste";

// Colaborador: x-prof = id do profissional. 1 = dono da plataforma; 10 = recepção da empresa 3; 11 = recepção da empresa 4.
vi.mock("../routes/collaborator.js", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  requireCollaborator: (req: any, res: any, next: any) => {
    const p = req.headers["x-prof"];
    if (!p) { res.status(401).json({ error: "Acesso restrito: faça login de colaborador" }); return; }
    req.collaborator = { professionalId: Number(p) }; next();
  },
}));
vi.mock("../lib/clinical-access", async (orig) => ({ ...(await orig<Record<string, unknown>>()), isPlatformOwner: async (p: number) => p === 1 }));
vi.mock("../lib/professional-empresas", async (orig) => ({ ...(await orig<Record<string, unknown>>()), empresaIdsDoProfissional: async (p: number) => new Set<number>(p === 10 ? [3] : p === 11 ? [4] : []) }));

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "segredo-de-teste-pax-member-rotas";

let pool: any; let api: any; let M: typeof import("../lib/pax-member/servico"); let REC: typeof import("../lib/pax-member/reconhecimento");
let tokenA = ""; let tokenB = "";
const col = (p: number) => ({ "x-prof": String(p) });
const cli = (t: string) => ({ authorization: `Bearer ${t}` });
const identidade = (cpf: string, nome: string) => criarIdentidade(pool, M.hashCpf, M.mascaraCpf, cpf, nome);

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await criarEsquemaMinimo(pool);
  M = await import("../lib/pax-member/servico"); REC = await import("../lib/pax-member/reconhecimento");
  await (await import("../lib/pax-member/vitrine-schema")).garantirVitrine();
  const express = (await import("express")).default;
  const router = (await import("../routes/pax-member")).default;
  const { createPortalToken } = await import("../lib/portal-token");
  tokenA = createPortalToken(1); tokenB = createPortalToken(2);
  const app = express(); app.use(express.json()); app.use(router);
  const supertest = (await import("supertest")).default;
  api = supertest(app);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });
beforeEach(async () => { REC._zerarLimitesParaTeste(); await semearBase(pool); });

const pedir = (prof: number, corpo: Record<string, unknown>) => api.post("/pax-member/recepcao/vinculo-clinica").set(col(prof)).send({ cpf: CPF_A, nascimento: NASC, ...corpo });
const publicar = async (empresaId: number) => {
  await api.put(`/pax-member/vitrine/${empresaId}`).set(col(1)).send({ chamada: `Chamada ${empresaId}`, diferencial: `Diferencial ${empresaId}`, sobre: "Sobre", destaques: ["Destaque"], publicada: true });
  await api.put(`/pax-member/vitrine/${empresaId}/modulo`).set(col(1)).send({ ativo: true });
};

describe("rotas: quem pode pedir o vínculo (determinístico)", () => {
  it("sem login de colaborador = 401; sem token de titular = 401 em todas as rotas do PAXCARE", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    expect((await api.post("/pax-member/recepcao/vinculo-clinica").send({ cpf: CPF_A, nascimento: NASC })).status).toBe(401);
    expect((await api.get("/pax-member/recepcao/vinculo-clinica")).status).toBe(401);
    expect((await api.put("/pax-member/vitrine/3/modulo").send({ ativo: true })).status).toBe(401);
    for (const r of [api.get("/area-paciente/pax-member/pedidos-clinica"), api.post("/area-paciente/pax-member/pedidos-clinica/1/decidir").send({ decisao: "SIM" }),
      api.get("/area-paciente/pax-member/recomendacoes"), api.get("/area-paciente/pax-member/vitrine/3"), api.get("/area-paciente/pax-member/clinicas/3/avaliacao"),
      api.put("/area-paciente/pax-member/clinicas/3/avaliacao").send({ atendimento: 5, qualidade: 5 })]) expect((await r).status).toBe(401);
  });

  it("a recepção NUNCA aceita pelo titular: o token de colaborador não abre a rota de decisão do PAXCARE", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedir(10, {});
    expect(p.status).toBe(201);
    const r = await api.post(`/area-paciente/pax-member/pedidos-clinica/${p.body.pedidoId}/decidir`).set(col(1)).send({ decisao: "SIM" });
    expect(r.status).toBe(401);
    // O token de PRÉVIA do administrador também não decide nem avalia pelo titular.
    const { createPortalToken } = await import("../lib/portal-token");
    const previa = createPortalToken(1, { preview: true });
    expect((await api.post(`/area-paciente/pax-member/pedidos-clinica/${p.body.pedidoId}/decidir`).set(cli(previa)).send({ decisao: "SIM" })).status).toBe(401);
    expect((await api.put("/area-paciente/pax-member/clinicas/3/avaliacao").set(cli(previa)).send({ atendimento: 5, qualidade: 5 })).status).toBe(401);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_vinculos`)).rows[0].n).toBe(0);
  });

  it("colaborador comum pede só pela própria clínica; pedir por outra = 403 e nada é gravado; o dono pode pedir por qualquer clínica ativa", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const sem = await pedir(10, {}); expect(sem.status).toBe(201); expect(sem.body.clinica).toBe("Odontologia Esteves");
    const alheia = await pedir(10, { empresaId: 4 });
    expect(alheia.status).toBe(403); expect(alheia.body.codigo).toBe("empresa_nao_permitida");
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_pedidos_clinica WHERE empresa_id=4`)).rows[0].n).toBe(0);
    const dono = await pedir(1, { empresaId: 4 }); expect(dono.status).toBe(201); expect(dono.body.clinica).toBe("Clínica Sul");
    expect((await pedir(1, { empresaId: 5 })).status).toBe(404); // clínica inativa
    expect((await pedir(1, { empresaId: -3 })).status).toBe(400);
    expect((await pedir(1, { empresaId: "abc" })).status).toBe(400);
  });

  it("colaborador sem nenhuma clínica vinculada e sem poder de dono recebe 403, nunca age em clínica nenhuma", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const r = await pedir(77, {}); expect(r.status).toBe(403);
  });

  it("corpo incompleto = 400 em português; recusa da prova = 403 com a mensagem única", async () => {
    const a = await api.post("/pax-member/recepcao/vinculo-clinica").set(col(10)).send({ cpf: CPF_A });
    expect(a.status).toBe(400); expect(a.body.error).toBe("Informe o CPF e a data de nascimento.");
    const b = await pedir(10, { cpf: CPF_B }); expect(b.status).toBe(403); expect(b.body.error).toBe(REC.MSG_NAO_RECONHECIDO);
  });

  it("a lista da recepção mostra só pedidos da própria clínica e nunca o CPF inteiro", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await pedir(10, {}); await pedir(1, { empresaId: 4 });
    const l3 = await api.get("/pax-member/recepcao/vinculo-clinica").set(col(10));
    expect(l3.body.pedidos).toHaveLength(1); expect(l3.body.empresaId).toBe(3);
    expect(l3.body.clinica).toBe("Odontologia Esteves"); // a tela diz em nome de qual clínica o pedido sai
    expect(JSON.stringify(l3.body)).not.toContain(CPF_A);
    const l4 = await api.get("/pax-member/recepcao/vinculo-clinica").set(col(11)); expect(l4.body.empresaId).toBe(4); expect(l4.body.pedidos).toHaveLength(1);
    expect((await api.get("/pax-member/recepcao/vinculo-clinica?empresaId=4").set(col(10))).status).toBe(403);
    expect(l3.headers["cache-control"]).toContain("no-store");
  });

  it("a recepção cancela só o próprio pedido; a clínica vizinha recebe 404", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedir(10, {});
    expect((await api.post(`/pax-member/recepcao/vinculo-clinica/${p.body.pedidoId}/cancelar`).set(col(11))).status).toBe(404);
    // pedir expressamente OUTRA clínica ao cancelar = 403 (igual a pedir e a listar), e o pedido continua pendente
    const outra = await api.post(`/pax-member/recepcao/vinculo-clinica/${p.body.pedidoId}/cancelar?empresaId=4`).set(col(10));
    expect(outra.status).toBe(403); expect(outra.body.codigo).toBe("empresa_nao_permitida");
    expect((await pool.query(`SELECT estado FROM pax_member_pedidos_clinica WHERE id=$1`, [p.body.pedidoId])).rows[0].estado).toBe("pendente");
    expect((await api.post(`/pax-member/recepcao/vinculo-clinica/${p.body.pedidoId}/cancelar`).set(col(10))).body).toEqual({ ok: true });
    expect((await api.post(`/pax-member/recepcao/vinculo-clinica/abc/cancelar`).set(col(10))).status).toBe(404);
  });
});

describe("rotas: fluxo completo recepção -> titular -> painel (determinístico + semântico)", () => {
  it("a clínica pede pelo CPF, o titular aceita no PAXCARE e a clínica aparece sozinha no painel de clínicas dele", async () => {
    await identidade(CPF_A, "Dayana Teste Silva"); await identidade(CPF_B, "Carlúcia Teste Santos");
    const p = await pedir(10, {}); expect(p.status).toBe(201);
    expect(p.body.mensagem).toBe("Pedido enviado ao titular no PAXCARE. Só ele pode aceitar.");
    const antes = await api.get("/area-paciente/pax-member/clinicas").set(cli(tokenA));
    expect(JSON.stringify(antes.body)).toContain("Odontologia Esteves");
    const lista = await api.get("/area-paciente/pax-member/pedidos-clinica").set(cli(tokenA));
    expect(lista.body.pedidos).toHaveLength(1); expect(lista.body.pedidos[0]).toMatchObject({ clinica: "Odontologia Esteves", cidade: "Curitiba", estado: "PR", categorias: ["Odontologia"] });
    expect((await api.get("/area-paciente/pax-member/pedidos-clinica").set(cli(tokenB))).body.pedidos).toEqual([]); // outro titular não vê
    expect((await api.post(`/area-paciente/pax-member/pedidos-clinica/${p.body.pedidoId}/decidir`).set(cli(tokenB)).send({ decisao: "SIM" })).status).toBe(409);
    expect((await api.post(`/area-paciente/pax-member/pedidos-clinica/${p.body.pedidoId}/decidir`).set(cli(tokenA)).send({ decisao: "talvez" })).status).toBe(400);
    const ok = await api.post(`/area-paciente/pax-member/pedidos-clinica/${p.body.pedidoId}/decidir`).set(cli(tokenA)).send({ decisao: "SIM" });
    expect(ok.status).toBe(200); expect(ok.body).toMatchObject({ estado: "aceito", vinculoAtivo: true, clinica: "Odontologia Esteves" });
    const depois = await api.get("/area-paciente/pax-member/clinicas").set(cli(tokenA));
    const odo = depois.body.categorias.find((c: any) => c.slug === "odontologia");
    expect(odo.lista[0]).toMatchObject({ nome: "Odontologia Esteves", souCliente: true });
    expect((await api.get("/area-paciente/pax-member/pedidos-clinica").set(cli(tokenA))).body.pedidos).toEqual([]);
    expect((await api.post(`/area-paciente/pax-member/pedidos-clinica/${p.body.pedidoId}/decidir`).set(cli(tokenA)).send({ decisao: "SIM" })).status).toBe(409);
    expect((await api.get("/pax-member/recepcao/vinculo-clinica").set(col(10))).body.pedidos[0].estado).toBe("aceito");
  });
});

describe("rotas: vitrine, módulo, recomendações e nota (determinístico)", () => {
  it("só o dono liga o módulo; a clínica edita só a própria vitrine; leitura diz se pode alterar o módulo", async () => {
    const corpo = { chamada: "Chamada", diferencial: "Diferencial", sobre: "Sobre", destaques: [], publicada: true };
    expect((await api.put("/pax-member/vitrine/3/modulo").set(col(10)).send({ ativo: true })).body.codigo).toBe("so_titular");
    expect((await api.put("/pax-member/vitrine/3").set(col(10)).send(corpo)).status).toBe(200);
    expect((await api.put("/pax-member/vitrine/4").set(col(10)).send(corpo)).status).toBe(403);
    expect((await api.get("/pax-member/vitrine/4").set(col(10))).status).toBe(403);
    const lido = await api.get("/pax-member/vitrine/3").set(col(10)); expect(lido.body).toMatchObject({ moduloAtivo: false, publicada: true, podeAlterarModulo: false });
    expect((await api.put("/pax-member/vitrine/3/modulo").set(col(1)).send({ ativo: "sim" })).status).toBe(400);
    const dono = await api.put("/pax-member/vitrine/3/modulo").set(col(1)).send({ ativo: true });
    expect(dono.status).toBe(200); expect(dono.body).toMatchObject({ moduloAtivo: true, podeAlterarModulo: true, chamada: "Chamada" });
    expect((await api.put("/pax-member/vitrine/abc").set(col(1)).send(corpo)).status).toBe(400);
    expect((await api.put("/pax-member/vitrine/3").set(col(10)).send({ ...corpo, chamada: "" })).status).toBe(422);
  });

  it("recomendações e tela cheia só mostram clínica com módulo ativo e publicada, sem dado interno, e filtros chegam pela URL", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await publicar(3); await publicar(4);
    const todas = await api.get("/area-paciente/pax-member/recomendacoes").set(cli(tokenA));
    expect(todas.status).toBe(200); expect(todas.body.recomendacoes.map((r: any) => r.empresaId).sort()).toEqual([3, 4]);
    const so = await api.get("/area-paciente/pax-member/recomendacoes?regiao=sul&categoria=estetica").set(cli(tokenA));
    expect(so.body.recomendacoes.map((r: any) => r.empresaId)).toEqual([4]); expect(so.body.total).toBe(2);
    expect((await api.get("/area-paciente/pax-member/recomendacoes?cidade=Atlantida").set(cli(tokenA))).body.recomendacoes).toEqual([]);
    expect((await api.get(`/area-paciente/pax-member/recomendacoes?cidade=${"x".repeat(200)}`).set(cli(tokenA))).body.recomendacoes).toHaveLength(2); // valor longo demais é ignorado
    const tela = await api.get("/area-paciente/pax-member/vitrine/3").set(cli(tokenA));
    expect(tela.status).toBe(200); expect(tela.body).toMatchObject({ nome: "Odontologia Esteves", chamada: "Chamada 3", souCliente: false });
    expect(Object.keys(tela.body).sort()).toEqual(["avaliacoes", "categorias", "chamada", "cidade", "destaques", "diferencial", "empresaId", "especialidades", "estado", "nome", "nota", "regiao", "souCliente", "sobre"].sort());
    expect((await api.get("/area-paciente/pax-member/vitrine/2").set(cli(tokenA))).status).toBe(404);
    await api.put("/pax-member/vitrine/3/modulo").set(col(1)).send({ ativo: false });
    expect((await api.get("/area-paciente/pax-member/vitrine/3").set(cli(tokenA))).status).toBe(404);
    expect((await api.get("/area-paciente/pax-member/recomendacoes").set(cli(tokenA))).body.recomendacoes.map((r: any) => r.empresaId)).toEqual([4]);
  });

  it("avaliação pela API: não cliente 403; cliente grava; nota reflete; corpo inválido 400", async () => {
    await publicar(3);
    expect((await api.get("/area-paciente/pax-member/clinicas/3/avaliacao").set(cli(tokenA))).body).toMatchObject({ podeAvaliar: false, minha: null });
    expect((await api.put("/area-paciente/pax-member/clinicas/3/avaliacao").set(cli(tokenA)).send({ atendimento: 5, qualidade: 5 })).status).toBe(403);
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 3)`);
    expect((await api.put("/area-paciente/pax-member/clinicas/3/avaliacao").set(cli(tokenA)).send({ atendimento: 9, qualidade: 5 })).status).toBe(400);
    const ok = await api.put("/area-paciente/pax-member/clinicas/3/avaliacao").set(cli(tokenA)).send({ atendimento: 5, qualidade: 4, comentario: "Atendimento atencioso" });
    expect(ok.status).toBe(200); expect(ok.body.nota).toMatchObject({ total: 1, geral: 4.5 });
    const t = await api.get("/area-paciente/pax-member/vitrine/3").set(cli(tokenB));
    expect(t.body.nota.geral).toBe(4.5); expect(t.body.avaliacoes[0]).toEqual(expect.objectContaining({ comentario: "Atendimento atencioso" }));
    expect(await api.get("/area-paciente/pax-member/clinicas/3/avaliacao").set(cli(tokenA)).then((r: any) => r.body.minha)).toEqual({ atendimento: 5, qualidade: 4, comentario: "Atendimento atencioso" });
    expect((await api.put("/area-paciente/pax-member/clinicas/abc/avaliacao").set(cli(tokenA)).send({ atendimento: 5, qualidade: 5 })).status).toBe(400);
  });
});
