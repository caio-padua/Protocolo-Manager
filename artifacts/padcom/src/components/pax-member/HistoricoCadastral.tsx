import { useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";

// PAXMED > cliente > Histórico cadastral. Somente leitura; registros antigos nunca são apagados (gatilho de banco).
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Item = { id: number; rotulo: string; anterior: string | null; novo: string | null; origem: string; em: string };

export function HistoricoCadastral({ clientId }: { clientId: number }) {
  const [it, setIt] = useState<Item[] | null>(null); const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    void fetch(`${API}/clients/${clientId}/cadastro-historico`, { headers: collabAuthHeaders() }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!vivo) return; if (!r.ok) setErro(j.error ?? "Falha ao carregar."); else setIt(j.historico); });
    return () => { vivo = false; };
  }, [clientId]);
  return (
    <section className="panel-3d rounded-xl p-4 space-y-3" data-testid="historico-cadastral">
      <h2 className="font-black text-xs uppercase tracking-widest">Histórico cadastral (dados anteriores)</h2>
      <p className="text-xs text-muted-foreground">Cada mudança de nome, e-mail, telefone ou endereço guarda o valor antigo. Não pode ser editado nem apagado.</p>
      <div role="status" className="text-sm text-red-600">{erro}</div>
      {it && it.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma alteração registrada.</p>}
      {it && it.length > 0 && <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="bg-primary/10 text-left text-[10px] uppercase tracking-widest"><th className="p-2">Quando</th><th className="p-2">Campo</th><th className="p-2">Valor anterior</th><th className="p-2">Valor novo</th><th className="p-2">Origem</th></tr></thead>
        <tbody>{it.map((x) => <tr key={x.id} className="border-t"><td className="p-2 whitespace-nowrap">{new Date(x.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td className="p-2 font-bold">{x.rotulo}</td><td className="p-2 break-words">{x.anterior || "—"}</td><td className="p-2 break-words">{x.novo || "—"}</td><td className="p-2">{x.origem}</td></tr>)}</tbody></table></div>}
    </section>
  );
}
