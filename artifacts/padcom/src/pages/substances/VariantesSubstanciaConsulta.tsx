import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { COLLAB_EVENT, collabAuthHeaders } from "@/lib/collab-auth";
import { PackageOpen } from "lucide-react";
import { CatalogoSecao } from "./CatalogoLayout";
import { Valor } from "@/components/numeral/Numeral";

const ofertaSchema = z.object({
  id: z.number(), fornecedor: z.string(), quantidadeEmbalagem: z.number(),
  custoUnitarioCentavos: z.number().int(), custoEmbalagemCentavos: z.number().int(),
  documento: z.string(), pagina: z.number(), linha: z.number(),
  embalagemOriginal: z.string(), fonteDataNomeArquivo: z.string().nullable(),
});
const respostaSchema = z.object({ clinica: z.string(), variantes: z.array(z.object({
  id: z.number(), doseTotal: z.string(), forma: z.string(), volumeMl: z.string().nullable(),
  concentracao: z.string().nullable(), composicao: z.string().nullable(), subtipoImplante: z.string().nullable(),
  viasFonte: z.string(), ofertas: z.array(ofertaSchema),
})) });

export type ApresentacaoFonte = z.infer<typeof respostaSchema>["variantes"][number];

export function VariantesSubstanciaConsulta({ substanceId, modo = "ofertas", onAplicar }: {
  substanceId: number; modo?: "apresentacao" | "ofertas"; onAplicar?: (v: ApresentacaoFonte) => void;
}) {
  const [revisaoSessao, setRevisaoSessao] = useState(0);
  const [dados, setDados] = useState<ApresentacaoFonte[] | null>(null);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [aplicada, setAplicada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [clinica, setClinica] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const geracaoSessao = useRef(0);

  useEffect(() => {
    const mudouSessao = () => {
      geracaoSessao.current += 1;
      setDados(null);
      setSelecionada(null);
      setAplicada(false);
      setClinica(null);
      setErro(null);
      setCarregando(true);
      setRevisaoSessao(v => v + 1);
    };
    window.addEventListener(COLLAB_EVENT, mudouSessao);
    window.addEventListener("storage", mudouSessao);
    return () => {
      window.removeEventListener(COLLAB_EVENT, mudouSessao);
      window.removeEventListener("storage", mudouSessao);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const geracao = geracaoSessao.current;
    setDados(null);
    setSelecionada(null);
    setAplicada(false);
    setClinica(null);
    setErro(null);
    setCarregando(true);
    void (async () => {
      try {
        const resposta = await fetch(`/api/substances/${substanceId}/variantes`, {
          headers: collabAuthHeaders(), signal: controller.signal,
        });
        if (!resposta.ok) {
          if (resposta.status === 401) throw new Error("Entre novamente para consultar as ofertas.");
          if (resposta.status === 403) throw new Error("Seu acesso não permite consultar as ofertas desta clínica.");
          throw new Error("A consulta das ofertas está indisponível neste momento.");
        }
        const parsed = respostaSchema.parse(await resposta.json());
        if (controller.signal.aborted || geracao !== geracaoSessao.current) return;
        setClinica(parsed.clinica);
        setDados(parsed.variantes);
        setSelecionada(parsed.variantes.length === 1 ? parsed.variantes[0].id : null);
      } catch (e) {
        if (!controller.signal.aborted && geracao === geracaoSessao.current)
          setErro(e instanceof z.ZodError ? "Os dados das ofertas recebidos são inválidos." : e instanceof Error ? e.message : "Não foi possível consultar as ofertas.");
      } finally {
        if (!controller.signal.aborted && geracao === geracaoSessao.current) setCarregando(false);
      }
    })();
    return () => controller.abort();
  }, [substanceId, revisaoSessao]);

  const atual = dados?.find((v) => v.id === selecionada);
  const apresentacao = modo === "apresentacao";
  return <CatalogoSecao icon={PackageOpen} grupo={apresentacao ? "apresentacao" : "fornecedores"}
    titulo={apresentacao ? "Apresentação da fonte" : "Ofertas por apresentação"}
    descricao={apresentacao ? "Valores registrados nos documentos de origem; não são deduzidos do nome ou da dose clínica." : "Uma apresentação selecionada, uma tabela de ofertas; valores históricos não confirmam preço vigente."}>
    {carregando ? <p role="status" className="text-sm">Consultando a fonte…</p>
      : erro ? <p role="alert" className="text-sm text-destructive">{erro}</p>
      : !dados?.length ? <p className="text-sm text-muted-foreground">Nenhuma apresentação registrada na fonte desta clínica; os campos do cadastro não foram preenchidos por suposição.</p>
      : <div className="space-y-4">
        <label className="block space-y-2">
          <span className="catalogo-rotulo">{apresentacao ? "Apresentação da fonte" : "Apresentação das ofertas"}</span>
          <select aria-label={apresentacao ? "Apresentação da fonte" : "Apresentação das ofertas"} value={selecionada ?? ""} onChange={(e) => { setSelecionada(e.target.value ? Number(e.target.value) : null); setAplicada(false); }}>
            <option value="">Selecione uma apresentação</option>
            {dados.map((v) => <option key={v.id} value={v.id}>{v.doseTotal} · {v.forma}{v.volumeMl ? ` · ${v.volumeMl} mL` : ""}{v.concentracao ? ` · ${v.concentracao}` : ""}</option>)}
          </select>
        </label>
        {atual && apresentacao && <>
          <div className="catalogo-grade grid gap-3">
            {[
              ["Dose na fonte", atual.doseTotal], ["Forma na fonte", atual.forma],
              ["Volume na fonte", atual.volumeMl === null ? null : `${atual.volumeMl} mL`],
              ["Concentração na fonte", atual.concentracao], ["Vias na fonte", atual.viasFonte],
              ...(atual.composicao ? [["Composição na fonte", atual.composicao]] : []),
              ...(atual.subtipoImplante ? [["Tipo de implante na fonte", atual.subtipoImplante]] : []),
            ].map(([rotulo, valor]) => <label key={rotulo} className="block space-y-2"><span className="catalogo-rotulo">{rotulo}</span><input aria-label={rotulo!} value={valor || "Não informado na fonte"} readOnly /></label>)}
          </div>
          {onAplicar && <>
            <button type="button" className="btn-3d-soft min-h-11 px-4 text-xs" onClick={() => { onAplicar(atual); setAplicada(true); }}>Usar dados da fonte no cadastro</button>
            <p className="text-xs text-muted-foreground" role={aplicada ? "status" : undefined}>{aplicada ? "Dados copiados para o formulário; confira e clique em Salvar alterações para gravar." : "Preenche apenas os campos de apresentação disponíveis; não muda dose padrão, posologia ou protocolos."}</p>
          </>}
        </>}
        {atual && !apresentacao && <>
          {atual.ofertas.length ? <div className="overflow-x-auto">
            <table className="w-full text-left text-xs catalogo-ofertas" data-testid="ofertas-fonte">
              <thead><tr>{["Fornecedor", "Embalagem", "Unitário", "Total", "Origem histórica"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
              <tbody>{atual.ofertas.map((o) => <tr key={o.id}>
                <td>{o.fornecedor}</td><td>{o.embalagemOriginal}</td>
                <td><Valor valor={o.custoUnitarioCentavos / 100} /></td><td><Valor valor={o.custoEmbalagemCentavos / 100} /></td>
                <td>{o.documento}<br />Página {o.pagina} · linha {o.linha}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="text-sm">Nenhuma oferta registrada para esta apresentação.</p>}
        </>}
        <p className="text-xs text-muted-foreground">Clínica da sessão: {clinica}. Origem documental preservada; nenhuma oferta foi alterada nesta consulta.</p>
      </div>}
  </CatalogoSecao>;
}
