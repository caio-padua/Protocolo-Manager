import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const postSlackAlert = vi.fn();

vi.mock("../lib/slack-reporter.js", () => ({ postSlackAlert }));
vi.mock("../lib/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { GLOSSARIO } = await import("../lib/slack-glossario.js");
const { checkDicionarioAndAlert } = await import("../lib/dicionario-sync-alert.js");

function montarMd(entries: { numero: number; termo: string }[]): string {
  const linhas = entries.map((e) => `| (${e.numero}) | **${e.termo}** | desc |`);
  return ["| Nº | Termo | Desc |", "|---|---|---|", ...linhas].join("\n");
}

function mockGithub(md: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        encoding: "base64",
        content: Buffer.from(md, "utf-8").toString("base64"),
      }),
      text: async () => "",
    }),
  );
}

describe("checkDicionarioAndAlert", () => {
  beforeEach(() => postSlackAlert.mockReset());
  afterEach(() => vi.unstubAllGlobals());

  it("posta alerta no Slack com o termo ausente quando o .md não tem o último termo", async () => {
    const ultimo = GLOSSARIO[GLOSSARIO.length - 1];
    mockGithub(montarMd(GLOSSARIO.slice(0, -1)));

    await checkDicionarioAndAlert();

    expect(postSlackAlert).toHaveBeenCalledTimes(1);
    const [canal, texto] = postSlackAlert.mock.calls[0];
    expect(typeof canal).toBe("string");
    expect(texto).toContain(ultimo.termo);
    expect(texto).toContain("ausente no DICIONARIO.md");
  });

  it("não posta nada quando GLOSSARIO e DICIONARIO.md estão em sincronia", async () => {
    mockGithub(montarMd(GLOSSARIO));

    await checkDicionarioAndAlert();

    expect(postSlackAlert).not.toHaveBeenCalled();
  });
});
