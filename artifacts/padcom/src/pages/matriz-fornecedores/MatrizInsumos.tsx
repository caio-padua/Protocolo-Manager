import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { brlC, EditorInsumo, type Insumo } from "@/pages/substances/InsumosPainel";

type M = { fornecedores: { id: number; nome: string; ativo: boolean }[]; linhas: Insumo[] };
async function ler(): Promise<M> {
  const r = await fetch("/api/insumos/matriz", { headers: collabAuthHeaders() });
  if (!r.ok) throw new Error(r.status === 403 ? "Somente o proprietário pode ver esta matriz." : "A matriz de insumos está indisponível.");
  return r.json();
}

/** Cotação de insumos: linhas = insumos agrupados por categoria; colunas = fornecedores; menor preço destacado. */
export function MatrizInsumos() {
  const q = useQuery({ queryKey: ["insumos-matriz"], queryFn: ler });
  const [cat, setCat] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Insumo | null>(null);
  const dados = q.data;
  const grupos = useMemo(() => {
    const t = busca.trim().toLowerCase(); const m = new Map<string, Insumo[]>();
    for (const i of dados?.linhas ?? []) { if (!i.ativo || (cat && i.categoria !== cat) || (t && !`${i.nome} ${i.marcas.join(" ")}`.toLowerCase().includes(t))) continue; m.set(i.categoria, [...(m.get(i.categoria) ?? []), i]); }
    return [...m.entries()];
  }, [dados, cat, busca]);
  if (q.isLoading) return <div className="p-6 text-sm">Carregando a matriz de insumos…</div>;
  if (q.isError || !dados) return <div className="panel-3d m-4 p-4 text-sm" role="alert">{(q.error as Error)?.message ?? "Indisponível."}</div>;
  const cats = [...new Set(dados.linhas.map((i) => i.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const vitorias = new Map<number, number>();
  for (const [, l] of grupos) for (const i of l) { const min = Math.min(...i.ofertas.map((o) => o.custoUnitarioCentavos)); if (i.ofertas.length > 1) i.ofertas.filter((o) => o.custoUnitarioCentavos === min).forEach((o) => vitorias.set(o.fornecedorId, (vitorias.get(o.fornecedorId) ?? 0) + 1)); }
  return (
    <div className="space-y-3 p-2 sm:p-4" data-testid="matriz-insumos">
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-3">
        <input className="concave-3d min-h-10 flex-1 min-w-[200px] px-3 text-sm" placeholder="Buscar insumo ou marca" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar insumo" />
        <button type="button" onClick={() => setCat(null)} className={`min-h-9 px-3 text-[11px] font-black uppercase tracking-widest ${!cat ? "btn-3d" : "btn-3d-soft"}`}>Todas</button>
        {cats.map((c) => <button key={c} type="button" onClick={() => setCat(c)} className={`min-h-9 px-3 text-[11px] font-black uppercase tracking-widest ${cat === c ? "btn-3d" : "btn-3d-soft"}`}>{c}</button>)}
      </div>
      <p className="text-[11px] font-bold uppercase tracking-widest text-amber-800">Preços fictícios de teste. Marca e fornecedor são campos distintos; custo é por unidade.</p>
      {editando && <EditorInsumo insumo={editando} categorias={cats} onFechar={() => setEditando(null)} />}
      <div className="overflow-x-auto panel-3d">
        <table className="w-full border-collapse text-xs">
          <thead><tr className="bg-[#efe3c4] text-[10px] font-black uppercase tracking-widest">
            <th className="sticky left-0 z-10 min-w-[320px] border bg-[#efe3c4] px-2 py-2 text-left">Insumo · unidade</th>
            {dados.fornecedores.map((f) => <th key={f.id} className="min-w-[150px] border px-2 py-2" title={f.nome}>{f.nome}<div className="font-bold normal-case text-muted-foreground">menor preço em {vitorias.get(f.id) ?? 0}</div></th>)}
          </tr></thead>
          <tbody>
            {grupos.map(([c, lista]) => (
              <FragmentoGrupo key={c} titulo={c} n={lista.length} colunas={dados.fornecedores.length + 1}>
                {lista.map((i) => {
                  const min = i.ofertas.length > 1 ? Math.min(...i.ofertas.map((o) => o.custoUnitarioCentavos)) : null;
                  return (
                    <tr key={i.id} data-testid={`matriz-insumo-${i.id}`}>
                      <td className="sticky left-0 z-10 border bg-[#fbf6ea] px-2 py-1.5"><b>{i.nome}</b><br /><span className="text-muted-foreground">{i.subcategoria} · {i.dimensao} · {i.unidade}</span>
                        <button type="button" className="btn-3d-soft mt-2 block min-h-10 px-3" aria-label={`Editar ${i.nome}`} onClick={() => setEditando(i)}>Editar insumo</button>
                      </td>
                      {dados.fornecedores.map((f) => {
                        const o = i.ofertas.find((x) => x.fornecedorId === f.id);
                        if (!o) return <td key={f.id} className="border bg-black/5 px-2 py-1.5 text-center text-muted-foreground">—</td>;
                        const melhor = min !== null && o.custoUnitarioCentavos === min;
                        return <td key={f.id} className={`border px-2 py-1.5 text-center ${melhor ? "bg-emerald-100 font-black text-emerald-900" : ""}`} title={`${o.fonte} · embalagem ${brlC(o.custoEmbalagemCentavos)}`}>
                          {brlC(o.custoUnitarioCentavos)}<div className="text-[10px] font-medium text-muted-foreground">{o.marca ?? "marca a definir"}</div></td>;
                      })}
                    </tr>
                  );
                })}
              </FragmentoGrupo>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
function FragmentoGrupo({ titulo, n, colunas, children }: { titulo: string; n: number; colunas: number; children: React.ReactNode }) {
  return (<><tr><td colSpan={colunas} className="border bg-[#16284a] px-2 py-1 text-[11px] font-black uppercase tracking-widest text-[#f3d98b]">{titulo} · {n}</td></tr>{children}</>);
}
