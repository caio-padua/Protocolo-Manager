import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";

interface DocumentoRef { documentType: string; documentId: number; rotulo: string; emitidoEm: string }
interface Mensagem { id: number; autor: "cliente" | "sistema" | "equipe"; texto: string; encaminhada: boolean; documentos: DocumentoRef[]; criadoEm: string }
interface Opcao { numero: number; codigo: string; rotulo: string }

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Conversa interna do PaxCare, dentro de COMUNICAÇÃO. Usa o mesmo menu da clínica dos outros canais.
 * Botões do menu em lista fixa (mesma altura); a caixa de envio fica sempre no mesmo lugar, embaixo.
 */
export function ConversaPaxcare({ token, onAbrirDocumentos }: { token: string; onAbrirDocumentos?: () => void }) {
  const [msgs, setMsgs] = useState<Mensagem[]>([]);
  const [menu, setMenu] = useState<Opcao[]>([]);
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro">("carregando");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const fim = useRef<HTMLDivElement>(null);
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/api/area-paciente/conversa`, { headers: auth });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Falha ao abrir a conversa.");
      setMsgs(j.mensagens); setMenu(j.menu); setEstado("ok");
    } catch (e) { setAviso((e as Error).message); setEstado("erro"); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { void carregar(); }, [carregar]);
  // A equipe responde pelo mesmo canal: atualiza em silêncio a cada 20 s enquanto a aba está visível.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible" && !enviando) void carregar(); }, 20000);
    return () => clearInterval(t);
  }, [carregar, enviando]);
  useEffect(() => { fim.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length]);

  async function enviar(corpo: { texto?: string; acaoCodigo?: string }) {
    if (enviando) return;
    setEnviando(true); setAviso("");
    try {
      const r = await fetch(`${API_BASE}/api/area-paciente/conversa`, { method: "POST", headers: auth, body: JSON.stringify(corpo) });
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
      <div className="space-y-1" aria-label="Opções rápidas">
        <p className="text-xs font-bold uppercase text-muted-foreground">Escolha uma opção ou escreva abaixo</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {menu.map((o) => (
            <button key={o.codigo} type="button" disabled={enviando} onClick={() => void enviar({ acaoCodigo: o.codigo })}
              data-testid={`conversa-opcao-${o.codigo}`} className="bevel-3d flex h-11 items-center gap-2 px-3 text-left text-sm">
              <span className="concave-3d flex h-6 w-6 shrink-0 items-center justify-center text-xs font-bold">{o.numero}</span>
              <span className="truncate">{o.rotulo}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="concave-3d max-h-80 min-h-40 space-y-2 overflow-y-auto p-3" data-testid="conversa-historico" aria-live="polite">
        {msgs.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda. Toque numa opção para começar.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`flex ${m.autor === "cliente" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-md px-3 py-2 text-sm ${m.autor === "cliente" ? "bevel-3d" : "panel-3d-sub"}`} data-autor={m.autor}>
              <p className="whitespace-pre-wrap">{m.texto}</p>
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
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} placeholder="Escreva sua mensagem" disabled={enviando}
          data-testid="conversa-texto" className="concave-3d h-11 min-w-0 flex-1 bg-transparent px-3 text-sm" />
        <button type="submit" disabled={enviando || !texto.trim()} data-testid="conversa-enviar" aria-label="Enviar mensagem" className="comm-btn comm-btn-primario h-11 w-12 shrink-0">
          <Send className="h-4 w-4" aria-hidden />
        </button>
      </form>
      {aviso && <p className="text-xs text-destructive" data-testid="conversa-aviso">{aviso}</p>}
      <p className="text-xs text-muted-foreground">Esta conversa não é canal de emergência. Em urgência, ligue 192 (SAMU).</p>
    </div>
  );
}
