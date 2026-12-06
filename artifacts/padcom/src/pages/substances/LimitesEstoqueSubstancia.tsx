import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { gravarLimites, lerLimites } from "../matriz-fornecedores/reposicaoApi";

/** Mínimo e máximo de estoque desta substância. Fonte única: a mesma que a Matriz usa para decidir compra. */
export function LimitesEstoqueSubstancia({ substanceId }: { substanceId: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useQuery({ queryKey: ["rp-limites"], queryFn: lerLimites });
  const atual = q.data?.itens.find((s) => s.substanciaId === substanceId);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [gravando, setGravando] = useState(false);
  useEffect(() => { if (atual) { setMin(String(atual.minimo)); setMax(String(atual.maximo)); } }, [atual?.minimo, atual?.maximo, substanceId]);
  const valido = /^\d{1,5}$/.test(min) && /^\d{1,5}$/.test(max);
  const mudou = !!atual && (Number(min) !== atual.minimo || Number(max) !== atual.maximo);
  const salvar = async () => {
    if (!valido) { toast({ title: "Use só números inteiros", variant: "destructive" }); return; }
    if (Number(min) > Number(max)) { toast({ title: "O mínimo não pode ser maior que o máximo", variant: "destructive" }); return; }
    setGravando(true);
    try {
      await gravarLimites(substanceId, Number(min), Number(max));
      await qc.invalidateQueries({ queryKey: ["rp-limites"] });
      await qc.invalidateQueries({ queryKey: ["rp-reposicao"] });
      toast({ title: "Mínimo e máximo gravados" });
    } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); }
    finally { setGravando(false); }
  };
  return (
    <div className="col-span-2 sm:col-span-3" data-testid="limites-estoque-substancia">
      <p className="mb-2 text-xs font-semibold">Estoque mínimo e máximo desta substância</p>
      {q.isError && <p className="text-xs text-red-700" role="alert">{(q.error as Error).message}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-32"><Label className="text-xs">Mínimo (dispara o pedido)</Label>
          <Input inputMode="numeric" value={min} aria-label="Estoque mínimo" disabled={!atual} onChange={(e) => setMin(e.target.value.replace(/\D/g, "").slice(0, 5))} /></div>
        <div className="w-32"><Label className="text-xs">Máximo (alvo do pedido)</Label>
          <Input inputMode="numeric" value={max} aria-label="Estoque máximo" disabled={!atual} onChange={(e) => setMax(e.target.value.replace(/\D/g, "").slice(0, 5))} /></div>
        <button type="button" className="btn-3d px-4 py-2 text-xs font-semibold" disabled={!mudou || gravando} onClick={salvar}>{gravando ? "Gravando…" : "Gravar limites"}</button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Cada substância tem o seu. Padrão quando nunca definido: mínimo 20, máximo 60. Grava na hora, sem precisar do botão Salvar do cadastro.</p>
    </div>
  );
}
