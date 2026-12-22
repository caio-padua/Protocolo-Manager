import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

// Rotas da aba/tela Comunicação da empresa: a autorização (dono x colaborador de outra clínica) roda de verdade;
// só o banco e a leitura de vínculos são simulados (dados sintéticos).
const fake = vi.hoisted(() => ({
  profissional: 7,
  dono: false,
  vinculadas: new Set<number>([5]),
  salvar: vi.fn(),
  ler: vi.fn(),
  editaveis: vi.fn(),
}));

vi.mock("../routes/collaborator.js", () => ({
  requireCollaborator: (req: { collaborator?: unknown }, _res: unknown, next: () => void) => {
    req.collaborator = { professionalId: fake.profissional };
    next();
  },
}));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: async () => fake.dono }));
vi.mock("../lib/professional-empresas", () => ({
  empresaIdsDoProfissional: async () => fake.vinculadas,
  carregarVinculosEmpresa: async () => [],
}));
vi.mock("../lib/empresa-comunicacao", () => ({
  lerComunicacao: fake.ler, salvarCanal: fake.salvar, empresasEditaveis: fake.editaveis,
}));

async function app() {
  vi.resetModules();
  const { default: router } = await import("../routes/empresa-comunicacao");
  const a = express();
  a.use(express.json());
  a.use("/api", router);
  return a;
}

beforeEach(() => {
  fake.profissional = 7; fake.dono = false; fake.vinculadas = new Set([5]);
  fake.ler.mockReset().mockResolvedValue({ empresaId: 0, empresaNome: "x", canais: [] });
  fake.salvar.mockReset().mockResolvedValue({ empresaId: 0, empresaNome: "x", canais: [] });
  fake.editaveis.mockReset().mockResolvedValue([{ id: 5, nome: "Instituto Pádua" }]);
});

describe("comunicação da empresa: autorização nas rotas", () => {
  it("colaborador da empresa 5 lê e salva na empresa 5", async () => {
    const a = await app();
    expect((await request(a).get("/api/empresas/5/comunicacao")).status).toBe(200);
    const r = await request(a).put("/api/empresas/5/comunicacao/whatsapp_api").send({ identificador: "11977154000", ativo: true });
    expect(r.status).toBe(200);
    expect(fake.salvar).toHaveBeenCalledTimes(1);
  });
  it("colaborador da empresa 5 NÃO lê nem salva na empresa 13 (403) e nada é gravado", async () => {
    const a = await app();
    const g = await request(a).get("/api/empresas/13/comunicacao");
    const p = await request(a).put("/api/empresas/13/comunicacao/whatsapp_api").send({ identificador: "11977154000", ativo: true });
    expect(g.status).toBe(403); expect(p.status).toBe(403);
    expect(p.body.codigo).toBe("empresa_nao_permitida");
    expect(fake.salvar).not.toHaveBeenCalled(); expect(fake.ler).not.toHaveBeenCalled();
  });
  it("dono da plataforma age em qualquer empresa", async () => {
    fake.dono = true;
    const a = await app();
    expect((await request(a).put("/api/empresas/13/comunicacao/telegram").send({ identificador: "@clinica_bot", ativo: true })).status).toBe(200);
  });
  it("empresa inválida = 400; canal desconhecido = 400 sem gravar", async () => {
    fake.dono = true;
    const a = await app();
    expect((await request(a).get("/api/empresas/abc/comunicacao")).status).toBe(400);
    expect((await request(a).get("/api/empresas/0/comunicacao")).status).toBe(400);
    expect((await request(a).put("/api/empresas/5/comunicacao/sms").send({ identificador: "1", ativo: true })).status).toBe(400);
    expect(fake.salvar).not.toHaveBeenCalled();
  });
  it("a lista de empresas editáveis é pedida com o perfil certo (dono x não dono)", async () => {
    const a = await app();
    await request(a).get("/api/empresa-comunicacao/minhas-empresas");
    expect(fake.editaveis).toHaveBeenLastCalledWith(7, false);
    fake.dono = true;
    const r = await request(a).get("/api/empresa-comunicacao/minhas-empresas");
    expect(fake.editaveis).toHaveBeenLastCalledWith(7, true);
    expect(r.status).toBe(200); expect(r.body.empresas[0].id).toBe(5);
    expect(JSON.stringify(r.body)).not.toMatch(/token|senha|secret/i);
  });
});
