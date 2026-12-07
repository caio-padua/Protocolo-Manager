/**
 * Cliente em várias clínicas. PostgreSQL descartável, dados sintéticos.
 * Isolamento: clínica sem vínculo não reconhece o cliente; revogar encerra o vínculo sem apagar histórico;
 * a nota fiscal continua filtrada pela clínica emissora.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../lib/objectStorage.js", () => ({ ObjectStorageService: class {} }));

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
let pool: any; let v: typeof import("../lib/cliente-clinicas-vinculadas"); let g: typeof import("../lib/gmail-canal"); let cat: typeof import("../lib/atendimento-catalogo-documental");

beforeAll(async () => {
  const db = await import("@workspace/db"); pool = db.pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, tipo text, ativa boolean default true, status text default 'ATIVO')`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, email text, empresa_id int, location_id int, status text default 'active', deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE notas_fiscais (id serial primary key, client_id int, empresa_id int, numero text, status text, data_emissao text, pdf_url text, criado_em timestamptz default now())`);
  await pool.query(`INSERT INTO empresas (nome,tipo) VALUES ('Clinica A','clinic'),('Clinica B','clinic'),('Clinica C','clinic'),('Grupo X','holding')`);
  await pool.query(`INSERT INTO clients (name,email,empresa_id,location_id) VALUES ('Dora Teste','dora@exemplo.test',1,10)`);
  await pool.query(`INSERT INTO notas_fiscais (client_id,empresa_id,numero,status,data_emissao,pdf_url) VALUES (1,2,'2','emitida','2026-12-04','https://provedor.test/n2.pdf')`);
  v = await import("../lib/cliente-clinicas-vinculadas"); g = await import("../lib/gmail-canal"); cat = await import("../lib/atendimento-catalogo-documental");
  await g.garantirGmail();
  await pool.query(`INSERT INTO gmail_confirmacoes (empresa_id,cliente_id,email,via,consentimento_documentos) VALUES (1,1,'dora@exemplo.test','paxcare',true),(2,1,'dora@exemplo.test','paxcare',true)`);
}, 120_000);
afterAll(async () => { await pool.end().catch(() => undefined); pg.parar(); });

describe("clínicas atendidas pelo cliente", () => {
  it("sem vínculo a clínica B não reconhece o cliente", async () => {
    expect((await g.identificarRemetente(2, "dora@exemplo.test")).nivel).toBe("desconhecido");
  });
  it("só clínica ativa do tipo clínica e diferente da principal pode ser acrescentada", async () => {
    await expect(v.acrescentarVinculo({ clienteId: 1, empresaDona: 1, empresaVinculada: 4, por: 1 })).rejects.toMatchObject({ codigo: "clinica_invalida" });
    await expect(v.acrescentarVinculo({ clienteId: 1, empresaDona: 1, empresaVinculada: 1, por: 1 })).rejects.toMatchObject({ codigo: "clinica_e_a_principal" });
    await expect(v.acrescentarVinculo({ clienteId: 1, empresaDona: 3, empresaVinculada: 2, por: 1 })).rejects.toMatchObject({ codigo: "cliente_nao_encontrado" });
  });
  it("com vínculo a clínica B reconhece o cliente, a C continua sem enxergar e a empresa principal não muda", async () => {
    await v.acrescentarVinculo({ clienteId: 1, empresaDona: 1, empresaVinculada: 2, por: 7 });
    await v.acrescentarVinculo({ clienteId: 1, empresaDona: 1, empresaVinculada: 2, por: 7 });
    expect((await g.identificarRemetente(2, "dora@exemplo.test")).nivel).toBe("confirmado");
    expect((await g.identificarRemetente(3, "dora@exemplo.test")).nivel).toBe("desconhecido");
    expect((await pool.query(`SELECT empresa_id FROM clients WHERE id=1`)).rows[0].empresa_id).toBe(1);
    expect((await pool.query(`SELECT count(*)::int n FROM cliente_clinicas_vinculadas WHERE revogado_em IS NULL`)).rows[0].n).toBe(1);
  });
  it("a nota fiscal sai só pela clínica que a emitiu", async () => {
    expect((await cat.listarNotasFiscais(1, 2)).map((n) => n.documentId)).toEqual([1]);
    expect(await cat.listarNotasFiscais(1, 1)).toEqual([]);
    expect(await cat.listarNotasFiscais(1, 3)).toEqual([]);
  });
  it("revogar encerra o vínculo e mantém o histórico", async () => {
    await v.revogarVinculo({ clienteId: 1, empresaDona: 1, empresaVinculada: 2, por: 7 });
    expect((await g.identificarRemetente(2, "dora@exemplo.test")).nivel).toBe("desconhecido");
    const h = await v.listarVinculos(1, 1);
    expect(h).toHaveLength(1); expect(h[0].ativo).toBe(false); expect(h[0].revogadoEm).not.toBeNull();
    await expect(v.revogarVinculo({ clienteId: 1, empresaDona: 1, empresaVinculada: 2, por: 7 })).rejects.toMatchObject({ codigo: "vinculo_inexistente" });
  });
});
