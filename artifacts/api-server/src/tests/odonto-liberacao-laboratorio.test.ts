// Liberação de arquivo odontológico ao laboratório: cliente e clínica decidem, laboratório só lê o liberado AGORA.
// Banco descartável, armazenamento em memória, clínicas, laboratórios, clientes e arquivos 100% fictícios (teste isolado).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasLiberacaoLab } from "../routes/odonto-liberacao-lab";
import { createPortalToken } from "../lib/portal-token";
import type { ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";

const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = { gravar: async (c, b) => { memoria.set(c, b); }, ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; } };
let sessaoEmpresa: number | null = 1;
const app = express();
const CLINICA_A = 1, CLINICA_B = 2, LAB_X = 10, LAB_Y = 11;
let arqCliente = 0, arqClinica = 0, arqOutroCliente = 0;
const tokenCliente = (id: number) => `Bearer ${createPortalToken(id)}`;
const hist = async (exame: number) => (await pg.pool.query("SELECT acao, por FROM odonto_exame_lab_historico WHERE exame_id=$1 ORDER BY id", [exame])).rows;
const liberarCliente = (exame: number, lab: number, liberado = true, id = 1) => request(app).put(`/client-portal/cofre/odonto/liberacao-laboratorio/${exame}`).set("Authorization", tokenCliente(id)).send({ laboratorioEmpresaId: lab, liberado });
const liberarClinica = (exame: number, lab: number, liberado = true, cliente = 1) => request(app).put(`/clients/${cliente}/cofre-exames/odonto/liberacao-laboratorio/${exame}`).send({ laboratorioEmpresaId: lab, liberado });
const comoLab = (id: number | null) => { sessaoEmpresa = id; };

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query(`
    CREATE TABLE empresas (id integer PRIMARY KEY, nome text NOT NULL);
    CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL, status text NOT NULL DEFAULT 'active');
    CREATE TABLE paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo');
    CREATE TABLE protetico_clinica_vinculos (id serial PRIMARY KEY, laboratorio_empresa_id integer NOT NULL, clinica_empresa_id integer NOT NULL, ativo boolean NOT NULL DEFAULT true);
    CREATE TABLE protetico_modulos (id serial PRIMARY KEY, empresa_id integer NOT NULL, chave text NOT NULL, nome text NOT NULL DEFAULT '', descricao text NOT NULL DEFAULT '', estado text NOT NULL, perfis text[] NOT NULL DEFAULT '{}', ordem integer NOT NULL DEFAULT 0);
    INSERT INTO empresas VALUES (1,'Clínica Sintética A'),(2,'Clínica Sintética B'),(10,'Laboratório Sintético X'),(11,'Laboratório Sintético Y');
    INSERT INTO clients (empresa_id, name) VALUES (1,'Sintético Um'),(2,'Sintético Dois');
    INSERT INTO protetico_clinica_vinculos (laboratorio_empresa_id, clinica_empresa_id) VALUES (10, 1);
    INSERT INTO protetico_modulos (empresa_id, chave, estado, perfis) VALUES (10,'base','ativo','{admin}'),(11,'base','ativo','{admin}');`);
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8"));
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS subtipo text, ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  const migracao = readFileSync(new URL("../../../../scripts/migrations/20261226_odonto_liberacao_arquivo_laboratorio.sql", import.meta.url), "utf8");
  await pg.pool.query(migracao); await pg.pool.query(migracao); // repetível
  const novo = async (emp: number, cli: number, origem: string, cat: string, nome: string, conteudo: string) => {
    const caminho = `ficticio/${nome}`; memoria.set(caminho, Buffer.from(conteudo));
    return Number((await pg.pool.query(`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, origem) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [emp, cli, cat, nome, nome, caminho, conteudo.length, nome.padEnd(64, "a"), origem])).rows[0].id);
  };
  arqCliente = await novo(CLINICA_A, 1, "paciente", "photo", "foto-do-cliente.jpg", "BYTES-DA-FOTO-DO-CLIENTE");
  arqClinica = await novo(CLINICA_A, 1, "clinica", "scan", "escaneamento-da-clinica.stl", "BYTES-DO-ESCANEAMENTO");
  arqOutroCliente = await novo(CLINICA_B, 2, "paciente", "photo", "foto-outro.jpg", "BYTES-OUTRO");
  // a clínica já enxerga o arquivo do cliente 1 (liberação por categoria existente)
  await pg.pool.query("INSERT INTO cofre_liberacao (client_id, empresa_id, area, natureza, liberado) VALUES (1,1,'odontologia','exame',true),(2,2,'odontologia','exame',true)");
  app.use(express.json());
  app.use((req, _res, next) => { (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa, perfilPlataforma: "admin" }; next(); });
  app.use(criarRotasLiberacaoLab({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params) as any; }, armazenamento }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Liberação ao laboratório — o que cada lado vê", () => {
  it("DETERMINÍSTICO: o cliente vê só os arquivos dele enviados por ele e só os laboratórios vinculados à clínica", async () => {
    const r = await request(app).get("/client-portal/cofre/odonto/liberacao-laboratorio").set("Authorization", tokenCliente(1));
    expect(r.status).toBe(200);
    expect(r.body.arquivos.map((a: any) => a.id)).toEqual([arqCliente]);
    expect(r.body.arquivos[0]).toMatchObject({ podeLiberar: true, origem: "paciente" });
    expect(r.body.arquivos[0].laboratorios).toEqual([{ empresaId: LAB_X, nome: "Laboratório Sintético X", liberado: false }]);
  });
  it("DETERMINÍSTICO: a clínica vê os dois arquivos do cliente; só pode LIBERAR o que ela mesma produziu", async () => {
    comoLab(CLINICA_A);
    const r = await request(app).get("/clients/1/cofre-exames/odonto/liberacao-laboratorio");
    expect(r.status).toBe(200);
    const por = Object.fromEntries(r.body.arquivos.map((a: any) => [a.id, a.podeLiberar]));
    expect(por).toEqual({ [arqCliente]: false, [arqClinica]: true });
  });
  it("DETERMINÍSTICO: sem sessão ou com token inválido responde 401; clínica de outro cliente recebe 404", async () => {
    comoLab(null);
    expect((await request(app).get("/clients/1/cofre-exames/odonto/liberacao-laboratorio")).status).toBe(401);
    expect((await request(app).get("/client-portal/cofre/odonto/liberacao-laboratorio").set("Authorization", "Bearer lixo")).status).toBe(401);
    expect((await request(app).get("/client-portal/cofre/odonto/liberacao-laboratorio")).status).toBe(401);
    comoLab(CLINICA_B);
    expect((await request(app).get("/clients/1/cofre-exames/odonto/liberacao-laboratorio")).status).toBe(404);
  });
});

describe("Liberação ao laboratório — quem pode liberar", () => {
  it("DETERMINÍSTICO: cliente não libera arquivo da clínica, nem para laboratório sem vínculo, nem arquivo de outro cliente", async () => {
    const a = await liberarCliente(arqClinica, LAB_X); expect(a.status).toBe(403); expect(a.body.error).toMatch(/só a clínica libera/);
    const b = await liberarCliente(arqCliente, LAB_Y); expect(b.status).toBe(409); expect(b.body.error).toMatch(/não está vinculado/);
    const c = await liberarCliente(arqOutroCliente, LAB_X); expect(c.status).toBe(404);
    expect((await pg.pool.query("SELECT count(*)::int AS n FROM odonto_exame_lab_liberacao")).rows[0].n).toBe(0);
  });
  it("DETERMINÍSTICO: clínica não libera arquivo que o cliente enviou, mas libera o que produziu", async () => {
    comoLab(CLINICA_A);
    const a = await liberarClinica(arqCliente, LAB_X); expect(a.status).toBe(403); expect(a.body.error).toMatch(/só ele libera/);
    expect((await liberarClinica(arqClinica, LAB_Y)).status).toBe(409);
    const ok = await liberarClinica(arqClinica, LAB_X); expect(ok.status).toBe(200); expect(ok.body).toMatchObject({ ok: true, mudou: true, liberado: true });
    expect(await hist(arqClinica)).toEqual([{ acao: "liberou", por: "clinica" }]);
  });
  it("DETERMINÍSTICO: entrada inválida é recusada (liberado não booleano, laboratório zero)", async () => {
    const a = await request(app).put(`/client-portal/cofre/odonto/liberacao-laboratorio/${arqCliente}`).set("Authorization", tokenCliente(1)).send({ laboratorioEmpresaId: LAB_X, liberado: "sim" });
    expect(a.status).toBe(400);
    expect((await liberarCliente(arqCliente, 0)).status).toBe(400);
  });
});

describe("Liberação ao laboratório — leitura e revogação imediata", () => {
  it("DETERMINÍSTICO: cliente libera, laboratório lista e baixa os bytes exatos; a leitura fica no histórico", async () => {
    const r = await liberarCliente(arqCliente, LAB_X); expect(r.status).toBe(200); expect(r.body.mudou).toBe(true);
    comoLab(LAB_X);
    const l = await request(app).get("/protetico/arquivos-liberados"); expect(l.status).toBe(200);
    expect(l.body.arquivos.map((a: any) => a.id).sort()).toEqual([arqCliente, arqClinica].sort());
    const d = await request(app).get(`/protetico/arquivos-liberados/${arqCliente}/arquivo`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on("data", (c) => p.push(c)); res.on("end", () => cb(null, Buffer.concat(p))); });
    expect(d.status).toBe(200); expect((d.body as Buffer).toString()).toBe("BYTES-DA-FOTO-DO-CLIENTE");
    expect((await hist(arqCliente)).map((h: { acao: string; por: string }) => `${h.acao}/${h.por}`)).toEqual(["liberou/cliente", "leu/laboratorio"]);
  });
  it("DETERMINÍSTICO: liberar de novo não duplica nem repete o histórico", async () => {
    const r = await liberarCliente(arqCliente, LAB_X); expect(r.body.mudou).toBe(false);
    expect((await hist(arqCliente)).filter((h: { acao: string }) => h.acao === "liberou")).toHaveLength(1);
  });
  it("DETERMINÍSTICO: laboratório sem vínculo não lista nem baixa nada (404, sem revelar que existe)", async () => {
    comoLab(LAB_Y);
    expect((await request(app).get("/protetico/arquivos-liberados")).body.arquivos).toEqual([]);
    expect((await request(app).get(`/protetico/arquivos-liberados/${arqCliente}/arquivo`)).status).toBe(404);
  });
  it("DETERMINÍSTICO: laboratório sem o módulo base contratado recebe 403", async () => {
    await pg.pool.query("UPDATE protetico_modulos SET estado='disponivel' WHERE empresa_id=11");
    comoLab(LAB_Y);
    expect((await request(app).get("/protetico/arquivos-liberados")).status).toBe(403);
  });
  it("DETERMINÍSTICO: a clínica retira a liberação que o CLIENTE fez e vale na hora (download 404)", async () => {
    comoLab(CLINICA_A);
    const r = await liberarClinica(arqCliente, LAB_X, false); expect(r.status).toBe(200); expect(r.body.mudou).toBe(true);
    comoLab(LAB_X);
    expect((await request(app).get(`/protetico/arquivos-liberados/${arqCliente}/arquivo`)).status).toBe(404);
    expect((await request(app).get("/protetico/arquivos-liberados")).body.arquivos.map((a: any) => a.id)).toEqual([arqClinica]);
    // a clínica NÃO consegue religar o que é do cliente
    comoLab(CLINICA_A); expect((await liberarClinica(arqCliente, LAB_X, true)).status).toBe(403);
  });
  it("DETERMINÍSTICO: o cliente religa e depois retira; o histórico guarda cada passo e nada é apagado", async () => {
    expect((await liberarCliente(arqCliente, LAB_X, true)).body.mudou).toBe(true);
    expect((await liberarCliente(arqCliente, LAB_X, false)).body.mudou).toBe(true);
    expect((await hist(arqCliente)).map((h: { acao: string; por: string }) => `${h.acao}/${h.por}`)).toEqual(["liberou/cliente", "leu/laboratorio", "revogou/clinica", "liberou/cliente", "revogou/cliente"]);
    expect((await pg.pool.query("SELECT liberado FROM odonto_exame_lab_liberacao WHERE exame_id=$1", [arqCliente])).rows).toEqual([{ liberado: false }]);
  });
  it("DETERMINÍSTICO: vínculo laboratório×clínica desligado derruba a leitura mesmo com a liberação ligada", async () => {
    await pg.pool.query("UPDATE protetico_clinica_vinculos SET ativo=false WHERE laboratorio_empresa_id=10");
    comoLab(LAB_X);
    expect((await request(app).get("/protetico/arquivos-liberados")).body.arquivos).toEqual([]);
    expect((await request(app).get(`/protetico/arquivos-liberados/${arqClinica}/arquivo`)).status).toBe(404);
    await pg.pool.query("UPDATE protetico_clinica_vinculos SET ativo=true WHERE laboratorio_empresa_id=10");
    expect((await request(app).get(`/protetico/arquivos-liberados/${arqClinica}/arquivo`)).status).toBe(200);
  });
  it("DETERMINÍSTICO: o histórico é imutável (alterar ou apagar é recusado pelo banco)", async () => {
    await expect(pg.pool.query("UPDATE odonto_exame_lab_historico SET por='x'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_exame_lab_historico")).rejects.toThrow(/so se acrescenta/);
  });
});

describe("Liberação ao laboratório — linguagem e privacidade", () => {
  it("SEMÂNTICO: o laboratório vê a referência do cliente e o nome da clínica, nunca o nome do cliente", async () => {
    comoLab(LAB_X);
    const l = (await request(app).get("/protetico/arquivos-liberados")).body.arquivos[0];
    expect(l.clienteRef).toBe("Cliente nº 1"); expect(l.clinicaNome).toBe("Clínica Sintética A");
    expect(JSON.stringify(l)).not.toMatch(/Sintético Um/);
  });
  it("SEMÂNTICO: as recusas explicam quem decide, em português claro", async () => {
    const a = await liberarCliente(arqClinica, LAB_X);
    expect(a.body.error).toBe("Este arquivo foi produzido pela clínica: só a clínica libera ao laboratório.");
    comoLab(CLINICA_A);
    expect((await liberarClinica(arqCliente, LAB_X)).body.error).toBe("Este arquivo foi enviado pelo cliente: só ele libera ao laboratório. A clínica pode apenas retirar a liberação.");
  });
});
