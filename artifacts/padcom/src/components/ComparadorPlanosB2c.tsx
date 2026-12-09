import { useMemo, useState } from "react";
import { AlertTriangle, Calculator, CheckCircle2, Info } from "lucide-react";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import {
  EXEMPLOS_CONSUMO_B2C_CENTAVOS,
  PLANOS_B2C_REFERENCIA_APROVADA,
  simularComparadorB2c,
  type ComparadorB2cDatabinds,
  type PlanoB2cEntrada,
} from "@/lib/comparador-planos-economia";

function parseReaisParaCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/^R\$\s*/i, "").replace(/\./g, "").replace(",", ".");
  if (!limpo) return 0;
  const n = Number(limpo);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return null;
  return Math.round(n * 100);
}

function formatarInputReais(centavos: number): string {
  return (centavos / 100).toFixed(2).replace(".", ",");
}

export function ComparadorPlanosB2c({
  planosCatalogo,
  databinds,
}: {
  planosCatalogo?: PlanoB2cEntrada[];
  databinds: ComparadorB2cDatabinds;
}) {
  const valorInicial =
    databinds.flags.usarConsumoRealQuandoDisponivel &&
    databinds.consumoReal30dCentavos != null &&
    databinds.consumoReal30dCentavos > 0
      ? databinds.consumoReal30dCentavos
      : 20_000;

  const [consumoCentavos, setConsumoCentavos] = useState<number>(valorInicial);
  const [entradaTexto, setEntradaTexto] = useState<string>(formatarInputReais(valorInicial));
  const [planoFocadoId, setPlanoFocadoId] = useState<number | null>(null);

  const planosUsados = useMemo<PlanoB2cEntrada[]>(() => {
    if (planosCatalogo && planosCatalogo.length > 0) return planosCatalogo;
    return [...PLANOS_B2C_REFERENCIA_APROVADA];
  }, [planosCatalogo]);

  const resultado = useMemo(
    () =>
      simularComparadorB2c({
        consumoBrutoCentavos: consumoCentavos,
        planos: planosUsados,
        planoAtualId: databinds.planoVigente.id,
      }),
    [consumoCentavos, planosUsados, databinds.planoVigente.id],
  );

  const temBeneficiosCadastrados = planosUsados.some((p) => p.beneficios.length > 0);
  const usandoReferencia = planosUsados.every((p) => p.origemDados === "referencia_aprovada_cenario");

  function aplicarConsumo(centavos: number) {
    const limitado = Math.min(100_000_000, Math.max(0, Math.round(centavos)));
    setConsumoCentavos(limitado);
    setEntradaTexto(formatarInputReais(limitado));
  }

  function aoDigitar(valor: string) {
    setEntradaTexto(valor);
    const parsed = parseReaisParaCentavos(valor);
    if (parsed !== null) setConsumoCentavos(parsed);
  }

  const chipCls = (ativo: boolean) =>
    `min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-black uppercase tracking-wider transition-all ${
      ativo
        ? "bevel-3d ring-2 ring-accent border-2 border-accent text-primary"
        : "concave-3d border border-border/60 text-muted-foreground hover:text-primary"
    }`;

  if (!databinds.flags.comparadorB2cAtivo) return null;

  return (
    <section
      className="panel-3d rounded-xl p-5 space-y-5"
      aria-label="Qual plano vale mais a pena?"
      data-testid="comparador-planos-b2c"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="bevel-3d inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
              <Calculator className="w-3.5 h-3.5 text-accent" /> Qual plano vale mais a pena?
            </h2>
            <span className="concave-3d px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">
              {usandoReferencia ? "CENÁRIO APROVADO DE REFERÊNCIA (SEM PIX)" : "CATÁLOGO AUTORIZADO · PROJEÇÃO"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Simule livremente seu consumo elegível mensal antes dos descontos. Esta simulação não gera cobrança, não usa Pix e não altera seu plano.
          </p>
        </div>

        {/* Estado dos databinds reais (separado da projeção) */}
        <div className="concave-3d rounded-lg px-3 py-2 text-[11px] space-y-0.5 min-w-[210px]">
          <div className="font-black uppercase tracking-wider text-primary text-[10px]">Seus dados reais (extrato)</div>
          {databinds.estado === "carregando" ? (
            <div className="text-muted-foreground">Carregando consumo real…</div>
          ) : databinds.estado === "indisponivel" ? (
            <div className="text-muted-foreground">Extrato indisponível — usando apenas cenário editável.</div>
          ) : (
            <>
              <div>Plano vigente: <strong className="text-primary">{databinds.planoVigente.nome ?? "Sem plano ativo"}</strong></div>
              <div>
                Consumo real 30d:{" "}
                <strong className="text-primary">
                  {databinds.consumoReal30dCentavos != null ? <Valor valor={databinds.consumoReal30dCentavos / 100} /> : "indisponível"}
                </strong>
              </div>
              <div>
                Franquias aprovadas: <strong className="text-primary">{databinds.franquiaAprovadaDisponivel ? "Sim" : "Ainda não aprovadas"}</strong>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Controles: exemplos rápidos editáveis + entrada monetária + slider */}
      <div className="concave-3d rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_220px] gap-4 items-end">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="slider-consumo-b2c" className="font-black uppercase tracking-wider text-primary text-[10px]">
                Consumo mensal elegível antes dos descontos
              </label>
              <span className="font-black text-base text-primary" data-testid="b2c-consumo-exibido">
                <Valor valor={consumoCentavos / 100} />
              </span>
            </div>
            <input
              id="slider-consumo-b2c"
              type="range"
              min={0}
              max={100_000}
              step={500}
              value={Math.min(100_000, consumoCentavos)}
              onChange={(e) => aplicarConsumo(Number(e.target.value))}
              className="w-full accent-[var(--accent)] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
              <span>R$ 0,00</span>
              <span>R$ 200,00 (empate)</span>
              <span>R$ 590,00</span>
              <span>R$ 1.000,00+</span>
            </div>
          </div>

          <div>
            <label htmlFor="input-consumo-b2c" className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">
              Entrada monetária (R$)
            </label>
            <input
              id="input-consumo-b2c"
              type="text"
              inputMode="decimal"
              value={entradaTexto}
              onChange={(e) => aoDigitar(e.target.value)}
              placeholder="Ex.: 590,00"
              className="w-full min-h-[44px] rounded-lg border bg-background px-3 text-sm font-bold text-primary"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mr-1">Exemplos editáveis:</span>
          {EXEMPLOS_CONSUMO_B2C_CENTAVOS.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => aplicarConsumo(ex)}
              className={chipCls(consumoCentavos === ex)}
            >
              <Valor valor={ex / 100} />
            </button>
          ))}
          {databinds.consumoReal30dCentavos != null && databinds.consumoReal30dCentavos > 0 && (
            <button
              type="button"
              onClick={() => aplicarConsumo(databinds.consumoReal30dCentavos!)}
              className={chipCls(consumoCentavos === databinds.consumoReal30dCentavos)}
            >
              Usar meu consumo 30d (<Valor valor={databinds.consumoReal30dCentavos / 100} />)
            </button>
          )}
        </div>
      </div>

      {/* Síntese instantânea do resultado */}
      <div className="panel-3d-sub rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {resultado.empateTotal ? (
            <span>
              <strong>Empate exato em <Valor valor={resultado.menorCustoEntrePlanosCentavos / 100} /></strong>: para consumo bruto de{" "}
              <Valor valor={resultado.consumoBrutoCentavos / 100} /> sem franquias, os quatro planos têm o mesmo custo total.
            </span>
          ) : resultado.semPlanoEhMaisBarato ? (
            <span>
              Para <Valor valor={resultado.consumoBrutoCentavos / 100} /> sem franquia incluída, pagar avulso (sem plano) custa menos; entre os planos, o menor custo é{" "}
              <strong>{resultado.planosMenorCustoNomes.join(" / ")}</strong> (<Valor valor={resultado.menorCustoEntrePlanosCentavos / 100} />).
            </span>
          ) : (
            <span>
              Menor custo projetado entre os planos: <strong>{resultado.planosMenorCustoNomes.join(" / ")}</strong> com total mensal de{" "}
              <strong><Valor valor={resultado.menorCustoEntrePlanosCentavos / 100} /></strong>.
            </span>
          )}
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
          Sem contratação direta pelo simulador
        </span>
      </div>

      {/* Cards dos 4 planos — todos sempre visíveis, moldura destacada no menor custo / selecionado */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {resultado.linhas.map((p) => {
          const destacado = planoFocadoId === p.id || (planoFocadoId === null && p.ehMenorCusto);
          return (
            <button
              key={p.codigo}
              type="button"
              onClick={() => setPlanoFocadoId(p.id)}
              data-testid={`b2c-card-${p.nome.toLowerCase()}`}
              className={`text-left rounded-xl p-4 flex flex-col justify-between gap-3 transition-all ${
                destacado
                  ? "panel-3d ring-2 ring-accent border-2 border-accent"
                  : "concave-3d border border-border/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-black text-primary" style={{ fontFamily: "'EB Garamond', serif" }}>
                  {p.nome}
                </span>
                <span className="bevel-3d px-2 py-0.5 text-[10px] font-black uppercase text-primary">
                  {resultado.empateTotal ? "Empate" : p.ehMenorCusto ? "Menor custo" : p.ehAtual ? "Atual" : `${p.descontoPct}%`}
                </span>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Mensalidade</span>
                  <strong className="text-primary"><Valor valor={p.mensalidadeCentavos / 100} /></strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Desconto elegível</span>
                  <strong className="text-primary"><Numeral>{p.descontoPct}</Numeral>%</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Consumo líquido</span>
                  <strong className="text-primary"><Valor valor={p.consumoLiquidoCentavos / 100} /></strong>
                </div>
              </div>

              <div className="pt-2 border-t border-border/50 space-y-1">
                <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">TOTAL MENSAL PROJETADO</div>
                <div className="text-xl font-black text-primary" data-testid={`b2c-total-${p.nome.toLowerCase()}`}>
                  <Valor valor={p.totalMensalCentavos / 100} />
                </div>
                <div className="text-[11px] font-bold">
                  {p.economiaVsPlanoAtualCentavos >= 0 ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Economia vs atual: <Valor valor={p.economiaVsPlanoAtualCentavos / 100} />
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      Diferença vs atual: +<Valor valor={Math.abs(p.economiaVsPlanoAtualCentavos) / 100} />
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Tabela comparativa rigorosamente alinhada (desktop e mobile com rolagem segura) */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-xs border-separate border-spacing-y-1">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              <th className="concave-3d px-3 py-2">Plano</th>
              <th className="concave-3d px-3 py-2 text-right">Mensalidade</th>
              <th className="concave-3d px-3 py-2 text-right">Desconto</th>
              <th className="concave-3d px-3 py-2 text-right">Consumo líquido</th>
              <th className="concave-3d px-3 py-2 text-right">Total mensal</th>
              <th className="concave-3d px-3 py-2 text-right">Economia vs atual</th>
              {temBeneficiosCadastrados && <th className="concave-3d px-3 py-2">Benefícios cadastrados</th>}
            </tr>
          </thead>
          <tbody>
            {resultado.linhas.map((p) => (
              <tr
                key={p.codigo}
                className={p.ehMenorCusto ? "panel-3d-sub ring-1 ring-accent" : "concave-3d"}
              >
                <td className="px-3 py-2 font-black text-primary">{p.nome}</td>
                <td className="px-3 py-2 text-right"><Valor valor={p.mensalidadeCentavos / 100} /></td>
                <td className="px-3 py-2 text-right"><Numeral>{p.descontoPct}</Numeral>%</td>
                <td className="px-3 py-2 text-right"><Valor valor={p.consumoLiquidoCentavos / 100} /></td>
                <td className="px-3 py-2 text-right font-black text-primary"><Valor valor={p.totalMensalCentavos / 100} /></td>
                <td className="px-3 py-2 text-right font-bold">
                  {p.economiaVsPlanoAtualCentavos >= 0
                    ? <span className="text-emerald-700 dark:text-emerald-400"><Valor valor={p.economiaVsPlanoAtualCentavos / 100} /></span>
                    : <span className="text-muted-foreground">-<Valor valor={Math.abs(p.economiaVsPlanoAtualCentavos) / 100} /></span>}
                </td>
                {temBeneficiosCadastrados && (
                  <td className="px-3 py-2 text-muted-foreground">
                    {p.beneficios.length > 0 ? p.beneficios.join(" · ") : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Aviso explícito de hipótese */}
      <div className="concave-3d rounded-lg p-3 text-[11px] text-muted-foreground flex items-start gap-2">
        {resultado.empateTotal ? (
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        ) : (
          <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
        )}
        <span>{resultado.hipoteseCalculo}</span>
      </div>
    </section>
  );
}
