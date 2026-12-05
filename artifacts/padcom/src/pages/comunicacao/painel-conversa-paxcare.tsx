import { useCallback, useEffect, useState } from "react";
import { api } from "./api-comunicacao";

type Pendente = { clienteId: number; clienteNome: string; pendentes: number; ultima: string };
type Msg = { id: number; autor: "cliente" | "sistema" | "equipe"; texto: string; encaminhada: boolean; criadoEm: string };
const dh = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Caixa da equipe da conversa interna do PaxCare. Só a clínica da sessão; resposta humana, sem IA. */
export function PainelConversaPaxcare() {
  const [itens, setItens] = useState<Pendente[]>([]);
  const [sel, setSel] = useState<Pendente | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  const lista = useCallback(() => api<{ itens: Pendente[] }>("/central-atendimento/conversa-paxcare").then((r) => setItens(r.itens)).catch((e) => setErro(e.message)), []);
  const abrir = useCallback((p: Pendente) => { setSel(p); api<{ mensagens: Msg[] }>(`/central-atendimento/conversa-paxcare/${p.clienteId}`).then((r) => setMsgs(r.mensagens)).catch((e) => setErro(e.message)); }, []);
  useEffect(() => { void lista(); }, [lista]);

  async function responder() {
    if (!sel || !texto.trim() || busy) return;
    setBusy(true); setErro("");
    try {
      await api(`/central-atendimento/conversa-paxcare/${sel.clienteId}/responder`, { method: "POST", body: JSON.stringify({ texto }) });
      setTexto(""); abrir(sel); void lista();
    } catch (e) { setErro((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-3 text-sm md:grid-cols-[16rem_1fr]" data-testid="painel-conversa-paxcare">
      <div className="space-y-1">
        <p className="text-[11px] font-bold uppercase text-muted-foreground">Aguardando a equipe</p>
        {itens.map((p) => (
          <button key={p.clienteId} type="button" onClick={() => abrir(p)} className={`${sel?.clienteId === p.clienteId ? "concave-3d" : "bevel-3d"} flex h-10 w-full items-center justify-between px-3 text-left`}>
            <span className="truncate">{p.clienteNome}</span><span className="text-xs font-bold">{p.pendentes}</span>
          </button>
        ))}
        {!itens.length && <p className="text-xs text-muted-foreground">Nenhuma conversa aguardando.</p>}
      </div>
      <div className="space-y-2">
        {!sel ? <p className="text-xs text-muted-foreground">Escolha uma conversa.</p> : (<>
          <div className="concave-3d max-h-72 space-y-1.5 overflow-y-auto p-3">
            {msgs.map((m) => (
              <p key={m.id} className={m.autor === "cliente" ? "text-right" : ""}>
                <span className="inline-block max-w-[85%] whitespace-pre-wrap rounded-md bg-background/40 px-2 py-1 text-left">{m.texto}</span>
                <span className="block text-[10px] text-muted-foreground">{m.autor === "equipe" ? "Equipe" : m.autor === "sistema" ? "Assistente" : sel.clienteNome} · {dh(m.criadoEm)}{m.encaminhada ? " · encaminhada" : ""}</span>
              </p>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} placeholder="Resposta da equipe" className="concave-3d h-10 min-w-0 flex-1 bg-transparent px-3" />
            <button type="button" onClick={() => void responder()} disabled={busy || !texto.trim()} className="bevel-3d h-10 px-4 font-bold">Responder</button>
          </div>
        </>)}
        {erro && <p className="text-xs text-destructive">{erro}</p>}
      </div>
    </div>
  );
}
