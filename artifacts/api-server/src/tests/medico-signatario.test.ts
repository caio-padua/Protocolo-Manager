import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ secret: vi.fn() }));
vi.mock("../lib/secure-settings", () => ({ getSecret: state.secret }));
import { lerMedicoSignatario, saudeMedicoSignatario } from "../lib/assinatura/medico-signatario";
import { getIntegration } from "../lib/integration-registry";

beforeEach(() => { state.secret.mockReset().mockResolvedValue(null); });
describe("identidade médica e campos secretos da integração", () => {
  it("usa chaves canônicas declaradas como segredo, sem mudar o token", async () => {
    const fields = getIntegration("zapsign")!.fields;
    for (const field of ["Nome", "Cpf", "Email"]) {
      expect(fields).toContainEqual(expect.objectContaining({ key: `zapsign.medico${field}`, kind: "secret", secret: true }));
    }
    expect(fields).toContainEqual(expect.objectContaining({ key: "zapsign.token" }));
    await lerMedicoSignatario();
    expect(state.secret.mock.calls.map(c => c[0])).toEqual(["zapsign.medicoNome", "zapsign.medicoCpf", "zapsign.medicoEmail"]);
  });
  it("trata espaços como ausentes e identifica e-mail ausente separadamente", async () => {
    state.secret.mockImplementation(async (key: string) =>
      key.endsWith("Nome") ? " Médico Sintético " : key.endsWith("Cpf") ? "00000000000" : "   ");
    expect(await lerMedicoSignatario()).toEqual({ nome: "Médico Sintético", cpf: "00000000000", email: null });
    expect(await saudeMedicoSignatario()).toEqual({ estado: "incompleto", camposAusentes: ["E-mail"] });
  });
});
