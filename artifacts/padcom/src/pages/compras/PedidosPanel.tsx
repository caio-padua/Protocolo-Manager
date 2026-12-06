import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Valor, Numeral } from "@/components/numeral/Numeral";
import { Skeleton } from "@/components/ui/skeleton";
import { chamar, dataBr, STATUS_TXT, type Pedido, type ResumoPedido } from "./api";
import { podeAprovar, quantidadesValidas, rascunhoAlterado } from "./rascunho";

function Detalhe({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["compras-pedido", id], queryFn: () => chamar<Pedido>(`pedidos/${id}`) });
  const [caixas, setCaixas] = useState<Record<number, string>>({});
  const [obs, setObs] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [texto, setTexto] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const p = q.data;
  useEffect(() => {
    if (!p) return;
    setCaixas(Object.fromEntries(p.itensLista.map((i) => [i.id, String(i.caixas)])));
    setObs(p.observacao ?? "");
  }, [p?.versao, p?.id]);
  const atualizar = () => { void qc.invalidateQueries({ queryKey: ["compras-pedido", id] }); aoMudar(); };
  const falha = (e: Error) => { setAviso(e.message); atualizar(); };

  const salvar = useMutation({
    mutationFn: () => chamar<Pedido>(`pedidos/${id}`, "PUT", {
      versao: p!.versao, observacao: obs, itens: p!.itensLista.map((i) => ({ id: i.id, caixas: Number(caixas[i.id]) })),
    }),
    onSuccess: () => { setAviso("Alterações salvas."); atualizar(); }, onError: falha,
  });
  const aprovar = useMutation({
    mutationFn: () => chamar<Pedido>(`pedidos/${id}/aprovar`, "POST", { versao: p!.versao, confirmar: true }),
    onSuccess: () => { setConfirmando(false); setAviso("Pedido aprovado. Nada foi enviado ao fornecedor."); atualizar(); }, onError: falha,
  });
  const cancelar = useMutation({
    mutationFn: () => chamar<Pedido>(`pedidos/${id}/cancelar`, "POST", { versao: p!.versao, motivo: motivo.trim() || undefined }),
    onSuccess: () => { setAviso("Pedido cancelado."); atualizar(); }, onError: falha,
  });
  const receber = useMutation({
    mutationFn: () => chamar<Pedido>(`pedidos/${id}/receber`, "POST", { versao: p!.versao }),
    onSuccess: () => { setAviso("Pedido marcado como recebido. Dê a entrada no Estoque."); atualizar(); }, onError: falha,
  });
  const exportar = useMutation({
    mutationFn: () => chamar<{ texto: string }>(`pedidos/${id}/exportar`, "POST", { versao: p!.versao }),
    onSuccess: (r) => { setTexto(r.texto); atualizar(); }, onError: falha,
  });

  if (q.isLoading) return <Skeleton className="h-24 w-full" />;
  if (q.isError || !p) return <div className="text-sm" role="alert">{(q.error as Error)?.message ?? "Pedido indisponível."}</div>;
  const editavel = p.status === "rascunho";
  const alterado = editavel && rascunhoAlterado(p.itensLista, caixas, p.observacao, obs);
  const validas = quantidadesValidas(p.itensLista, caixas);
  const aprovavel = podeAprovar({ editavel, itens: p.itens, alterado, salvando: salvar.isPending }) && validas;
  return (
    <div className="space-y-3 pt-3">
      <div className="space-y-2">
        {p.itensLista.map((i) => (
          <div key={i.id} className="concave-3d grid grid-cols-[1fr_5rem_8rem] items-center gap-2 px-3 py-2 text-sm">
            <div className="min-w-0"><div className="truncate font-semibold">{i.descricao}</div>
              <div className="text-xs">cx com {i.quantidadeEmbalagem} · preço de {dataBr(i.precoEm)}</div></div>
            {editavel
              ? <input className="field-engraved h-9 px-2 text-right" inputMode="numeric" aria-label={`Caixas de ${i.descricao}`} value={caixas[i.id] ?? ""} onChange={(e) => setCaixas({ ...caixas, [i.id]: e.target.value.replace(/\D/g, "") })} />
              : <span className="text-right"><Numeral>{i.caixas}</Numeral> cx</span>}
            <span className="text-right"><Valor valor={(Number(caixas[i.id] || i.caixas) * i.caixaCentavos) / 100} /></span>
          </div>
        ))}
      </div>
      {editavel && <textarea className="field-engraved w-full p-2 text-sm" rows={2} maxLength={1000} placeholder="Observação para o fornecedor (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />}
      {!editavel && p.observacao && <p className="text-sm">Observação: {p.observacao}</p>}
      {alterado && <div className="concave-3d px-3 py-2 text-sm" role="note">Há alterações não salvas. Clique em "Salvar alterações" antes de aprovar.</div>}
      {aviso && <div className="concave-3d px-3 py-2 text-sm" role="status">{aviso}</div>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button type="button" className="btn-3d-soft min-h-11 px-3 text-sm font-bold" disabled={!editavel || !alterado || !validas || salvar.isPending} onClick={() => salvar.mutate()}>Salvar alterações</button>
        <button type="button" className="btn-3d min-h-11 px-3 text-sm font-bold" disabled={!aprovavel} onClick={() => setConfirmando(true)}>Aprovar pedido</button>
        <button type="button" className="bevel-3d min-h-11 px-3 text-sm font-bold" disabled={!(p.status === "aprovado" || p.status === "exportado") || exportar.isPending} onClick={() => exportar.mutate()}>Exportar texto</button>
        <button type="button" className="btn-3d-soft min-h-11 px-3 text-sm font-bold" disabled={!(p.status === "rascunho" || p.status === "aprovado" || p.status === "exportado") || cancelar.isPending} onClick={() => cancelar.mutate()}>Cancelar pedido</button>
      </div>
      {p.status === "exportado" && (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <input className="field-engraved h-11 px-2 text-sm" placeholder="Motivo para cancelar um pedido já exportado" maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo do cancelamento" />
          <button type="button" className="bevel-3d min-h-11 px-3 text-sm font-bold" disabled={receber.isPending} onClick={() => receber.mutate()}>Marcar como recebido</button>
        </div>
      )}
      <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${confirmando ? "" : "invisible"}`} aria-hidden={!confirmando}>
        <span />
        <button type="button" className="btn-3d min-h-11 px-3 text-sm font-bold" tabIndex={confirmando ? 0 : -1} disabled={aprovar.isPending || !aprovavel} onClick={() => aprovar.mutate()}>Confirmar aprovação</button>
        <span />
        <span />
      </div>
      {texto && (
        <div className="space-y-2">
          <textarea readOnly className="field-engraved w-full p-2 font-mono text-xs" rows={10} value={texto} aria-label="Texto do pedido" />
          <button type="button" className="btn-3d-soft min-h-11 px-3 text-sm font-bold" onClick={() => { void navigator.clipboard?.writeText(texto); setAviso("Texto copiado. Envie ao fornecedor por conta própria."); }}>Copiar texto</button>
        </div>
      )}
    </div>
  );
}

export function PedidosPanel() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState<number | null>(null);
  const q = useQuery({ queryKey: ["compras-pedidos"], queryFn: () => chamar<ResumoPedido[]>("pedidos") });
  if (q.isLoading) return <Skeleton className="h-24 w-full" />;
  if (q.isError) return <div className="panel-3d-sub p-4 text-sm" role="alert">{(q.error as Error).message}</div>;
  const lista = q.data ?? [];
  return (
    <section className="space-y-3" data-testid="compras-pedidos">
      <div className="bevel-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-widest">Pedidos de compra ({lista.length})</div>
      {!lista.length && <div className="panel-3d-sub p-4 text-sm">Nenhum pedido ainda. Gere rascunhos na aba Reposição e cotação.</div>}
      {lista.map((p) => (
        <article key={p.id} className="panel-3d-sub p-3">
          <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={aberto === p.id} onClick={() => setAberto(aberto === p.id ? null : p.id)}>
            <span className="min-w-0"><span className="block truncate font-bold uppercase tracking-wide">Pedido {p.id} · {p.fornecedor}</span>
              <span className="text-xs">{p.itens} itens · criado em {dataBr(p.criadoEm)}</span></span>
            <span className="flex shrink-0 items-center gap-3"><span className="concave-3d w-24 px-2 py-1 text-center text-xs font-bold uppercase">{STATUS_TXT[p.status]}</span><Valor valor={p.totalCentavos / 100} /></span>
          </button>
          {aberto === p.id && <Detalhe id={p.id} aoMudar={() => void qc.invalidateQueries({ queryKey: ["compras-pedidos"] })} />}
        </article>
      ))}
    </section>
  );
}
