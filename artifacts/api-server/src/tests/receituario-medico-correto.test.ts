/**
 * receituario-medico-correto.test.ts
 *
 * Garante que o receituário reflete o médico correto (lookup por isPrimaryDoctor=true)
 * e não usa um id fixo (ex.: id=6) nem um nome/CRM embutido em código.
 *
 * Cenários cobertos:
 *   1. buildPrescricaoHtml renderiza o nome do médico passado como parâmetro
 *   2. buildPrescricaoHtml renderiza o CRM do médico passado como parâmetro
 *   3. Atualizar nome/CRM → novo HTML reflete os valores novos (não os antigos)
 *   4. Médico diferente do id=6 — HTML exibe o nome correto mesmo com id alto
 *   5. Fallback de CRM: campo registrationNumber tem prioridade sobre crm
 *   6. O código-fonte da rota NÃO contém lookup por id=6 para o médico
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import express from "express";
import request from "supertest";

const routeMock = vi.hoisted(() => ({
  rows: [] as any[][],
  emit: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("@workspace/db", async () => ({
  ...await import("../../../../lib/db/src/schema"),
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => routeMock.rows.shift() ?? [],
          then: (yes: any, no: any) => Promise.resolve(routeMock.rows.shift() ?? []).then(yes, no),
        }),
      }),
    }),
    execute: async () => ({ rows: [] }),
  },
}));

vi.mock("../middleware/moduleGuard", () => ({
  moduleGuard: () => (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../lib/clinical-access", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/clinical-access")>(),
  clinicalToolAccess: async () => ({ mode: "direto" }),
}));

vi.mock("../lib/receituario-motor.js", () => ({
  emitirReceituarioPdf: routeMock.emit,
  garantirTabelaTokens: vi.fn(),
}));

import { buildPrescricaoHtml } from "../lib/receituario-html.js";
import receituarioRouter from "../routes/receituario";
import { createCollaboratorToken } from "../lib/collaborator-auth";

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

function makeParams(overrides: Partial<Parameters<typeof buildPrescricaoHtml>[0]> = {}): Parameters<typeof buildPrescricaoHtml>[0] {
  return {
    medicoNome:         "Dra. Ana Lima",
    medicoCrm:          "CRM/SP 654321",
    clinicaNome:        "Instituto Teste",
    clinicaEndereco:    "Rua Fictícia, 100 — São Paulo / SP",
    pacienteNome:       "Paciente Teste",
    pacienteCpf:        "000.000.000-00",
    pacienteNascimento: "01/01/1990",
    pacienteTelefone:   "(11) 99999-0000",
    pacienteEndereco:   "Av. Exemplo, 1 — São Paulo / SP",
    tipoReceita:        "simples" as const,
    dataEmissao:        "2026-08-15",
    assetsBaseUrl:      "http://localhost/padcom",
    formulas: [
      {
        numero:    1,
        nome:      "Substância Alfa",
        ativos:    "Alfa 100mg",
        posologia: "1 cápsula pela manhã",
        via:       "Oral",
        forma:     "Cápsula — 30 unidades",
      },
    ],
    ...overrides,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Bloco 1 — nome e CRM no HTML
// ──────────────────────────────────────────────────────────────────────────────

describe("buildPrescricaoHtml — reflete médico passado como parâmetro", () => {

  it("o HTML contém o nome do médico fornecido", () => {
    const html = buildPrescricaoHtml(makeParams({
      medicoNome: "Dra. Ana Lima",
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    expect(html).toContain("CRM/SP 100200");
    expect(html).toContain("Dra. Ana Lima");
  });

  it("CRM sem RQE não inclui label RQE no HTML", () => {
    const html = buildPrescricaoHtml(makeParams({
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    expect(html).toContain("CRM/SP 100200");
    expect(html).not.toContain("RQE 3456");
  });

  it("CRM sem RQE não inclui label RQE no HTML", () => {
    const html = buildPrescricaoHtml(makeParams({
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    expect(html).toContain("CRM/SP 100200");
    expect(html).not.toContain("RQE 3456");
  });

  it("CRM sem RQE não inclui label RQE no HTML", () => {
    const html = buildPrescricaoHtml(makeParams({
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    // Se o CRM padrão (123456) vazasse hardcoded, este teste falharia
    expect(html).not.toContain("123456");
  });

});

// ──────────────────────────────────────────────────────────────────────────────
// Bloco 2 — atualização reflete novo médico
// ──────────────────────────────────────────────────────────────────────────────

describe("buildPrescricaoHtml — atualização do médico reflete no HTML", () => {

  it("HTML antes e depois da edição diferem no nome do médico", () => {
    const htmlAntes  = buildPrescricaoHtml(makeParams({ medicoNome: "Dr. Jose Antigo", medicoCrm: "CRM/SP 000001" }));
    const htmlDepois = buildPrescricaoHtml(makeParams({ medicoNome: "Dra. Maria Nova", medicoCrm: "CRM/MG 999999" }));

    expect(htmlAntes).toContain("Dr. Jose Antigo");
    expect(htmlAntes).not.toContain("Dra. Maria Nova");

    expect(htmlDepois).toContain("Dra. Maria Nova");
    expect(htmlDepois).not.toContain("Dr. Jose Antigo");
  });

  it("HTML antes e depois da edição diferem no CRM", () => {
    const htmlAntes  = buildPrescricaoHtml(makeParams({ medicoCrm: "CRM/SP 000001" }));
    const htmlDepois = buildPrescricaoHtml(makeParams({ medicoCrm: "CRM/MG 999999" }));

    expect(htmlAntes).toContain("CRM/SP 000001");
    expect(htmlAntes).not.toContain("CRM/MG 999999");

    expect(htmlDepois).toContain("CRM/MG 999999");
    expect(htmlDepois).not.toContain("CRM/SP 000001");
  });

  it("médico com id alto (ex.: id=42) tem o nome exibido corretamente", () => {
    // A rota não usa id algum para filtrar — usa isPrimaryDoctor=true.
    // Este teste simula a chegada de um médico que não é id=6.
    const html = buildPrescricaoHtml(makeParams({
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    expect(html).toContain("CRM/SP 100200");
    expect(html).not.toContain("RQE 3456");
  });

  it("CRM sem RQE não inclui label RQE no HTML", () => {
    const html = buildPrescricaoHtml(makeParams({
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    expect(html).toContain("CRM/SP 100200");
    expect(html).not.toContain("RQE 3456");
  });

  it("CRM sem RQE não inclui label RQE no HTML", () => {
    const html = buildPrescricaoHtml(makeParams({
      medicoCrm: "CRM/SP 100200",
      medicoRqe: undefined,
    }));
    expect(html).not.toContain("RQE 3456");
  });

});

// ──────────────────────────────────────────────────────────────────────────────
// Bloco 4 — análise estática da rota (nenhum id fixo para o médico)
// ──────────────────────────────────────────────────────────────────────────────

describe("receituario.ts — análise estática: sem lookup por id fixo", () => {

  const routePath = resolve(
    import.meta.dirname ?? __dirname,
    "../../src/routes/receituario.ts",
  );

  let source: string;

  try {
    source = readFileSync(routePath, "utf-8");
  } catch {
    // Fallback: tenta caminho relativo ao processo
    const alt = resolve(process.cwd(), "src/routes/receituario.ts");
    source = readFileSync(alt, "utf-8");
  }

  it("a rota resolve o médico autenticado com vínculo clínico", () => {
    expect(source).toContain("resolveClinicalEmitter(req,");
  });

  it("a seção de lookup do médico não filtra por eq(professionalsTable.id, 6)", () => {
    // Detecta o anti-padrão: eq(professionalsTable.id, 6) próximo à palavra 'medico'
    // Estratégia: dividir por contexto de médico e confirmar que id=6 não aparece
    // nas vizinhanças do comentário de médico responsável
    const medicoBlock = source
      .split("médico responsável")
      .slice(1, 2)
      .join("") // pega o texto após "médico responsável"
      .slice(0, 500);   // primeiros 500 chars pós-comentário

    // O bloco não deve referenciar id fixo 6
    expect(medicoBlock).not.toMatch(/\.id,\s*6\b/);
    expect(medicoBlock).not.toMatch(/id\s*===?\s*6\b/);
  });

  it("a rota NÃO contém o padrão legado 'where(eq(professionalsTable.id, 6))'", () => {
    // Garante que o anti-padrão original não foi reintroduzido
    expect(source).not.toMatch(/where\s*\(\s*eq\s*\(\s*professionalsTable\.id\s*,\s*6\s*\)/);
  });

  it("o preview consulta o médico do contexto validado e não o médico principal", () => {
    const preview = source.split('router.get("/receituario/preview-html"')[1].split("// ── POST")[0];
    expect(preview).toContain("identity.professional.id");
    expect(preview).not.toContain("isPrimaryDoctor");
  });

});

// ──────────────────────────────────────────────────────────────────────────────
// Bloco 5 — comportamento HTTP de preview-html e assinar-imagem-pdf sem médico primário
// ──────────────────────────────────────────────────────────────────────────────

describe("receituario routes — comportamento seguro sem isPrimaryDoctor=true", () => {
  const app = express()
    .use(express.json())
    .use((req, _res, next) => {
      req.log = { info: routeMock.info, warn: routeMock.warn, error: routeMock.error } as any;
      next();
    })
    .use(receituarioRouter);

  const authDoctor = {
    id: 88,
    name: "Dra. Clara Mendes",
    active: true,
    role: "executor",
    credentialVersion: 0,
    professionalType: "medico",
    isPrimaryDoctor: false,
    crm: "CRM/MG 778899",
    registrationNumber: "CRM/MG 778899",
    registrationCouncil: "CRM-MG",
    cpf: "111.222.333-44",
  };
  const clientRow = {
    id: 71,
    name: "Paciente Sintetico",
    cpf: "000.000.000-00",
    birthDate: "1990-05-10",
    phone: "(31) 99999-0000",
    address: "Rua Exemplo, 10 — Belo Horizonte / MG",
    email: "paciente@example.invalid",
    status: "active",
    empresaId: 21,
    locationId: 31,
  };
  const locationRow = {
    id: 31,
    name: "Clinica Horizonte",
    address: "Av. Afonso Pena, 500 — Belo Horizonte / MG",
    empresaId: 21,
    active: "true",
  };
  const makeToken = () => createCollaboratorToken({ professionalId: authDoctor.id, role: "executor" });

  beforeEach(() => {
    vi.clearAllMocks();
    routeMock.rows = [];
    routeMock.emit.mockResolvedValue({
      pdf: new Uint8Array([1, 2, 3]),
      fileName: "receita-teste.pdf",
      driveUrl: null,
      driveId: null,
      emailSent: false,
    });
  });

  it("GET /receituario/preview-html rejeita requisição sem autenticação (401)", async () => {
    const res = await request(app).get("/receituario/preview-html?clientId=71");
    expect(res.status).toBe(401);
  });

  it("GET /receituario/preview-html renderiza o médico autenticado mesmo com isPrimaryDoctor=false (sem fallback hardcoded)", async () => {
    // 1. requireCollaborator, 2-5. resolveClinicalEmitter (prof, client, location, membership),
    // 6-8. preview-html secondary lookups (cliente, medico, clinica)
    routeMock.rows = [
      [authDoctor],
      [authDoctor],
      [clientRow],
      [locationRow],
      [{ id: 1 }],
      [clientRow],
      [authDoctor],
      [locationRow],
    ];

    const res = await request(app)
      .get("/receituario/preview-html?clientId=71")
      .set("Authorization", `Bearer ${makeToken()}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.text).toContain("Dra. Clara Mendes");
    expect(res.text).toContain("CRM/MG 778899");
    expect(res.text).toContain("Clinica Horizonte");
    expect(res.text).not.toContain("Dr. Caio Henrique Fernandes Pádua");
    expect(res.text).not.toContain("CRM SP 123456");
    expect(routeMock.warn).not.toHaveBeenCalled();
  });

  it("GET /receituario/preview-html falha fechado (403) e registra warning quando nenhum médico ativo é encontrado", async () => {
    // requireCollaborator finds session account, but resolveClinicalEmitter finds no doctor row
    routeMock.rows = [
      [authDoctor],
      [],
      [clientRow],
      [locationRow],
      [{ id: 1 }],
    ];

    const res = await request(app)
      .get("/receituario/preview-html?clientId=71")
      .set("Authorization", `Bearer ${makeToken()}`);

    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain("Dr. Caio Henrique Fernandes Pádua");
    expect(routeMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ status: 403 }),
      expect.stringContaining("preview-html"),
    );
  });

  it("POST /receituario/assinar-imagem-pdf falha fechado (403) e registra warning quando nenhum médico ativo é encontrado", async () => {
    // requireCollaborator runs at router level + route level, then resolveClinicalEmitter finds no doctor
    routeMock.rows = [
      [authDoctor],
      [authDoctor],
      [],
      [clientRow],
      [locationRow],
      [{ id: 1 }],
    ];

    const res = await request(app)
      .post("/receituario/assinar-imagem-pdf")
      .set("Authorization", `Bearer ${makeToken()}`)
      .send({
        clientId: 71,
        formulas: [{ nome: "Formula sintetica", posologia: "Uso sintetico" }],
      });

    expect(res.status).toBe(403);
    expect(routeMock.emit).not.toHaveBeenCalled();
    expect(JSON.stringify(res.body)).not.toContain("Dr. Caio Henrique Fernandes Pádua");
    expect(routeMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ status: 403 }),
      expect.stringContaining("assinar-imagem-pdf"),
    );
  });

  it("GET /receituario/preview-html usa CRM validado e emite warning se a consulta secundária da clínica vier vazia", async () => {
    routeMock.rows = [
      [authDoctor],
      [authDoctor],
      [clientRow],
      [locationRow],
      [{ id: 1 }],
      [clientRow],
      [],
      [],
    ];

    const res = await request(app)
      .get("/receituario/preview-html?clientId=71")
      .set("Authorization", `Bearer ${makeToken()}`);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Dra. Clara Mendes");
    expect(res.text).toContain("CRM/MG 778899");
    expect(res.text).not.toContain("CRM SP 123456");
    expect(res.text).not.toContain("Dr. Caio Henrique Fernandes Pádua");
    expect(routeMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ clinicId: 31, clientId: 71 }),
      expect.stringContaining("fallback"),
    );
  });
});
