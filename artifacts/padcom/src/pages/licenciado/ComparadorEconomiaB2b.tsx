import { useMemo, useState } from "react";
import { Calculator, Info } from "lucide-react";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import {
  PLANOS_B2B_CATALOGO_REFERENCIA,
  simularComparadorB2b,
  type ComparadorB2bDatabinds,
} from "@/lib/comparador-planos-economia";

/**
 * Subseção B2B em licenciado/index.tsx (visão restrita da clínica):
 * "Comparar planos e módulos / Minha economia".
 *
 * Regras:
 * - NÃO acessa endpoint /catalogo/admin com sessão clínica.
 * - NÃO aplica descontos B2C na clínica.
 * - Preserva identificadores do catálogo (nucleo, operacao, automacao, full) usando nomenclatura visual acordada.
 * - Licenças CAM em rascunho não são somadas como oferta publicada.
 */
export function ComparadorEconomiaB2b({
  databinds,
}: {
  databinds: ComparadorB2bDatabinds;
}) {
  const [consumoTextoCentavos, setConsumoTextoCentavos] = useState<number>(
    databinds.consumoRealMensageriaCentavos ?? 60_000,
  );
  const [modulosAvulsosCentavos, setModulosAvulsosCentavos] = useState<number>(0);
  const [prescritores, setPrescritores] = useState<number>(2);
  const [unidades, setUnidades] = useState<number>(1);
  const [condicao, setCondicao] = useState<"mensal" | "anual_antecipado">("mensal");

  const custoAtualReferencia = useMemo(() => {
    if (databinds.mensalidadeAtualCentavos == null) return null;
    const franq = databinds.franquiaTextoAtualCentavos ?? 0;
    const exc = Math.max(0, consumoTextoCentavos - franq);
    return databinds.mensalidadeAtualCentavos + modulosAvulsosCentavos + exc;
  }, [databinds.mensalidadeAtualCentavos, databinds.franquiaTextoAtualCentavos, consumoTextoCentavos, modulosAvulsosCentavos]);

  const resultados = useMemo(
    () =>
      simularComparadorB2b({
        consumoTextoMensalCentavos: consumoTextoCentavos,
        modulosAvulsosMensalCentavos: modulosAvulsosCentavos,
        prescritoresNecessarios: prescritores,
        unidadesNecessarias: unidades,
        condicao,
        custoAtualReferenciaCentavos: custoAtualReferencia,
      }),
    [consumoTextoCentavos, modulosAvulsosCentavos, prescritores, unidades, condicao, custoAtualReferencia],
  );

  const btnCondCls = (ativo: boolean) =>
    `min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-black uppercase tracking-wider transition-all ${
      ativo
        ? "bevel-3d ring-2 ring-accent border-2 border-accent text-primary"
        : "concave-3d border border-border/60 text-muted-foreground hover:text-primary"
    }`;

  return (
    <section
      className="panel-3d p-4 sm:p-5 space-y-4"
      aria-label="Comparar planos e módulos / Minha economia"
      data-testid="comparador-economia-b2b"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="bevel-3d inline-flex items-center gap-1.5 px-3 py-2 text-xs font-black uppercase tracking-wider text-[#18243a]">
            <Calculator className="w-3.5 h-3.5 text-accent" /> Comparar planos e módulos / Minha economia
          </h2>
          <p className="mt-2 text-xs text-slate-600">
            Simulação local B2B baseada exclusivamente no catálogo comercial da clínica (sem descontos B2C). Valores em proposta/rascunho não constituem oferta vinculante nem cobrança.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setCondicao("mensal")} className={btnCondCls(condicao === "mensal")}>
            Mensal
          </button>
          <button type="button" onClick={() => setCondicao("anual_antecipado")} className={btnCondCls(condicao === "anual_antecipado")}>
            Anual antecipado
          </button>
        </div>
      </div>

      {/* Parâmetros editáveis da clínica */}
      <div className="concave-3d rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <label className="block font-semibold text-slate-700">
          Consumo mensal de texto (R$)
          <input
            type="number"
            min={0}
            step={50}
            value={(consumoTextoCentavos / 100).toFixed(0)}
            onChange={(e) => setConsumoTextoCentavos(Math.max(0, Math.round(Number(e.target.value || 0) * 100)))}
            className="field-engraved mt-1 w-full rounded-[4px] px-3 py-2 text-sm text-slate-900"
          />
        </label>
        <label className="block font-semibold text-slate-700">
          Módulos avulsos (R$/mês)
          <input
            type="number"
            min={0}
            step={50}
            value={(modulosAvulsosCentavos / 100).toFixed(0)}
            onChange={(e) => setModulosAvulsosCentavos(Math.max(0, Math.round(Number(e.target.value || 0) * 100)))}
            className="field-engraved mt-1 w-full rounded-[4px] px-3 py-2 text-sm text-slate-900"
          />
        </label>
        <label className="block font-semibold text-slate-700">
          Prescritores necessários
          <input
            type="number"
            min={1}
            max={50}
            value={prescritores}
            onChange={(e) => setPrescritores(Math.max(1, Math.round(Number(e.target.value || 1))))}
            className="field-engraved mt-1 w-full rounded-[4px] px-3 py-2 text-sm text-slate-900"
          />
        </label>
        <label className="block font-semibold text-slate-700">
          Unidades necessárias
          <input
            type="number"
            min={1}
            max={20}
            value={unidades}
            onChange={(e) => setUnidades(Math.max(1, Math.round(Number(e.target.value || 1))))}
            className="field-engraved mt-1 w-full rounded-[4px] px-3 py-2 text-sm text-slate-900"
          />
        </label>
      </div>

      {/* Tabela comparativa B2B */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] text-xs border-separate border-spacing-y-1">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-500">
              <th className="concave-3d px-2.5 py-2">Plano B2B</th>
              <th className="concave-3d px-2.5 py-2 text-right">Mensalidade</th>
              <th className="concave-3d px-2.5 py-2 text-right">Desc. anual</th>
              <th className="concave-3d px-2.5 py-2 text-right">Prescr. / Unid.</th>
              <th className="concave-3d px-2.5 py-2 text-right">Franquia texto</th>
              <th className="concave-3d px-2.5 py-2 text-right">Excedente + avulsos</th>
              <th className="concave-3d px-2.5 py-2 text-right">Total mensal</th>
              <th className="concave-3d px-2.5 py-2 text-right">Economia vs atual</th>
            </tr>
          </thead>
          <tbody>
            {resultados.map((r) => {
              const ref = PLANOS_B2B_CATALOGO_REFERENCIA.find((x) => x.codigo === r.codigo)!;
              return (
                <tr
                  key={r.codigo}
                  className={r.ehMenorCustoElegivel ? "panel-3d-sub ring-2 ring-accent" : "concave-3d"}
                >
                  <td className="px-2.5 py-2">
                    <div className="font-black text-[#18243a]">{r.nomeVisualAcordado}</div>
                    <div className="text-[10px] text-slate-500">
                      {r.statusCatalogo} · {!r.atendeRequisitos ? "abaixo da capacidade solicitada" : r.ehMenorCustoElegivel ? "menor custo elegível" : "elegível"}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 text-right"><Valor valor={r.mensalidadeComCondicaoCentavos / 100} /></td>
                  <td className="px-2.5 py-2 text-right"><Numeral>{r.descontoAnualAplicadoPct}</Numeral>%</td>
                  <td className="px-2.5 py-2 text-right">
                    <Numeral>{ref.prescritoresIncluidos}</Numeral> / <Numeral>{ref.unidadesIncluidas}</Numeral>
                  </td>
                  <td className="px-2.5 py-2 text-right"><Valor valor={r.franquiaTextoCentavos / 100} /></td>
                  <td className="px-2.5 py-2 text-right"><Valor valor={(r.excedenteTextoCentavos + r.modulosAvulsosCentavos) / 100} /></td>
                  <td className="px-2.5 py-2 text-right font-black text-[#18243a]"><Valor valor={r.custoTotalMensalCentavos / 100} /></td>
                  <td className="px-2.5 py-2 text-right font-bold">
                    {r.economiaVsAtualCentavos === null
                      ? "sem contrato atual"
                      : r.economiaVsAtualCentavos >= 0
                        ? <span className="text-emerald-700"><Valor valor={r.economiaVsAtualCentavos / 100} /></span>
                        : <span className="text-slate-500">-<Valor valor={Math.abs(r.economiaVsAtualCentavos) / 100} /></span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Licenças CAM publicadas e ligações futuras documentadas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="concave-3d rounded-lg p-3 space-y-1">
          <div className="font-black uppercase text-[10px] text-slate-600">Tarifas CAM publicadas para esta clínica</div>
          {databinds.tarifasPublicadas.length > 0 ? (
            databinds.tarifasPublicadas.map((t) => (
              <div key={t.tipoEvento} className="flex justify-between gap-2">
                <span>{t.tipoEvento}</span>
                <strong>{t.valorCentavos == null ? "não informada" : <Valor valor={t.valorCentavos / 100} />}</strong>
              </div>
            ))
          ) : (
            <p className="text-slate-500">Nenhuma tarifa CAM publicada ativa para esta clínica; itens em rascunho não são ofertados aqui.</p>
          )}
        </div>
        <div className="concave-3d rounded-lg p-3 space-y-1">
          <div className="font-black uppercase text-[10px] text-slate-600 flex items-center gap-1">
            <Info className="w-3.5 h-3.5 text-accent" /> Ligações futuras (databinds preparados)
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600">
            {databinds.ligacoesFuturasPendentes.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}
