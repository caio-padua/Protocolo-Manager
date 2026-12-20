// Financeiro: valores vindos do servidor (centavos inteiros), só quando o módulo está contratado e o perfil tem permissão.
import { Numeral } from "@/components/numeral/Numeral";
import { Cartao, ValorOuBloqueio, Vazio, type SecaoProps } from "../proteticoUi";

export function Financeiro({ panorama: p }: SecaoProps) {
  const f = p.financeiro;
  if (!f) return <div data-testid="secao-financeiro"><Vazio>Valores indisponíveis para este perfil.</Vazio></div>;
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
        <p className="text-sm text-muted-foreground">Valor total, em produção e pronto para envio, por etapa e por clínica.</p></div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.r} className="screen-3d flex flex-col gap-1 p-3">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{c.r}</span>
            <b className="text-2xl leading-none"><ValorOuBloqueio centavos={c.v} /></b>
            <small className="text-[11px] text-muted-foreground">{c.n}</small>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        <Cartao titulo="Valor por etapa" testid="financeiro-etapas">
          <ul className="flex flex-col gap-1.5">
            {f.porEtapa.map((e) => (
              <li key={e.ordem} className="concave-3d flex flex-col gap-1 px-2.5 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2"><span>{e.rotulo} <small className="text-muted-foreground">(<Numeral>{e.ordens}</Numeral>)</small></span><strong><ValorOuBloqueio centavos={e.valorCentavos} /></strong></div>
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
                  <span>{c.nome} <small className="text-muted-foreground">(<Numeral>{c.ordens}</Numeral>)</small></span><strong><ValorOuBloqueio centavos={c.valorCentavos} /></strong>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </div>
  );
}
