// Imagens → Odontologia → Fotos Clínicas. Galeria própria, separada das fotos corporais e das demais especialidades.
// Só mostra o que o servidor devolve para a clínica da sessão; nada é inventado aqui.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  baixarImagemFoto, classificarVistaFoto, dataBR, enviarFotoClinica, hojeISO, motivoRecusa, useFotosClinicas, type FotoClinica, type GrupoFotos,
} from "./fotosClinicasApi";

/** Imagem autenticada com guarda de corrida: resposta de foto ou cliente antigo nunca ocupa o lugar da nova. */
function ImagemFoto({ clientId, fotoId, alt, className }: { clientId: number; fotoId: number; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    let local: string | null = null;
    setUrl(null); setFalhou(false);
    baixarImagemFoto(clientId, fotoId, ctl.signal)
      .then((b) => { if (ctl.signal.aborted) return; local = URL.createObjectURL(b); setUrl(local); })
      .catch(() => { if (!ctl.signal.aborted) setFalhou(true); });
    return () => { ctl.abort(); if (local) URL.revokeObjectURL(local); };
  }, [clientId, fotoId]);
  if (falhou) return <span className="cc-fotos-clin-erro" role="alert">Não foi possível abrir a imagem.</span>;
  if (!url) return <span className="cc-fotos-clin-carregando" aria-label="Carregando imagem"><Loader2 size={16} className="animate-spin" aria-hidden="true" /></span>;
  return <img src={url} alt={alt} className={className} data-testid="foto-clinica-img" />;
}

type Aviso = { tom: "ok" | "info" | "erro"; texto: string } | null;

export function FotosClinicas({ clientId, clienteNome }: { clientId: number; clienteNome: string }) {
  const consulta = useFotosClinicas(clientId);
  const qc = useQueryClient();
  const grupos: GrupoFotos[] = consulta.data?.grupos ?? [];
  const fotos: FotoClinica[] = consulta.data?.fotos ?? [];
  const semVista = consulta.data?.naoClassificadas ?? [];
  const [escolhas, setEscolhas] = useState<Record<number, string>>({});
  const classificar = useCallback(async (id: number) => {
    const v = escolhas[id]; if (!v) { setAviso({ tom: "erro", texto: "Escolha a vista antes de classificar." }); return; }
    try { await classificarVistaFoto(clientId, id, v); await qc.invalidateQueries({ queryKey: ["odonto-fotos-clinicas", clientId] }); setAviso({ tom: "ok", texto: "Vista definida. A foto é a mesma, nada foi duplicado." }); }
    catch (e) { setAviso({ tom: "erro", texto: e instanceof Error ? e.message : "Não foi possível definir a vista." }); }
  }, [escolhas, clientId, qc]);
  const [grupoId, setGrupoId] = useState<string | null>(null);
  const [vista, setVista] = useState("");
  const [data, setData] = useState(hojeISO());
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [aberta, setAberta] = useState<number | null>(null);
  const [escuro, setEscuro] = useState(false);
  const campoArquivo = useRef<HTMLInputElement>(null);

  // Troca de cliente: nada do anterior sobrevive na tela.
  useEffect(() => { setGrupoId(null); setVista(""); setArquivo(null); setAviso(null); setAberta(null); if (campoArquivo.current) campoArquivo.current.value = ""; }, [clientId]);

  const grupoAtivo = grupoId ?? grupos.find((g) => fotos.some((f) => f.grupo === g.id))?.id ?? grupos[0]?.id ?? null;
  const doGrupo = useMemo(() => fotos.filter((f) => f.grupo === grupoAtivo), [fotos, grupoAtivo]);
  const posicao = aberta === null ? -1 : doGrupo.findIndex((f) => f.id === aberta);
  const fotoAberta = posicao >= 0 ? doGrupo[posicao]! : null;

  const enviar = useCallback(async () => {
    const motivo = motivoRecusa(arquivo, vista, data);
    if (motivo) { setAviso({ tom: "erro", texto: motivo }); return; }
    setEnviando(true); setAviso(null);
    try {
      const r = await enviarFotoClinica(clientId, { arquivo: arquivo!, vista, dataFoto: data });
      await qc.invalidateQueries({ queryKey: ["odonto-fotos-clinicas", clientId] });
      const g = grupos.find((x) => x.vistas.some((v) => v.id === vista));
      if (g) setGrupoId(g.id);
      setAviso(r.duplicado
        ? { tom: "info", texto: "Esta foto já estava anexada a este cliente. Nada foi duplicado." }
        : { tom: "ok", texto: "Foto anexada." });
      setArquivo(null); if (campoArquivo.current) campoArquivo.current.value = "";
    } catch (e) {
      setAviso({ tom: "erro", texto: e instanceof Error ? e.message : "Não foi possível anexar a foto." });
    } finally { setEnviando(false); }
  }, [arquivo, vista, data, clientId, qc, grupos]);

  const abrir = (id: number) => { setEscuro(Boolean(document.querySelector(".cc-shell.dark"))); setAberta(id); };
  const mover = (d: number) => { const n = doGrupo[posicao + d]; if (n) setAberta(n.id); };

  if (consulta.isLoading) return <div className="cc-fotos-clin" role="status">Carregando fotos clínicas…</div>;
  if (consulta.isError) {
    return (
      <div className="cc-fotos-clin" role="alert" data-testid="fotos-clinicas-erro">
        <p>{consulta.error instanceof Error ? consulta.error.message : "Não foi possível carregar as fotos clínicas."}</p>
        <button type="button" className="btn-3d-soft cc-fotos-clin-botao" onClick={() => void consulta.refetch()}>Tentar novamente</button>
      </div>
    );
  }

  return (
    <div className="cc-fotos-clin" data-testid="fotos-clinicas">
      <div className="cc-fotos-clin-topo">
        <strong>Fotos Clínicas</strong>
        <span>{fotos.length + semVista.length === 0 ? "Nenhuma foto anexada" : `${fotos.length + semVista.length} ${fotos.length + semVista.length === 1 ? "foto" : "fotos"}${semVista.length ? ` (${semVista.length} sem vista)` : ""}`}</span>
      </div>

      <form noValidate className="panel-3d-sub cc-fotos-clin-form" aria-label="Anexar foto clínica" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <label>
          <span>VISTA</span>
          <select className="field-engraved" value={vista} onChange={(e) => setVista(e.target.value)} data-testid="foto-vista">
            <option value="">Escolha a vista…</option>
            {grupos.map((g) => (
              <optgroup key={g.id} label={g.rotulo}>{g.vistas.map((v) => <option key={v.id} value={v.id}>{v.rotulo}</option>)}</optgroup>
            ))}
          </select>
        </label>
        <label>
          <span>DATA DA FOTO</span>
          <input type="date" className="field-engraved" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} data-testid="foto-data" />
        </label>
        <label className="cc-fotos-clin-arquivo">
          <span>ARQUIVO (JPG, PNG OU WEBP)</span>
          <input ref={campoArquivo} type="file" accept="image/jpeg,image/png,image/webp" className="field-engraved"
            onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} data-testid="foto-arquivo" />
        </label>
        <button type="submit" className="btn-3d-soft cc-fotos-clin-botao" disabled={enviando} data-testid="foto-anexar">
          {enviando ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />} Anexar foto
        </button>
        {/* Espaço reservado: o aviso nunca empurra os campos. */}
        <p className="cc-fotos-clin-aviso" data-tom={aviso?.tom ?? "vazio"} role="status" data-testid="foto-aviso">{aviso?.texto ?? "\u00a0"}</p>
      </form>

      <div className="cc-odonto-imagens-lista" role="group" aria-label="Grupos de fotos clínicas">
        {grupos.map((g) => {
          const n = fotos.filter((f) => f.grupo === g.id).length;
          return (
            <button key={g.id} type="button" className="cc-odonto-sub" data-testid={`foto-grupo-${g.id}`} data-active={g.id === grupoAtivo}
              aria-pressed={g.id === grupoAtivo} onClick={() => setGrupoId(g.id)}>{g.rotulo} ({n})</button>
          );
        })}
      </div>

      {semVista.length > 0 && (
        <section className="panel-3d-sub" data-testid="fotos-nao-classificadas" aria-label="Fotos sem vista definida">
          <strong>NÃO CLASSIFICADAS ({semVista.length})</strong>
          <p className="cc-fotos-clin-aviso">Importadas sem vista confirmada. Nenhuma vista foi presumida: escolha a vista só se a foto mostrar com clareza.</p>
          <ul className="cc-fotos-clin-grade">
            {semVista.map((f) => (
              <li key={f.id} data-testid={`foto-sem-vista-${f.id}`}>
                <div className="cc-fotos-clin-miniatura concave-3d"><ImagemFoto clientId={clientId} fotoId={f.id} alt={`Foto sem vista de ${clienteNome}`} /></div>
                <span className="cc-fotos-clin-legenda"><b>{f.nomeOrigem ?? `Foto ${f.id}`}</b><small>{f.dataFoto ? dataBR(f.dataFoto) : "sem data"}</small></span>
                {f.propostaIa && (
                  <p className="cc-fotos-clin-aviso" data-testid={`foto-proposta-ia-${f.id}`}>
                    <b>IA 1 propõe:</b> {f.propostaIa.vistaRotulo ?? "vista indefinida"} ({f.propostaIa.confianca}%){f.propostaIa.ambigua ? " · ambígua" : ""}{f.propostaIa.alternativa ? ` · alternativa: ${f.propostaIa.alternativa}` : ""}. {f.propostaIa.evidencia}
                  </p>
                )}
                <select className="field-engraved" value={escolhas[f.id] ?? ""} onChange={(e) => setEscolhas((o) => ({ ...o, [f.id]: e.target.value }))} aria-label={`Vista da foto ${f.id}`}>
                  <option value="">Vista…</option>
                  {grupos.map((g) => <optgroup key={g.id} label={g.rotulo}>{g.vistas.map((v) => <option key={v.id} value={v.id}>{v.rotulo}</option>)}</optgroup>)}
                </select>
                <button type="button" className="btn-3d-soft cc-fotos-clin-botao" onClick={() => void classificar(f.id)}>Definir vista</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {doGrupo.length === 0 ? (
        <p className="cc-fotos-clin-vazio" data-testid="fotos-grupo-vazio">Nenhuma foto neste grupo ainda.</p>
      ) : (
        <ul className="cc-fotos-clin-grade" aria-label="Fotos do grupo">
          {doGrupo.map((f) => (
            <li key={f.id}>
              <button type="button" className="cc-fotos-clin-miniatura concave-3d" onClick={() => abrir(f.id)} data-testid={`foto-miniatura-${f.id}`}
                aria-label={`Ampliar ${f.vistaRotulo}, ${dataBR(f.dataFoto)}`}>
                <ImagemFoto clientId={clientId} fotoId={f.id} alt={`${f.vistaRotulo} de ${clienteNome}`} />
              </button>
              <span className="cc-fotos-clin-legenda"><b>{f.vistaRotulo}</b><small>{dataBR(f.dataFoto)}</small></span>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={fotoAberta !== null} onOpenChange={(o) => { if (!o) setAberta(null); }}>
        <DialogContent className={`${escuro ? "dark " : ""}panel-3d cc-fotos-clin-ampliada`} onKeyDown={(e) => { if (e.key === "ArrowLeft") mover(-1); if (e.key === "ArrowRight") mover(1); }}>
          {fotoAberta && (
            <>
              <DialogTitle className="text-base font-black uppercase tracking-wide">{fotoAberta.vistaRotulo}</DialogTitle>
              <DialogDescription className="text-xs">{clienteNome} · {dataBR(fotoAberta.dataFoto)}{fotoAberta.nomeOrigem ? ` · ${fotoAberta.nomeOrigem}` : ""}</DialogDescription>
              <div className="cc-fotos-clin-palco concave-3d">
                <ImagemFoto key={fotoAberta.id} clientId={clientId} fotoId={fotoAberta.id} alt={`${fotoAberta.vistaRotulo} ampliada`} />
              </div>
              <div className="cc-fotos-clin-nav">
                <button type="button" className="btn-3d-soft cc-fotos-clin-botao" disabled={posicao <= 0} onClick={() => mover(-1)} aria-label="Foto anterior"><ChevronLeft size={14} aria-hidden="true" /> Anterior</button>
                <span>{posicao + 1} de {doGrupo.length}</span>
                <button type="button" className="btn-3d-soft cc-fotos-clin-botao" disabled={posicao >= doGrupo.length - 1} onClick={() => mover(1)} aria-label="Próxima foto">Próxima <ChevronRight size={14} aria-hidden="true" /></button>
                <button type="button" className="btn-3d-soft cc-fotos-clin-botao" onClick={() => setAberta(null)}><X size={14} aria-hidden="true" /> Fechar</button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
