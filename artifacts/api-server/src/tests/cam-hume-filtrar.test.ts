import { describe, expect, it } from "vitest";
import { filtrarIntervalosHume } from "../lib/cam-hume-filtrar";

describe("filtragem mínima da resposta de áudio Hume", () => {
  it("retém somente tempos estimados e não transmite classificações ou conteúdo", () => {
    const resultado = filtrarIntervalosHume({
      received: { audioDurationMs: 5000, outro: "dado privado" },
      utterances: [
        { audioStartMs: 100, audioEndMs: 1000, texto: "conteúdo privado" },
        { audioStartMs: 1500, audioEndMs: 4000, interlocutor: "identidade privada" },
      ],
      measurements: [{ expressions: [{ name: "frustration", score: 1 }], voiceAttributes: [{ name: "elderly", score: 1 }] }],
    });
    expect(resultado).toEqual({
      ok: true, duracaoMs: 5000,
      janelas: [{ inicioMs: 100, fimMs: 1000, pausaAnteriorMs: null }, { inicioMs: 1500, fimMs: 4000, pausaAnteriorMs: 500 }],
    });
    expect(JSON.stringify(resultado)).not.toMatch(/frustration|elderly|privado|privada|expressions|voiceAttributes/);
  });
  it("trata ausência de fala sem inventar emoção nem atividade", () => {
    expect(filtrarIntervalosHume({ received: { audioDurationMs: 1200 }, utterances: [] }))
      .toEqual({ ok: true, duracaoMs: 1200, janelas: [] });
  });
  it.each([
    null, {}, { received: { audioDurationMs: -1 }, utterances: [] },
    { received: { audioDurationMs: 100 }, utterances: [{ audioStartMs: 0, audioEndMs: 101 }] },
    { received: { audioDurationMs: 100 }, utterances: [{ audioStartMs: 50, audioEndMs: 50 }] },
    { received: { audioDurationMs: 100 }, utterances: [{ audioStartMs: 0, audioEndMs: 60 }, { audioStartMs: 59, audioEndMs: 80 }] },
    { received: { audioDurationMs: NaN }, utterances: [] },
    { received: { audioDurationMs: 100 }, utterances: [{ audioStartMs: 1.5, audioEndMs: 20 }] },
    { received: { audioDurationMs: 100 }, utterances: [null] },
    { received: { audioDurationMs: 100 }, utterances: Array.from({ length: 1001 }, () => ({})) },
  ])("recusa resposta malformada sem propagar seus dados", resposta => {
    expect(filtrarIntervalosHume(resposta)).toEqual({ ok: false, motivo: "RESPOSTA_INVALIDA" });
  });
});
