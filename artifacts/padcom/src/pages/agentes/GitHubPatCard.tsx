import { Key, ExternalLink } from "lucide-react";

export interface GitHubPatInfo {
  status: "conectado" | "expirado_em_breve" | "erro" | "nao_configurado" | "indisponivel";
  expira_em: string | null;
  login: string | null;
}

/** Lê /api/health; falha de rede ou resposta não-OK devolve null (= servidor indisponível). */
export async function carregarGitHubPat(base: string): Promise<GitHubPatInfo | null> {
  try {
    const r = await fetch(`${base}api/health`);
    if (!r.ok) return null;
    const h = await r.json();
    return h?.github_pat_detalhe ?? null;
  } catch {
    return null;
  }
}

const COR_OK  = "#22c55e";
const COR_ERR = "#ef4444";
const COR_AVS = "#f59e0b";

export function GitHubPatCard({ githubPat, loading }: { githubPat: GitHubPatInfo | null; loading: boolean }) {
  return (
  <div className="col-span-2 panel-3d-sub rounded-[6px] p-4 space-y-2">
    <div className="flex items-center gap-2">
      <Key className="w-4 h-4" style={{
        color: loading ? undefined
          : !githubPat                                 ? COR_ERR
          : githubPat.status === "conectado"          ? COR_OK
          : githubPat.status === "expirado_em_breve"  ? COR_AVS
          : githubPat.status === "nao_configurado"    ? "#6b7280"
          : githubPat.status === "indisponivel"       ? COR_ERR
          : COR_ERR,
      }} />
      <span className="font-bold text-sm">GitHub PAT</span>
      <span className="ml-auto text-[10px] font-black uppercase tracking-wider" style={{
        color: loading ? undefined
          : !githubPat                                 ? COR_ERR
          : githubPat.status === "conectado"          ? COR_OK
          : githubPat.status === "expirado_em_breve"  ? COR_AVS
          : githubPat.status === "nao_configurado"    ? "#6b7280"
          : githubPat.status === "indisponivel"       ? COR_ERR
          : COR_ERR,
      }}>
        {loading ? "…"
          : !githubPat                                 ? "INDISPONÍVEL"
          : githubPat.status === "conectado"           ? "CONECTADO"
          : githubPat.status === "expirado_em_breve"   ? "EXPIRA EM BREVE"
          : githubPat.status === "nao_configurado"     ? "NÃO CONFIGURADO"
          : githubPat.status === "indisponivel"        ? "INDISPONÍVEL"
          : "ERRO"}
      </span>
    </div>
    {!loading && githubPat && githubPat.status !== "nao_configurado" && githubPat.status !== "indisponivel" && (
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-muted-foreground">
        {githubPat.login && (
          <span>Login: <span className="font-semibold text-foreground">{githubPat.login}</span></span>
        )}
        {githubPat.expira_em && githubPat.status === "expirado_em_breve" && (() => {
          const msLeft = new Date(githubPat.expira_em!).getTime() - Date.now();
          const daysLeft = Math.max(0, Math.ceil(msLeft / 86_400_000));
          return (
            <span className="text-amber-500 font-bold text-[13px]">
              ⚠ Expira em {daysLeft} {daysLeft === 1 ? "dia" : "dias"}
            </span>
          );
        })()}
        {githubPat.expira_em && githubPat.status !== "expirado_em_breve" && (
          <span>
            Expira em:{" "}
            <span className="font-semibold text-foreground">
              {new Date(githubPat.expira_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })}
            </span>
          </span>
        )}
        {githubPat.status === "expirado_em_breve" && githubPat.expira_em && (
          <span className="text-amber-400 text-[10px]">
            ({new Date(githubPat.expira_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })})
          </span>
        )}
        {githubPat.status === "erro" && (
          <span className="text-red-500 font-semibold">Token inválido ou revogado. Configure GITHUB_PAT nos Secrets.</span>
        )}
        {(githubPat.status === "expirado_em_breve" || githubPat.status === "erro") && (
          <a
            href="https://github.com/settings/tokens"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            Renovar no GitHub →
          </a>
        )}
      </div>
    )}
    {!loading && githubPat?.status === "indisponivel" && (
      <p className="text-[11px] text-rose-500 font-semibold">Não foi possível contactar a API do GitHub. Verifique a conectividade do servidor.</p>
    )}
    {!loading && !githubPat && (
      <p className="text-[11px] text-rose-500 font-semibold">Não foi possível contactar a API. Verifique a conectividade do servidor.</p>
    )}
    {!loading && githubPat?.status === "nao_configurado" && (
      <p className="text-[11px] text-muted-foreground">Configure a variável GITHUB_PAT nos Secrets para habilitar integrações com o repositório.</p>
    )}
  </div>
  );
}
