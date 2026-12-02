/** Lacunas: perguntas reais de clientes que ficaram sem resposta. O médico aceita como apelido de uma orientação já existente. */
import { useCallback, useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Brain } from "lucide-react";
import { BASE, BlockTitle } from "./_shared";

type Lacuna = { pergunta: string; vezes: number; ultimaEm: string; sugestao: { id: number; tema: string; status: string } | null };
type Orientacao = { id: number; tema: string; status: string };

async function chamar(url: string, init?: RequestInit) {
  const h = new Headers(collabAuthHeaders());
  if (init?.body) h.set("content-type", "application/json");
  const r = await fetch(`${BASE}${url}`, { ...init, headers: h });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || `Falha (${r.status}).`);
  return d;
}

export function LacunasAprendizado() {
  const [lacunas, setLacunas] = useState<Lacuna[] | null>(null);
  const [orientacoes, setOrientacoes] = useState<Orientacao[]>([]);
  const [escolha, setEscolha] = useState<Record<string, number>>({});
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState<Record<string, boolean>>({});

  const carregar = useCallback(() => {
    Promise.all([chamar("/api/duvidas-orientacoes/lacunas"), chamar("/api/duvidas-orientacoes")])
      .then(([l, o]) => { setLacunas(l.lacunas); setOrientacoes((o.orientacoes as Orientacao[]).filter((x) => x.status !== "inativa")); setErro(""); })
      .catch((e: Error) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  async function aceitar(l: Lacuna) {
    const id = escolha[l.pergunta] ?? l.sugestao?.id;
    if (!id) return;
    try {
      await chamar(`/api/duvidas-orientacoes/${id}/aliases`, { method: "POST", body: JSON.stringify({ alias: l.pergunta }) });
      setFeito((f) => ({ ...f, [l.pergunta]: true }));
    } catch (e) { setErro((e as Error).message); }
  }

  return (
    <section data-testid="lacunas-aprendizado" className="mt-6">
      <BlockTitle icon={Brain}>Perguntas sem resposta — ensinar a assistente</BlockTitle>
      <p className="mb-2 text-[12px] text-muted-foreground">Perguntas reais de clientes que a assistente não soube responder. Escolha a orientação certa e toque em &quot;Ensinar&quot;. A próxima pergunta igual passa a ser respondida. O texto da orientação não muda.</p>
      {erro && <p className="mb-2 text-[12px] text-red-700" role="alert">{erro}</p>}
      {lacunas && lacunas.length === 0 && <p className="text-[13px]">Nenhuma pergunta sem resposta no momento.</p>}
      <ul className="space-y-2">
        {(lacunas ?? []).map((l) => (
          <li key={l.pergunta} className="rounded-md border p-3 text-[13px]" data-testid="lacuna-item">
            <p className="font-semibold">&ldquo;{l.pergunta}&rdquo; <span className="ml-2 text-[11px] font-normal text-muted-foreground">{l.vezes}x · última em {new Date(l.ultimaEm).toLocaleDateString("pt-BR")}</span></p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                className="min-w-[260px] flex-1 rounded border bg-background px-2 py-1 text-[12px]"
                value={escolha[l.pergunta] ?? l.sugestao?.id ?? ""}
                onChange={(e) => setEscolha((s) => ({ ...s, [l.pergunta]: Number(e.target.value) }))}
                disabled={feito[l.pergunta]}
                aria-label="Orientação que responde esta pergunta"
              >
                <option value="">Escolha a orientação…</option>
                {orientacoes.map((o) => <option key={o.id} value={o.id}>{o.tema}{o.status !== "aprovada" ? " (rascunho)" : ""}</option>)}
              </select>
              <button type="button" className="btn-3d-gold rounded px-3 py-1 text-[12px] font-semibold disabled:opacity-50" disabled={feito[l.pergunta] || !(escolha[l.pergunta] ?? l.sugestao?.id)} onClick={() => aceitar(l)}>
                {feito[l.pergunta] ? "Ensinado" : "Ensinar"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
