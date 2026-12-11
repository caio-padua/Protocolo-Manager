import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GitHubPatCard, carregarGitHubPat, type GitHubPatInfo } from "./GitHubPatCard";

afterEach(() => { vi.unstubAllGlobals(); });

describe("link Renovar no GitHub", () => {
  const render = (status: GitHubPatInfo["status"]) =>
    renderToStaticMarkup(
      <GitHubPatCard
        githubPat={{ status, expira_em: status === "expirado_em_breve" ? "2030-01-01T00:00:00Z" : null, login: "caio" }}
        loading={false}
      />,
    );

  it.each(["expirado_em_breve", "erro"] as const)("aparece quando o status é %s e abre em nova aba", (status) => {
    const html = render(status);
    expect(html).toContain("Renovar no GitHub");
    expect(html).toContain('href="https://github.com/settings/tokens"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("noopener");
  });

  it.each(["conectado", "nao_configurado", "indisponivel"] as const)("não aparece quando o status é %s", (status) => {
    expect(render(status)).not.toContain("Renovar no GitHub");
  });
});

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
