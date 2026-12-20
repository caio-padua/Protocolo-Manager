// Financeiro: valores vindos do servidor (centavos inteiros). Sem custo por ordem nem fiscal nesta etapa (declarado na tela).
import { Numeral, Valor } from "@/components/numeral/Numeral";
import { Cartao, Vazio, type SecaoProps } from "../proteticoUi";

export function Financeiro({ panorama: p }: SecaoProps) {
  const f = p.financeiro;
  const maior = Math.max(1, ...f.porEtapa.map((e) => e.valorCentavos));
  const cards = [
    { r: "Valor total das ordens", v: f.valorTotalCentavos, n: "todas as ordens cadastradas" },
    { r: "Em produção", v: f.valorEmProducaoCentavos, n: "ainda no laboratório" },
    { r: "Pronto para envio", v: f.valorProntoParaEnviarCentavos, n: "na última etapa da esteira" },
    { r: "Reposição sugerida", v: f.custoReposicaoCentavos, n: "materiais abaixo do mínimo" },
  ];
  return (
    <div className="flex flex-col gap-3" data-testid="secao-financeiro">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Valor das ordens</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Financeiro</h2>
        <p className="text-sm text-muted-foreground">Valores de protótipo (simulados). Cobrança, nota fiscal e custo por ordem ainda não existem nesta etapa.</p></div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.r} className="screen-3d flex flex-col gap-1 p-3">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{c.r}</span>
            <b className="text-2xl leading-none"><Valor valor={c.v / 100} /></b>
            <small className="text-[11px] text-muted-foreground">{c.n}</small>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        <Cartao titulo="Valor por etapa" testid="financeiro-etapas">
          <ul className="flex flex-col gap-1.5">
            {f.porEtapa.map((e) => (
              <li key={e.ordem} className="concave-3d flex flex-col gap-1 px-2.5 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2"><span>{e.rotulo} <small className="text-muted-foreground">(<Numeral>{e.ordens}</Numeral>)</small></span><strong><Valor valor={e.valorCentavos / 100} /></strong></div>
                <i className="block h-1 bg-primary/70" style={{ width: `${Math.max(2, (e.valorCentavos / maior) * 100)}%` }} />
              </li>
            ))}
          </ul>
        </Cartao>
        <Cartao titulo="Valor por clínica" testid="financeiro-clinicas">
          {p.clinicas.length === 0 ? <Vazio>Sem ordens ainda.</Vazio> : (
            <ul className="flex flex-col gap-1.5">
              {p.clinicas.map((c) => (
                <li key={c.nome} className="concave-3d flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                  <span>{c.nome} <small className="text-muted-foreground">(<Numeral>{c.ordens}</Numeral>)</small></span><strong><Valor valor={c.valorCentavos / 100} /></strong>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </div>
  );
}
