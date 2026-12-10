import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GitHubPatCard, carregarGitHubPat } from "./GitHubPatCard";

afterEach(() => { vi.unstubAllGlobals(); });

describe("painel GitHub PAT", () => {
  it("mostra INDISPONÍVEL, e não a orientação de configurar, quando /api/health falha na rede", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const pat = await carregarGitHubPat("/");
    expect(pat).toBeNull();
    const html = renderToStaticMarkup(<GitHubPatCard githubPat={pat} loading={false} />);
    expect(html).toContain("INDISPONÍVEL");
    expect(html).not.toContain("NÃO CONFIGURADO");
    expect(html).not.toContain("Configure a variável GITHUB_PAT");
  });

  it("mostra NÃO CONFIGURADO e a orientação de configurar quando o servidor responde nao_configurado", async () => {
    const corpo = { github_pat_detalhe: { status: "nao_configurado", expira_em: null, login: null } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(corpo), { status: 200 })));
    const pat = await carregarGitHubPat("/");
    const html = renderToStaticMarkup(<GitHubPatCard githubPat={pat} loading={false} />);
    expect(html).toContain("NÃO CONFIGURADO");
    expect(html).toContain("Configure a variável GITHUB_PAT");
    expect(html).not.toContain("INDISPONÍVEL");
    expect(html).not.toContain("Não foi possível contactar");
  });
});
