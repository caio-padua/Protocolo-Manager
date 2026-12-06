import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Star } from "lucide-react";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import { Skeleton } from "@/components/ui/skeleton";
import { chamar, dataBr, TIPO_TXT, type FornecedorCompra, type ItemReposicao, type Tipo } from "./api";

const TIPOS: Tipo[] = ["manipulacao", "injetavel", "sem_tipo"];

export function ReposicaoPanel() {
  const qc = useQueryClient();
  const [aviso, setAviso] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["compras-reposicao"], queryFn: () => chamar<{ itens: ItemReposicao[]; fornecedores: FornecedorCompra[] }>("reposicao") });
  const gerar = useMutation({
    mutationFn: () => chamar<{ pedidos: number[]; itensIncluidos: number; ignorados: unknown[] }>("pedidos/gerar-rascunhos", "POST", {}),
    onSuccess: (r) => {
      setAviso(r.itensIncluidos ? `${r.itensIncluidos} itens entraram em rascunho. Nada foi enviado a fornecedor.` : "Nenhum item novo para incluir (já estão em pedido aberto ou sem oferta).");
      void qc.invalidateQueries({ queryKey: ["compras-reposicao"] }); void qc.invalidateQueries({ queryKey: ["compras-pedidos"] });
    },
    onError: (e: Error) => setAviso(e.message),
  });
  const tipo = useMutation({
    mutationFn: (v: { id: number; tipo: string }) => chamar(`fornecedores/${v.id}/tipo`, "PUT", { tipo: v.tipo }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["compras-reposicao"] }),
    onError: (e: Error) => setAviso(e.message),
  });

  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError) return <div className="panel-3d-sub p-4 text-sm" role="alert">{(q.error as Error).message}</div>;
  const itens = q.data?.itens ?? [];
  const fornecedores = q.data?.fornecedores ?? [];

  return (
    <section className="space-y-4" data-testid="compras-reposicao">
      <div className="panel-3d-sub space-y-3 p-4">
        <div className="bevel-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-widest">Fornecedores: tipo de compra</div>
        <p className="text-sm">Escolha quem é farmácia de manipulação e quem é laboratório de injetáveis. Sem escolha, o fornecedor aparece em "Sem classificação".</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {fornecedores.filter((f) => f.ativo).map((f) => (
            <label key={f.id} className="concave-3d flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 truncate font-semibold">{f.nome}</span>
              <select className="field-engraved h-9 w-56 shrink-0 px-2 text-sm" value={f.tipo ?? ""} aria-label={`Tipo de ${f.nome}`}
                onChange={(e) => e.target.value && tipo.mutate({ id: f.id, tipo: e.target.value })}>
                <option value="" disabled>Sem classificação</option>
                <option value="manipulacao">Farmácia de manipulação</option>
                <option value="injetavel">Laboratório de injetáveis</option>
              </select>
            </label>
          ))}
        </div>
        <Link href="/fornecedores" className="btn-3d-soft inline-block px-3 py-2 text-sm font-semibold">Cadastrar fornecedor novo (exemplo: Healthtech)</Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bevel-3d px-3 py-1 text-xs font-bold uppercase tracking-widest">Reposição sugerida ({itens.length})</div>
        <button type="button" className="btn-3d min-h-11 px-4 text-sm font-bold" disabled={gerar.isPending || !itens.length} onClick={() => gerar.mutate()}>
          Gerar rascunhos de pedido
        </button>
      </div>
      {aviso && <div className="concave-3d px-3 py-2 text-sm" role="status">{aviso}</div>}
      {!itens.length && <div className="panel-3d-sub p-4 text-sm">Nenhum item está abaixo do mínimo. Defina o estoque mínimo no cadastro de Estoque.</div>}

      {itens.map((i) => (
        <article key={i.substanciaId} className="panel-3d-sub space-y-3 p-4">
          <header className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-bold uppercase tracking-wide">{i.nome}</h3>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="concave-3d px-2 py-1">LIVRE <Numeral>{i.estatico}</Numeral></span>
              <span className="concave-3d px-2 py-1">MÍNIMO <Numeral>{i.minimo}</Numeral></span>
              <span className="bevel-3d px-2 py-1 font-bold">REPOR <Numeral>{i.necessidade}</Numeral> un.</span>
              {i.emPedidoAberto && <span className="concave-3d px-2 py-1 font-semibold">JÁ EM PEDIDO ABERTO</span>}
            </div>
          </header>
          {i.semOferta ? (
            <p className="text-sm" role="note">Nenhum fornecedor ativo tem preço cadastrado para este item. Importe a lista do fornecedor na Matriz.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {TIPOS.map((t) => {
                const lista = i.ofertas.filter((o) => o.tipo === t);
                return (
                  <div key={t} className="concave-3d space-y-2 p-3">
                    <div className="text-xs font-bold uppercase tracking-wider">{TIPO_TXT[t]}</div>
                    {!lista.length && <div className="text-xs">Sem oferta</div>}
                    {lista.map((o) => (
                      <div key={`${o.fornecedorId}-${o.varianteId}`} className="flex items-start justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{o.fornecedorNome}</div>
                          <div className="text-xs">{o.descricao} · cx com {o.quantidadeEmbalagem} · preço de {dataBr(o.precoEm)}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {o.menorNoTipo && <Star size={13} aria-label="Menor deste grupo" />}
                            <Valor valor={o.caixaCentavos / 100} />
                          </div>
                          <div className="text-xs">{o.caixasNecessarias} cx{o.menorGeral ? " · MENOR GERAL" : ""}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
