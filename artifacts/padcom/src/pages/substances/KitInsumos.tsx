import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";

type Item = { insumoId: number; nome: string; quantidade: number; custoUnitarioCentavos: number | null; custoCentavos: number | null; origem: string; estimativa: boolean };
type Preco = { produtoCentavos: number; kitCentavos: number; totalCentavos: number; multiplicador: number } | null;
type Kit = { suprimento?: boolean; personalizado?: boolean; substanciasLigadas?: number; via?: string; itens: Item[]; custoKitCentavos: number; itensSemPreco: number; custoProdutoCentavos: number | null; produtosSemValor?: number; precoTeste: Preco };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...collabAuthHeaders() } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error ?? "Não foi possível concluir a operação.");
  return j as T;
}

/**
 * Kit de insumos. modo "substancia": toggle "É necessário suprimento?" + lista editável.
 * modo "procedimento": herda das substâncias ligadas; só "personalizar" cria kit próprio, sem mexer na substância.
 * O preço de teste é só leitura (produto x4 pelo custo médio + insumos pelo custo); nunca altera preço vigente.
 */
export function KitInsumos({ modo, id }: { modo: "substancia" | "procedimento"; id: number }) {
  const base = `/api/kit-insumos/${modo === "substancia" ? "substancias" : "procedimentos"}/${id}`;
  const qc = useQueryClient();
  const { toast } = useToast();
  const chave = ["kit-insumos", modo, id];
  const q = useQuery({ queryKey: chave, queryFn: () => api<Kit>(base), staleTime: 0 });
  const cat = useQuery({ queryKey: ["kit-insumos-catalogo"], queryFn: () => api<{ insumos: { id: number; nome: string; ativo: boolean }[] }>("/api/insumos") });
  const [edicao, setEdicao] = useState<{ insumoId: number; nome: string; quantidade: string }[] | null>(null);
  const [novo, setNovo] = useState("");
  const [gravando, setGravando] = useState(false);
  useEffect(() => { setEdicao(null); }, [id, modo]);
  const kit = q.data;
  const editavel = modo === "substancia" ? !!kit?.suprimento : !!kit?.personalizado;
  const linhas = edicao ?? (kit?.itens ?? []).map((i) => ({ insumoId: i.insumoId, nome: i.nome, quantidade: String(i.quantidade) }));
  const executar = async (corpo: object, aviso: string) => {
    setGravando(true);
    try { await api<Kit>(base, { method: "PUT", body: JSON.stringify(corpo) }); setEdicao(null); await qc.invalidateQueries({ queryKey: chave }); toast({ title: aviso }); }
    catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); }
    finally { setGravando(false); }
  };
  const itensCorpo = () => linhas.map((l) => ({ insumoId: l.insumoId, quantidade: Number(l.quantidade.replace(",", ".")) }));
  const valido = linhas.every((l) => Number(l.quantidade.replace(",", ".")) > 0);
  const salvar = () => {
    if (!valido) { toast({ title: "Toda quantidade precisa ser maior que zero", variant: "destructive" }); return; }
    return modo === "substancia"
      ? executar({ suprimento: true, itens: itensCorpo() }, "Kit gravado")
      : executar({ personalizado: true, itens: itensCorpo() }, "Kit deste procedimento gravado");
  };
  const mudar = (i: number, quantidade: string) => setEdicao(linhas.map((l, k) => k === i ? { ...l, quantidade: quantidade.replace(/[^\d.,]/g, "").slice(0, 8) } : l));
  const adicionar = () => {
    const ins = cat.data?.insumos.find((x) => String(x.id) === novo);
    if (!ins || linhas.some((l) => l.insumoId === ins.id)) return;
    setEdicao([...linhas, { insumoId: ins.id, nome: ins.nome, quantidade: "1" }]); setNovo("");
  };
  const custoDe = (insumoId: number) => kit?.itens.find((i) => i.insumoId === insumoId);
  return (
    <div className="col-span-2 sm:col-span-3 space-y-3" data-testid={`kit-insumos-${modo}`}>
      {q.isError && <p className="text-xs text-red-700" role="alert">{(q.error as Error).message}</p>}
      {modo === "substancia" ? (
        <div className="flex items-center gap-3">
          <Switch checked={!!kit?.suprimento} disabled={!kit || gravando} aria-label="É necessário suprimento?"
            onCheckedChange={(v) => executar(v ? { suprimento: true, usarPadrao: !(kit?.itens.length) } : { suprimento: false }, v ? "Suprimento ligado" : "Suprimento desligado")} />
          <span className="text-xs font-semibold">É necessário suprimento?</span>
          {kit?.via && <span className="concave-3d px-2 py-0.5 text-[10px] font-black uppercase tracking-widest">Via do kit: {kit.via}</span>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="concave-3d px-2 py-0.5 text-[10px] font-black uppercase tracking-widest">{kit?.personalizado ? "Kit próprio deste procedimento" : "Herdado das substâncias"}</span>
          <button type="button" className="btn-3d-soft px-3 py-1.5 text-xs font-semibold" disabled={!kit || gravando || kit.personalizado}
            onClick={() => executar({ personalizado: true, itens: (kit?.itens ?? []).map((i) => ({ insumoId: i.insumoId, quantidade: i.quantidade })) }, "Kit copiado: agora pode ser editado só aqui")}>Personalizar kit deste procedimento</button>
          <button type="button" className="btn-3d-soft px-3 py-1.5 text-xs font-semibold" disabled={!kit || gravando || !kit.personalizado}
            onClick={() => executar({ personalizado: false }, "Voltou a herdar das substâncias")}>Voltar a herdar</button>
        </div>
      )}
      {modo === "procedimento" && kit && kit.substanciasLigadas === 0 && !kit.personalizado && <p className="text-xs text-muted-foreground">Nenhuma substância ligada: sem kit herdado.</p>}
      <div className="concave-3d divide-y divide-border" aria-label="Insumos necessários">
        {linhas.length === 0 && <p className="p-3 text-xs text-muted-foreground">{modo === "substancia" && !kit?.suprimento ? "Suprimento desligado." : "Nenhum insumo no kit."}</p>}
        {linhas.map((l, i) => {
          const c = custoDe(l.insumoId);
          return (
            <div key={l.insumoId} className="grid grid-cols-[minmax(0,1fr)_5.5rem_6.5rem_5.5rem] items-center gap-2 p-2 text-xs">
              <span className="min-w-0 break-words font-semibold">{l.nome}{c?.estimativa && <span className="ml-1 text-[9px] font-black uppercase text-amber-800">estimativa</span>}</span>
              <Input inputMode="decimal" aria-label={`Quantidade de ${l.nome}`} value={l.quantidade} disabled={!editavel} onChange={(e) => mudar(i, e.target.value)} />
              <span className="text-right tabular-nums">{c?.custoCentavos != null ? <Valor valor={c.custoCentavos / 100} /> : "—"}</span>
              <button type="button" className="btn-3d-soft px-2 py-1 text-[11px] font-semibold" disabled={!editavel} onClick={() => setEdicao(linhas.filter((_, k) => k !== i))}>Retirar</button>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="field-engraved h-9 min-w-0 flex-1 px-2 text-xs" aria-label="Insumo a adicionar" value={novo} disabled={!editavel} onChange={(e) => setNovo(e.target.value)}>
          <option value="">Escolher insumo do catálogo…</option>
          {(cat.data?.insumos ?? []).filter((x) => x.ativo && !linhas.some((l) => l.insumoId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
        <button type="button" className="btn-3d-soft px-3 py-1.5 text-xs font-semibold" disabled={!editavel || !novo} onClick={adicionar}>Adicionar</button>
        {modo === "substancia" && <button type="button" className="btn-3d-soft px-3 py-1.5 text-xs font-semibold" disabled={!kit?.suprimento || gravando}
          onClick={() => executar({ suprimento: true, usarPadrao: true }, "Kit padrão da via aplicado")}>Usar kit padrão</button>}
        <button type="button" className="btn-3d px-4 py-1.5 text-xs font-semibold" disabled={!editavel || gravando || edicao === null} onClick={salvar}>{gravando ? "Gravando…" : "Gravar kit"}</button>
      </div>
      {kit && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Preço de teste">
          {[["Custo do kit (sem margem)", kit.custoKitCentavos], ["Produto (custo médio)", kit.custoProdutoCentavos], ["Produto com 300%", kit.precoTeste?.produtoCentavos ?? null], ["Preço de teste", kit.precoTeste?.totalCentavos ?? null]].map(([r, v]) => (
            <div key={String(r)} className="panel-3d-sub p-2">
              <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">{r}</p>
              <p className="text-sm font-black tabular-nums">{v == null ? "—" : <Valor valor={(v as number) / 100} />}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Simulação: produto com 300% (custo x 4) mais insumos pelo custo. Não altera o preço vigente nem o custo. Valores de insumos marcados "estimativa" ou de teste não são preço de fornecedor.{kit && kit.itensSemPreco > 0 ? ` ${kit.itensSemPreco} insumo(s) sem preço.` : ""}{kit && !kit.precoTeste ? " Sem custo de produto: preço de teste indisponível." : ""}{kit?.produtosSemValor ? ` ${kit.produtosSemValor} substância(s) ligada(s) sem valor.` : ""}</p>
    </div>
  );
}
