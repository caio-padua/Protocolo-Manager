// Painel de arquivos do cliente (Odontologia → Arquivos). Mostra as 16 categorias de exame do catálogo, cada uma com o próprio campo de envio,
// e as 12 vistas de foto clínica (5 + 3 + 4), cada uma com o próprio campo. Todo botão grava de verdade pelas rotas já existentes
// (exames e fotos clínicas); a clínica vem da sessão, nunca desta tela. Nada é inventado: contagem = o que o servidor devolve.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { examCategories, validateExamFile } from "../exam-catalog";
import { gravarArquivo, listarSalvos, type ExameSalvo } from "../odontoApi";
import { enviarFotoClinica, hojeISO, motivoRecusa, useFotosClinicas } from "../fotos/fotosClinicasApi";

type Aviso = { tom: "ok" | "info" | "erro"; texto: string } | null;
const COR: Record<string, string> = { ok: "text-green-700", info: "text-muted-foreground", erro: "text-red-600" };

function LinhaEnvio({ rotulo, grupo, contagem, aceita, comData, onEnviar, testId }: {
  rotulo: string; grupo: string; contagem: number; aceita: string; comData: boolean; testId: string;
  onEnviar: (arquivo: File, data: string) => Promise<string>;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [data, setData] = useState(hojeISO());
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const enviar = async () => {
    if (!arquivo) { setAviso({ tom: "erro", texto: "Escolha o arquivo primeiro." }); return; }
    setOcupado(true); setAviso(null);
    try { const t = await onEnviar(arquivo, data); setAviso({ tom: "ok", texto: t }); setArquivo(null); if (campo.current) campo.current.value = ""; }
    catch (e) { setAviso({ tom: "erro", texto: e instanceof Error ? e.message : "Não foi possível enviar." }); }
    finally { setOcupado(false); }
  };
  return (
    <li className="bevel-3d grid items-center gap-2 p-2 [grid-template-columns:minmax(10rem,1.3fr)_4.5rem_minmax(8rem,1.6fr)_9rem_8.5rem]" data-testid={testId}>
      <span className="min-w-0"><b className="block break-words text-xs font-black uppercase tracking-wide">{rotulo}</b><small className="text-[10px] text-muted-foreground">{grupo}</small></span>
      <span className="concave-3d flex h-8 items-center justify-center text-xs font-black" aria-label={`${contagem} arquivo(s) gravado(s)`} data-testid={`${testId}-contagem`}>{contagem}</span>
      <input ref={campo} type="file" accept={aceita} className="field-engraved min-w-0 text-[11px]" aria-label={`Arquivo de ${rotulo}`} onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} data-testid={`${testId}-arquivo`} />
      {comData ? <input type="date" className="field-engraved text-[11px]" value={data} max={hojeISO()} aria-label={`Data de ${rotulo}`} onChange={(e) => setData(e.target.value)} /> : <span aria-hidden="true" />}
      <button type="button" className="btn-3d-soft flex items-center justify-center gap-1 px-2 py-1.5 text-xs" disabled={ocupado} onClick={() => void enviar()} data-testid={`${testId}-enviar`}>
        {ocupado ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Upload size={12} aria-hidden="true" />}Enviar
      </button>
      {/* Espaço reservado: a mensagem nunca empurra os campos. */}
      <p className={`col-span-full min-h-[1rem] text-[11px] font-bold ${COR[aviso?.tom ?? "info"]}`} role="status" data-testid={`${testId}-aviso`}>{aviso?.texto ?? "\u00a0"}</p>
    </li>
  );
}

export function PainelArquivosCliente({ clienteId }: { clienteId?: number }) {
  const qc = useQueryClient();
  const [exames, setExames] = useState<ExameSalvo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(() => {
    if (!clienteId) return;
    listarSalvos(clienteId).then((l) => { setExames(l); setErro(null); }).catch((e: Error) => setErro(`Não consegui ler os arquivos gravados: ${e.message}`));
  }, [clienteId]);
  useEffect(() => { setExames(null); recarregar(); }, [recarregar]);
  const fotos = useFotosClinicas(clienteId ?? 0);
  const porCategoria = useMemo(() => { const m = new Map<string, number>(); for (const x of exames ?? []) m.set(x.category, (m.get(x.category) ?? 0) + 1); return m; }, [exames]);
  const porVista = useMemo(() => { const m = new Map<string, number>(); for (const f of fotos.data?.fotos ?? []) m.set(f.vista, (m.get(f.vista) ?? 0) + 1); return m; }, [fotos.data]);

  if (!clienteId) return <div className="panel-3d-sub p-3 text-xs" data-testid="painel-arquivos-sem-cliente">Abra um cliente para enviar arquivos.</div>;

  const enviarExame = (categoria: string) => async (arquivo: File): Promise<string> => {
    const motivo = validateExamFile(arquivo.name, arquivo.size); if (motivo) throw new Error(motivo);
    const r = await gravarArquivo(clienteId, { nome: arquivo.name, bytes: await arquivo.arrayBuffer(), categoria, nomeOrigem: arquivo.name, grupo: crypto.randomUUID() });
    recarregar();
    return r.duplicado ? "Este arquivo já estava gravado. Nada foi duplicado." : "Arquivo gravado no prontuário.";
  };
  const enviarVista = (vista: string) => async (arquivo: File, data: string): Promise<string> => {
    const motivo = motivoRecusa(arquivo, vista, data); if (motivo) throw new Error(motivo);
    const r = await enviarFotoClinica(clienteId, { arquivo, vista, dataFoto: data });
    await qc.invalidateQueries({ queryKey: ["odonto-fotos-clinicas", clienteId] });
    return r.duplicado ? "Esta foto já estava anexada. Nada foi duplicado." : "Foto anexada nesta vista.";
  };
  const grupos = fotos.data?.grupos ?? [];

  return (
    <div className="space-y-3" data-testid="painel-arquivos-cliente">
      {erro && <div role="alert" className="panel-3d-sub p-3 text-xs font-bold text-red-600" data-testid="painel-arquivos-erro">{erro}</div>}
      <section className="panel-3d-sub space-y-2 p-3" aria-label="Categorias de exame">
        <strong className="text-xs uppercase tracking-wide">Exames por categoria ({examCategories.length}) — cada categoria tem o próprio envio</strong>
        <ul className="space-y-2">
          {examCategories.map((c) => (
            <LinhaEnvio key={c.id} testId={`arquivos-cat-${c.id}`} rotulo={c.label} grupo={c.group} contagem={porCategoria.get(c.id) ?? 0}
              aceita=".pdf,.zip,.stl,.ply,.obj,.dcm,.jpg,.jpeg,.png,.webp" comData={false} onEnviar={(a) => enviarExame(c.id)(a)} />
          ))}
        </ul>
      </section>
      <section className="panel-3d-sub space-y-2 p-3" aria-label="Vistas de foto clínica">
        <strong className="text-xs uppercase tracking-wide">Fotos clínicas por vista ({grupos.reduce((s, g) => s + g.vistas.length, 0)}) — cada vista tem o próprio envio</strong>
        {fotos.isLoading && <p className="text-xs" role="status">Carregando as vistas…</p>}
        {fotos.isError && (
          <div role="alert" className="text-xs font-bold text-red-600" data-testid="painel-arquivos-fotos-erro">
            {fotos.error instanceof Error ? fotos.error.message : "Não foi possível carregar as vistas."}
            <button type="button" className="btn-3d-soft ml-2 px-2 py-1 text-xs" onClick={() => void fotos.refetch()}>Tentar novamente</button>
          </div>
        )}
        {grupos.map((g) => (
          <div key={g.id} className="space-y-2">
            <b className="block text-[11px] uppercase tracking-widest text-muted-foreground">{g.rotulo} ({g.vistas.length})</b>
            <ul className="space-y-2">
              {g.vistas.map((v) => <LinhaEnvio key={v.id} testId={`arquivos-vista-${v.id}`} rotulo={v.rotulo} grupo={g.rotulo} contagem={porVista.get(v.id) ?? 0} aceita="image/jpeg,image/png,image/webp" comData onEnviar={enviarVista(v.id)} />)}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
