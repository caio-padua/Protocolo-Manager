import { describe, it, expect, vi } from "vitest";
vi.mock("@workspace/db", () => ({ db: {}, pool: {} }));
vi.mock("../lib/evolution", () => ({ enviarTextoEvolution: vi.fn(), contatoAutorizado: vi.fn(), lerConfig: vi.fn(), mascararContato: (x: string) => x }));
vi.mock("../lib/telegram", () => ({ sendTelegram: vi.fn() }));
vi.mock("../lib/secure-settings", () => ({ getSetting: vi.fn() }));
import { entradaCorrespondeAoCaso } from "../lib/atendimento-homologacao";

describe("homologação: correlação estrita ao caso exato", () => {
  const caso = "Preciso da segunda via da minha última fórmula";
  it("aceita o texto do caso mesmo com caixa, acento e pontuação diferentes", () => {
    expect(entradaCorrespondeAoCaso(caso, "preciso da SEGUNDA via da minha ultima formula!")).toBe(true);
  });
  it("recusa mensagem aleatória posterior ao disparo", () => {
    expect(entradaCorrespondeAoCaso(caso, "oi, tudo bem?")).toBe(false);
    expect(entradaCorrespondeAoCaso(caso, "Qual o endereço da clínica?")).toBe(false);
  });
  it("recusa texto vazio ou ausente", () => {
    expect(entradaCorrespondeAoCaso(caso, "")).toBe(false);
    expect(entradaCorrespondeAoCaso(caso, null)).toBe(false);
    expect(entradaCorrespondeAoCaso("", "qualquer")).toBe(false);
  });
});
