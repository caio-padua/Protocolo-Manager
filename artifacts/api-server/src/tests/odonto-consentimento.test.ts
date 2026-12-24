/**
 * PAX-MASTER-05, frente B (banco descartável, clínicas, clientes, fotos e escaneamentos 100% fictícios; sem IA, sem segredo, sem envio externo).
 * Cobre: anamnese odontológica separada, autorização por finalidade e categoria sem pré-marcação, revogação sem apagar, derivados rastreados,
 * exclusão de novos treinos, captura guiada com autorização por etapa, STL sem cor e contrato OralScan.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasOdonto } from "../routes/odonto";
import { GRUPOS_FOTOS } from "../lib/odonto/fotos-clinicas";
import { CATEGORIA_POR_VISTA, elegiveisParaTreino, registrarDerivado } from "../lib/odonto/consentimento";
import { inspecionarStl } from "../lib/odonto/stl-sem-cor";
import { validarManifestoEscaneamento } from "../lib/odonto/oralscan-contrato";
import type { ArmazenamentoOdonto, Executor } from "../lib/odonto/odonto-servico";

const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = {
  gravar: async (c, b) => { memoria.set(c, b); },
  ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; },
};
let sessaoEmpresa: number | null = 1;
let sessaoProf: number | null = 7;
const app = express();
let exec: Executor;

// clientes: 1 e 3 na clínica 1; 2 na clínica 2
const jpeg = (marca: string): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`FICTICIA-${marca}`.repeat(20))]);
const HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const decidir = (cli: number, finalidade: string, categoria: string, decisao: string, chave: string, textoVersao = 1) =>
  request(app).post(`/odonto/clientes/${cli}/consentimentos`).send({ finalidade, categoria, decisao, textoVersao, chave });
const revogar = (cli: number, finalidade: string, categoria: string, chave: string) => request(app).post(`/odonto/clientes/${cli}/consentimentos/revogar`).send({ finalidade, categoria, chave });
const estado = async (cli: number, fin: string, cat: string) => ((await request(app).get(`/odonto/clientes/${cli}/consentimentos`)).body.itens as any[]).find((i) => i.finalidade === fin && i.categoria === cat).estado;
const n = async (tabela: string, onde = "true"): Promise<number> => Number((await pg.pool.query(`SELECT count(*) FROM ${tabela} WHERE ${onde}`)).rows[0].count);
const stlBin = (triangulos: number, atributo = 0, cabecalho = ""): Buffer => {
  const b = Buffer.alloc(84 + triangulos * 50); b.write(cabecalho, 0, "latin1"); b.writeUInt32LE(triangulos, 80);
  if (atributo) b.writeUInt16LE(atributo, 84 + 48);
  return b;
};

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  // PM-MED-01: a visibilidade por categoria agora exige vínculo PaxCare ativo (tabela criada no boot real por ensurePaxcareTables).
  await pg.pool.query("CREATE TABLE paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(2,'Sintetico B'),(1,'Sintetico C')");
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8"));
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS subtipo text, ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  const mig = readFileSync(new URL("../../../../scripts/migrations/pax-master-05-odonto-consentimento.sql", import.meta.url), "utf8");
  await pg.pool.query(mig); await pg.pool.query(mig); // repetível
  app.use((req, _res, next) => {
    (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa };
    if (sessaoProf !== null) (req as any).collaborator = { professionalId: sessaoProf };
    next();
  });
  exec = (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); };
  app.use(criarRotasOdonto({ exec, armazenamento }));
}, 90_000);
afterAll(async () => { await pg?.stop(); });

describe("regras puras (determinístico)", () => {
  it("toda vista fotográfica do catálogo pertence a exatamente uma categoria de autorização", () => {
    const vistas = GRUPOS_FOTOS.flatMap((g) => g.vistas.map((v) => v.id));
    expect(vistas.length).toBe(12);
    for (const v of vistas) expect(["rosto", "perfil", "intraoral", "oclusal"]).toContain(CATEGORIA_POR_VISTA[v]);
    expect(Object.keys(CATEGORIA_POR_VISTA).sort()).toEqual([...vistas].sort());
  });
  it("STL: sem cor passa; atributo diferente de zero, marca COLOR= no cabeçalho e arquivo cortado são identificados", () => {
    expect(inspecionarStl(stlBin(3))).toMatchObject({ formato: "binario", triangulos: 3, temCor: false });
    expect(inspecionarStl(stlBin(3, 0x8421))).toMatchObject({ temCor: true });
    expect(inspecionarStl(stlBin(3, 0, "COLOR=255 0 0 255"))).toMatchObject({ temCor: true });
    expect(inspecionarStl(stlBin(3).subarray(0, 100))).toMatchObject({ formato: "invalido" });
    expect(inspecionarStl(Buffer.from("solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid x"))).toMatchObject({ formato: "ascii", triangulos: 1, temCor: false });
  });
  it("contrato OralScan: manifesto válido passa; cada defeito é nomeado", () => {
    const h = (c: string) => c.repeat(64);
    const ok = { versaoContrato: 1, origem: { sistema: "escaner-x", versao: "1.0" }, malhaSemCor: { arquivo: "arcada.stl", sha256: h("a"), bytes: 1000, formato: "stl" }, malhasColoridas: [{ arquivo: "arcada.ply", sha256: h("b"), bytes: 2000, formato: "ply" }] };
    expect(validarManifestoEscaneamento(ok)).toEqual([]);
    expect(validarManifestoEscaneamento({ ...ok, malhasColoridas: [] })).toEqual([]);
    expect(validarManifestoEscaneamento(null)).toEqual(["Manifesto ausente."]);
    expect(validarManifestoEscaneamento({ ...ok, versaoContrato: 2 }).join()).toMatch(/versaoContrato/);
    expect(validarManifestoEscaneamento({ ...ok, malhaSemCor: { ...ok.malhaSemCor, formato: "ply", arquivo: "a.ply" } }).join()).toMatch(/malhaSemCor: formato deve ser stl/);
    expect(validarManifestoEscaneamento({ ...ok, malhasColoridas: [{ ...ok.malhasColoridas[0], formato: "stl", arquivo: "c.stl" }] }).join()).toMatch(/formato deve ser ply ou obj/);
    expect(validarManifestoEscaneamento({ ...ok, malhasColoridas: [{ ...ok.malhasColoridas[0], sha256: h("a") }] }).join()).toMatch(/mesmo conteúdo/);
    expect(validarManifestoEscaneamento({ ...ok, malhaSemCor: { ...ok.malhaSemCor, arquivo: "../x.stl" } }).join()).toMatch(/sem pasta/);
    expect(validarManifestoEscaneamento({ ...ok, malhaSemCor: { ...ok.malhaSemCor, sha256: "ABC" } }).join()).toMatch(/sha256/);
  });
});

describe("anamnese odontológica (registro separado)", () => {
  it("exige sessão; começa vazia e sem nada pré-respondido", async () => {
    sessaoEmpresa = null; expect((await request(app).get("/odonto/clientes/1/anamnese")).status).toBe(401); sessaoEmpresa = 1;
    const r = await request(app).get("/odonto/clientes/1/anamnese");
    expect(r.status).toBe(200); expect(r.body.atual).toBeNull(); expect(r.body.perguntas.length).toBe(11);
  });
  it("valida pergunta, tipo de resposta e tamanho; resposta vazia não conta como 'não'", async () => {
    const post = (respostas: unknown) => request(app).post("/odonto/clientes/1/anamnese").send({ respostas });
    expect((await post({ inventada: "sim" })).status).toBe(400);
    expect((await post({ fuma: "talvez" })).status).toBe(400);
    expect((await post({ fuma: 1 })).status).toBe(400);
    expect((await post({ queixa_principal: "x".repeat(1001) })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post({ fuma: "  " })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    expect(await n("odonto_anamnese_registros")).toBe(0);
  });
  it("grava versão 1; repetir devolve a mesma; mudar cria a 2; histórico e separação por clínica", async () => {
    const a = await request(app).post("/odonto/clientes/1/anamnese").send({ respostas: { fuma: "nao", queixa_principal: "Dente sensível no frio" } });
    expect(a.status).toBe(201); expect(a.body).toEqual({ versao: 1, repetido: false });
    const b = await request(app).post("/odonto/clientes/1/anamnese").send({ respostas: { queixa_principal: "Dente sensível no frio", fuma: "nao" } });
    expect(b.status).toBe(200); expect(b.body).toEqual({ versao: 1, repetido: true });
    const c = await request(app).post("/odonto/clientes/1/anamnese").send({ respostas: { fuma: "sim", queixa_principal: "Dente sensível no frio" } });
    expect(c.body).toEqual({ versao: 2, repetido: false });
    const l = await request(app).get("/odonto/clientes/1/anamnese");
    expect(l.body.atual).toMatchObject({ versao: 2, respostas: { fuma: "sim" }, profissionalId: 7 }); expect(l.body.versoesAnteriores.length).toBe(1);
    expect((await request(app).get("/odonto/clientes/3/anamnese")).body.atual).toBeNull(); // outro cliente, mesma clínica: vazio
    sessaoEmpresa = 2; expect((await request(app).get("/odonto/clientes/1/anamnese")).status).toBe(404); expect((await request(app).post("/odonto/clientes/1/anamnese").send({ respostas: { fuma: "nao" } })).status).toBe(404); sessaoEmpresa = 1;
  });
  it("gravações idênticas simultâneas geram uma única versão; o banco recusa alterar ou apagar", async () => {
    const corpo = { respostas: { sensibilidade: "sim", ranger_apertar_dentes: "nao_sei" } };
    const rs = await Promise.all([1, 2, 3, 4].map(() => request(app).post("/odonto/clientes/3/anamnese").send(corpo)));
    expect(rs.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(await n("odonto_anamnese_registros", "cliente_id = 3")).toBe(1);
    await expect(pg.pool.query("UPDATE odonto_anamnese_registros SET respostas = '{}'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_anamnese_registros WHERE empresa_id = 1")).rejects.toThrow(/so se acrescenta/);
  });
});

describe("autorização por finalidade e categoria", () => {
  it("catálogo: 18 combinações, todas SEM DECISÃO (nada pré-marcado), cada uma com texto e versão", async () => {
    const r = await request(app).get("/odonto/clientes/1/consentimentos");
    expect(r.body.itens.length).toBe(18);
    for (const i of r.body.itens) { expect(i.estado).toBe("sem_decisao"); expect(i.textoVigente.versao).toBe(1); expect(i.textoVigente.texto).toMatch(/OPCIONAL/); expect(i.textoVigente.texto).toMatch(/revogar/); }
    expect(await n("odonto_consent_aceites")).toBe(0);
  });
  it("validações: sem profissional 403, decisão inválida, escopo inexistente, chave ruim, texto desatualizado, cliente de outra clínica", async () => {
    sessaoProf = null; expect((await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "k-0001")).status).toBe(403); sessaoProf = 7;
    expect((await decidir(1, "treino_ia_clinica", "rosto", "talvez", "k-0001")).status).toBe(400);
    expect((await decidir(1, "treino_ia_clinica", "rosto", "revogou", "k-0001")).status).toBe(400);
    expect((await decidir(1, "captura_guiada", "escaneamento_3d", "autorizou", "k-0001")).status).toBe(404);
    expect((await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "x")).status).toBe(400);
    expect((await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "k-0001", 2)).status).toBe(409);
    sessaoEmpresa = 2; expect((await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "k-0001")).status).toBe(404); sessaoEmpresa = 1;
    expect(await n("odonto_consent_aceites")).toBe(0);
  });
  it("autorizar grava texto, versão, escopo, profissional e data; repetir não duplica; chave com outro conteúdo é 409; recusar com autorização ativa é 409", async () => {
    const a = await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "ok-0001");
    expect(a.status).toBe(201); expect(a.body).toMatchObject({ repetido: false, estado: "autorizado" });
    const linha = (await pg.pool.query("SELECT a.*, t.versao, t.texto FROM odonto_consent_aceites a JOIN odonto_consent_textos t ON t.id = a.texto_id WHERE a.id = $1", [a.body.id])).rows[0];
    expect(linha).toMatchObject({ empresa_id: 1, cliente_id: 1, finalidade: "treino_ia_clinica", categoria: "rosto", decisao: "autorizou", profissional_id: 7, versao: 1 });
    expect(linha.texto).toMatch(/PROVISÓRIO/); expect(linha.criado_em).toBeInstanceOf(Date);
    expect((await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "ok-0001")).body).toMatchObject({ repetido: true, id: a.body.id });
    expect((await decidir(1, "treino_ia_clinica", "rosto", "autorizou", "ok-0002")).body).toMatchObject({ repetido: true, id: a.body.id });
    expect((await decidir(1, "treino_ia_clinica", "perfil", "autorizou", "ok-0001")).status).toBe(409);
    expect((await decidir(1, "treino_ia_clinica", "rosto", "recusou", "ok-0003")).status).toBe(409);
    expect(await n("odonto_consent_aceites")).toBe(1);
    expect(await estado(1, "treino_ia_clinica", "rosto")).toBe("autorizado");
    expect(await estado(1, "treino_ia_clinica", "perfil")).toBe("sem_decisao"); // outras categorias NÃO são arrastadas
    expect(await estado(1, "treino_ia_global", "rosto")).toBe("sem_decisao"); // outras finalidades também não
    expect(await estado(3, "treino_ia_clinica", "rosto")).toBe("sem_decisao"); // outro cliente também não
  });
  it("recusa é registrada, não muda nada do atendimento e pode ser trocada depois por autorização", async () => {
    expect((await decidir(1, "estatistica_agregada", "anamnese_odontologica", "recusou", "rc-0001")).body.estado).toBe("recusado");
    expect((await decidir(1, "estatistica_agregada", "anamnese_odontologica", "recusou", "rc-0002")).body.repetido).toBe(true);
    expect((await request(app).post("/odonto/clientes/1/anamnese").send({ respostas: { fuma: "nao" } })).status).toBeLessThan(300); // assistência segue
    expect((await decidir(1, "estatistica_agregada", "anamnese_odontologica", "autorizou", "rc-0003")).body.estado).toBe("autorizado");
    expect(await n("odonto_consent_aceites", "cliente_id = 1 AND finalidade = 'estatistica_agregada'")).toBe(2);
  });
  it("texto novo: autorização antiga continua valendo e é sinalizada como desatualizada; decidir com a versão velha é 409", async () => {
    await pg.pool.query("INSERT INTO odonto_consent_textos (finalidade, categoria, versao, texto) VALUES ('treino_ia_clinica','rosto',2,'TEXTO NOVO')");
    const item = ((await request(app).get("/odonto/clientes/1/consentimentos")).body.itens as any[]).find((i) => i.finalidade === "treino_ia_clinica" && i.categoria === "rosto");
    expect(item).toMatchObject({ estado: "autorizado", textoVersaoDecidida: 1, textoDesatualizado: true, textoVigente: { versao: 2, texto: "TEXTO NOVO" } });
    expect((await decidir(3, "treino_ia_clinica", "rosto", "autorizou", "tx-0001", 1)).status).toBe(409);
    expect((await decidir(3, "treino_ia_clinica", "rosto", "autorizou", "tx-0002", 2)).status).toBe(201);
    await pg.pool.query("DELETE FROM odonto_consent_aceites WHERE cliente_id = 3").catch(() => null); // protegido: deve falhar sem apagar
    expect(await n("odonto_consent_aceites", "cliente_id = 3")).toBe(1);
  });
});

describe("derivados, revogação e exclusão de novos treinos", () => {
  it("antes da revogação: cliente elegível; derivado nasce ligado ao aceite; sem autorização, nada nasce", async () => {
    expect(await elegiveisParaTreino(exec, 1, "treino_ia_clinica", "rosto")).toEqual([1, 3]);
    expect(await elegiveisParaTreino(exec, 2, "treino_ia_clinica", "rosto")).toEqual([]); // outra clínica não enxerga
    const d = await registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "conjunto_treino", referencia: "conjunto-sintetico-001", chave: "dv-0001" });
    expect(d.repetido).toBe(false);
    expect((await registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "conjunto_treino", referencia: "conjunto-sintetico-001", chave: "dv-0001" })).repetido).toBe(true);
    await expect(registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "modelo", referencia: "outro", chave: "dv-0001" })).rejects.toMatchObject({ status: 409 });
    await expect(registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "perfil", tipo: "modelo", referencia: "m", chave: "dv-0002" })).rejects.toMatchObject({ status: 409 }); // sem autorização
    await expect(registrarDerivado(exec, 1, 1, { finalidade: "captura_guiada", categoria: "rosto", tipo: "modelo", referencia: "m", chave: "dv-0003" })).rejects.toMatchObject({ status: 400 });
    await expect(registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "foguete", referencia: "m", chave: "dv-0004" })).rejects.toMatchObject({ status: 400 });
    await expect(registrarDerivado(exec, 2, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "modelo", referencia: "m", chave: "dv-0005" })).rejects.toMatchObject({ status: 404 }); // cliente de outra clínica
    await registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "modelo", referencia: "modelo-sintetico-001", chave: "dv-0006" });
    const l = (await request(app).get("/odonto/clientes/1/consentimentos/derivados")).body.derivados;
    expect(l.length).toBe(2); expect(l.every((x: any) => x.estadoDoAceite === "ativo" && !x.pendenteDeExclusao)).toBe(true);
  });
  it("revogar: linha nova aponta para o aceite, o aceite original continua lá, derivados viram pendência, treino novo é barrado", async () => {
    const antes = await n("odonto_consent_aceites");
    expect((await revogar(1, "treino_ia_clinica", "perfil", "rv-0001")).status).toBe(409); // nada a revogar
    expect((await revogar(1, "treino_ia_clinica", "rosto", "r")).status).toBe(400);
    const r = await revogar(1, "treino_ia_clinica", "rosto", "rv-0002");
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ repetido: false, revogados: 1, estado: "revogado" });
    expect(r.body.derivados.length).toBe(2); expect(r.body.derivados.every((d: any) => d.pendenteDeExclusao && d.estadoDoAceite === "revogado")).toBe(true);
    expect(await n("odonto_consent_aceites")).toBe(antes + 1); // só acrescentou
    const par = (await pg.pool.query("SELECT a.decisao AS original, v.decisao AS revogacao, v.profissional_id FROM odonto_consent_aceites v JOIN odonto_consent_aceites a ON a.id = v.revoga_id WHERE v.chave LIKE 'rv-0002:%'")).rows;
    expect(par).toEqual([{ original: "autorizou", revogacao: "revogou", profissional_id: 7 }]);
    expect(await estado(1, "treino_ia_clinica", "rosto")).toBe("revogado");
    expect(await elegiveisParaTreino(exec, 1, "treino_ia_clinica", "rosto")).toEqual([3]); // cliente 1 saiu; cliente 3 continua
    await expect(registrarDerivado(exec, 1, 1, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "modelo", referencia: "depois", chave: "dv-0007" })).rejects.toMatchObject({ status: 409 });
    expect((await revogar(1, "treino_ia_clinica", "rosto", "rv-0002")).body).toMatchObject({ repetido: true, revogados: 1 });
    expect((await revogar(1, "treino_ia_clinica", "rosto", "rv-0003")).status).toBe(409); // já revogado
    expect(await n("odonto_consent_aceites")).toBe(antes + 1);
    sessaoProf = null; expect((await revogar(3, "treino_ia_clinica", "rosto", "rv-0004")).status).toBe(403); sessaoProf = 7;
  });
  it("o banco recusa alterar ou apagar aceite, derivado e revogação; revogar duas vezes o mesmo aceite não passa", async () => {
    await expect(pg.pool.query("UPDATE odonto_consent_aceites SET decisao = 'autorizou'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_consent_aceites")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("UPDATE odonto_consent_derivados SET referencia = 'x'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_consent_derivados")).rejects.toThrow(/so se acrescenta/);
    const orig = (await pg.pool.query("SELECT revoga_id FROM odonto_consent_aceites WHERE decisao = 'revogou' LIMIT 1")).rows[0].revoga_id;
    await expect(pg.pool.query("INSERT INTO odonto_consent_aceites (empresa_id, cliente_id, finalidade, categoria, decisao, revoga_id, chave) VALUES (1,1,'treino_ia_clinica','rosto','revogou',$1,'dup-revoga')", [orig])).rejects.toThrow();
    await expect(pg.pool.query("INSERT INTO odonto_consent_aceites (empresa_id, cliente_id, finalidade, categoria, decisao, chave) VALUES (1,1,'treino_ia_clinica','rosto','autorizou','sem-texto')")).rejects.toThrow(); // aceite sem texto versionado
  });
  it("exclusão: só de derivado revogado, só por profissional, com nota; repetir não duplica; pendências somem; outra clínica não enxerga nem altera", async () => {
    const pend = (await request(app).get("/odonto/consentimentos/pendencias-exclusao")).body.pendencias as any[];
    expect(pend.length).toBe(2);
    sessaoEmpresa = 2; expect((await request(app).get("/odonto/consentimentos/pendencias-exclusao")).body.pendencias).toEqual([]);
    expect((await request(app).post(`/odonto/consentimentos/derivados/${pend[0].id}/exclusao`).send({ nota: "tentativa de outra clínica" })).status).toBe(404); sessaoEmpresa = 1;
    expect((await request(app).post(`/odonto/consentimentos/derivados/${pend[0].id}/exclusao`).send({})).status).toBe(400);
    sessaoProf = null; expect((await request(app).post(`/odonto/consentimentos/derivados/${pend[0].id}/exclusao`).send({ nota: "x" })).status).toBe(403); sessaoProf = 7;
    const ok = await request(app).post(`/odonto/consentimentos/derivados/${pend[0].id}/exclusao`).send({ nota: "Conjunto sintético removido do disco local." });
    expect(ok.body).toEqual({ derivadoId: pend[0].id, repetido: false });
    expect((await request(app).post(`/odonto/consentimentos/derivados/${pend[0].id}/exclusao`).send({ nota: "de novo" })).body.repetido).toBe(true);
    expect(await n("odonto_consent_derivados_exclusoes")).toBe(1);
    await expect(pg.pool.query("DELETE FROM odonto_consent_derivados_exclusoes")).rejects.toThrow(/so se acrescenta/);
    expect(((await request(app).get("/odonto/consentimentos/pendencias-exclusao")).body.pendencias as any[]).map((p) => p.id)).toEqual([pend[1].id]);
    // derivado de autorização ATIVA não aceita exclusão (cliente 3 ainda autoriza)
    const d3 = await registrarDerivado(exec, 1, 3, { finalidade: "treino_ia_clinica", categoria: "rosto", tipo: "modelo", referencia: "m3", chave: "dv-0101" });
    expect((await request(app).post(`/odonto/consentimentos/derivados/${d3.id}/exclusao`).send({ nota: "indevida" })).status).toBe(409);
  });
  it("duas autorizações simultâneas com chaves diferentes: a revogação alcança TODAS e o estado final é revogado", async () => {
    const rs = await Promise.all([decidir(3, "treino_ia_global", "perfil", "autorizou", "cc-0001"), decidir(3, "treino_ia_global", "perfil", "autorizou", "cc-0002"), decidir(3, "treino_ia_global", "perfil", "autorizou", "cc-0003")]);
    expect(rs.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    const aut = await n("odonto_consent_aceites", "cliente_id = 3 AND finalidade = 'treino_ia_global' AND decisao = 'autorizou'");
    expect(aut).toBeGreaterThanOrEqual(1);
    const r = await revogar(3, "treino_ia_global", "perfil", "cc-rv");
    expect(r.body.revogados).toBe(aut);
    expect(await n("odonto_consent_aceites", "cliente_id = 3 AND finalidade = 'treino_ia_global' AND decisao = 'revogou'")).toBe(aut);
    expect(await estado(3, "treino_ia_global", "perfil")).toBe("revogado");
    expect(await elegiveisParaTreino(exec, 1, "treino_ia_global", "perfil")).toEqual([]);
  });
  it("depois de revogar, o cliente pode autorizar de novo: vira um aceite novo, e o histórico fica inteiro", async () => {
    const r = await decidir(3, "treino_ia_global", "perfil", "autorizou", "cc-0009");
    expect(r.status).toBe(201); expect(await estado(3, "treino_ia_global", "perfil")).toBe("autorizado");
    expect(await elegiveisParaTreino(exec, 1, "treino_ia_global", "perfil")).toEqual([3]);
  });
});

describe("coerência sob concorrência (achado da revisão independente)", () => {
  it("o banco recusa derivado de autorização revogada, de linha de revogação ou de outro cliente, e recusa 'recusou' sobre autorização ativa", async () => {
    const rev = (await pg.pool.query("SELECT id, revoga_id FROM odonto_consent_aceites WHERE decisao = 'revogou' AND cliente_id = 1 AND finalidade = 'treino_ia_clinica' AND categoria = 'rosto' LIMIT 1")).rows[0];
    const ins = (aceite: number, cliente: number, chave: string) => pg.pool.query("INSERT INTO odonto_consent_derivados (empresa_id, aceite_id, cliente_id, tipo, referencia, chave) VALUES (1,$1,$2,'modelo','x',$3)", [aceite, cliente, chave]);
    await expect(ins(rev.revoga_id, 1, "db-1")).rejects.toThrow(/consent_corrida.*revogada/);
    await expect(ins(rev.id, 1, "db-2")).rejects.toThrow(/consent_corrida/); // aponta para a própria linha de revogação
    const aut3 = (await pg.pool.query("SELECT id FROM odonto_consent_aceites WHERE cliente_id = 3 AND finalidade = 'treino_ia_global' AND categoria = 'perfil' AND decisao = 'autorizou' ORDER BY id DESC LIMIT 1")).rows[0].id;
    await expect(ins(aut3, 1, "db-3")).rejects.toThrow(/consent_corrida/); // autorização de outro cliente
    await expect(ins(999999, 3, "db-4")).rejects.toThrow(/consent_corrida/); // aceite inexistente
    const texto = (await pg.pool.query("SELECT id FROM odonto_consent_textos WHERE finalidade = 'treino_ia_global' AND categoria = 'perfil' AND versao = 1")).rows[0].id;
    await expect(pg.pool.query("INSERT INTO odonto_consent_aceites (empresa_id, cliente_id, finalidade, categoria, decisao, texto_id, chave) VALUES (1,3,'treino_ia_global','perfil','recusou',$1,'db-rec')", [texto])).rejects.toThrow(/consent_corrida/);
  });
  it("derivados e revogação simultâneos: todo derivado que existe aparece na lista da revogação; os demais recebem 409; depois nada mais nasce", async () => {
    const novos = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => registrarDerivado(exec, 1, 3, { finalidade: "treino_ia_global", categoria: "perfil", tipo: "modelo", referencia: `corrida-${i}`, chave: `rc-${i}-corrida` }).then(() => "ok" as const, (e: any) => e.status as number));
    const [res, r] = await Promise.all([Promise.all(novos), revogar(3, "treino_ia_global", "perfil", "rc-rev-corrida")]);
    expect(r.status).toBe(200);
    const noBanco = (await pg.pool.query("SELECT id FROM odonto_consent_derivados WHERE referencia LIKE 'corrida-%' ORDER BY id")).rows.map((x: any) => Number(x.id));
    const naLista = (r.body.derivados as any[]).filter((d) => d.referencia.startsWith("corrida-")).map((d) => d.id);
    expect(naLista).toEqual(noBanco); // nenhum derivado ficou de fora da lista de exclusão
    expect(res.filter((x) => x === "ok").length).toBe(noBanco.length);
    expect(res.every((x) => x === "ok" || x === 409)).toBe(true);
    await expect(registrarDerivado(exec, 1, 3, { finalidade: "treino_ia_global", categoria: "perfil", tipo: "modelo", referencia: "corrida-9", chave: "rc-9-corrida" })).rejects.toMatchObject({ status: 409 });
  });
  it("autorizar e recusar ao mesmo tempo nunca deixa 'recusou' por cima de uma autorização anterior", async () => {
    const rs = await Promise.all([decidir(3, "estatistica_agregada", "escaneamento_3d", "autorizou", "ar-0001"), decidir(3, "estatistica_agregada", "escaneamento_3d", "recusou", "ar-0002"), decidir(3, "estatistica_agregada", "escaneamento_3d", "autorizou", "ar-0003")]);
    expect(rs.every((r) => [200, 201, 409].includes(r.status)), JSON.stringify(rs.map((r) => [r.status, r.body]))).toBe(true);
    const ruim = await pg.pool.query(`SELECT count(*)::int AS n FROM odonto_consent_aceites r JOIN odonto_consent_aceites a
      ON a.empresa_id = r.empresa_id AND a.cliente_id = r.cliente_id AND a.finalidade = r.finalidade AND a.categoria = r.categoria AND a.decisao = 'autorizou' AND a.id < r.id
      WHERE r.decisao = 'recusou' AND r.cliente_id = 3 AND r.finalidade = 'estatistica_agregada' AND r.categoria = 'escaneamento_3d'`);
    expect(ruim.rows[0].n).toBe(0);
  });
  it("mais de 500 pendências: nenhuma fica de fora da lista e a exclusão da última é aceita (antes dava 404)", async () => {
    const ac = (await pg.pool.query("SELECT id FROM odonto_consent_aceites WHERE cliente_id = 1 AND finalidade = 'estatistica_agregada' AND categoria = 'anamnese_odontologica' AND decisao = 'autorizou' ORDER BY id DESC LIMIT 1")).rows[0].id;
    await pg.pool.query("INSERT INTO odonto_consent_derivados (empresa_id, aceite_id, cliente_id, tipo, referencia, chave) SELECT 1,$1,1,'exportacao_agregada','massa-'||g,'massa-'||g FROM generate_series(1,505) g", [ac]);
    const r = await revogar(1, "estatistica_agregada", "anamnese_odontologica", "rv-massa");
    expect(r.status).toBe(200); expect((r.body.derivados as any[]).filter((d) => d.referencia.startsWith("massa-")).length).toBe(505);
    const pend = ((await request(app).get("/odonto/consentimentos/pendencias-exclusao")).body.pendencias as any[]).filter((p) => p.referencia.startsWith("massa-"));
    expect(pend.length).toBe(505);
    const ultimo = pend[pend.length - 1];
    const ok = await request(app).post(`/odonto/consentimentos/derivados/${ultimo.id}/exclusao`).send({ nota: "Removido do disco local (sintético)." });
    expect(ok.status).toBe(200); expect(ok.body).toEqual({ derivadoId: ultimo.id, repetido: false });
    expect(((await request(app).get("/odonto/consentimentos/pendencias-exclusao")).body.pendencias as any[]).filter((p) => p.referencia.startsWith("massa-")).length).toBe(504);
  });
});

describe("captura guiada (PAXCARE) com autorização a cada etapa", () => {
  it("roteiro: 12 passos em ordem (rosto, perfis, intraorais/oclusais), nenhum liberado sem autorização", async () => {
    const r = await request(app).get("/odonto/clientes/1/captura-guiada");
    expect(r.status).toBe(200); expect(r.body.passos.length).toBe(12);
    expect(r.body.passos.map((p: any) => p.ordem)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(r.body.passos[0]).toMatchObject({ grupo: "rosto-sorriso", categoria: "rosto", estadoAutorizacao: "sem_decisao", liberado: false, fotoId: null });
    expect(r.body.passos.every((p: any) => p.liberado === false)).toBe(true);
    sessaoEmpresa = 2; expect((await request(app).get("/odonto/clientes/1/captura-guiada")).status).toBe(404); sessaoEmpresa = 1;
  });
  it("sem autorização da categoria: 403 e nada gravado; a foto comum (sem guia) continua funcionando", async () => {
    const guiada = (cli: number, vista: string, corpo: Buffer) => request(app).post(`/odonto/clientes/${cli}/captura-guiada?vista=${vista}&dataFoto=${HOJE}&nomeOrigem=f.jpg`).set("Content-Type", "application/octet-stream").send(corpo);
    const r = await guiada(1, "frontal-oclusao", jpeg("a"));
    expect(r.status).toBe(403); expect(r.body.error).toMatch(/foto comum/);
    expect(await n("odonto_exames", "categoria = 'photo'")).toBe(0);
    expect((await guiada(1, "vista-inventada", jpeg("a"))).status).toBe(400);
    const comum = await request(app).post(`/odonto/clientes/1/fotos-clinicas?vista=frontal-oclusao&dataFoto=${HOJE}&nomeOrigem=f.jpg`).set("Content-Type", "application/octet-stream").send(jpeg("comum"));
    expect(comum.status).toBe(201);
    // recusa explícita também bloqueia só a captura guiada
    await decidir(1, "captura_guiada", "oclusal", "recusou", "cg-0001");
    expect((await guiada(1, "oclusal-superior", jpeg("o"))).status).toBe(403);
  });
  it("autorizada a categoria intraoral: só as vistas intraorais liberam; as de rosto continuam 403; revogar bloqueia de novo", async () => {
    const guiada = (vista: string, corpo: Buffer) => request(app).post(`/odonto/clientes/1/captura-guiada?vista=${vista}&dataFoto=${HOJE}`).set("Content-Type", "application/octet-stream").send(corpo);
    expect((await decidir(1, "captura_guiada", "intraoral", "autorizou", "cg-0002")).status).toBe(201);
    const a = await guiada("lateral-direita", jpeg("lat"));
    expect(a.status).toBe(201);
    expect((await guiada("rosto-repouso", jpeg("rosto"))).status).toBe(403);
    expect((await guiada("lateral-direita", jpeg("lat"))).status).toBe(200); // mesma foto: não duplica
    const passos = (await request(app).get("/odonto/clientes/1/captura-guiada")).body.passos as any[];
    expect(passos.filter((p) => p.liberado).map((p) => p.vista).sort()).toEqual(["frontal-oclusao", "lateral-direita", "lateral-esquerda"]);
    expect(passos.find((p) => p.vista === "lateral-direita").fotoId).toBe(a.body.id);
    expect(await n("odonto_exames", "client_id = 1 AND categoria = 'photo' AND empresa_id = 1")).toBe(2); // a comum do teste anterior + a guiada
    expect((await revogar(1, "captura_guiada", "intraoral", "cg-rv-1")).status).toBe(200);
    expect((await guiada("lateral-esquerda", jpeg("esq"))).status).toBe(403);
    expect((await request(app).get("/odonto/clientes/1/fotos-clinicas")).body.fotos.length).toBe(2); // foto já feita não some com a revogação
  });
  it("cliente de outra clínica: 404 e nenhuma pasta nova em outra clínica", async () => {
    sessaoEmpresa = 2;
    const r = await request(app).post(`/odonto/clientes/1/captura-guiada?vista=lateral-direita&dataFoto=${HOJE}`).set("Content-Type", "application/octet-stream").send(jpeg("x"));
    expect(r.status).toBe(404); sessaoEmpresa = 1;
    expect([...memoria.keys()].every((k) => k.startsWith("odonto/1/1/"))).toBe(true);
  });
});

describe("STL sem cor no envio de escaneamento", () => {
  const enviar = (nome: string, corpo: Buffer) => request(app).post(`/odonto/clientes/1/exames?nome=${nome}`).set("Content-Type", "application/octet-stream").send(corpo);
  it("STL com cor é recusado com 422 e instrução de enviar o colorido à parte; nada é gravado", async () => {
    const antes = await n("odonto_exames", "nome_arquivo LIKE '%.stl'");
    const r = await enviar("superior-cor.stl", stlBin(3, 0x83e0));
    expect(r.status).toBe(422); expect(r.body.error).toMatch(/PLY ou OBJ/);
    expect((await enviar("superior-cabecalho.stl", stlBin(3, 0, "COLOR=1 2 3 4"))).status).toBe(422);
    expect(await n("odonto_exames", "nome_arquivo LIKE '%.stl'")).toBe(antes);
  });
  it("STL sem cor é aceito como antes; o arquivo colorido separado (PLY) também é aceito", async () => {
    expect((await enviar("superior-limpo.stl", stlBin(3))).status).toBe(201);
    const ply = Buffer.from("ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n0 0 0 255 0 0\n1 0 0 0 255 0\n0 1 0 0 0 255\n");
    expect((await enviar("superior-colorido.ply", ply)).status).toBe(201);
  });
});
