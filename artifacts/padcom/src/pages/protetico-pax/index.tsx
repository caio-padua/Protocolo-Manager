import { useState, type ReactNode } from "react";
import { ArrowRight, Eye } from "lucide-react";
import { Numeral, Percentual, Valor } from "@/components/numeral/Numeral";
import { BotaoTelaCheia } from "@/pages/cockpit-cliente/BotaoTelaCheia";
import { LIMITES, PADROES, horasEMinutos, simular, type EntradaSimulacao } from "@/lib/protetico-pax";

// Protético Pax: apresentação do PAX Odonto 4D ao protético (cara e coroa).
// Simulação local: nada é gravado nem enviado. Os números de tempo vêm do Dr. Caio (30 a 40 min por dente);
// a meta de automação é objetivo do projeto, ainda não medido em caso real.

const campo = "min-h-[44px] w-full rounded-md border bg-background px-3 text-sm";
const rotuloCampo = "text-xs font-black uppercase tracking-widest block";

const lerNumero = (texto: string): number => {
  const n = Number.parseFloat(texto.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

function Duracao({ minutos, className = "" }: { minutos: number; className?: string }) {
  const { horas, minutos: m } = horasEMinutos(minutos);
  return (
    <span className={className} aria-label={`${horas} horas e ${m} minutos`}>
      {horas > 0 && <><Numeral>{horas}</Numeral><span className="text-[0.55em] font-black uppercase tracking-widest opacity-70"> h </span></>}
      <Numeral>{String(m).padStart(horas > 0 ? 2 : 1, "0")}</Numeral><span className="text-[0.55em] font-black uppercase tracking-widest opacity-70"> min</span>
    </span>
  );
}

function Deslizante({ id, rotulo, dica, valor, min, max, onValor, mostra }: { id: string; rotulo: string; dica?: string; valor: number; min: number; max: number; onValor: (n: number) => void; mostra: ReactNode }) {
  return (
    <div className="space-y-1" data-testid={`pp-${id}`}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`pp-${id}-faixa`} className={rotuloCampo}>{rotulo}</label>
        <span className="text-xl text-primary font-black">{mostra}</span>
      </div>
      <input id={`pp-${id}-faixa`} type="range" min={min} max={max} step={1} value={valor} onChange={(e) => onValor(Number(e.target.value))}
        className="concave-3d min-h-[44px] w-full cursor-pointer accent-[hsl(var(--primary))]" />
      {dica && <p className="text-[11px] text-muted-foreground">{dica}</p>}
    </div>
  );
}

function Barra({ rotulo, minutos, maximo, destaque }: { rotulo: string; minutos: number; maximo: number; destaque?: boolean }) {
  const pct = maximo > 0 ? Math.min(100, Math.max(minutos > 0 ? 2 : 0, (minutos / maximo) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{rotulo}</p>
        <Duracao minutos={minutos} className={`text-2xl font-black ${destaque ? "text-emerald-600" : "text-primary"}`} />
      </div>
      <div className="concave-3d h-5 w-full overflow-hidden rounded-md" role="img" aria-label={`${rotulo}: ${Math.round(pct)}% da barra`}>
        <div className={`h-full transition-[width] duration-300 ${destaque ? "bg-emerald-600" : "bg-slate-500"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Cartao({ titulo, children, testid }: { titulo: string; children: ReactNode; testid?: string }) {
  return (
    <div className="panel-3d rounded-xl p-4 space-y-1" data-testid={testid}>
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</p>
      <div className="text-2xl text-primary font-black">{children}</div>
    </div>
  );
}

export default function ProteticoPax() {
  const [lentes, setLentes] = useState(PADROES.lentes);
  const [porDente, setPorDente] = useState(35);
  const [auto, setAuto] = useState(PADROES.automacaoPct);
  const [casos, setCasos] = useState(PADROES.casosPorMes);
  const [hora, setHora] = useState("80,00");
  const [valorLente, setValorLente] = useState("1200,00");
  const [taxa, setTaxa] = useState("5");
  const [interna, setInterna] = useState(false);

  const entrada: EntradaSimulacao = { lentes, minutosPorDente: porDente, automacaoPct: auto, casosPorMes: casos, horaCentavos: Math.round(lerNumero(hora) * 100), lenteCentavos: Math.round(lerNumero(valorLente) * 100), taxaPct: lerNumero(taxa) };
  const r = simular(entrada);

  return (
    <section className="space-y-5" data-testid="protetico-pax">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Protético Pax</h1>
          <p className="text-muted-foreground text-xs mt-1">PAX Odonto 4D: o tempo de desenho que o protético recupera. Mexa nos controles e veja a conta mudar.</p>
        </div>
        <BotaoTelaCheia className="btn-3d-soft min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center" />
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="panel-3d rounded-xl p-4 space-y-4" aria-label="Controles da simulação">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Simulador de tempo do protético</h2>
          <Deslizante id="lentes" rotulo="Lentes no caso" valor={lentes} min={LIMITES.lentes.min} max={LIMITES.lentes.max} onValor={setLentes} mostra={<Numeral>{lentes}</Numeral>} dica="Um sorriso completo costuma ter de 10 a 20 lentes." />
          <Deslizante id="minutos" rotulo="Desenho manual hoje, por dente" valor={porDente} min={LIMITES.minutosPorDente.min} max={LIMITES.minutosPorDente.max} onValor={setPorDente}
            mostra={<Duracao minutos={porDente} />} dica="Faixa informada pelo Dr. Caio: de 30 a 40 minutos por dente." />
          <Deslizante id="automacao" rotulo="Meta de automação do desenho" valor={auto} min={LIMITES.automacaoPct.min} max={LIMITES.automacaoPct.max} onValor={setAuto}
            mostra={<Percentual valor={auto} casas={0} />} dica="Objetivo do projeto, ainda não medido em caso real. Será medido com casos antigos do laboratório." />
          <Deslizante id="casos" rotulo="Casos por mês no laboratório" valor={casos} min={LIMITES.casosPorMes.min} max={LIMITES.casosPorMes.max} onValor={setCasos} mostra={<Numeral>{casos}</Numeral>} />
          <label className={rotuloCampo}>Valor da hora do protético (R$)
            <input aria-label="Valor da hora do protético" inputMode="decimal" className={campo} value={hora} onChange={(e) => setHora(e.target.value)} />
            <span className="text-[11px] font-normal normal-case tracking-normal text-muted-foreground">Valor de exemplo. Troque pelo real.</span>
          </label>
        </div>

        <div className="space-y-4" aria-label="Resultado da simulação">
          <div className="panel-3d rounded-xl p-4 space-y-4">
            <h2 className="text-primary font-black text-sm uppercase tracking-widest">Desenho de um caso de <Numeral>{lentes}</Numeral> lentes</h2>
            <Barra rotulo="Hoje: desenho manual dente por dente" minutos={r.minutosAntes} maximo={r.minutosAntes} />
            <Barra rotulo="Com PAX Odonto: só a conferência" minutos={r.minutosDepois} maximo={r.minutosAntes} destaque />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Cartao titulo="Tempo devolvido por caso" testid="pp-economia-caso"><Duracao minutos={r.minutosEconomizados} /></Cartao>
            <Cartao titulo="Tempo devolvido por mês" testid="pp-economia-mes"><Duracao minutos={r.minutosEconomizadosMes} /></Cartao>
            <Cartao titulo="Vale por mês, na sua hora" testid="pp-valor-mes"><Valor valor={r.economiaCentavosMes / 100} semCentavos /></Cartao>
          </div>
          <p className="text-[11px] text-muted-foreground">
            A conta mede só o trabalho de desenho no computador. Resina, revestimento, injeção e acabamento continuam como hoje.
          </p>
        </div>
      </div>

      <div className="panel-3d rounded-xl p-4 space-y-3" aria-label="Cara e coroa">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Cara e Coroa: um sistema, duas portas (desenho do produto)</h2>
        <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
          <div className="bevel-3d rounded-lg p-4 space-y-2" data-testid="pp-cara">
            <p className="font-black text-primary uppercase tracking-widest text-sm">Cara: PAX Odonto do dentista</p>
            <ul className="text-xs space-y-1 list-disc pl-4">
              <li>Abre a arcada do paciente em 3D e mostra a lente no dente.</li>
              <li>Monta o orçamento com implante e lente.</li>
              <li>Gera o STL fechado de cada peça.</li>
            </ul>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 text-center">
            <ArrowRight className="h-6 w-6 text-primary rotate-90 md:rotate-0" aria-hidden="true" />
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Pedido com STL</p>
          </div>
          <div className="bevel-3d rounded-lg p-4 space-y-2" data-testid="pp-coroa">
            <p className="font-black text-primary uppercase tracking-widest text-sm">Coroa: PAX Odonto do protético</p>
            <ul className="text-xs space-y-1 list-disc pl-4">
              <li>Recebe o pedido de qualquer dentista que use a Cara.</li>
              <li>Confere só os pontos que o sistema marcou como dúvida.</li>
              <li>Acompanha prazo e status de cada peça.</li>
            </ul>
          </div>
        </div>
        <p className="concave-3d rounded-md p-3 text-xs font-bold">Para receber pedidos de dentistas, o laboratório precisa ter a licença Coroa.</p>
      </div>

      <div className="panel-3d rounded-xl p-4 space-y-3" aria-label="Visão do dono">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Visão do dono: receita da plataforma</h2>
          <button type="button" aria-pressed={interna} data-testid="pp-interna" onClick={() => setInterna((v) => !v)}
            className={`min-h-[44px] px-4 inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest ${interna ? "bvl-active btn-3d" : "btn-3d-soft"}`}>
            <Eye className="h-4 w-4" aria-hidden="true" />Visão do dono
          </button>
        </div>
        {interna ? (
          <div className="space-y-3" data-testid="pp-interna-conteudo">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={rotuloCampo}>Valor cobrado por lente (R$)
                <input aria-label="Valor cobrado por lente" inputMode="decimal" className={campo} value={valorLente} onChange={(e) => setValorLente(e.target.value)} />
                <span className="text-[11px] font-normal normal-case tracking-normal text-muted-foreground">Valor de exemplo. Troque pelo real.</span>
              </label>
              <label className={rotuloCampo}>Taxa da plataforma sobre cada lente (%)
                <input aria-label="Taxa da plataforma" inputMode="decimal" className={campo} value={taxa} onChange={(e) => setTaxa(e.target.value)} />
                <span className="text-[11px] font-normal normal-case tracking-normal text-muted-foreground">Percentual ainda a decidir. Pode virar valor fixo por lente.</span>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Cartao titulo="Lentes por mês na Coroa"><Numeral>{r.lentesMes}</Numeral></Cartao>
              <Cartao titulo="Volume que passa por mês"><Valor valor={r.volumeCentavosMes / 100} semCentavos /></Cartao>
              <Cartao titulo="Receita da plataforma por mês" testid="pp-taxa-mes"><Valor valor={r.taxaCentavosMes / 100} semCentavos /></Cartao>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Oculta durante a apresentação ao protético. Aperte o botão para mostrar.</p>
        )}
      </div>
    </section>
  );
}
