import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle, FileUp, Loader2, ShieldCheck, Upload } from "lucide-react";
import UploadOdontologico from "./UploadOdontologico";
import LiberarArquivosLaboratorio from "./LiberarArquivosLaboratorio";
import { PainelTermo, ROTULO_RIGOR, type RegraCofre } from "./TermoCofre";

// Upload do PaxCare: ÁREA -> NATUREZA (exame, laudo, documento) -> TIPO. O catálogo vem do servidor (fonte única).
// Todo arquivo passa pela conferência de identidade e pelo termo; o cliente decide quais clínicas veem cada área.
const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const CHAVE_ULTIMA = "paxcare.upload.ultima";

type Tipo = { id: string; rotulo: string; natureza: "exame" | "laudo" | "documento"; pasta: string };
type Area = { id: string; rotulo: string; perfil: "medico" | "odontologico"; bloqueada: boolean; motivo?: string; tipos: Tipo[] };
type Catalogo = { naturezas: Array<{ id: "exame" | "laudo" | "documento"; rotulo: string }>; areas: Area[] };
type Clinica = { empresaId: number; nome: string; origem: boolean };
type Liberado = { empresaId: number; area: string; natureza: string };
type Resultado = { status: "confirmado" | "nao_confirmado" | "sem_arquivo"; motivos: string[]; nomeNoArquivo: string | null; cpfNoArquivo: string | null; nascimentoNoArquivo: string | null };
type Conferencia = { resultado: Resultado; regra: RegraCofre; selo: string | null; bloqueado: boolean; pdfsLidos: string[] };
export type EnvioConcluido = { fileName: string; exameDocumentoId?: number | null; processamento?: "iniciado" | "nao_iniciado" | "nao_aplicavel"; liberadoPara?: number[] };

const REGIOES = ["ABDOME", "CABECA", "COLUNA", "FACE", "FIGADO", "JOELHO", "MAMAS", "MAO", "OMBRO", "PELVE", "PESCOCO", "RINS", "TIREOIDE", "TORAX", "QUADRIL"];
const COM_REGIAO = ["ultrassom", "tomografia", "ressonancia", "densitometria"];
const mascaraData = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 8); return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };
const selectCls = "concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg appearance-none";
const rotuloCls = "block text-primary text-xs font-black uppercase tracking-widest mb-1.5";

function useCofre(token: string) {
  const cab = useMemo<Record<string, string>>(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [clinicas, setClinicas] = useState<Clinica[]>([]);
  const [liberados, setLiberados] = useState<Liberado[]>([]);
  const [erro, setErro] = useState("");
  const recarregarLiberacao = useCallback(async () => {
    const r = await fetch(`${API_BASE}/api/client-portal/cofre/liberacao`, { headers: cab, cache: "no-store" });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Não consegui ler as liberações.");
    setClinicas(d.clinicas); setLiberados(d.liberados);
  }, [cab]);
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/api/client-portal/cofre/catalogo`, { headers: cab });
        const d = await r.json(); if (!r.ok) throw new Error(d.error || "Não consegui ler o catálogo.");
        if (vivo) setCatalogo(d);
        await recarregarLiberacao();
      } catch (e) { if (vivo) setErro((e as Error).message); }
    })();
    return () => { vivo = false; };
  }, [cab, recarregarLiberacao]);
  return { cab, catalogo, clinicas, liberados, erro, recarregarLiberacao };
}

/** Quem pode ver: caixas por clínica. Já vem marcado o que o cliente liberou antes para esta área e natureza (ou a clínica de origem). O lugar é fixo: sem escolha feita, o bloco continua aqui, só orientando. */
function QuemVe({ clinicas, marcadas, setMarcadas, ativo }: { clinicas: Clinica[]; marcadas: number[]; setMarcadas: (v: number[]) => void; ativo: boolean }) {
  return (
    <div id="quem-pode-ver">
      <label className={rotuloCls}>QUEM PODE VER ESTE ENVIO</label>
      {!ativo ? (
        <p className="text-[11px] text-muted-foreground">Escolha a área, a natureza e o tipo no painel de cima. Aqui você marca quais clínicas poderão ver o arquivo.</p>
      ) : clinicas.length === 0 ? (
        <p className="text-sm text-primary">Nenhuma clínica vinculada ao seu cadastro. Só você vê este envio.</p>
      ) : (
        <div className="concave-3d rounded-lg px-4 py-2 space-y-1">
          {clinicas.map((c) => (
            <label key={c.empresaId} className="flex gap-3 items-center cursor-pointer min-h-[44px]">
              <input type="checkbox" className="h-5 w-5" checked={marcadas.includes(c.empresaId)}
                onChange={(e) => setMarcadas(e.target.checked ? [...marcadas, c.empresaId] : marcadas.filter((x) => x !== c.empresaId))} />
              <span className="text-sm text-primary font-semibold">{c.nome}{c.origem ? " (clínica do seu cadastro)" : ""}</span>
            </label>
          ))}
        </div>
      )}
      {ativo && <p className="text-[10px] text-muted-foreground mt-1">Nenhuma marcada = só você vê. Você muda isso a qualquer hora, na grade abaixo.</p>}
    </div>
  );
}

function EnvioGenerico(p: { token: string; cab: Record<string, string>; clienteNome: string; area: Area; tipo: Tipo; libera: number[]; onConcluido: (d: EnvioConcluido) => void; onEnviado: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [regra, setRegra] = useState<RegraCofre | null>(null);
  const [conf, setConf] = useState<Conferencia | null>(null);
  const [aceite, setAceite] = useState(false);
  const [assinatura, setAssinatura] = useState("");
  const [data, setData] = useState("");
  const [regiao, setRegiao] = useState("");
  const [descricao, setDescricao] = useState("");
  const [ocupado, setOcupado] = useState<"" | "conferindo" | "enviando">("");
  const [erro, setErro] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const grupo = useRef(crypto.randomUUID());
  const precisaData = p.tipo.natureza !== "documento";

  useEffect(() => {
    let vivo = true; setRegra(null);
    fetch(`${API_BASE}/api/client-portal/cofre/regra?perfil=${p.area.perfil}`, { headers: p.cab })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Falha ao ler a regra."); if (vivo) setRegra(d); })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [p.area.perfil, p.cab]);

  const conferir = useCallback(async (comAceite: boolean, f: File): Promise<Conferencia> => {
    const fd = new FormData();
    fd.append("perfil", p.area.perfil); fd.append("grupo", grupo.current); fd.append("aceite", String(comAceite));
    if (comAceite && assinatura.trim()) fd.append("assinatura", assinatura.trim());
    fd.append("nomes", JSON.stringify([f.name]));
    if (/\.pdf$/i.test(f.name) && f.size <= 15 * 1024 * 1024) fd.append("pdfs", f, f.name);
    const r = await fetch(`${API_BASE}/api/client-portal/cofre/conferir`, { method: "POST", headers: p.cab, body: fd });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Não consegui conferir a identidade.");
    return d;
  }, [p.area.perfil, p.cab, assinatura]);

  const escolher = async (f: File | null) => {
    setArquivo(f); setConf(null); setErro(""); setAceite(false); grupo.current = crypto.randomUUID();
    if (!f) return;
    setOcupado("conferindo");
    try { setConf(await conferir(false, f)); } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  const enviar = async () => {
    if (!arquivo) return;
    setOcupado("conferindo"); setErro("");
    try {
      const c = await conferir(true, arquivo); setConf(c);
      if (c.bloqueado || !c.selo) { setErro(c.bloqueado ? "Neste nível de conferência a identidade não foi confirmada. Nada foi enviado." : "Conferência sem selo. Nada foi enviado."); return; }
      setOcupado("enviando");
      const fd = new FormData();
      fd.append("file", arquivo); fd.append("token", p.token); fd.append("fileType", p.tipo.id);
      fd.append("area", p.area.id); fd.append("natureza", p.tipo.natureza);
      fd.append("selo", c.selo); fd.append("grupo", grupo.current); fd.append("libera", p.libera.join(","));
      if (data) fd.append("examDate", data);
      if (regiao) fd.append("bodyRegion", regiao);
      if (descricao) fd.append("description", descricao);
      const r = await fetch(`${API_BASE}/api/client-portal/upload`, { method: "POST", body: fd });
      const d = await r.json(); if (!r.ok) { setErro(d.error || "Erro ao enviar."); return; }
      p.onEnviado(); p.onConcluido(d);
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  const exigeAceite = !!regra && !regra.assinado;
  const dataOk = !precisaData || data === "" || data.length === 10;
  const podeEnviar = !!arquivo && !ocupado && dataOk && (!exigeAceite || (aceite && assinatura.trim().length >= 5));

  return (
    <div className="space-y-4">
      {precisaData && (
        <div>
          <label className={rotuloCls}>DATA DO EXAME <span className="text-accent">(DD/MM/AAAA)</span></label>
          <input type="tel" inputMode="numeric" placeholder="Ex: 26/06/2026" value={data} onChange={(e) => setData(mascaraData(e.target.value))}
            className="concave-3d w-full h-12 px-4 text-primary text-lg font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg" />
        </div>
      )}
      {p.area.id === "medicina" && COM_REGIAO.includes(p.tipo.id) && (
        <div>
          <label className={rotuloCls}>REGIÃO DO CORPO <span className="text-muted-foreground">(OPCIONAL)</span></label>
          <select value={regiao} onChange={(e) => setRegiao(e.target.value)} className={selectCls}>
            <option value="">Selecione a região...</option>
            {REGIOES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      )}
      {(p.tipo.id === "outro" || p.tipo.id === "outro_documento") && (
        <div>
          <label className={rotuloCls}>DESCRIÇÃO <span className="text-muted-foreground">(OPCIONAL)</span></label>
          <input type="text" placeholder="Ex: cintilografia miocárdica" value={descricao} onChange={(e) => setDescricao(e.target.value)}
            className="concave-3d w-full h-12 px-4 text-primary text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg" />
        </div>
      )}
      <div>
        <label className={rotuloCls}>ARQUIVO</label>
        <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.doc,.docx" className="hidden" onChange={(e) => void escolher(e.target.files?.[0] ?? null)} />
        <button onClick={() => inputRef.current?.click()} className="concave-3d w-full h-24 rounded-xl flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border hover:border-accent transition-colors">
          {arquivo ? (<><CheckCircle className="w-6 h-6 text-green-500" /><span className="text-primary text-sm font-semibold truncate max-w-[90%]">{arquivo.name}</span><span className="text-muted-foreground text-xs">{(arquivo.size / 1024 / 1024).toFixed(1)} MB — toque para trocar</span></>)
            : (<><Upload className="w-6 h-6 text-muted-foreground" /><span className="text-accent text-sm">Toque para selecionar arquivo</span></>)}
        </button>
      </div>

      {regra && arquivo && (
        <div className="bevel-3d rounded-xl p-4 space-y-1" id="conferencia-identidade">
          <p className="text-primary text-xs font-black uppercase tracking-widest">CONFERÊNCIA DE IDENTIDADE — {ROTULO_RIGOR[regra.rigor]}</p>
          {ocupado === "conferindo" && !conf ? <p className="text-xs text-muted-foreground">Conferindo…</p> : conf ? (<>
            <p className="text-sm text-primary font-semibold">{conf.resultado.status === "confirmado" ? "IDENTIDADE CONFIRMADA" : "NÃO CONFIRMADA"}</p>
            {conf.resultado.motivos.length > 0 && <p className="text-[11px] text-muted-foreground">{conf.resultado.motivos.join(" ")}</p>}
            {conf.bloqueado && <p className="text-red-600 text-xs font-bold">Neste nível, este envio fica bloqueado até a identidade ser confirmada.</p>}
          </>) : null}
        </div>
      )}
      {regra && arquivo && (
        <PainelTermo regra={regra} aceite={aceite} setAceite={setAceite} assinatura={assinatura} setAssinatura={setAssinatura}
          urlPdf={(id) => `${API_BASE}/api/client-portal/cofre/termos/${id}/pdf`} cab={p.cab} />
      )}
      {erro && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3"><AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" /><p className="text-red-600 text-sm">{erro}</p></div>}
      <button onClick={() => void enviar()} disabled={!podeEnviar} className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed">
        {ocupado ? <><Loader2 className="w-5 h-5 animate-spin" /> {ocupado === "enviando" ? "ENVIANDO..." : "CONFERINDO..."}</> : <><Upload className="w-5 h-5" /> ENVIAR ARQUIVO</>}
      </button>
    </div>
  );
}

/** Matriz: para cada clínica, quais áreas e naturezas ela enxerga. Vale na próxima leitura da clínica. */
function MatrizLiberacao({ cab, catalogo, clinicas, liberados, recarregarLiberacao }: { cab: Record<string, string>; catalogo: Catalogo; clinicas: Clinica[]; liberados: Liberado[]; recarregarLiberacao: () => Promise<void> }) {
  const [salvando, setSalvando] = useState("");
  const [falha, setFalha] = useState("");
  const [aberta, setAberta] = useState<number | null>(null);
  const alvo = aberta ?? clinicas[0]?.empresaId ?? null;
  const ligado = (e: number, a: string, n: string) => liberados.some((l) => l.empresaId === e && l.area === a && l.natureza === n);
  const alternar = async (empresaId: number, area: string, natureza: string, liberado: boolean) => {
    const k = `${empresaId}|${area}|${natureza}`; setSalvando(k); setFalha("");
    try {
      const r = await fetch(`${API_BASE}/api/client-portal/cofre/liberacao`, { method: "PUT", headers: { ...cab, "Content-Type": "application/json" }, body: JSON.stringify({ empresaId, area, natureza, liberado }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Não consegui salvar.");
      await recarregarLiberacao();
    } catch (e) { setFalha((e as Error).message); } finally { setSalvando(""); }
  };
  return (
    <div id="liberacao-clinica-area" className="space-y-3">
      <label className={rotuloCls}>LIBERAÇÃO POR CLÍNICA E ÁREA</label>
      <p className="text-[11px] text-muted-foreground">Escolha a clínica e marque o que ela pode ver. Exame de uma área (por exemplo odontologia) não aparece para a equipe de outra área enquanto você não liberar.</p>
      {clinicas.length === 0 ? <p className="text-sm text-primary">Nenhuma clínica vinculada ao seu cadastro.</p> : (<>
        <div className="flex flex-wrap gap-2">
          {clinicas.map((c) => <button key={c.empresaId} onClick={() => setAberta(c.empresaId)} aria-pressed={alvo === c.empresaId} className={`${alvo === c.empresaId ? "btn-3d" : "btn-3d-soft"} h-10 px-3 text-[11px] font-black uppercase`}>{c.nome}</button>)}
        </div>
        {alvo !== null && (
          <div className="space-y-1">
            <div className="grid grid-cols-[1fr_repeat(3,64px)] gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              <span>ÁREA</span>{catalogo.naturezas.map((n) => <span key={n.id} className="text-center">{n.rotulo}</span>)}
            </div>
            {catalogo.areas.filter((a) => !a.bloqueada).map((a) => (
              <div key={a.id} className="grid grid-cols-[1fr_repeat(3,64px)] gap-2 items-center">
                <span className="text-sm text-primary font-semibold">{a.rotulo}</span>
                {catalogo.naturezas.map((n) => {
                  const on = ligado(alvo, a.id, n.id), k = `${alvo}|${a.id}|${n.id}`;
                  return <button key={n.id} disabled={salvando === k} aria-pressed={on} aria-label={`${a.rotulo} ${n.rotulo}`} onClick={() => void alternar(alvo, a.id, n.id, !on)}
                    className={`${on ? "btn-3d" : "btn-3d-soft"} h-10 text-[11px] font-black`}>{salvando === k ? "…" : on ? "SIM" : "NÃO"}</button>;
                })}
              </div>
            ))}
          </div>
        )}
      </>)}
      {falha && <p className="text-red-600 text-xs">{falha}</p>}
    </div>
  );
}

/** Painel de faixa superior padrão do PaxCare: o mesmo molde para os dois painéis da aba. */
function PainelPadrao({ icone, titulo, children }: { icone: React.ReactNode; titulo: string; children: React.ReactNode }) {
  return (
    <div className="panel-3d rounded-xl overflow-hidden">
      <div className="login-card-topbar px-5 py-4 flex items-center gap-3">
        {icone}
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">{titulo}</h2>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export default function UploadCofre({ token, clienteNome, onConcluido }: { token: string; clienteNome: string; onConcluido: (d: EnvioConcluido) => void }) {
  const { cab, catalogo, clinicas, liberados, erro, recarregarLiberacao } = useCofre(token);
  const ultima = useMemo(() => { try { return JSON.parse(localStorage.getItem(CHAVE_ULTIMA) ?? "{}") as { area?: string; natureza?: string }; } catch { return {}; } }, []);
  const [areaId, setAreaId] = useState(ultima.area ?? "");
  const [versaoLab, setVersaoLab] = useState(0);
  const [natureza, setNatureza] = useState<"" | "exame" | "laudo" | "documento">((ultima.natureza as "exame") ?? "");
  const [tipoId, setTipoId] = useState("");
  const [marcadas, setMarcadas] = useState<number[]>([]);

  const area = catalogo?.areas.find((a) => a.id === areaId && !a.bloqueada) ?? null;
  const tipos = area && natureza ? area.tipos.filter((t) => t.natureza === natureza) : [];
  const tipo = tipos.find((t) => t.id === tipoId) ?? (tipos.length === 1 ? tipos[0] : null);
  const trilhaOdonto = area?.id === "odontologia" && natureza === "exame";

  // Padrão das caixas: o que já foi liberado para esta área e natureza; sem histórico, só a clínica do cadastro.
  useEffect(() => {
    if (!area || !natureza) return;
    const ja = clinicas.filter((c) => liberados.some((l) => l.empresaId === c.empresaId && l.area === area.id && l.natureza === natureza)).map((c) => c.empresaId);
    setMarcadas(ja.length ? ja : clinicas.filter((c) => c.origem).map((c) => c.empresaId));
  }, [area?.id, natureza, clinicas, liberados]); // eslint-disable-line react-hooks/exhaustive-deps

  const escolherArea = (id: string) => { setAreaId(id); setTipoId(""); };
  const lembrar = (a: string, n: string) => { try { localStorage.setItem(CHAVE_ULTIMA, JSON.stringify({ area: a, natureza: n })); } catch { /* sem armazenamento: ignora */ } };

  const envioAtivo = !!area && !!natureza && (trilhaOdonto || !!tipo);
  let envio: React.ReactNode;
  if (erro) envio = <p className="text-red-600 text-sm">{erro}</p>;
  else if (!catalogo) envio = <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  else envio = (
    <div className="space-y-4" id="upload-cofre">
      <div>
        <label className={rotuloCls}>ÁREA</label>
        <select value={areaId} onChange={(e) => escolherArea(e.target.value)} className={selectCls}>
          <option value="" disabled>Selecione a área...</option>
          {catalogo.areas.map((a) => <option key={a.id} value={a.id} disabled={a.bloqueada}>{a.rotulo}{a.bloqueada ? " (indisponível)" : ""}</option>)}
        </select>
        {catalogo.areas.find((a) => a.id === areaId)?.bloqueada && <p className="text-[11px] text-red-600 mt-1">{catalogo.areas.find((a) => a.id === areaId)?.motivo}</p>}
      </div>

      {area && (
        <div>
          <label className={rotuloCls}>NATUREZA</label>
          <div className="grid grid-cols-3 gap-2">
            {catalogo.naturezas.map((n) => (
              <button key={n.id} type="button" aria-pressed={natureza === n.id} onClick={() => { setNatureza(n.id); setTipoId(""); lembrar(area.id, n.id); }}
                className={`${natureza === n.id ? "btn-3d" : "btn-3d-soft"} h-12 text-xs font-black uppercase tracking-wider`}>{n.rotulo}</button>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Exame é o resultado; laudo é a interpretação; documento é receita, atestado, pedido ou comprovante.</p>
        </div>
      )}

      {area && natureza && !trilhaOdonto && (
        <div>
          <label className={rotuloCls}>TIPO</label>
          <select value={tipo?.id ?? ""} onChange={(e) => setTipoId(e.target.value)} className={selectCls}>
            <option value="" disabled>Selecione o tipo...</option>
            {tipos.map((t) => <option key={t.id} value={t.id}>{t.rotulo.toUpperCase()}</option>)}
          </select>
        </div>
      )}

      {trilhaOdonto && <UploadOdontologico token={token} clienteNome={clienteNome} libera={marcadas} onEnviado={() => { void recarregarLiberacao(); setVersaoLab((v) => v + 1); }} />}
      {trilhaOdonto && <LiberarArquivosLaboratorio token={token} recarregarEm={versaoLab} />}
      {area && tipo && !trilhaOdonto && (
        <EnvioGenerico key={`${area.id}|${tipo.id}`} token={token} cab={cab} clienteNome={clienteNome} area={area} tipo={tipo} libera={marcadas} onConcluido={onConcluido} onEnviado={() => void recarregarLiberacao()} />
      )}
    </div>
  );

  return (
    <>
      <PainelPadrao icone={<FileUp className="w-5 h-5 text-accent" />} titulo="UPLOAD DE EXAMES, LAUDOS E DOCUMENTOS">{envio}</PainelPadrao>
      <PainelPadrao icone={<ShieldCheck className="w-5 h-5 text-accent" />} titulo="QUEM VÊ SEUS EXAMES">
        {catalogo && !erro ? (
          <div className="space-y-6">
            <QuemVe clinicas={clinicas} marcadas={marcadas} setMarcadas={setMarcadas} ativo={envioAtivo} />
            <MatrizLiberacao cab={cab} catalogo={catalogo} clinicas={clinicas} liberados={liberados} recarregarLiberacao={recarregarLiberacao} />
          </div>
        ) : <p className="text-xs text-muted-foreground">{erro || "Carregando…"}</p>}
      </PainelPadrao>
    </>
  );
}
