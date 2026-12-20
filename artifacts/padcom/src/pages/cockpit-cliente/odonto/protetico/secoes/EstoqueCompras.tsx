// Estoque e compras: saldo, mínimo e máximo; entrada manual; lista de compras sugerida (calculada no servidor).
import { useState } from "react";
import { PackageOpen, ShoppingCart } from "lucide-react";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import { registrarEntradaEstoque, type ItemEstoque } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, Selo, Vazio, useAcao, type SecaoProps } from "../proteticoUi";

const nome = (i: ItemEstoque) => `${i.item}${i.cor && i.cor !== "—" ? ` ${i.cor}` : ""}`;
const qtd = (n: number) => n.toLocaleString("pt-BR");

function LinhaEntrada({ i, somenteLeitura, empresaRef }: { i: ItemEstoque; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const [v, setV] = useState("");
  const n = Number(v.replace(",", "."));
  const valido = v.trim() !== "" && Number.isFinite(n) && n > 0;
  return (
    <tr data-testid={`item-${i.id}`} data-baixo={i.abaixoDoMinimo} className="border-t border-border/50">
      <td className="p-1.5"><strong>{nome(i)}</strong></td>
      <td className="p-1.5 text-right font-bold"><Numeral>{qtd(i.quantidade)}</Numeral> {i.unidade}</td>
      <td className="p-1.5 text-right"><Numeral>{qtd(i.minimo)}</Numeral></td>
      <td className="p-1.5 text-right">{i.maximo > 0 ? <Numeral>{qtd(i.maximo)}</Numeral> : "—"}</td>
      <td className="p-1.5 text-right"><Valor valor={i.custoCentavos / 100} /></td>
      <td className="p-1.5"><Selo tom={i.abaixoDoMinimo ? "erro" : "ok"}>{i.abaixoDoMinimo ? "Repor" : "Ok"}</Selo></td>
      <td className="p-1.5">
        <div className="flex items-center gap-1">
          <input aria-label={`Entrada de ${nome(i)}`} data-testid={`entrada-${i.id}`} inputMode="decimal" className="field-engraved w-16 px-1.5 py-1 text-xs" value={v} onChange={(e) => setV(e.target.value)} disabled={somenteLeitura || acao.ocupado} />
          <button type="button" data-testid={`registrar-entrada-${i.id}`} className="btn-3d-soft px-2 py-1 text-[10px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || !valido}
            onClick={async () => { if (await acao.rodar(() => registrarEntradaEstoque(i.id, n))) setV(""); }}>Entrada</button>
        </div>
        <Aviso msg={acao.msg} />
      </td>
    </tr>
  );
}

export function EstoqueCompras({ panorama: p, somenteLeitura, empresaRef }: SecaoProps) {
  const compras = p.estoque.filter((i) => i.sugestaoCompra > 0);
  return (
    <div className="flex flex-col gap-3" data-testid="secao-estoque">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Materiais e custos</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Estoque e compras</h2>
        <p className="text-sm text-muted-foreground">Reposição sugerida: até o máximo, ou até o mínimo quando o máximo não estiver definido.</p></div>
      <Cartao titulo={`Materiais (${p.estoque.length})`} icone={<PackageOpen className="h-3.5 w-3.5" />}>
        {p.estoque.length === 0 ? <Vazio>Nenhum material cadastrado.</Vazio> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead><tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <th className="p-1.5">Material</th><th className="p-1.5 text-right">Saldo</th><th className="p-1.5 text-right">Mínimo</th><th className="p-1.5 text-right">Máximo</th><th className="p-1.5 text-right">Custo unitário</th><th className="p-1.5">Situação</th><th className="p-1.5">Registrar entrada</th>
              </tr></thead>
              <tbody>{p.estoque.map((i) => <LinhaEntrada key={i.id} i={i} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />)}</tbody>
            </table>
          </div>
        )}
        {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
      </Cartao>
      <Cartao titulo="Lista de compras sugerida" icone={<ShoppingCart className="h-3.5 w-3.5" />} testid="lista-compras">
        {compras.length === 0 ? <Vazio>Nenhum material abaixo do mínimo. Nada a comprar agora.</Vazio> : (
          <>
            <ul className="flex flex-col gap-1.5">
              {compras.map((i) => (
                <li key={i.id} className="concave-3d flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                  <span><strong>{nome(i)}</strong> <small className="text-muted-foreground">comprar <Numeral>{qtd(i.sugestaoCompra)}</Numeral> {i.unidade}</small></span>
                  <strong><Valor valor={i.custoReposicaoCentavos / 100} /></strong>
                </li>
              ))}
            </ul>
            <p className="flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider"><span>Total estimado</span><span data-testid="total-compras"><Valor valor={compras.reduce((s, i) => s + i.custoReposicaoCentavos, 0) / 100} /></span></p>
          </>
        )}
      </Cartao>
    </div>
  );
}
