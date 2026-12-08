import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { collabAuthHeaders } from "@/lib/collab-auth";

type Diagnostico = {
  token: { noCofre: boolean; origem: string | null; mascarado: string | null; verificacao: { estado: string; http: number | null; detalhe: string } };
  endpoint: { endereco: string; tipo: string; escritaBloqueada: boolean; alerta: string | null };
  webhook: { segredoConfigurado: boolean; urlParaCadastrar: string; formatoDoSegredo: string; contaEventos: number; ultimoEventoEm: string | null; ultimoEventoTipo: string | null; ultimoEventoAutentico: boolean | null; eventosComErro: number };
  solicitacoes: Record<string, number>;
  alertas: string[];
};
type Reconciliacao = { analisadas: number; porClassificacao: Record<string, number>; avisos: string[]; linhas: { solicitacaoId: number; statusZapsign: string | null; classificacao: string; causaProvavel: string | null }[] };

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${base}/api/assinaturas/zapsign/${caminho}`, { ...init, headers: collabAuthHeaders({ "Content-Type": "application/json" }) });
  if (!r.ok) throw new Error(r.status === 403 ? "Somente o proprietário pode ver este painel." : "Painel indisponível. Verifique a sessão.");
  return r.json();
}
const ROTULO_TOKEN: Record<string, string> = { valido: "Aceito pela ZapSign", ausente: "Ausente", invalido: "Recusado (inválido)", acesso_negado: "Acesso negado (ambiente ou plano)", indisponivel: "ZapSign sem resposta" };
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR") : "nenhum evento");

/** Status verificáveis da ZapSign: token, endereço, webhook, último evento e reconciliação (somente leitura). */
export function ZapsignDiagnosticoPainel() {
  const qc = useQueryClient();
  const [verificar, setVerificar] = useState(false);
  const q = useQuery({ queryKey: ["zapsign-diagnostico", verificar], queryFn: () => chamar<Diagnostico>(`diagnostico${verificar ? "?verificar=1" : ""}`) });
  const rec = useMutation({ mutationFn: () => chamar<Reconciliacao>("reconciliar", { method: "POST", body: "{}" }) });
  const d = q.data;
  const linhas: [string, string][] = d ? [
    ["Token no cofre", d.token.noCofre ? `Cadastrado (${d.token.mascarado ?? "oculto"})` : "Ausente"],
    ["Token na ZapSign", `${ROTULO_TOKEN[d.token.verificacao.estado] ?? d.token.verificacao.estado}${d.token.verificacao.http ? ` · HTTP ${d.token.verificacao.http}` : ""}`],
    ["Endereço da ZapSign", `${d.endpoint.endereco} · ${d.endpoint.tipo}${d.endpoint.escritaBloqueada ? " · ESCRITA BLOQUEADA" : ""}`],
    ["Segredo do webhook", d.webhook.segredoConfigurado ? "Configurado" : "Ausente"],
    ["Webhook a cadastrar", d.webhook.urlParaCadastrar],
    ["Último evento recebido", `${data(d.webhook.ultimoEventoEm)}${d.webhook.ultimoEventoTipo ? ` · ${d.webhook.ultimoEventoTipo}` : ""}${d.webhook.ultimoEventoAutentico === false ? " · NÃO autenticado" : ""}`],
    ["Eventos / com erro", `${d.webhook.contaEventos} / ${d.webhook.eventosComErro}`],
    ["Solicitações", Object.entries(d.solicitacoes).map(([k, v]) => `${k}: ${v}`).join(" · ") || "nenhuma"],
  ] : [];
  return (
    <section className="panel-3d rounded-[6px] p-4 space-y-3" aria-label="Diagnóstico da ZapSign" data-testid="painel-zapsign-diagnostico">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black uppercase tracking-widest">ZapSign — status verificável</h3>
        <button type="button" className="btn-3d-soft min-h-10 px-3 text-xs font-black uppercase tracking-widest"
          onClick={() => { if (verificar) void qc.invalidateQueries({ queryKey: ["zapsign-diagnostico"] }); else setVerificar(true); }}>Verificar agora</button>
      </div>
      {q.isLoading && <p className="text-sm">Consultando…</p>}
      {q.isError && (
        <div role="alert" className="panel-3d-sub p-4 flex items-start gap-3 text-red-600">
          <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold">{(q.error as Error).message}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3 gap-2" onClick={() => void q.refetch()}>
              <RefreshCw className="w-4 h-4" /> Tentar novamente
            </Button>
          </div>
        </div>
      )}
      {d && (<>
        <table className="w-full text-xs"><tbody>
          {linhas.map(([k, v]) => <tr key={k} className="border-t"><th scope="row" className="py-1.5 pr-3 text-left font-black uppercase tracking-widest text-muted-foreground w-[38%]">{k}</th><td className="py-1.5">{v}</td></tr>)}
        </tbody></table>
        {d.alertas.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-800">{d.alertas.map((a) => <li key={a}>{a}</li>)}</ul>}
        <p className="text-xs text-muted-foreground">Cadastro do webhook na ZapSign (Configurações, Integrações, API ZapSign, Webhooks): {d.webhook.formatoDoSegredo}</p>
      </>)}
      <div className="border-t pt-3 space-y-2">
        <button type="button" className="btn-3d min-h-10 px-4 text-xs font-black uppercase tracking-widest" disabled={rec.isPending} onClick={() => rec.mutate()}>
          {rec.isPending ? "Consultando a ZapSign…" : "Reconciliar solicitações (somente leitura)"}
        </button>
        <p className="text-xs text-muted-foreground">Compara cada solicitação enviada com o estado real na ZapSign. Não reenvia, não assina, não revoga e não grava nada.</p>
        {rec.isError && <p role="alert" className="text-sm text-destructive">{(rec.error as Error).message}</p>}
        {rec.data && (<div role="status" className="text-sm space-y-1">
          <p><b>{rec.data.analisadas}</b> analisadas: {Object.entries(rec.data.porClassificacao).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
          {rec.data.avisos.map((a) => <p key={a} className="text-amber-800">{a}</p>)}
          <p className="text-muted-foreground">{rec.data.linhas.find((l) => l.causaProvavel)?.causaProvavel}</p>
        </div>)}
      </div>
    </section>
  );
}
