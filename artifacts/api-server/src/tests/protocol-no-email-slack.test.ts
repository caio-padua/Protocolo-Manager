/**
 * Integração da rota e slack-reporter reais, com store/serviços clínicos simulados.
 * Normal: nenhum tráfego externo. Opt-in: PAXMED_SLACK_LIVE=1 usa o conector real
 * em UM caso e relê o histórico; nunca reenvia automaticamente se a leitura falhar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({
  live: process.env.PAXMED_SLACK_LIVE === "1",
  email: null as string | null,
  name: "TESTE SINTÉTICO — cliente sem e-mail",
  protocolId: 942425,
  audit: [] as any[],
  proxy: vi.fn(),
  sendEmail: vi.fn(async (..._args: any[]) => ({ success: true })),
  pdf: vi.fn(async () => ({ pdfBytes: new Uint8Array([37, 80, 68, 70]) })),
}));

vi.mock("@replit/connectors-sdk", async (importOriginal) => {
  const original = await importOriginal<typeof import("@replit/connectors-sdk")>();
  return {
    ReplitConnectors: class {
      proxy(...args: Parameters<InstanceType<typeof original.ReplitConnectors>["proxy"]>) {
        return state.proxy(...args);
      }
    },
  };
});
vi.mock("@workspace/db", () => {
  const names = [
    "protocols", "protocolItems", "clients", "substances", "substanceBlendComponents",
    "professionals", "sessions", "substanceApplications", "payments",
    "assinaturaSolicitacoes", "assinaturaTemplates", "protocolEmissoes",
    "locationProfessionals", "empresas", "locations",
  ];
  function rows(name: string) {
    if (name === "protocols") return [{
      id: state.protocolId, clientId: 942, empresaId: 99, professionalId: 98,
      title: "TESTE SINTÉTICO — validação Slack", startDate: "2030-01-07",
      unit: "Clínica sintética", serviceType: "clinic", totalValue: 0,
    }];
    if (name === "clients") return [{ id: 942, name: state.name, email: state.email }];
    if (name === "professionals") return [{ id: 98, name: "Médico sintético", active: true }];
    if (name === "empresas") return [{ nome: "Clínica sintética" }];
    return [];
  }
  function chain(data: any[]): any {
    const q = {
      where: () => q, limit: () => q,
      then: (ok: any, fail: any) => Promise.resolve(data).then(ok, fail),
    };
    return q;
  }
  return {
    ...Object.fromEntries(names.map(name => [`${name}Table`, {
      name, id: `${name}.id`, nome: `${name}.nome`,
    }])),
    db: {
      select: () => ({ from: (table: any) => chain(rows(table.name)) }),
      insert: (table: any) => ({
        values: async (value: any) => {
          expect(table.name).toBe("protocolEmissoes");
          state.audit.push(value);
        },
      }),
    },
  };
});
// Identidade sintética explicitamente delimitada: não certifica autenticação.
vi.mock("../middleware/moduleGuard", () => ({ moduleGuard: () => (_r: any, _s: any, n: any) => n() }));
vi.mock("../middleware/tenantContext", () => ({ resolveEmpresaId: () => 99 }));
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (r: any, s: any, n: any) => {
    if (r.headers.authorization !== "Bearer synthetic-session") { s.sendStatus(401); return; }
    r.collaborator = { professionalId: 98 };
    n();
  },
}));
vi.mock("../lib/clinical-emitter", () => ({
  ClinicalIdentityError: class extends Error {},
  resolveClinicalMember: async () => ({ clinic: { id: 97, empresaId: 99 } }),
}));
vi.mock("../lib/prescription-signing", () => ({
  resolveProtocolDoctor: vi.fn(async () => undefined),
  withLoggedDoctorCertificate: (_r: any, _c: any, fn: any) => fn(),
}));
vi.mock("../lib/google-drive", () => ({
  isDriveConnected: async () => false,
  ensureClientFolderStructure: vi.fn(), uploadFileToDrive: vi.fn(),
  shareWithClient: vi.fn(), formatPhysicalRASFileName: vi.fn(),
  getGoogleSheetsClient: vi.fn(),
}));
vi.mock("../lib/google-gmail", () => ({ isGmailConnected: async () => true }));
vi.mock("../lib/email-service", () => ({
  sendProtocolEmail: (...args: any[]) => state.sendEmail(...args),
  sendProtocolOnboardingEmail: vi.fn(), sendCartaTratamentoEmail: vi.fn(),
}));
vi.mock("../lib/pdf-signer", () => ({
  generateProtocolDocumentPdf: () => state.pdf(),
  generatePhysicalRASPdf: async () => new Uint8Array([37, 80, 68, 70]),
  getCertInfo: vi.fn(),
}));
vi.mock("../lib/pdf-carta-tratamento", () => ({
  generateProtocolLetterPdf: vi.fn(), buildCartaTratamentoDto: vi.fn(),
}));
vi.mock("../lib/protocol-ras-grid", () => ({ loadProtocolRasGrid: async () => ({}) }));
vi.mock("../lib/ras-fap-registros", () => ({ loadProtocolRasRegistros: async () => [] }));
vi.mock("../lib/clinical-document-archive", () => ({
  archiveClinicalDocument: async () => 1, finalizeArchivedClinicalDocument: vi.fn(),
}));
vi.mock("../lib/cadernos-resolver", () => ({ resolverCodigosCadernos: () => ({ codigos: new Set(), revisao: [] }) }));
vi.mock("../lib/assinatura/service", () => ({ enviarAssinatura: vi.fn() }));
vi.mock("../lib/ras-fap-alert", () => ({ notifySlackRasFapFailure: vi.fn() }));
vi.mock("../lib/telegram", () => ({ sendTelegram: vi.fn() }));

import router from "../routes/protocols";
import { slackGet } from "../lib/slack-reporter";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() } as any;
  next();
});
app.use("/api", router);
const emit = () => request(app).post(`/api/protocols/${state.protocolId}/emit-document`)
  .set("Authorization", "Bearer synthetic-session").send({});
const expectedText = () =>
  `⚠️ *Protocolo #${state.protocolId} sendo emitido, mas o e-mail NÃO será enviado.*\n` +
  `Paciente *${state.name}* não possui e-mail cadastrado.\n` +
  "Cadastre o e-mail do paciente e reenvie manualmente se necessário.";
// Slack armazena emoji Unicode no formato canônico :warning:.
const slackText = (text: string) => text.replace(/^⚠️?/, ":warning:");

beforeEach(() => {
  vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", "C_SYNTHETIC");
  state.email = null;
  state.name = "TESTE SINTÉTICO — cliente sem e-mail";
  state.audit = [];
  state.proxy.mockReset().mockResolvedValue({ json: async () => ({ ok: true }) });
  state.sendEmail.mockClear();
  state.pdf.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("protocolo sem e-mail → rota → relator Slack", () => {
  it.each([null, ""])("publica aviso completo uma vez para e-mail %s e registra emissão", async email => {
    state.email = email;
    const res = await emit();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true, emailSent: false, emailError: "Cliente sem e-mail cadastrado.",
    });
    expect(state.proxy).toHaveBeenCalledTimes(1);
    const [connector, path, init] = state.proxy.mock.calls[0];
    expect([connector, path]).toEqual(["slack", "chat.postMessage"]);
    expect(JSON.parse(init.body)).toEqual({ channel: "C_SYNTHETIC", text: expectedText() });
    expect(state.proxy.mock.invocationCallOrder[0]).toBeLessThan(state.pdf.mock.invocationCallOrder[0]);
    expect(state.sendEmail).not.toHaveBeenCalled();
    expect(state.audit).toEqual([expect.objectContaining({
      protocolId: state.protocolId, emailSent: false, emailError: "Cliente sem e-mail cadastrado.",
    })]);
  });

  it("não alerta sem-e-mail quando existe endereço e o envio é aceito", async () => {
    state.email = "synthetic@example.invalid";
    const res = await emit();
    expect(res.status).toBe(200);
    expect(res.body.emailSent).toBe(true);
    expect(state.sendEmail).toHaveBeenCalledTimes(1);
    expect(state.proxy).not.toHaveBeenCalled();
  });

  it("continua sem publicar se o canal não está configurado", async () => {
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", "");
    const res = await emit();
    expect(res.status).toBe(200);
    expect(res.body.emailSent).toBe(false);
    expect(state.proxy).not.toHaveBeenCalled();
    expect(state.audit).toHaveLength(1);
  });
});

it.skipIf(!state.live)("LIVE: emite com cliente sintético e confirma aviso no histórico real do Slack", async () => {
  // Não substituir o canal real por fixture nesta execução explicitamente autorizada.
  vi.unstubAllEnvs();
  const channel = process.env.PADAXOR_SLACK_CHANNEL_ID;
  expect(channel, "Configure PADAXOR_SLACK_CHANNEL_ID antes da homologação").toBeTruthy();
  const { ReplitConnectors } = await vi.importActual<typeof import("@replit/connectors-sdk")>("@replit/connectors-sdk");
  const connector = new ReplitConnectors();
  state.proxy.mockImplementation((...args: Parameters<typeof connector.proxy>) => connector.proxy(...args));
  state.name = `TESTE SINTÉTICO SEM EMAIL ${crypto.randomUUID()}`;
  const oldest = String(Math.floor(Date.now() / 1000) - 2);
  const res = await emit();
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ ok: true, emailSent: false });
  expect(state.sendEmail).not.toHaveBeenCalled();
  expect(state.proxy).toHaveBeenCalledTimes(1);
  expect(state.audit).toHaveLength(1);
  const history = await slackGet(`conversations.history?channel=${encodeURIComponent(channel!)}&oldest=${oldest}&limit=20`);
  expect(history.ok, history.error).toBe(true);
  const matches = history.messages?.filter(message => message.text === slackText(expectedText())) ?? [];
  expect(matches).toHaveLength(1);
  expect(matches[0].ts).toMatch(/^\d+\.\d+$/);
  const link = await slackGet(`chat.getPermalink?channel=${encodeURIComponent(channel!)}&message_ts=${matches[0].ts}`);
  expect(link.ok, link.error).toBe(true);
  console.info("SLACK_LIVE_EVIDENCE", JSON.stringify({
    channel, ts: matches[0].ts, text: matches[0].text, permalink: link.permalink,
    httpStatus: res.status, emailSent: res.body.emailSent, audit: state.audit,
  }));
}, 60_000);
