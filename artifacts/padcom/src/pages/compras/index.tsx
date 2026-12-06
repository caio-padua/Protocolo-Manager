import { useState } from "react";
import { ReposicaoPanel } from "./ReposicaoPanel";
import { PedidosPanel } from "./PedidosPanel";

export default function Compras() {
  const [aba, setAba] = useState<"reposicao" | "pedidos">("reposicao");
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-3 sm:p-6">
      <header className="panel-3d space-y-2 p-4">
        <h1 className="text-xl font-bold uppercase tracking-widest">Compras</h1>
        <p className="text-sm">Reposição pelo estoque mínimo, cotação entre os fornecedores cadastrados e pedido de compra com aprovação. O sistema não envia nada ao fornecedor: o pedido aprovado vira um texto para você copiar.</p>
      </header>
      <div className="grid grid-cols-2 gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={aba === "reposicao"} className={`min-h-11 px-3 text-sm font-bold ${aba === "reposicao" ? "btn-3d" : "btn-3d-soft"}`} onClick={() => setAba("reposicao")}>Reposição e cotação</button>
        <button type="button" role="tab" aria-selected={aba === "pedidos"} className={`min-h-11 px-3 text-sm font-bold ${aba === "pedidos" ? "btn-3d" : "btn-3d-soft"}`} onClick={() => setAba("pedidos")}>Pedidos</button>
      </div>
      {aba === "reposicao" ? <ReposicaoPanel /> : <PedidosPanel />}
    </div>
  );
}
