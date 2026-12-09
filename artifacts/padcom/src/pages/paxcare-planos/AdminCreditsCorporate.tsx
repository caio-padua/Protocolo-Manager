import { useCallback, useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Numeral, Valor } from "@/components/numeral/Numeral";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type PainelAdmin = {
  ambienteAtivo: "teste" | "real";
  producaoBloqueada: boolean;
  motivoBloqueioProducao: string;
  totaisFinanceiros: {
    totalCarteiras: number;
    saldoDisponivelTotalCentavos: number;
    saldoReservadoTotalCentavos: number;
    recargasAntecipadasTotalCentavos: number;
    receitaConsumidaTotalCentavos: number;
    estornosTotalCentavos: number;
  };
  tarifas: {
    id: number;
    codigo_servico: string;
    nome: string;
    categoria: string;
    unidade: string;
    versao: number;
    status: string;
    preco_tabela_centavos: string | number | null;
    custo_estimado_microrreais: string | number | null;
    custo_conciliado_centavos: string | number | null;
    margem_minima_pct: string | number | null;
  }[];
  vozesCamVoice: {
    id: number;
    nome: string;
    genero_vocal: string;
    idioma: string;
    provedor: string | null;
    provider_voice_id: string | null;
    amostra_url: string | null;
    status_verificacao: string;
    ativa: boolean;
  }[];
  licencasB2bRascunhoCatalogo: {
    codigo: string;
    nivel: string;
    nome: string;
    implantacaoCentavos: number;
    mensalidadeCentavos: number;
    aprovacaoCobranca: boolean;
  }[];
  recargasRecentes: {
    id: string;
    conta_id: number;
    entidade_credora_nome: string;
    conta_provedor_ref: string;
    ambiente: string;
    valor_centavos: string | number;
    status: string;
    provedor_cobranca_id: string | null;
    criada_em: string;
  }[];
};

export function AdminCreditsCorporate() {
  const [painel, setPainel] = useState<PainelAdmin | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await fetch(`${BASE}/api/paxcare/credits/admin/painel`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar o painel PAXCARE Credits Corporate.");
      setPainel(j as PainelAdmin);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) {
    return (
      <div className="paxter-alert paxter-alert-amber rounded-xl p-4 text-xs" role="alert">
        {erro}
      </div>
    );
  }
  if (!painel) {
    return <div className="concave-3d rounded-xl h-24 animate-pulse" aria-busy="true" />;
  }

  return (
    <section className="space-y-4" aria-label="PAXCARE Credits Corporate e PAX Finance" data-testid="admin-credits-corporate">
      <div className="panel-3d rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
            PAXCARE Credits · Corporate / PAX Finance
          </h2>
          <span className="concave-3d px-2.5 py-1 text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">
            AMBIENTE: {painel.ambienteAtivo.toUpperCase()} · PRODUÇÃO BLOQUEADA
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{painel.motivoBloqueioProducao}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="concave-3d rounded-lg p-3">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">RECARGAS ANTECIPADAS</span>
            <div className="mt-1 text-lg font-black text-primary"><Valor valor={painel.totaisFinanceiros.recargasAntecipadasTotalCentavos / 100} /></div>
            <span className="text-[10px] text-muted-foreground">Passivo — não é receita consumida</span>
          </div>
          <div className="concave-3d rounded-lg p-3">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">RECEITA CONSUMIDA</span>
            <div className="mt-1 text-lg font-black text-emerald-700 dark:text-emerald-400"><Valor valor={painel.totaisFinanceiros.receitaConsumidaTotalCentavos / 100} /></div>
            <span className="text-[10px] text-muted-foreground">Consumos liquidados</span>
          </div>
          <div className="concave-3d rounded-lg p-3">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">SALDO DISPONÍVEL / RESERVADO</span>
            <div className="mt-1 text-sm font-black text-primary">
              <Valor valor={painel.totaisFinanceiros.saldoDisponivelTotalCentavos / 100} /> / <Valor valor={painel.totaisFinanceiros.saldoReservadoTotalCentavos / 100} />
            </div>
            <span className="text-[10px] text-muted-foreground"><Numeral>{painel.totaisFinanceiros.totalCarteiras}</Numeral> carteiras B2C</span>
          </div>
          <div className="concave-3d rounded-lg p-3">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">ESTORNOS</span>
            <div className="mt-1 text-lg font-black text-primary"><Valor valor={painel.totaisFinanceiros.estornosTotalCentavos / 100} /></div>
            <span className="text-[10px] text-muted-foreground">Reversões auditadas</span>
          </div>
        </div>
      </div>

      {/* Tarifas e custos versionados */}
      <div className="panel-3d rounded-xl p-5 space-y-3">
        <h3 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
          Tarifas, custos estimados vs conciliados e margem mínima
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs border-separate border-spacing-y-1">
            <thead>
              <tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <th className="concave-3d px-2 py-2">Código</th>
                <th className="concave-3d px-2 py-2">Serviço</th>
                <th className="concave-3d px-2 py-2">Status</th>
                <th className="concave-3d px-2 py-2 text-right">Preço tabela</th>
                <th className="concave-3d px-2 py-2 text-right">Custo estimado (µR$)</th>
                <th className="concave-3d px-2 py-2 text-right">Custo conciliado</th>
                <th className="concave-3d px-2 py-2 text-right">Margem mín.</th>
              </tr>
            </thead>
            <tbody>
              {painel.tarifas.map((t) => (
                <tr key={t.id} className="concave-3d">
                  <td className="px-2 py-1.5 font-mono text-[11px]">{t.codigo_servico} v{t.versao}</td>
                  <td className="px-2 py-1.5 font-bold text-primary">{t.nome}</td>
                  <td className="px-2 py-1.5 uppercase text-[10px]">{t.status}</td>
                  <td className="px-2 py-1.5 text-right">{t.preco_tabela_centavos === null ? "não informado" : <Valor valor={Number(t.preco_tabela_centavos) / 100} />}</td>
                  <td className="px-2 py-1.5 text-right">{t.custo_estimado_microrreais === null ? "não informado" : <Numeral>{Number(t.custo_estimado_microrreais)}</Numeral>}</td>
                  <td className="px-2 py-1.5 text-right">{t.custo_conciliado_centavos === null ? "não conciliado" : <Valor valor={Number(t.custo_conciliado_centavos) / 100} />}</td>
                  <td className="px-2 py-1.5 text-right">{t.margem_minima_pct === null ? "—" : `${t.margem_minima_pct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Licenças CAM B2B em rascunho + 9 Vozes CAM Voice */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="panel-3d rounded-xl p-5 space-y-3">
          <h3 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
            Licenças CAM B2B (Rascunho — níveis substitutivos)
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Valores de referência em rascunho; não constituem aprovação de cobrança nem ativação automática.
          </p>
          <div className="space-y-2">
            {painel.licencasB2bRascunhoCatalogo.map((l) => (
              <div key={l.codigo} className="concave-3d rounded-lg px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-black text-primary">{l.nome} <span className="font-mono text-[10px] text-muted-foreground">({l.codigo})</span></div>
                  <div className="text-[11px] text-muted-foreground">
                    Implantação: <Valor valor={l.implantacaoCentavos / 100} /> · Mensalidade: <Valor valor={l.mensalidadeCentavos / 100} />
                  </div>
                </div>
                <span className="bevel-3d px-2 py-0.5 text-[10px] font-black uppercase text-amber-700">Rascunho</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel-3d rounded-xl p-5 space-y-3">
          <h3 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
            Catálogo das 9 vozes CAM Voice (IDs verificados no provedor)
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Nenhum identificador de voz ou amostra é inventado; ativação exige ID real verificado no provedor.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {painel.vozesCamVoice.map((v) => (
              <div key={v.id} className="concave-3d rounded-lg px-3 py-2 text-xs space-y-0.5">
                <div className="font-black text-primary">{v.nome}</div>
                <div className="text-[10px] text-muted-foreground uppercase">{v.genero_vocal} · {v.idioma}</div>
                <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                  {v.provider_voice_id ? `ID: ${v.provider_voice_id}` : "Pendente verificação"}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
