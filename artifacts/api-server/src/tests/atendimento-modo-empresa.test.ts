/** Modo do atendimento por empresa e canal: isolamento multiclínica, auditoria e padrão global preservado. Dados sintéticos, banco descartável. */
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { bancoAtendimentoIsolado } from "./helpers/pg-atendimento-isolado";

const h = vi.hoisted(() => ({ pg: null as any }));
vi.mock("@workspace/db", async () => {
  const real = await vi.importActual<typeof import("@workspace/db")>("@workspace/db");
  return { ...real, pool: { query: (...a: any[]) => h.pg.query(...a), connect: (...a: any[]) => h.pg.connect(...a) } };
});
import { definirModoEmpresa, lerModoEmpresa, lerModosEmpresa, ModoInvalido } from "../lib/atendimento-modo-empresa";

let b: Awaited<ReturnType<typeof bancoAtendimentoIsolado>>;
beforeAll(async () => {
  b = await bancoAtendimentoIsolado(); h.pg = b.pool;
  await b.pool.query(`CREATE TABLE clients (id SERIAL PRIMARY KEY, empresa_id INT NOT NULL)`);
  await b.pool.query(`INSERT INTO clients (empresa_id) VALUES (1),(1),(2)`); // ids 1,2 = empresa 1; id 3 = empresa 2
}, 120_000);
afterAll(async () => { await b.fechar(); });

describe("modo do atendimento por empresa e canal", () => {
  it("sem linha própria devolve null (vale o padrão global antigo)", async () => {
    expect(await lerModoEmpresa(1, "telegram")).toBeNull();
  });
  it("uma clínica liga sem afetar outra clínica nem o outro canal", async () => {
    await definirModoEmpresa({ empresaId: 1, canal: "whatsapp", modo: "ligado", motivo: "Piloto autorizado", usuarioId: 9 });
    expect((await lerModoEmpresa(1, "whatsapp"))?.modo).toBe("ligado");
    expect(await lerModoEmpresa(1, "telegram")).toBeNull();
    expect(await lerModoEmpresa(2, "whatsapp")).toBeNull();
  });
  it("modo lista guarda só clientes da própria clínica", async () => {
    await definirModoEmpresa({ empresaId: 1, canal: "telegram", modo: "lista", permitidos: [1, 2], motivo: "Lista de teste", usuarioId: 9 });
    expect([...(await lerModoEmpresa(1, "telegram"))!.permitidos].sort()).toEqual([1, 2]);
    await expect(definirModoEmpresa({ empresaId: 1, canal: "telegram", modo: "lista", permitidos: [3], motivo: "Cliente alheio", usuarioId: 9 }))
      .rejects.toThrow("cliente_de_outra_clinica");
    expect([...(await lerModoEmpresa(1, "telegram"))!.permitidos].sort()).toEqual([1, 2]);
  });
  it("recusa motivo curto, modo inválido e lista vazia", async () => {
    await expect(definirModoEmpresa({ empresaId: 1, canal: "telegram", modo: "ligado", motivo: "x", usuarioId: 1 })).rejects.toBeInstanceOf(ModoInvalido);
    await expect(definirModoEmpresa({ empresaId: 1, canal: "telegram", modo: "qualquer" as any, motivo: "motivo ok", usuarioId: 1 })).rejects.toThrow("modo_invalido");
    await expect(definirModoEmpresa({ empresaId: 1, canal: "telegram", modo: "lista", permitidos: [], motivo: "motivo ok", usuarioId: 1 })).rejects.toThrow("lista_vazia");
  });
  it("auditoria registra anterior, novo, motivo e autor, só da própria clínica", async () => {
    await definirModoEmpresa({ empresaId: 1, canal: "whatsapp", modo: "desligado", motivo: "Pausa operacional", usuarioId: 7 });
    const l = await lerModosEmpresa(1);
    expect(l.historico[0]).toMatchObject({ canal: "whatsapp", modo_anterior: "ligado", modo_novo: "desligado", motivo: "Pausa operacional", alterado_por: 7 });
    expect((await lerModosEmpresa(2)).historico).toHaveLength(0);
  });
});
