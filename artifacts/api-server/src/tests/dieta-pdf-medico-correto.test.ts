import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { PDFDocument } from "pdf-lib";
import { PDFParse } from "pdf-parse";
import * as schema from "../../../../lib/db/src/schema";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";
import { createTableFromSchema } from "./helpers/schema-ddl";

const mock = vi.hoisted(() => ({
  db: null as unknown as NodePgDatabase<typeof schema>,
  createMessage: vi.fn(),
  uploadDietaPdf: vi.fn(),
}));

vi.mock("@workspace/db", async () => {
  const actualSchema = await import("../../../../lib/db/src/schema");
  const dbProxy = new Proxy(
    {},
    {
      get(_target, prop) {
        const target = mock.db as unknown as Record<PropertyKey, unknown>;
        const value = target[prop];
        return typeof value === "function" ? value.bind(target) : value;
      },
    },
  );
  return { ...actualSchema, db: dbProxy };
});

vi.mock("@workspace/integrations-anthropic-ai", () => ({
  anthropic: { messages: { create: mock.createMessage } },
}));

vi.mock("../lib/dieta-planos-storage", () => ({
  ensureDietaPlanosTable: vi.fn(async () => undefined),
  uploadDietaPdf: mock.uploadDietaPdf,
  readDietaPdf: vi.fn(),
  listPlanosByCliente: vi.fn(),
  getPlanoById: vi.fn(),
}));

import dietaPdfRouter from "../routes/dieta-pdf";
import { createCollaboratorToken } from "../lib/collaborator-auth";

const app = express().use(express.json()).use(dietaPdfRouter);

function planoFixture() {
  return {
    estrategiaTexto: "Plano nutricional sintetico para validacao do medico emissor.",
    apresentacaoInstitucional: "Documento sintetico de teste.",
    instrucoesPrincipais: ["Seguir orientacao medica."],
    notaClinica: "Dados exclusivamente sinteticos.",
    metas: {
      proteinaFaixa: "140 g",
      carboidratoFaixa: "180 g",
      gorduraFaixa: "65 g",
      fibraFaixa: "30 g",
    },
    regrasHipertrofia: ["Manter regularidade alimentar."],
    guiaTreino: [{ situacao: "Manha", conduta: "Hidratar adequadamente." }],
    refeicoes: [
      {
        id: "almoco",
        nome: "ALMOCO",
        horario: "12:30",
        subtitulo: "Refeicao principal",
        faixaKcal: "550 kcal",
        proteinaFaixa: "40 g",
        funcaoClinica: "Aporte proteico principal",
        opcoes: [
          {
            numero: 1,
            totalKcal: 550,
            proteinaG: 42,
            carboidratoG: 50,
            gorduraG: 16,
            itens: [
              {
                nome: "Peito de frango grelhado",
                medidaCaseira: "1 file medio",
                pesoG: 150,
                kcal: 248,
                proteinaG: 46,
              },
            ],
          },
        ],
      },
    ],
    suplementos: [
      {
        nome: "Creatina monoidratada",
        dose: "5 g/dia",
        comoUsar: "Diluida em agua",
        seguranca: "Uso diario sob orientacao",
      },
    ],
    guiaEscolhas: {
      priorizar: ["Proteinas magras"],
      evitar: ["Ultraprocessados"],
    },
    criteriosReavaliacao: ["Reavaliar em 8 semanas."],
  };
}

async function extractPdfText(pdfBuffer: Buffer): Promise<string> {
  const bytes = new Uint8Array(pdfBuffer);
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBeGreaterThanOrEqual(4);
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const parsed = await parser.getText();
    return parsed.pages.map((p) => p.text).join("\n");
  } finally {
    await parser.destroy();
  }
}

describe("POST /dieta/emitir-pdf — médico correto com múltiplos profissionais (PostgreSQL isolado)", () => {
  let isolated: ReturnType<typeof iniciarPgDescartavel>;
  let pool: pg.Pool;

  beforeAll(async () => {
    isolated = iniciarPgDescartavel();
    pool = new pg.Pool({ connectionString: isolated.url });
    mock.db = drizzle(pool, { schema });

    await pool.query([
      createTableFromSchema(schema.professionalsTable),
      createTableFromSchema(schema.locationsTable),
      createTableFromSchema(schema.locationProfessionalsTable),
      createTableFromSchema(schema.clientsTable),
      createTableFromSchema(schema.dietaPlanosEmitidosTable),
      createTableFromSchema(schema.dietaPrescricaoTable),
      createTableFromSchema(schema.dietaPrescricaoItemTable),
      `CREATE TABLE "ceo_identidade" (
        "id" integer PRIMARY KEY,
        "foto_path" text,
        "medico_ativo" boolean NOT NULL DEFAULT true,
        "medico_professional_id" integer
      );`,
    ].join("\n"));
  }, 30_000);

  afterAll(async () => {
    await pool.end();
    isolated.parar();
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    mock.createMessage.mockResolvedValue({
      content: [{ type: "text", text: JSON.stringify(planoFixture()) }],
    });
    mock.uploadDietaPdf.mockImplementation(async (id: number) => `private/dieta-planos/${id}.pdf`);

    await pool.query(`
      TRUNCATE TABLE
        dieta_prescricao_item,
        dieta_prescricao,
        dieta_planos_emitidos,
        location_professionals,
        clients,
        locations,
        professionals,
        ceo_identidade
      RESTART IDENTITY CASCADE;
    `);

    await pool.query(`
      INSERT INTO ceo_identidade (id, foto_path, medico_ativo, medico_professional_id)
      VALUES (1, NULL, true, 17);

      INSERT INTO locations (id, name, address, estado, empresa_id, active)
      VALUES (31, 'Clinica Sintetica SP', 'Av. Exemplo, 100', 'SP', 21, 'true');

      INSERT INTO clients (id, name, email, status, empresa_id, location_id)
      VALUES (71, 'Paciente Sintetico', 'paciente@example.invalid', 'active', 21, 31);
    `);
  });

  it("exibe o Dr. Caio no PDF quando outro profissional ocupa o id=1 no banco", async () => {
    await pool.query(`
      INSERT INTO professionals
        (id, name, crm, registration_council, specialty, active, role, professional_type, is_primary_doctor, credential_version)
      VALUES
        (1,  'Dra. Helena Souza',       'CRM/RJ 881122', 'CRM/RJ', 'Clinica Medica',    true, 'executor', 'medico', false, 0),
        (17, 'Dr. Caio Henrique Padua', 'CRM/SP 194500', 'CRM/SP', 'Nutrologia Clinica', true, 'admin',    'medico', true,  0);

      INSERT INTO location_professionals (location_id, professional_id)
      VALUES (31, 1), (31, 17);
    `);

    const token = createCollaboratorToken({ professionalId: 17, role: "admin" });
    const response = await request(app)
      .post("/dieta/emitir-pdf")
      .set("Authorization", `Bearer ${token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .send({
        clientId: 71,
        sexo: "M",
        pesoKg: 82,
        alturaCm: 178,
        idade: 36,
        nivelAtividade: "moderado",
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/pdf");

    const pdfText = await extractPdfText(response.body as Buffer);
    expect(pdfText).toContain("Dr. Caio Henrique Padua");
    expect(pdfText).toContain("CRM/SP 194500");
    expect(pdfText).toContain("Nutrologia Clinica");
    expect(pdfText).not.toContain("Dra. Helena Souza");
    expect(pdfText).not.toContain("881122");
    expect(pdfText).not.toContain("Conselho ______");

    const planos = (await pool.query("SELECT professional_id, cliente_id, empresa_id, location_id FROM dieta_planos_emitidos")).rows;
    expect(planos).toEqual([{ professional_id: 17, cliente_id: 71, empresa_id: 21, location_id: 31 }]);

    const prescricoes = (await pool.query("SELECT professional_id, client_id FROM dieta_prescricao")).rows;
    expect(prescricoes).toEqual([{ professional_id: 17, client_id: 71 }]);
  });

  it("exibe o médico autenticado (id=42, is_primary_doctor=false) mesmo quando outro médico tem id=1 e is_primary_doctor=true", async () => {
    await pool.query(`
      INSERT INTO professionals
        (id, name, crm, registration_council, specialty, active, role, professional_type, is_primary_doctor, credential_version)
      VALUES
        (1,  'Dr. Primario Legado', 'CRM/SP 111111', 'CRM/SP', 'Clinica Geral',   true, 'admin',    'medico', true,  0),
        (42, 'Dra. Clara Mendes',   'CRM/MG 778899', 'CRM/MG', 'Endocrinologia',  true, 'executor', 'medico', false, 0);

      INSERT INTO location_professionals (location_id, professional_id)
      VALUES (31, 1), (31, 42);
    `);

    const token = createCollaboratorToken({ professionalId: 42, role: "executor" });
    const response = await request(app)
      .post("/dieta/emitir-pdf")
      .set("Authorization", `Bearer ${token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .send({
        clientId: 71,
        sexo: "F",
        pesoKg: 64,
        alturaCm: 165,
        idade: 31,
        nivelAtividade: "leve",
      });

    expect(response.status).toBe(200);
    const pdfText = await extractPdfText(response.body as Buffer);
    expect(pdfText).toContain("Dra. Clara Mendes");
    expect(pdfText).toContain("CRM/MG 778899");
    expect(pdfText).toContain("Endocrinologia");
    expect(pdfText).not.toContain("Dr. Primario Legado");
    expect(pdfText).not.toContain("111111");
    expect(pdfText).not.toContain("Conselho ______");

    const planos = (await pool.query("SELECT professional_id FROM dieta_planos_emitidos")).rows;
    expect(planos).toEqual([{ professional_id: 42 }]);
  });

  it("retorna erro 4xx claro e nunca gera PDF sem assinatura quando nenhum médico válido está disponível", async () => {
    // Nenhum profissional tem is_primary_doctor=true; cenários inválidos devem falhar fechado com 4xx.
    await pool.query(`
      INSERT INTO professionals
        (id, name, crm, registration_council, specialty, active, role, professional_type, is_primary_doctor, credential_version)
      VALUES
        (10, 'Enf. Sem Prescricao', 'COREN/SP 555', 'COREN', 'Enfermagem',     true,  'executor', 'enfermeiro', false, 0),
        (11, '   ',                 'CRM/SP 222222', 'CRM/SP', 'Clinica Geral', true,  'executor', 'medico',     false, 0),
        (12, 'Dr. Sem UF',          '333333',        'CRM',    'Clinica Geral', true,  'executor', 'medico',     false, 0),
        (13, 'Dr. Inativo',         'CRM/SP 444444', 'CRM/SP', 'Clinica Geral', false, 'executor', 'medico',     false, 0);

      INSERT INTO location_professionals (location_id, professional_id)
      VALUES (31, 10), (31, 11), (31, 12), (31, 13);
    `);

    const cases: Array<{ label: string; professionalId: number; expectedStatus: number }> = [
      { label: "profissional não-médico", professionalId: 10, expectedStatus: 403 },
      { label: "médico com nome em branco", professionalId: 11, expectedStatus: 403 },
      { label: "médico sem UF no CRM", professionalId: 12, expectedStatus: 422 },
      { label: "médico inativo", professionalId: 13, expectedStatus: 401 },
      { label: "profissional inexistente", professionalId: 999, expectedStatus: 401 },
    ];

    for (const testCase of cases) {
      const token = createCollaboratorToken({ professionalId: testCase.professionalId, role: "executor" });
      const response = await request(app)
        .post("/dieta/emitir-pdf")
        .set("Authorization", `Bearer ${token}`)
        .send({
          clientId: 71,
          pesoKg: 70,
          alturaCm: 170,
          idade: 35,
        });

      expect(response.status, `Falha no cenário: ${testCase.label}`).toBe(testCase.expectedStatus);
      expect(response.body.error, `Erro ausente no cenário: ${testCase.label}`).toBeTruthy();
    }

    expect(mock.createMessage).not.toHaveBeenCalled();
    expect(mock.uploadDietaPdf).not.toHaveBeenCalled();
    const planos = (await pool.query("SELECT id FROM dieta_planos_emitidos")).rows;
    expect(planos).toHaveLength(0);
  });
});
