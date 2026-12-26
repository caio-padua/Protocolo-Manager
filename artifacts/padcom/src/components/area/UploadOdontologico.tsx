import { useCallback, useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import { AlertCircle, CheckCircle, Loader2, Upload } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { PainelTermo, ROTULO_RIGOR, type RegraCofre } from "./TermoCofre";
import { classificarArquivo, formatarDataAAMMDD, montarNomePadrao } from "@/pages/cockpit-cliente/odonto/importacaoArcada";

// Upload de exames ODONTOLÓGICOS do PaxCare (B2C) para o cofre do cliente (liga ao PaxMed, B2B).
// ZIP ou arquivo solto: o navegador desmembra e renomeia (AA.MM.DD ...); o SERVIDOR confere a identidade
// conforme o rigor vigente (nome, ou nome+CPF+nascimento) e carimba; só então cada arquivo é gravado.
const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export const SUBTIPOS_ODONTO = [
  { id: "scan", rotulo: "ESCANEAMENTO (STL)", aceitaZip: true },
  { id: "panoramic", rotulo: "RADIOGRAFIA PANORÂMICA", aceitaZip: true },
  { id: "periapical", rotulo: "RADIOGRAFIA PERIAPICAL", aceitaZip: true },
  { id: "bitewing", rotulo: "RADIOGRAFIA INTERPROXIMAL (BITEWING)", aceitaZip: true },
  { id: "cephalometric", rotulo: "TELERRADIOGRAFIA / CEFALOMETRIA", aceitaZip: true },
  { id: "cbct", rotulo: "TOMOGRAFIA ODONTOLÓGICA (TCFC)", aceitaZip: true },
  { id: "photo", rotulo: "FOTOGRAFIA CLÍNICA", aceitaZip: false },
  { id: "unclassified", rotulo: "OUTRO ODONTOLÓGICO", aceitaZip: true },
] as const;

type Item = { id: string; nomeOriginal: string; origem: string; nomeNovo: string; papel: string; data: string; bytes: ArrayBuffer; ext: string };
type Resultado = {
  status: "confirmado" | "nao_confirmado" | "sem_arquivo"; rigor: "nome" | "nome_cpf" | "completo";
  nomeNoArquivo: string | null; cpfNoArquivo: string | null; nascimentoNoArquivo: string | null; nascimentoParcial: string | null; motivos: string[];
};
type Regra = RegraCofre;
type Conferencia = { resultado: Resultado; regra: Regra; selo: string | null; bloqueado: boolean; pdfsLidos: string[]; pdfsNaoLidos: string[] };

const ORIGEM_REGRA: Record<string, string> = { ceo: "DEFINIDO PELA PLATAFORMA", empresa: "DEFINIDO PELA CLÍNICA", padrao_ceo: "PADRÃO DA PLATAFORMA", padrao: "PADRÃO DO SISTEMA" };
const MAX_PDF_LEITURA = 15 * 1024 * 1024;
const MAX_ARQUIVO = 50 * 1024 * 1024;
const MAX_ZIP = 150 * 1024 * 1024;
const MAX_ENTRADAS = 60;

const semLixo = (n: string) => !/(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)/i.test(n) && !(n.split("/").pop() ?? "").startsWith("._");
const base = (n: string) => n.split("/").pop()!.trim();
const extDe = (n: string) => { const b = base(n); const i = b.lastIndexOf("."); return i >= 0 ? b.slice(i + 1).toLowerCase() : ""; };
const ACEITAS = new Set(["stl", "ply", "obj", "pdf", "dcm", "jpg", "jpeg", "png", "webp"]);

async function expandir(arquivos: File[], cliente: string, rotulo: string, ehScan: boolean): Promise<{ itens: Item[]; ignorados: string[] }> {
  const brutos: Array<{ nome: string; origem: string; bytes: ArrayBuffer; data: string }> = [];
  const ignorados: string[] = [];
  for (const f of arquivos) {
    if (/\.zip$/i.test(f.name)) {
      if (f.size > MAX_ZIP) throw new Error(`${f.name}: ZIP acima de 150 MB.`);
      let zip: JSZip;
      try { zip = await JSZip.loadAsync(await f.arrayBuffer()); } catch { throw new Error(`${f.name}: ZIP inválido ou corrompido.`); }
      const entradas = Object.values(zip.files).filter((e) => !e.dir && semLixo(e.name));
      if (entradas.length === 0) throw new Error(`${f.name}: ZIP sem arquivos.`);
      if (entradas.length > MAX_ENTRADAS) throw new Error(`${f.name}: ZIP com mais de ${MAX_ENTRADAS} arquivos.`);
      for (const e of entradas) {
        if (!ACEITAS.has(extDe(e.name))) { ignorados.push(`${base(e.name)} (tipo não aceito)`); continue; }
        brutos.push({ nome: base(e.name), origem: f.name, bytes: await e.async("arraybuffer"), data: formatarDataAAMMDD(e.date, "utc") });
      }
    } else if (ACEITAS.has(extDe(f.name))) {
      brutos.push({ nome: f.name, origem: "arquivo solto", bytes: await f.arrayBuffer(), data: formatarDataAAMMDD(new Date(f.lastModified), "local") });
    } else ignorados.push(`${f.name} (formato não aceito)`);
  }
  const itens: Item[] = [];
  const usados = new Map<string, number>();
  let seq = 0;
  for (const b of brutos) {
    if (b.bytes.byteLength > MAX_ARQUIVO) { ignorados.push(`${b.nome} (acima de 50 MB)`); continue; }
    const ext = extDe(b.nome);
    let papel = rotulo;
    let nomeNovo: string;
    if (ehScan && (ext === "stl" || ext === "pdf")) {
      const c = classificarArquivo(b.nome);
      papel = c.papel;
      nomeNovo = montarNomePadrao({ data: b.data, papel: c.papel, extensao: ext, cliente, original: b.nome });
    } else {
      nomeNovo = `${b.data} ${rotulo} ${cliente.trim().replace(/\s+/g, " ").toUpperCase()}.${ext.toUpperCase()}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ");
    }
    const k = nomeNovo.toLowerCase();
    const n = (usados.get(k) ?? 0) + 1;
    usados.set(k, n);
    if (n > 1) nomeNovo = nomeNovo.replace(/(\.[^.]+)$/, ` (${n})$1`);
    itens.push({ id: `i${++seq}`, nomeOriginal: b.nome, origem: b.origem, nomeNovo, papel, data: b.data, bytes: b.bytes, ext });
  }
  return { itens, ignorados };
}

function Campo({ titulo, valor }: { titulo: string; valor: string | null | undefined }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-2 items-baseline">
      <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</span>
      <span className="text-sm text-primary font-semibold break-words">{valor && valor.trim() ? valor : "—"}</span>
    </div>
  );
}

export default function UploadOdontologico({ token, clienteNome, onEnviado, clienteId, libera }: { token?: string; clienteNome: string; onEnviado?: () => void; clienteId?: number; libera?: number[] }) {
  // Com clienteId o envio é feito pela EQUIPE da clínica (sessão de colaborador); sem ele, pelo próprio cliente (token do PaxCare).
  const clinica = clienteId !== undefined;
  const urlConferir = clinica ? `${API_BASE}/api/clients/${clienteId}/cofre-exames/conferir` : `${API_BASE}/api/client-portal/cofre/conferir`;
  const urlVistas = clinica ? `${API_BASE}/api/clients/${clienteId}/cofre-exames/odonto/vistas` : `${API_BASE}/api/client-portal/cofre/odonto/vistas`;
  const urlGravar = clinica ? `${API_BASE}/api/clients/${clienteId}/cofre-exames/odonto` : `${API_BASE}/api/client-portal/cofre/odonto`;
  const [subtipo, setSubtipo] = useState("");
  const [vista, setVista] = useState("");
  const [gruposVistas, setGruposVistas] = useState<Array<{ id: string; rotulo: string; vistas: Array<{ id: string; rotulo: string }> }>>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [ignorados, setIgnorados] = useState<string[]>([]);
  const [pdfs, setPdfs] = useState<Array<{ nome: string; bytes: ArrayBuffer }>>([]);
  const [regra, setRegra] = useState<Regra | null>(null);
  const [conf, setConf] = useState<Conferencia | null>(null);
  const [aceite, setAceite] = useState(false);
  const [assinatura, setAssinatura] = useState("");
  const [ocupado, setOcupado] = useState<"" | "lendo" | "conferindo" | "enviando">("");
  const [erro, setErro] = useState("");
  const [final, setFinal] = useState<{ gravados: number; duplicados: number; falhas: string[]; conferencia: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cab: Record<string, string> = clinica ? collabAuthHeaders() : { Authorization: `Bearer ${token}` };
  const sub = SUBTIPOS_ODONTO.find((s) => s.id === subtipo);

  useEffect(() => {
    let vivo = true;
    fetch(clinica ? `${API_BASE}/api/exames-rigor/situacao` : `${API_BASE}/api/client-portal/cofre/regra?perfil=odontologico`, { headers: cab })
      .then(async (r) => {
        const d = await r.json(); if (!r.ok) throw new Error(d.error || "Falha ao ler a regra de conferência.");
        if (vivo) setRegra(clinica ? { rigor: d.perfis.odontologico.efetiva.rigor, origem: d.perfis.odontologico.efetiva.origem, termo: null, assinado: null } : d);
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // catálogo de vistas vem do servidor (fonte única): a foto só é enviada com a vista escolhida
  useEffect(() => {
    let vivo = true;
    fetch(urlVistas, { headers: cab })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Falha ao ler as vistas de foto."); if (vivo) setGruposVistas(d.grupos ?? []); })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, clienteId]);
  const vistaRotulo = gruposVistas.flatMap((g) => g.vistas).find((v) => v.id === vista)?.rotulo ?? "";
  const faltaVista = sub?.id === "photo" && !vista;

  const escolher = useCallback(async (lista: FileList | null) => {
    if (!lista || lista.length === 0 || !sub || faltaVista) return;
    setOcupado("lendo"); setErro(""); setConf(null); setAceite(false); setFinal(null);
    try {
      const arquivos = Array.from(lista);
      const { itens: novos, ignorados: ign } = await expandir(arquivos, clienteNome, sub.id === "photo" ? `${sub.rotulo} ${vistaRotulo.toUpperCase()}` : sub.rotulo, sub.id === "scan");
      if (novos.length === 0) throw new Error("Nenhum arquivo aceito foi encontrado.");
      setItens(novos); setIgnorados(ign);
      setPdfs(novos.filter((i) => i.ext === "pdf" && i.bytes.byteLength <= MAX_PDF_LEITURA).slice(0, 20).map((i) => ({ nome: i.nomeOriginal, bytes: i.bytes })));
    } catch (e) { setItens([]); setPdfs([]); setErro((e as Error).message); }
    finally { setOcupado(""); if (inputRef.current) inputRef.current.value = ""; }
  }, [sub, clienteNome]);

  const grupoRef = useRef<string>("");
  const conferir = useCallback(async (comAceite: boolean): Promise<Conferencia | null> => {
    if (!grupoRef.current) grupoRef.current = crypto.randomUUID();
    const fd = new FormData();
    fd.append("perfil", "odontologico");
    fd.append("grupo", grupoRef.current);
    fd.append("aceite", String(comAceite));
    if (comAceite && assinatura.trim()) fd.append("assinatura", assinatura.trim());
    // Evidência = nomes ORIGINAIS (e dos ZIPs). O nome novo já leva o nome do cliente e provaria nada.
    const nomes = [...new Set(itens.flatMap((i) => [i.nomeOriginal, ...(i.origem !== "arquivo solto" ? [i.origem] : [])]))];
    fd.append("nomes", JSON.stringify(nomes));
    for (const p of pdfs) fd.append("pdfs", new Blob([p.bytes], { type: "application/pdf" }), p.nome);
    const r = await fetch(urlConferir, { method: "POST", headers: cab, body: fd });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Não consegui conferir a identidade.");
    return d as Conferencia;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, pdfs, token, assinatura]);

  const soConferir = async () => {
    setOcupado("conferindo"); setErro("");
    try { setConf(await conferir(false)); } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  const enviar = async () => {
    if (!sub) return;
    setOcupado("conferindo"); setErro("");
    try {
      const c = await conferir(true);
      setConf(c);
      if (!c || c.bloqueado || !c.selo) { setErro(c?.bloqueado ? "Neste nível de conferência a identidade não foi confirmada. Nada foi enviado." : "Conferência sem selo. Nada foi enviado."); return; }
      setOcupado("enviando");
      let gravados = 0, duplicados = 0; const falhas: string[] = [];
      for (const it of itens) {
        const q = new URLSearchParams({ nome: it.nomeNovo, nomeOrigem: it.origem === "arquivo solto" ? it.nomeOriginal : `${it.origem} > ${it.nomeOriginal}`, categoria: sub.id, subtipo: sub.id === "photo" ? vista : sub.id, grupo: grupoRef.current, dataExame: it.data, papel: it.papel, selo: c.selo, ...(libera ? { libera: libera.join(",") } : {}) });
        try {
          const r = await fetch(`${urlGravar}?${q}`, { method: "POST", headers: { ...cab, "Content-Type": "application/octet-stream" }, body: it.bytes });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) falhas.push(`${it.nomeNovo}: ${d.error || r.status}`); else if (d.duplicado) duplicados++; else gravados++;
        } catch { falhas.push(`${it.nomeNovo}: erro de conexão`); }
      }
      setFinal({ gravados, duplicados, falhas, conferencia: c.resultado.status });
      if (!clinica) fetch(`${API_BASE}/api/client-portal/cofre/regra?perfil=odontologico`, { headers: cab }).then((r) => r.json()).then((d) => d?.rigor && setRegra(d)).catch(() => undefined);
      if (gravados + duplicados > 0) onEnviado?.();
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  const reiniciar = () => { setItens([]); setPdfs([]); setConf(null); setAceite(false); setFinal(null); setErro(""); setIgnorados([]); setSubtipo(""); setVista(""); grupoRef.current = ""; };

  if (final) {
    return (
      <div className="space-y-3">
        <div className="bevel-3d rounded-xl p-4 space-y-2">
          <p className="text-primary text-xs font-black uppercase tracking-widest">RESULTADO DO ENVIO AO COFRE</p>
          <Campo titulo="GRAVADOS" valor={String(final.gravados)} />
          <Campo titulo="JÁ EXISTIAM" valor={String(final.duplicados)} />
          <Campo titulo="FALHAS" valor={String(final.falhas.length)} />
          <Campo titulo="IDENTIDADE" valor={final.conferencia === "confirmado" ? "CONFIRMADA" : (clinica ? "NÃO CONFIRMADA (enviado no nível 1)" : "NÃO CONFIRMADA (enviado no nível 1, com o termo que você assinou)")} />
        </div>
        {final.falhas.map((f) => <p key={f} className="text-red-600 text-xs">{f}</p>)}
        <button onClick={reiniciar} className="btn-3d-soft w-full h-12 text-sm font-black uppercase tracking-wider">ENVIAR OUTROS ARQUIVOS</button>
      </div>
    );
  }

  const exigeAceite = !clinica && !!regra && !regra.assinado;
  const podeEnviar = itens.length > 0 && !ocupado && (!exigeAceite || (aceite && assinatura.trim().length >= 5));

  return (
    <div className="space-y-4" id="upload-odontologico">
      <div>
        <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">TIPO DO EXAME ODONTOLÓGICO (RADIOGRAFIA, TOMOGRAFIA, ESCANEAMENTO, FOTO)</label>
        <select value={subtipo} onChange={(e) => { setSubtipo(e.target.value); setVista(""); setItens([]); setConf(null); setErro(""); }}
          className="concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg appearance-none">
          <option value="" disabled>Selecione o tipo...</option>
          {SUBTIPOS_ODONTO.map((s) => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
        </select>
      </div>

      {sub?.id === "photo" && (
        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">VISTA DA FOTO (CAMPO EXATO DA FICHA ODONTOLÓGICA)</label>
          <select value={vista} onChange={(e) => { setVista(e.target.value); setItens([]); setConf(null); setErro(""); }} data-testid="upload-odonto-vista"
            className="concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg appearance-none">
            <option value="" disabled>Selecione a vista...</option>
            {gruposVistas.map((g) => <optgroup key={g.id} label={g.rotulo.toUpperCase()}>{g.vistas.map((v) => <option key={v.id} value={v.id}>{v.rotulo}</option>)}</optgroup>)}
          </select>
          <p className="text-muted-foreground text-[10px] mt-1">Uma vista por envio: a foto vai direto para o campo escolhido, não para um monte.</p>
        </div>
      )}

      {sub && !faltaVista && (
        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">ARQUIVOS {sub.aceitaZip && <span className="text-accent">(ZIP OU SOLTOS)</span>}</label>
          <input ref={inputRef} type="file" multiple className="hidden"
            accept={sub.id === "photo" ? ".jpg,.jpeg,.png,.webp" : sub.aceitaZip ? ".zip,.stl,.ply,.obj,.pdf,.dcm,.jpg,.jpeg,.png,.webp" : ".pdf,.jpg,.jpeg,.png,.webp"}
            onChange={(e) => void escolher(e.target.files)} />
          <button onClick={() => inputRef.current?.click()} disabled={ocupado !== ""}
            className="concave-3d w-full h-20 rounded-xl flex flex-col items-center justify-center gap-1 border-2 border-dashed border-border hover:border-accent transition-colors">
            {ocupado === "lendo" ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6 text-muted-foreground" />}
            <span className="text-accent text-sm">Toque para selecionar</span>
            <span className="text-muted-foreground text-[10px]">O sistema abre o ZIP, renomeia e confere antes de enviar.</span>
          </button>
        </div>
      )}

      {itens.length > 0 && (
        <div className="bevel-3d rounded-xl p-4 space-y-2">
          <p className="text-primary text-xs font-black uppercase tracking-widest">ARQUIVOS RENOMEADOS ({itens.length})</p>
          {itens.map((i) => (
            <div key={i.id} className="text-[11px] leading-snug">
              <p className="text-muted-foreground break-words">{i.origem === "arquivo solto" ? "" : `${i.origem} > `}{i.nomeOriginal}</p>
              <p className="text-primary font-semibold break-words">{i.nomeNovo}</p>
            </div>
          ))}
          {ignorados.length > 0 && <p className="text-[10px] text-muted-foreground">Não enviados: {ignorados.join("; ")}</p>}
        </div>
      )}

      {regra && (
        <div className="bevel-3d rounded-xl p-4 space-y-2">
          <p className="text-primary text-xs font-black uppercase tracking-widest">CONFERÊNCIA DE IDENTIDADE</p>
          <Campo titulo="RIGOR APLICADO" valor={ROTULO_RIGOR[regra.rigor]} />
          <Campo titulo="QUEM DEFINIU" valor={ORIGEM_REGRA[regra.origem] ?? regra.origem} />
          {conf && (
            <>
              <Campo titulo="NOME ACHADO" valor={conf.resultado.nomeNoArquivo} />
              <Campo titulo="CPF ACHADO" valor={conf.resultado.cpfNoArquivo} />
              <Campo titulo="NASCIMENTO ACHADO" valor={conf.resultado.nascimentoNoArquivo ?? conf.resultado.nascimentoParcial} />
              <Campo titulo="PDFs LIDOS" valor={conf.pdfsLidos.length ? String(conf.pdfsLidos.length) : null} />
              <Campo titulo="RESULTADO" valor={conf.resultado.status === "confirmado" ? "IDENTIDADE CONFIRMADA" : "NÃO CONFIRMADA"} />
              {conf.resultado.motivos.length > 0 && <p className="text-[11px] text-muted-foreground">{conf.resultado.motivos.join(" ")}</p>}
              {conf.bloqueado && <p className="text-red-600 text-xs font-bold">Neste nível, este envio fica bloqueado até a identidade ser confirmada.</p>}
            </>
          )}
        </div>
      )}

      {!clinica && regra && itens.length > 0 && (
        <PainelTermo regra={regra} aceite={aceite} setAceite={setAceite} assinatura={assinatura} setAssinatura={setAssinatura}
          urlPdf={(id) => `${API_BASE}/api/client-portal/cofre/termos/${id}/pdf`} cab={cab} />
      )}

      {erro && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" /><p className="text-red-600 text-sm">{erro}</p>
        </div>
      )}

      {itens.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => void soConferir()} disabled={ocupado !== ""} className="btn-3d-soft h-12 text-xs font-black uppercase tracking-wider disabled:opacity-40">
            {ocupado === "conferindo" ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "CONFERIR IDENTIDADE"}
          </button>
          <button onClick={() => void enviar()} disabled={!podeEnviar} className="btn-3d h-12 flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed">
            {ocupado === "enviando" ? <><Loader2 className="w-5 h-5 animate-spin" /> ENVIANDO...</> : <><CheckCircle className="w-5 h-5" /> ENVIAR AO COFRE</>}
          </button>
        </div>
      )}
    </div>
  );
}
