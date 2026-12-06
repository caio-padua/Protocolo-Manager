import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Minus, Plus, X } from "lucide-react";
import { Numeral } from "@/components/numeral/Numeral";
import { dataBr } from "../compras/api";
import { V, qtdTxt } from "./componentes";
import { CampoDinheiro } from "./reposicaoCampos";
import { lerAlternativas, moverItens, type ParteMover, type Pedido } from "./reposicaoApi";

const VEREDITO = { ganho: "Ganho", prejuizo: "Prejuízo", igual: "Sem diferença" } as const;

/**
 * Transferência de um item (inteiro ou em parte) ou de todos os itens de um rascunho para outro fornecedor.
 * A conta mostrada vem do servidor, que simula a mesma operação e desfaz: o que aparece é o que será gravado.
 */
export function MoverPainel({ pedido, itemId, onFechar, onFeito, avisar }: {
  pedido: Pedido; itemId: number | null; onFechar: () => void; onFeito: () => void; avisar: (t: string) => void;
}) {
  const item = itemId === null ? null : pedido.itensLista.find((i) => i.id === itemId) ?? null;
  const alt = useQuery({ queryKey: ["rp-alt", pedido.id, pedido.versao], queryFn: () => lerAlternativas(pedido.id) });
  const destinos = (alt.data?.destinos ?? []).filter((d) => (item ? (alt.data?.porItem[item.id] ?? []).some((a) => a.fornecedorId === d.fornecedorId) : d.cobre > 0));
  const [destinoSel, setDestinoSel] = useState<number | null>(null);
  const [cx, setCx] = useState(item?.caixas ?? 0);
  const [freteNovo, setFreteNovo] = useState(0);
  const destino = destinos.find((d) => d.fornecedorId === destinoSel) ?? destinos[0] ?? null;
  const caixasMover = item ? Math.min(Math.max(cx, 1), item.caixas) : 0;
  const parte: ParteMover = item ? [{ id: item.id, caixas: caixasMover }] : "todos";
  const novoRascunho = destino !== null && destino.rascunhoId === null;
  const freteEnvio = novoRascunho ? freteNovo : undefined;

  const sim = useQuery({
    queryKey: ["rp-sim", pedido.id, pedido.versao, destino?.fornecedorId, JSON.stringify(parte), freteEnvio],
    queryFn: () => moverItens(pedido, destino!.fornecedorId, parte, freteEnvio, true),
    enabled: destino !== null, retry: false, staleTime: 0, gcTime: 0,
  });
  const gravar = useMutation({
    mutationFn: () => moverItens(pedido, destino!.fornecedorId, parte, freteEnvio, false),
    onSuccess: (r) => { avisar(`${r.movidos} ${r.movidos === 1 ? "item transferido" : "itens transferidos"} para ${r.destino.fornecedor}`); onFeito(); },
    onError: (e: Error) => avisar(e.message),
  });
  const r = sim.data;
  const precoDestino = item && destino ? alt.data?.porItem[item.id]?.find((a) => a.fornecedorId === destino.fornecedorId) : null;

  return (
    <div className="panel-3d-sub mx-rp-mover" role="group" aria-label="Transferir para outro fornecedor">
      <div className="mx-rp-mover-h">
        <span className="bevel-3d mx-rp-rot">{item ? "Transferir item" : "Transferir todos os itens"}</span>
        <b className="mx-rp-mover-t">{item ? item.descricao : `${pedido.itensLista.length} itens`} <ArrowRight size={14} aria-hidden /> de {pedido.fornecedor}</b>
        <button type="button" className="mx-btn" style={{ height: 28 }} onClick={onFechar} aria-label="Fechar transferência"><X size={13} />Fechar</button>
      </div>
      {alt.isLoading && <p className="mx-note">Procurando fornecedores com preço…</p>}
      {alt.isError && <p className="mx-note mx-note-err" role="alert">{(alt.error as Error).message}</p>}
      {alt.data && destinos.length === 0 && <p className="mx-note">Nenhum outro fornecedor ativo tem preço cadastrado {item ? "para este item" : "para estes itens"}.</p>}
      {destino && (
        <div className="mx-rp-mover-g">
          <div className="mx-fld"><span>Fornecedor de destino</span>
            <div className="mx-well mx-seg mx-rp-dest" role="group" aria-label="Fornecedor de destino">
              {destinos.map((d) => (
                <button key={d.fornecedorId} type="button" aria-pressed={d.fornecedorId === destino.fornecedorId} onClick={() => setDestinoSel(d.fornecedorId)}>
                  {d.fornecedor}{!item && <em> · <Numeral peso={700}>{d.cobre}</Numeral> de <Numeral peso={700}>{d.de}</Numeral></em>}
                </button>))}
            </div>
            <em>{item && precoDestino ? <>Preço da caixa lá: <V c={precoDestino.caixaCentavos} peso={700} className="mx-money mx-m13" /> · preço de <Numeral peso={600}>{dataBr(precoDestino.precoEm)}</Numeral></> : "Itens sem preço no destino ficam onde estão"}</em>
          </div>
          {item && (
            <div className="mx-fld"><span>Quantas caixas transferir</span>
              <div className="mx-well mx-fld-in">
                <button type="button" className="mx-rp-step" aria-label="Menos uma caixa" onClick={() => setCx(Math.max(1, cx - 1))}><Minus size={13} /></button>
                <Numeral peso={800} className="mx-rp-cx">{qtdTxt(caixasMover)}</Numeral><b>de <Numeral peso={700}>{qtdTxt(item.caixas)}</Numeral></b>
                <button type="button" className="mx-rp-step" aria-label="Mais uma caixa" onClick={() => setCx(Math.min(item.caixas, cx + 1))}><Plus size={13} /></button>
                <button type="button" className="mx-adj-go" onClick={() => setCx(Math.max(1, Math.floor(item.caixas / 2)))} disabled={item.caixas < 2}>Metade</button>
                <button type="button" className="mx-adj-go" onClick={() => setCx(item.caixas)}>Todas</button>
              </div>
              <em>O resto fica neste pedido</em>
            </div>
          )}
          <div className="mx-fld"><span>Frete do pedido de destino</span>
            {novoRascunho
              ? <div className="mx-well mx-fld-in"><b>R$</b><CampoDinheiro centavos={freteNovo} onCommit={setFreteNovo} label="Frete do novo pedido de destino em reais" w={104} /></div>
              : <div className="mx-well mx-fld-in"><V c={destino.freteAtualCentavos ?? 0} peso={700} className="mx-money mx-m13" /></div>}
            <em>{novoRascunho ? "Cria um pedido novo; digite o frete dele" : "Pedido já aberto neste fornecedor"}</em>
          </div>
        </div>
      )}
      {destino && (
        <div className="mx-rp-conta" aria-live="polite">
          {sim.isFetching && <span className="mx-note">Calculando…</span>}
          {sim.isError && <span className="mx-note mx-note-err" role="alert">{(sim.error as Error).message}</span>}
          {r && !sim.isFetching && (<>
            <div className="concave-3d mx-rp-cel"><span>Total antes</span><V c={r.antesCentavos} peso={800} className="mx-money" /><em>itens mais fretes</em></div>
            <div className="concave-3d mx-rp-cel"><span>Total depois</span><V c={r.depoisCentavos} peso={800} className="mx-money" /><em>itens mais fretes</em></div>
            <div className="concave-3d mx-rp-cel" data-v={r.veredito}><span>{VEREDITO[r.veredito]}</span><V c={Math.abs(r.diferencaCentavos)} peso={800} className="mx-money" />
              <em>{r.veredito === "ganho" ? "o total geral diminui" : r.veredito === "prejuizo" ? "o total geral aumenta" : "o total geral não muda"}</em></div>
            <div className="concave-3d mx-rp-cel"><span>{r.origem.fornecedor}</span><V c={r.origem.totalCentavos} peso={800} className="mx-money" /><em>{r.origem.cancelado ? "pedido ficaria vazio e seria cancelado" : <><Numeral peso={700}>{r.origem.itens}</Numeral> itens, frete incluído</>}</em></div>
            <div className="concave-3d mx-rp-cel"><span>{r.destino.fornecedor}</span><V c={r.destino.totalCentavos} peso={800} className="mx-money" /><em><Numeral peso={700}>{r.destino.itens}</Numeral> itens, frete incluído</em></div>
          </>)}
        </div>
      )}
      {r && r.naoMovidos.length > 0 && <p className="mx-note mx-note-err">Sem preço no destino, ficam aqui: {r.naoMovidos.map((n) => n.descricao).join("; ")}.</p>}
      {destino && (
        <div className="mx-rp-mover-a">
          <span className="mx-note">Nada é enviado ao fornecedor. A transferência fica registrada no histórico dos dois pedidos.</span>
          <button type="button" className="mx-btn mx-btn-gold" disabled={!r || sim.isFetching || sim.isError || gravar.isPending} onClick={() => gravar.mutate()}>
            <ArrowRight size={15} />{gravar.isPending ? "Transferindo…" : `Confirmar transferência para ${destino.fornecedor}`}
          </button>
        </div>
      )}
    </div>
  );
}
