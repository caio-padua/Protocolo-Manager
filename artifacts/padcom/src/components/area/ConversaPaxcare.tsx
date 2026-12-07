import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";

interface DocumentoRef { documentType: string; documentId: number; rotulo: string; emitidoEm: string }
interface Mensagem { id: number; autor: "cliente" | "sistema" | "equipe"; texto: string; encaminhada: boolean; documentos: DocumentoRef[]; criadoEm: string }
interface Opcao { numero: number; codigo: string; rotulo: string }
interface Clinica { empresaId: number; nome: string; estado: "ativo" | "revogado"; origem: boolean }
const AVISO_PADRAO = "As mensagens de cada clínica ficam separadas. Nada que você escreve aqui é compartilhado automaticamente com outra clínica.";
const chaveEnvio = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "").padEnd(8, "0").slice(0, 60);

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Conversa interna do PaxCare, dentro de COMUNICAÇÃO. Usa o mesmo menu da clínica dos outros canais.
 * Botões do menu em lista fixa (mesma altura); a caixa de envio fica sempre no mesmo lugar, embaixo.
 */
export function ConversaPaxcare({ token, onAbrirDocumentos }: { token: string; onAbrirDocumentos?: () => void }) {
  const [originalOcupado, setOriginalOcupado] = useState(false);
  const [linkOriginal, setLinkOriginal] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Mensagem[]>([]);
  const [menu, setMenu] = useState<Opcao[]>([]);
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro">("carregando");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [clinicas, setClinicas] = useState<Clinica[]>([]);
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [bloqueio, setBloqueio] = useState("");
  const [separacao, setSeparacao] = useState(AVISO_PADRAO);
  const seq = useRef(0);
  const fim = useRef<HTMLDivElement>(null);
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // Lista de clínicas vinculadas (ativas e revogadas). A escolha é só um pedido: o servidor valida o vínculo a cada chamada.
  useEffect(() => {
    fetch(`${API_BASE}/api/area-paciente/conversa/clinicas`, { headers: auth }).then((r) => r.json()).then((j) => {
      if (Array.isArray(j.clinicas)) { setClinicas(j.clinicas); setEmpresaId((atual) => atual ?? j.padraoEmpresaId ?? null); if (j.aviso) setSeparacao(j.aviso); }
    }).catch(() => undefined);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const carregar = useCallback(async () => {
    const minha = ++seq.current; // troca rápida de clínica: só a última resposta vale
    try {
      const q = empresaId ? `?empresaId=${empresaId}` : "";
      const r = await fetch(`${API_BASE}/api/area-paciente/conversa${q}`, { headers: auth });
      const j = await r.json().catch(() => ({}));
      if (minha !== seq.current) return;
      if (r.status === 403) { setMsgs([]); setMenu([]); setBloqueio(j.error ?? "Sem acesso a esta clínica."); setEstado("ok"); return; }
      if (!r.ok) throw new Error(j.error ?? "Falha ao abrir a conversa.");
      setBloqueio(""); setMsgs(j.mensagens); setMenu(j.menu); if (j.aviso) setSeparacao(j.aviso); setEstado("ok");
    } catch (e) { if (minha === seq.current) { setAviso((e as Error).message); setEstado("erro"); } }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, empresaId]);

  useEffect(() => { void carregar(); }, [carregar]);
  // A equipe responde pelo mesmo canal: atualiza em silêncio a cada 20 s enquanto a aba está visível.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible" && !enviando) void carregar(); }, 20000);
    return () => clearInterval(t);
  }, [carregar, enviando]);
  useEffect(() => { fim.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length]);

  useEffect(() => { setLinkOriginal(null); }, [empresaId, token]);
  async function abrirOriginal(d: DocumentoRef) {
    if (originalOcupado || !empresaId) return;
    const minha = seq.current;
    setOriginalOcupado(true); setLinkOriginal(null);
    try {
      const r = await fetch(`${API_BASE}/api/area-paciente/conversa/documentos/${encodeURIComponent(d.documentType)}/${d.documentId}?empresaId=${empresaId}`, { headers: auth });
      if (!r.ok) throw new Error("Original indisponível ou vínculo com a clínica alterado.");
      if (r.headers.get("content-type")?.includes("application/json")) {
        const j = await r.json();
        if (minha !== seq.current) return;
        if (j.tipo !== "link_oficial" || typeof j.url !== "string" || !/^https:\/\//.test(j.url)) throw new Error("Link oficial não comprovado.");
        setLinkOriginal(j.url);
      } else {
        if (!r.headers.get("content-type")?.includes("application/pdf")) throw new Error("A resposta não contém um PDF original válido.");
        const blob = await r.blob();
        if (await blob.slice(0, 5).text() !== "%PDF-") throw new Error("A resposta não contém um PDF original válido.");
        if (minha !== seq.current) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = `${d.rotulo}.pdf`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch (e) { if (minha === seq.current) setAviso((e as Error).message); }
    finally { setOriginalOcupado(false); }
  }

  async function enviar(corpo: { texto?: string; acaoCodigo?: string }) {
    if (enviando) return;
    if (bloqueio) return;
    setEnviando(true); setAviso("");
    try {
      const r = await fetch(`${API_BASE}/api/area-paciente/conversa`, { method: "POST", headers: auth, body: JSON.stringify({ ...corpo, empresaId, chave: chaveEnvio() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Não foi possível enviar.");
      setMsgs((a) => [...a, ...j.mensagens]); setTexto("");
    } catch (e) { setAviso((e as Error).message); }
    finally { setEnviando(false); }
  }

  if (estado === "carregando") return <p className="text-sm text-muted-foreground">Abrindo a conversa...</p>;
  if (estado === "erro") return <p className="text-sm text-destructive" data-testid="conversa-erro">{aviso}</p>;

  return (
    <div className="space-y-3" data-testid="conversa-paxcare">
      {clinicas.length > 1 && (
        <div className="space-y-1" aria-label="Clínicas">
          <p className="text-xs font-bold uppercase text-muted-foreground">Conversar com a clínica</p>
          <div className="flex flex-wrap gap-2">
            {clinicas.map((c) => (
              <button key={c.empresaId} type="button" onClick={() => { setEmpresaId(c.empresaId); setEstado("carregando"); }} data-testid={`conversa-clinica-${c.empresaId}`}
                className={`${empresaId === c.empresaId ? "concave-3d" : "bevel-3d"} h-10 max-w-full truncate px-3 text-sm`}>
                {c.nome}{c.estado === "revogado" ? " (vínculo revogado)" : ""}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground" data-testid="conversa-separacao">{separacao}</p>
      {bloqueio && <p className="panel-3d-sub p-3 text-sm text-destructive" data-testid="conversa-bloqueio">{bloqueio}</p>}
      <div className="space-y-1" aria-label="Opções rápidas">
        <p className="text-xs font-bold uppercase text-muted-foreground">Escolha uma opção ou escreva abaixo</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {menu.map((o) => (
            <button key={o.codigo} type="button" disabled={enviando || !!bloqueio} onClick={() => void enviar({ acaoCodigo: o.codigo })}
              data-testid={`conversa-opcao-${o.codigo}`} className="bevel-3d flex h-11 items-center gap-2 px-3 text-left text-sm">
              <span className="concave-3d flex h-6 w-6 shrink-0 items-center justify-center text-xs font-bold">{o.numero}</span>
              <span className="truncate">{o.rotulo}</span>
            </button>
          ))}
        </div>
      </div>

      {linkOriginal && <a className="comm-btn btn-3d-soft block p-3" href={linkOriginal} target="_blank" rel="noopener noreferrer">Abrir nota fiscal no provedor oficial</a>}
      <div className="concave-3d max-h-80 min-h-40 space-y-2 overflow-y-auto p-3" data-testid="conversa-historico" aria-live="polite">
        {msgs.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda. Toque numa opção para começar.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`flex ${m.autor === "cliente" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-md px-3 py-2 text-sm ${m.autor === "cliente" ? "bevel-3d" : "panel-3d-sub"}`} data-autor={m.autor}>
              <p className="whitespace-pre-wrap">{m.texto}</p>
              {m.documentos.map(d => <button key={`${d.documentType}:${d.documentId}`} type="button"
                className="comm-btn btn-3d-soft mt-2 block" disabled={originalOcupado}
                onClick={() => void abrirOriginal(d)} data-testid="conversa-baixar-original">Abrir original — {d.rotulo}</button>)}
              {m.documentos.length > 0 && onAbrirDocumentos && (
                <button type="button" onClick={onAbrirDocumentos} className="comm-btn btn-3d-soft mt-2" data-testid="conversa-abrir-documentos">Abrir meus documentos</button>
              )}
              <p className="mt-1 text-[10px] text-muted-foreground">
                {m.autor === "equipe" ? "Equipe" : m.autor === "sistema" ? "Assistente" : "Você"} · {hora(m.criadoEm)}
                {m.encaminhada ? " · aguardando a equipe" : ""}
              </p>
            </div>
          </div>
        ))}
        <div ref={fim} />
      </div>

      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) void enviar({ texto }); }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} placeholder="Escreva sua mensagem" disabled={enviando || !!bloqueio}
          data-testid="conversa-texto" className="concave-3d h-11 min-w-0 flex-1 bg-transparent px-3 text-sm" />
        <button type="submit" disabled={enviando || !!bloqueio || !texto.trim()} data-testid="conversa-enviar" aria-label="Enviar mensagem" className="comm-btn comm-btn-primario h-11 w-12 shrink-0">
          <Send className="h-4 w-4" aria-hidden />
        </button>
      </form>
      {aviso && <p className="text-xs text-destructive" data-testid="conversa-aviso">{aviso}</p>}
      <p className="text-xs text-muted-foreground">Esta conversa não é canal de emergência. Em urgência, ligue 192 (SAMU).</p>
    </div>
  );
}
