import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any, db: null as any }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  return { ...schema, get pool() { return state.pool; }, get db() { return state.db; } };
});

import { createCollaboratorToken } from "../lib/collaborator-auth";
import { tenantContextMiddleware } from "../middleware/tenantContext";
import { necessidadeUnidades } from "../lib/compras";
import router from "../routes/compras";

const app = express().use(express.json(), tenantContextMiddleware, router);
let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const A = () => `Bearer ${createCollaboratorToken({ professionalId: 1, role: "admin" })}`;
const N = () => `Bearer ${createCollaboratorToken({ professionalId: 2, role: "executor" })}`;
const q = (sql: string, p?: unknown[]) => state.pool.query(sql, p);
let fornA = 0, fornB = 0, fornC = 0, fornOutra = 0, varX = 0, varOutra = 0;

async function oferta(empresa: number, variante: number, forn: number, unit: number, caixa: number, qtd: number) {
  await q(`INSERT INTO substance_ofertas(empresa_id,variante_id,fornecedor_id,posicao,origem_chave,documento,pagina,linha,embalagem_original,fonte_texto,quantidade_embalagem,custo_unitario_centavos,custo_embalagem_centavos)
    VALUES($1,$2,$3,(SELECT COALESCE(max(posicao),0)+1 FROM substance_ofertas WHERE variante_id=$2),$4,'Lista',1,1,'cx','Lista',$5,$6,$7)`, [empresa, variante, forn, `o-${empresa}-${variante}-${forn}`, qtd, unit, caixa]);
}

beforeAll(async () => {
  banco = await startIsolatedPostgres();
  state.pool = banco.pool;
  const schema = await import("@workspace/db/schema");
  state.db = drizzle(state.pool, { schema });
  await q(`
    CREATE TABLE empresas(id integer PRIMARY KEY, ativa boolean, status text, nome text);
    INSERT INTO empresas VALUES (1,true,'ATIVO','Clínica um'),(2,true,'ATIVO','Clínica dois');
    CREATE TABLE professionals(id integer PRIMARY KEY, role text, category text, active boolean,
      credential_version integer, empresa_id integer, is_platform_owner boolean);
    INSERT INTO professionals VALUES (1,'admin','medico',true,0,1,true), (2,'executor','enfermagem',true,0,2,false);
    CREATE TABLE locations(id integer PRIMARY KEY, empresa_id integer, active text);
    CREATE TABLE location_professionals(id integer PRIMARY KEY, professional_id integer, location_id integer);
    CREATE TABLE professional_empresas(id integer PRIMARY KEY, professional_id integer, empresa_id integer);
    CREATE TABLE substances(id integer PRIMARY KEY, name text, disponivel boolean);
    INSERT INTO substances VALUES (301,'Substância X',true),(302,'Substância Y',true),(303,'Substância Z',true),(304,'Substância W',true),(305,'Substância Outra',true);
    CREATE TABLE stock_items(id serial PRIMARY KEY, empresa_id integer, substance_id integer, quantity real, minimum_stock real);
    CREATE TABLE estoque_reservas(id serial PRIMARY KEY, empresa_id integer, substance_id integer, quantidade_reservada integer DEFAULT 0,
      quantidade_consumida integer DEFAULT 0, quantidade_liberada integer DEFAULT 0, status text DEFAULT 'ativa');
    CREATE TABLE estoque_movimentos(id serial PRIMARY KEY, empresa_id integer, substance_id integer, tipo text, stock_item_id integer);
  `);
  for (const f of ["20261111-fornecedores-cadastrados", "20261111-substance-variantes", "20261206-pedidos-compra", "20261206-estoque-limites-frete"]) {
    await q(readFileSync(new URL(`../../../../lib/db/migrations/${f}.sql`, import.meta.url), "utf8"));
  }
  await q(readFileSync(new URL("../../../../lib/db/migrations/20261206-pedidos-compra.sql", import.meta.url), "utf8")); // idempotente
  await q(readFileSync(new URL("../../../../lib/db/migrations/20261206-estoque-limites-frete.sql", import.meta.url), "utf8")); // idempotente
  await q(`UPDATE substances SET estoque_minimo=v.mn, estoque_maximo=v.mx FROM (VALUES (301,10,10),(302,5,5),(303,3,3),(304,4,4),(305,9,9)) AS v(id,mn,mx) WHERE substances.id=v.id`);
  const f = async (e: number, nome: string, ativo = true) => (await q(`INSERT INTO fornecedores_cadastrados(empresa_id,nome,cnpj,ativo) VALUES($1,$2,'00.000.000/0001-00',$3) RETURNING id`, [e, nome, ativo])).rows[0].id;
  fornA = await f(1, "Farmácia A", true); fornB = await f(1, "Laboratório B"); fornC = await f(1, "Fornecedor C inativo", false); fornOutra = await f(2, "Fornecedor da clínica dois");
  const v = async (e: number, s: number) => (await q(`INSERT INTO substance_variantes(empresa_id,substance_id,dose_total,forma,volume_ml,vias_fonte) VALUES($1,$2,'10 mg','ampola',2,'IM') RETURNING id`, [e, s])).rows[0].id;
  varX = await v(1, 301); const varW = await v(1, 304); varOutra = await v(2, 305);
  await q(`INSERT INTO substances(id,name,disponivel) VALUES (306,'Substância Mover 1',true),(307,'Substância Mover 2',true),(308,'Substância Padrão',true)`);
  await q(`INSERT INTO stock_items(empresa_id,substance_id,quantity,minimum_stock) VALUES (1,306,100,5),(1,307,100,5),(1,308,100,5)`);
  const v6 = await v(1, 306), v7 = await v(1, 307);
  await oferta(1, v6, fornA, 500, 5000, 10); await oferta(1, v6, fornB, 400, 4000, 10); await oferta(1, v6, fornC, 100, 1000, 10);
  await oferta(1, v7, fornA, 100, 1000, 10); await oferta(1, v7, fornB, 150, 1500, 10);
  await oferta(1, varX, fornA, 500, 5000, 10); await oferta(1, varX, fornB, 400, 4000, 10); await oferta(1, varX, fornC, 100, 1000, 10);
  await oferta(1, varW, fornB, 300, 3000, 10);
  await oferta(2, varOutra, fornOutra, 50, 500, 10);
  await q(`INSERT INTO stock_items(empresa_id,substance_id,quantity,minimum_stock) VALUES
    (1,301,2,10),(1,302,20,5),(1,303,0,3),(1,304,0,4),(1,305,100,0),(2,305,0,9)`);
}, 90_000);
afterAll(async () => { if (banco) await banco.stop(); }, 60_000);

describe("necessidade de reposição", () => {
  it("só repõe quando o livre está abaixo do mínimo e arredonda para cima", () => {
    expect(necessidadeUnidades(2, 10)).toBe(8);
    expect(necessidadeUnidades(10, 10)).toBe(0);
    expect(necessidadeUnidades(-3, 0)).toBe(3);
    expect(necessidadeUnidades(0, 0)).toBe(0);
    expect(necessidadeUnidades(1.5, 4)).toBe(3);
    expect(necessidadeUnidades(Number.NaN, 4)).toBe(0);
  });
  it("pede até o máximo quando o livre fica abaixo do mínimo", () => {
    expect(necessidadeUnidades(2, 20, 60)).toBe(58);
    expect(necessidadeUnidades(19, 20, 60)).toBe(41);
    expect(necessidadeUnidades(20, 20, 60)).toBe(0);
    expect(necessidadeUnidades(0, 20, 60)).toBe(60);
    expect(necessidadeUnidades(-5, 20, 60)).toBe(65);
    expect(necessidadeUnidades(9, 10, 5)).toBe(1); // máximo incoerente cai no mínimo
  });
});

describe("Compras: acesso", () => {
  it("recusa sem sessão e sem propriedade", async () => {
    for (const [m, u] of [["get", "/compras/reposicao"], ["get", "/compras/pedidos"], ["post", "/compras/pedidos/gerar-rascunhos"], ["post", "/compras/pedidos/1/aprovar"]] as const) {
      expect((await (request(app) as any)[m](u)).status).toBe(401);
      expect((await (request(app) as any)[m](u).set("Authorization", N())).status).toBe(403);
    }
  });
});

describe("Compras: reposição e cotação", () => {
  it("lista só o que falta, com a menor oferta ativa e sem vazar outra clínica", async () => {
    const r = await request(app).get("/compras/reposicao").set("Authorization", A());
    expect(r.status).toBe(200);
    const ids = r.body.itens.map((i: any) => i.substanciaId).sort();
    expect(ids).toEqual([301, 303, 304]);
    const x = r.body.itens.find((i: any) => i.substanciaId === 301);
    expect(x.necessidade).toBe(8);
    expect(x.ofertas.map((o: any) => o.fornecedorNome)).toEqual(["Laboratório B", "Farmácia A"]);
    expect(x.ofertas[0]).toMatchObject({ menorGeral: true, caixaCentavos: 4000, caixasNecessarias: 1, tipo: "sem_tipo" });
    expect(x.ofertas[1].menorGeral).toBe(false);
    expect(r.body.itens.find((i: any) => i.substanciaId === 303).semOferta).toBe(true);
    expect(r.body.fornecedores.map((f: any) => f.nome)).not.toContain("Fornecedor da clínica dois");
    const outra = await request(app).get("/compras/reposicao").set("Authorization", A()).set("x-empresa-id", "2");
    expect(outra.body.itens.filter((i: any) => !i.semOferta).map((i: any) => i.substanciaId)).toEqual([305]);
  });
  it("classifica fornecedor por tipo e destaca a menor em cada tipo", async () => {
    expect((await request(app).put(`/compras/fornecedores/${fornA}/tipo`).set("Authorization", A()).send({ tipo: "x" })).status).toBe(400);
    expect((await request(app).put(`/compras/fornecedores/${fornOutra}/tipo`).set("Authorization", A()).send({ tipo: "injetavel" })).status).toBe(404);
    expect((await request(app).put(`/compras/fornecedores/${fornA}/tipo`).set("Authorization", A()).send({ tipo: "manipulacao" })).status).toBe(200);
    expect((await request(app).put(`/compras/fornecedores/${fornB}/tipo`).set("Authorization", A()).send({ tipo: "injetavel" })).status).toBe(200);
    const r = await request(app).get("/compras/reposicao").set("Authorization", A());
    const x = r.body.itens.find((i: any) => i.substanciaId === 301);
    expect(x.ofertas.map((o: any) => [o.tipo, o.menorNoTipo, o.menorGeral])).toEqual([["injetavel", true, true], ["manipulacao", true, false]]);
  });
});

describe("Compras: pedido em rascunho, aprovação e exportação", () => {
  let pedidoId = 0, versao = 0;
  it("gera rascunho por fornecedor, ignora sem oferta e não duplica ao repetir", async () => {
    const g = await request(app).post("/compras/pedidos/gerar-rascunhos").set("Authorization", A()).send({});
    expect(g.status).toBe(201);
    expect(g.body.pedidos).toHaveLength(1);
    expect(g.body.itensIncluidos).toBe(2);
    expect(g.body.ignorados).toEqual([{ substanciaId: 303, nome: "Substância Z", motivo: "sem_oferta" }]);
    pedidoId = g.body.pedidos[0];
    const p = await request(app).get(`/compras/pedidos/${pedidoId}`).set("Authorization", A());
    expect(p.body).toMatchObject({ fornecedor: "Laboratório B", status: "rascunho", totalCentavos: 4000 + 3000 * 1 });
    expect(p.body.itensLista).toHaveLength(2);
    versao = p.body.versao;
    const de = await request(app).post("/compras/pedidos/gerar-rascunhos").set("Authorization", A()).send({});
    expect(de.body.pedidos).toEqual([]);
    expect(de.body.ignorados.map((i: any) => i.motivo).sort()).toEqual(["ja_em_pedido_aberto", "ja_em_pedido_aberto", "sem_oferta"]);
    expect((await q(`SELECT count(*)::int n FROM pedido_compra_itens`)).rows[0].n).toBe(2);
    const outra = await request(app).get(`/compras/pedidos/${pedidoId}`).set("Authorization", A()).set("x-empresa-id", "2");
    expect(outra.status).toBe(404);
  });
  it("duas gerações simultâneas não duplicam itens", async () => {
    await q(`UPDATE stock_items SET quantity=0 WHERE empresa_id=1 AND substance_id=302`);
    await q(`INSERT INTO substance_variantes(empresa_id,substance_id,dose_total,forma,volume_ml,vias_fonte) VALUES(1,302,'5 mg','ampola',1,'IM')`);
    const v = (await q(`SELECT id FROM substance_variantes WHERE substance_id=302`)).rows[0].id;
    await oferta(1, v, fornA, 200, 2000, 10);
    const [a, b] = await Promise.all([1, 2].map(() => request(app).post("/compras/pedidos/gerar-rascunhos").set("Authorization", A()).send({ substanciaIds: [302] })));
    expect([a.status, b.status]).toEqual([201, 201]);
    expect((await q(`SELECT count(*)::int n FROM pedido_compra_itens WHERE substance_id=302`)).rows[0].n).toBe(1);
  });
  it("edita só o rascunho, com versão, e recalcula o total", async () => {
    const itens = (await request(app).get(`/compras/pedidos/${pedidoId}`).set("Authorization", A())).body.itensLista;
    const x = itens.find((i: any) => i.substanciaId === 301);
    expect((await request(app).put(`/compras/pedidos/${pedidoId}`).set("Authorization", A()).send({ versao: versao + 5, itens: [{ id: x.id, caixas: 2 }] })).status).toBe(409);
    expect((await request(app).put(`/compras/pedidos/${pedidoId}`).set("Authorization", A()).send({ versao, itens: [{ id: x.id, caixas: 0 }] })).status).toBe(400);
    const ok = await request(app).put(`/compras/pedidos/${pedidoId}`).set("Authorization", A()).send({ versao, observacao: "Urgente", itens: [{ id: x.id, caixas: 3 }] });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ totalCentavos: 3 * 4000 + 3000, observacao: "Urgente" });
    versao = ok.body.versao;
  });
  it("exige confirmação humana para aprovar e trava a edição depois", async () => {
    expect((await request(app).post(`/compras/pedidos/${pedidoId}/aprovar`).set("Authorization", A()).send({ versao })).status).toBe(400);
    expect((await request(app).post(`/compras/pedidos/${pedidoId}/exportar`).set("Authorization", A()).send({ versao })).status).toBe(409);
    const ap = await request(app).post(`/compras/pedidos/${pedidoId}/aprovar`).set("Authorization", A()).send({ versao, confirmar: true });
    expect(ap.status).toBe(200);
    expect(ap.body.status).toBe("aprovado");
    versao = ap.body.versao;
    expect((await request(app).put(`/compras/pedidos/${pedidoId}`).set("Authorization", A()).send({ versao, itens: [] })).status).toBe(409);
  });
  it("exporta o texto sem enviar nada, repete sem mudar o estado e não cancela exportado", async () => {
    const ex = await request(app).post(`/compras/pedidos/${pedidoId}/exportar`).set("Authorization", A()).send({ versao });
    expect(ex.status).toBe(200);
    expect(ex.body.pedido.status).toBe("exportado");
    expect(ex.body.texto).toContain("Laboratório B");
    expect(ex.body.texto).toContain("Urgente");
    const v2 = ex.body.pedido.versao;
    const de = await request(app).post(`/compras/pedidos/${pedidoId}/exportar`).set("Authorization", A()).send({ versao: v2 });
    expect(de.status).toBe(200);
    expect(de.body.pedido.versao).toBe(v2);
    expect((await request(app).post(`/compras/pedidos/${pedidoId}/cancelar`).set("Authorization", A()).send({ versao: v2 })).status).toBe(409);
    // exportar não recebe a mercadoria: o item segue comprometido e não gera segundo pedido
    const outra = await request(app).post("/compras/pedidos/gerar-rascunhos").set("Authorization", A()).send({});
    expect(outra.body.pedidos).toEqual([]);
    expect(outra.body.ignorados.find((i: any) => i.substanciaId === 301).motivo).toBe("ja_em_pedido_aberto");
    expect((await q(`SELECT count(*)::int n FROM pedido_compra_itens WHERE substance_id=301`)).rows[0].n).toBe(1);
    const ev = (await request(app).get(`/compras/pedidos/${pedidoId}`).set("Authorization", A())).body.eventos.map((e: any) => e.tipo);
    expect(ev).toEqual(["criado", "editado", "aprovado", "exportado"]);
  });
  it("receber o pedido exportado libera o item para nova reposição", async () => {
    const ped = (await request(app).get(`/compras/pedidos/${pedidoId}`).set("Authorization", A())).body;
    expect((await request(app).post(`/compras/pedidos/${pedidoId}/receber`).set("Authorization", A()).send({ versao: ped.versao + 3 })).status).toBe(409);
    const r = await request(app).post(`/compras/pedidos/${pedidoId}/receber`).set("Authorization", A()).send({ versao: ped.versao });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("recebido");
    expect((await request(app).post(`/compras/pedidos/${pedidoId}/receber`).set("Authorization", A()).send({ versao: r.body.versao })).status).toBe(409);
    const g = await request(app).post("/compras/pedidos/gerar-rascunhos").set("Authorization", A()).send({});
    expect(g.body.itensIncluidos).toBe(2);
  });
  it("cancelar pedido exportado exige motivo e libera a reposição", async () => {
    const g = (await request(app).get("/compras/pedidos?status=rascunho").set("Authorization", A())).body;
    const novo = g.find((x: any) => x.fornecedor === "Laboratório B");
    const ap = await request(app).post(`/compras/pedidos/${novo.id}/aprovar`).set("Authorization", A()).send({ versao: novo.versao, confirmar: true });
    const ex = await request(app).post(`/compras/pedidos/${novo.id}/exportar`).set("Authorization", A()).send({ versao: ap.body.versao });
    const v = ex.body.pedido.versao;
    expect((await request(app).post(`/compras/pedidos/${novo.id}/cancelar`).set("Authorization", A()).send({ versao: v })).status).toBe(409);
    const c = await request(app).post(`/compras/pedidos/${novo.id}/cancelar`).set("Authorization", A()).send({ versao: v, motivo: "Fornecedor sem estoque" });
    expect(c.status).toBe(200);
    expect(c.body.status).toBe("cancelado");
  });
  it("cancelar libera os itens para nova reposição", async () => {
    const abertos = (await request(app).get("/compras/pedidos?status=rascunho").set("Authorization", A())).body;
    expect(abertos.length).toBeGreaterThan(0);
    const c = await request(app).post(`/compras/pedidos/${abertos[0].id}/cancelar`).set("Authorization", A()).send({ versao: abertos[0].versao, motivo: "teste" });
    expect(c.status).toBe(200);
    expect(c.body.status).toBe("cancelado");
    expect((await request(app).get("/compras/pedidos").set("Authorization", A()).set("x-empresa-id", "2")).body).toEqual([]);
  });
});

describe("Compras: limites, transferência entre fornecedores e frete", () => {
  let pB = 0, pA = 0;
  const get = async (id: number) => (await request(app).get(`/compras/pedidos/${id}`).set("Authorization", A())).body;
  const mover = (id: number, body: object) => request(app).post(`/compras/pedidos/${id}/mover`).set("Authorization", A()).send(body);

  it("grava mínimo e máximo por substância e recusa valores incoerentes", async () => {
    await q(`UPDATE stock_items SET quantity=0 WHERE empresa_id=1 AND substance_id IN (306,307)`);
    const put = (id: number, b: object) => request(app).put(`/compras/limites/${id}`).set("Authorization", A()).send(b);
    expect((await put(306, { minimo: 30, maximo: 10 })).status).toBe(400);
    expect((await put(306, { minimo: -1, maximo: 10 })).status).toBe(400);
    expect((await put(306, { minimo: "x", maximo: 10 })).status).toBe(400);
    expect((await put(306, { minimo: 1.5, maximo: 10 })).status).toBe(400);
    expect((await put(999999, { minimo: 1, maximo: 2 })).status).toBe(404);
    expect((await request(app).put("/compras/limites/306").send({ minimo: 1, maximo: 2 })).status).toBe(401);
    const ok = await put(306, { minimo: 10, maximo: 30 });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ substanciaId: 306, minimo: 10, maximo: 30 });
    expect((await put(307, { minimo: 10, maximo: 30 })).status).toBe(200);
    const lista = await request(app).get("/compras/limites").set("Authorization", A());
    expect(lista.body.itens.find((i: any) => i.substanciaId === 306)).toMatchObject({ minimo: 10, maximo: 30, fisico: 0, dinamico: 0, estatico: 0 });
    expect(lista.body.itens.find((i: any) => i.substanciaId === 308)).toMatchObject({ minimo: 20, maximo: 60 }); // padrão
  });

  it("gera pedidos até o máximo, cada item no fornecedor mais barato, e aceita o frete digitado", async () => {
    const g = await request(app).post("/compras/pedidos/gerar-rascunhos").set("Authorization", A()).send({ substanciaIds: [306, 307] });
    expect(g.status).toBe(201);
    expect(g.body.pedidos).toHaveLength(2);
    const todos = (await request(app).get("/compras/pedidos?status=rascunho").set("Authorization", A())).body;
    pB = todos.find((x: any) => x.fornecedor === "Laboratório B").id; pA = todos.find((x: any) => x.fornecedor === "Farmácia A").id;
    const b = await get(pB), a = await get(pA);
    expect(b.itensLista).toHaveLength(1); expect(b.itensLista[0]).toMatchObject({ substanciaId: 306, caixas: 3, necessidade: 30 });
    expect(a.itensLista[0]).toMatchObject({ substanciaId: 307, caixas: 3 });
    expect(b.totalCentavos).toBe(12000); expect(b.freteCentavos).toBe(0);
    expect((await request(app).put(`/compras/pedidos/${pB}`).set("Authorization", A()).send({ versao: b.versao, freteCentavos: -5 })).status).toBe(400);
    expect((await request(app).put(`/compras/pedidos/${pB}`).set("Authorization", A()).send({ versao: b.versao, freteCentavos: 12.5 })).status).toBe(400);
    expect((await request(app).put(`/compras/pedidos/${pB}`).set("Authorization", A()).send({ versao: b.versao, freteCentavos: 2000 })).body.freteCentavos).toBe(2000);
    expect((await request(app).put(`/compras/pedidos/${pA}`).set("Authorization", A()).send({ versao: a.versao, freteCentavos: 1000 })).body.freteCentavos).toBe(1000);
  });

  it("lista os fornecedores alternativos de cada item, sem o atual e sem inativos", async () => {
    const b = await get(pB);
    const r = await request(app).get(`/compras/pedidos/${pB}/alternativas`).set("Authorization", A());
    expect(r.status).toBe(200);
    const alt = r.body.porItem[b.itensLista[0].id];
    expect(alt.map((x: any) => x.fornecedor)).toEqual(["Farmácia A"]);
    expect(alt[0]).toMatchObject({ caixaCentavos: 5000, unitarioCentavos: 500 });
    expect(r.body.destinos).toEqual([expect.objectContaining({ fornecedor: "Farmácia A", cobre: 1, de: 1, rascunhoId: pA, freteAtualCentavos: 1000 })]);
    expect((await request(app).get(`/compras/pedidos/${pB}/alternativas`).set("Authorization", A()).set("x-empresa-id", "2")).status).toBe(404);
  });

  it("simula uma transferência parcial sem gravar nada e mostra o prejuízo", async () => {
    const b = await get(pB), a = await get(pA);
    const sim = await mover(pB, { versao: b.versao, destinoFornecedorId: fornA, itens: [{ id: b.itensLista[0].id, caixas: 1 }], simular: true });
    expect(sim.status).toBe(200);
    expect(sim.body).toMatchObject({ simulado: true, movidos: 1, antesCentavos: 18000, depoisCentavos: 19000, diferencaCentavos: 1000, veredito: "prejuizo" });
    const b2 = await get(pB), a2 = await get(pA);
    expect(b2.versao).toBe(b.versao); expect(a2.versao).toBe(a.versao);
    expect(b2.itensLista[0].caixas).toBe(3); expect(a2.itensLista).toHaveLength(1);
  });

  it("executa a transferência parcial com o preço do destino e registra o histórico", async () => {
    const b = await get(pB);
    const r = await mover(pB, { versao: b.versao, destinoFornecedorId: fornA, itens: [{ id: b.itensLista[0].id, caixas: 1 }] });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ simulado: false, diferencaCentavos: 1000, veredito: "prejuizo" });
    const b2 = await get(pB), a2 = await get(pA);
    expect(b2.itensLista[0].caixas).toBe(2); expect(b2.totalCentavos).toBe(8000);
    expect(a2.itensLista).toHaveLength(2);
    expect(a2.itensLista.find((i: any) => i.substanciaId === 306)).toMatchObject({ caixas: 1, caixaCentavos: 5000 });
    expect(a2.totalCentavos).toBe(3000 + 5000);
    expect(b2.eventos.map((e: any) => e.tipo)).toContain("movido_saida");
    expect(a2.eventos.map((e: any) => e.tipo)).toContain("movido_entrada");
    expect((await mover(pB, { versao: b.versao, destinoFornecedorId: fornA, itens: "todos" })).status).toBe(409); // versão velha
  });

  it("mover todos junta no item existente, cancela o pedido vazio com motivo e nunca apaga", async () => {
    const b = await get(pB);
    const r = await mover(pB, { versao: b.versao, destinoFornecedorId: fornA, itens: "todos" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ diferencaCentavos: 0, veredito: "igual", origem: { cancelado: true, freteCentavos: 0 } }); // +2.000 de itens, -2.000 de frete eliminado
    const b2 = await get(pB), a2 = await get(pA);
    expect(b2.status).toBe("cancelado"); expect(b2.itensLista).toHaveLength(0);
    expect(b2.eventos.find((e: any) => e.tipo === "cancelado").detalhe.motivo).toMatch(/esvaziado/);
    expect(a2.itensLista.find((i: any) => i.substanciaId === 306).caixas).toBe(3);
    expect(a2.totalCentavos).toBe(3000 + 15000);
    expect((await q(`SELECT count(*)::int n FROM pedidos_compra WHERE id=$1`, [pB])).rows[0].n).toBe(1);
    expect((await mover(pB, { versao: b2.versao, destinoFornecedorId: fornA, itens: "todos" })).status).toBe(409); // cancelado
  });

  it("recusa destino inválido, inativo, de outra clínica ou sem preço, e item de outro pedido", async () => {
    const a = await get(pA);
    const ids = a.itensLista.map((i: any) => i.id);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornA, itens: "todos" })).status).toBe(400);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornC, itens: "todos" })).status).toBe(409);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornOutra, itens: "todos" })).status).toBe(404);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornB, itens: [{ id: ids[0], caixas: 99 }] })).status).toBe(409);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornB, itens: [{ id: 999999 }] })).status).toBe(404);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornB, itens: [] })).status).toBe(400);
    expect((await mover(pA, { versao: a.versao, destinoFornecedorId: fornB, itens: [{ id: ids[0] }, { id: ids[0] }] })).status).toBe(400);
    expect((await request(app).post(`/compras/pedidos/${pA}/mover`).send({})).status).toBe(401);
    expect((await get(pA)).versao).toBe(a.versao);
  });

  it("itens sem preço no destino ficam onde estão e são informados", async () => {
    // 307 só tem oferta em A e em B; remove a de B para simular o destino sem preço
    await q(`DELETE FROM substance_ofertas WHERE variante_id=(SELECT id FROM substance_variantes WHERE substance_id=307) AND fornecedor_id=$1`, [fornB]);
    const a = await get(pA);
    const r = await mover(pA, { versao: a.versao, destinoFornecedorId: fornB, itens: "todos", simular: true });
    expect(r.status).toBe(200);
    expect(r.body.movidos).toBe(1);
    expect(r.body.naoMovidos).toEqual([expect.objectContaining({ motivo: "sem_oferta_no_destino" })]);
  });
});
