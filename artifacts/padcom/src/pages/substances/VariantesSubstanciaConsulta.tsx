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

export function VariantesSubstanciaConsulta({ substanceId }: { substanceId: number }) {
  const [revisaoSessao, setRevisaoSessao] = useState(0);
  const [dados, setDados] = useState<ApresentacaoFonte[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [clinica, setClinica] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const geracaoSessao = useRef(0);

  useEffect(() => {
    const mudouSessao = () => {
      geracaoSessao.current += 1;
      setDados(null);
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
      } catch (e) {
        if (!controller.signal.aborted && geracao === geracaoSessao.current)
          setErro(e instanceof z.ZodError ? "Os dados das ofertas recebidos são inválidos." : e instanceof Error ? e.message : "Não foi possível consultar as ofertas.");
      } finally {
        if (!controller.signal.aborted && geracao === geracaoSessao.current) setCarregando(false);
      }
    })();
    return () => controller.abort();
  }, [substanceId, revisaoSessao]);

  return <CatalogoSecao icon={PackageOpen} grupo="fornecedores"
    titulo="Fornecedores de substâncias / ampolas"
    descricao="Ofertas registradas no catálogo de substâncias, separadas dos fornecedores de insumos; valores históricos não confirmam preço vigente.">
    {carregando ? <p role="status" className="text-sm">Consultando a fonte…</p>
      : erro ? <p role="alert" className="text-sm text-destructive">{erro}</p>
      : !dados?.length ? <p className="text-sm text-muted-foreground">Nenhuma apresentação registrada na fonte desta clínica; os campos do cadastro não foram preenchidos por suposição.</p>
      : <div className="space-y-4">
        {dados.map(atual => <div key={atual.id} className="space-y-3 border-b pb-4">
          <h4 className="text-sm font-semibold">{atual.doseTotal} · {atual.forma}{atual.volumeMl ? ` · ${atual.volumeMl} mL` : ""}</h4>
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
        </div>)}
        <p className="text-xs text-muted-foreground">Clínica da sessão: {clinica}. Origem documental preservada; nenhuma oferta foi alterada nesta consulta.</p>
      </div>}
  </CatalogoSecao>;
}
