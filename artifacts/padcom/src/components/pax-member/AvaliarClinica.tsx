import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Numeral } from "@/components/numeral/Numeral";
import { EstrelasEscolha } from "./Estrelas";
import { COMENTARIO_MAX, avaliacaoValida, notaTexto, temNota, type AvaliacaoTitularDto } from "@/lib/pax-member-vitrine";

// PAX MEMBER > avaliar uma clínica onde sou cliente: atendimento e qualidade de 1 a 5, comentário opcional.
// Uma avaliação por cliente e clínica; salvar de novo corrige a mesma (nada é apagado). O servidor confere que a pessoa é cliente.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;

export default function AvaliarClinica({ token, empresaId, nome, escuro, onFechar, onSalvo }: {
  token: string; empresaId: number; nome: string; escuro: boolean; onFechar: () => void; onSalvo?: () => void;
}) {
  const [dados, setDados] = useState<AvaliacaoTitularDto | null>(null);
  const [erro, setErro] = useState(""); const [ok, setOk] = useState("");
  const [atendimento, setAtendimento] = useState(0); const [qualidade, setQualidade] = useState(0); const [comentario, setComentario] = useState("");
  const [salvando, setSalvando] = useState(false);
  const fechar = useRef<HTMLButtonElement>(null);
  const url = `${API}/area-paciente/pax-member/clinicas/${empresaId}/avaliacao`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error ?? "Não foi possível carregar a avaliação."); return; }
      setDados(j as AvaliacaoTitularDto); setErro("");
      if (j.minha) { setAtendimento(j.minha.atendimento); setQualidade(j.minha.qualidade); setComentario(j.minha.comentario ?? ""); }
    } catch { setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [url, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    fechar.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = overflow; anterior?.focus?.(); };
  }, [onFechar]);

  const valido = avaliacaoValida({ atendimento, qualidade, comentario });
  async function salvar() {
    if (!valido || salvando) return;
    setSalvando(true); setErro(""); setOk("");
    try {
      const r = await fetch(url, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ atendimento, qualidade, comentario: comentario.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error ?? "Não foi possível salvar a avaliação."); return; }
      setDados(j as AvaliacaoTitularDto); setOk("Avaliação salva. Você pode corrigi-la quando quiser."); onSalvo?.();
    } catch { setErro("Sem conexão com o servidor. Sua avaliação não foi salva."); } finally { setSalvando(false); }
  }

  return createPortal(
    <div className={escuro ? "dark" : ""}>
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
        <div role="dialog" aria-modal="true" aria-label={`Avaliar ${nome}`} data-testid="avaliar-clinica" className="panel-3d max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-xl sm:rounded-xl">
          <div className="login-card-topbar px-4 py-3">
            <p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">AVALIAR CLÍNICA</p>
            <h2 className="text-primary text-xl font-black" style={{ fontFamily: "'EB Garamond', serif" }}>{nome}</h2>
          </div>
          <div className="space-y-4 p-4">
            {!dados && !erro && <p role="status" className="text-sm">Carregando…</p>}
            {dados && !dados.podeAvaliar && <p className="concave-3d rounded-lg p-3 text-sm" data-testid="avaliar-bloqueado">Só quem é cliente desta clínica pode avaliar.</p>}
            {dados && dados.podeAvaliar && <>
              <p className="text-xs text-muted-foreground">A nota é pública para outros membros, sem o seu nome. O comentário é opcional.</p>
              {temNota(dados.nota) && <p className="text-xs" data-testid="avaliar-nota-atual">Nota atual da clínica: <Numeral peso={800}>{notaTexto(dados.nota.geral)}</Numeral> em <Numeral>{dados.nota.total}</Numeral> {dados.nota.total === 1 ? "avaliação" : "avaliações"}.</p>}
              <div className="space-y-1.5"><p className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Atendimento</p>
                <EstrelasEscolha rotulo="Nota do atendimento" valor={atendimento} onChange={setAtendimento} testid="nota-atendimento" /></div>
              <div className="space-y-1.5"><p className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Qualidade</p>
                <EstrelasEscolha rotulo="Nota da qualidade" valor={qualidade} onChange={setQualidade} testid="nota-qualidade" /></div>
              <label className="block space-y-1.5 text-xs font-bold">Comentário (opcional)
                <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={COMENTARIO_MAX + 1} rows={3} data-testid="avaliar-comentario"
                  className="field-engraved mt-1 w-full rounded-lg px-3 py-2 text-base" />
                <span className="block text-right text-[10px] font-normal text-muted-foreground"><Numeral>{comentario.length}</Numeral> / <Numeral>{COMENTARIO_MAX}</Numeral></span>
              </label>
            </>}
            <div role="status" aria-live="polite" className={`min-h-[20px] text-sm ${erro ? "text-red-600" : ""}`} data-testid="avaliar-mensagem">{erro || ok}</div>
            {erro && !dados && <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] w-full px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
            <div className="grid grid-cols-2 gap-2">
              <button ref={fechar} type="button" onClick={onFechar} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest" data-testid="avaliar-fechar">Fechar</button>
              <button type="button" onClick={() => void salvar()} disabled={!valido || salvando || !dados?.podeAvaliar} aria-disabled={!valido || salvando || !dados?.podeAvaliar} data-testid="avaliar-salvar"
                className="btn-3d min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">{salvando ? "Salvando…" : "Salvar avaliação"}</button>
            </div>
          </div>
        </div>
      </div>
    </div>, document.body);
}
