import { useCallback, useEffect, useState } from "react";

// PAXCARE > PAXONE: círculo exclusivo do PAX Member. Só por convite do PAXCARE; exige ZapSign assinada.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Est = { descricao: string; situacao: "NAO_MEMBRO" | "SEM_CONVITE" | "CONVITE_PENDENTE" | "NO_PAXONE"; convite: { id: number; expiraEm?: string; desde?: string | null } | null; zapsignAssinada?: boolean };
const fmt = (i?: string | null) => (i ? new Date(i).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export default function PaxOneCard({ token, somenteLeitura = false }: { token: string; somenteLeitura?: boolean }) {
  const h = { Authorization: `Bearer ${token}` };
  const [e, setE] = useState<Est | null>(null); const [erro, setErro] = useState("");
  const carregar = useCallback(async () => { const r = await fetch(`${API}/area-paciente/pax-member/paxone`, { headers: h }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Não foi possível carregar."); else { setE(j); setErro(""); } }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void carregar(); }, [carregar]);
  async function acao(url: string, corpo?: object) { const r = await fetch(`${API}/area-paciente/pax-member/paxone/${url}`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha."); else { setErro(""); void carregar(); } }
  if (!e) return <div className="concave-3d rounded-lg px-4 py-3 text-sm" role="status">{erro || "Carregando PAXONE…"}</div>;
  return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="paxone-card" aria-label="PAXONE">
      <div className="login-card-topbar px-4 py-3"><p className="text-accent text-[9px] font-black uppercase tracking-widest">PAXCARE</p><h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>PAXONE</h2></div>
      <div className="p-4 space-y-3">
        <p className="text-xs text-muted-foreground">{e.descricao}</p>
        <div role="status" aria-live="polite" className="text-sm text-red-600 min-h-[20px]">{erro}</div>
        {e.situacao === "NAO_MEMBRO" && <p className="text-sm">Para receber um convite do PAXONE, primeiro seja PAX Member.</p>}
        {e.situacao === "SEM_CONVITE" && <div className="concave-3d rounded-lg p-3 text-sm">Você ainda não tem convite para o PAXONE.{!e.zapsignAssinada && " Dica: a assinatura da ZapSign enviada ao seu e-mail é necessária para entrar."}</div>}
        {e.situacao === "CONVITE_PENDENTE" && e.convite && <div className="bevel-3d rounded-lg p-3 space-y-2">
          <p className="font-black text-sm">O PAXCARE convidou você para o PAXONE</p>
          <p className="text-xs">Vale até {fmt(e.convite.expiraEm)}. {e.zapsignAssinada ? "Sua ZapSign está assinada." : "Para aceitar, assine antes a ZapSign enviada ao seu e-mail."}</p>
          {!somenteLeitura && <div className="flex gap-2">
            <button type="button" disabled={!e.zapsignAssinada} onClick={() => void acao(`convites/${e.convite!.id}/decidir`, { decisao: "SIM" })} className="btn-3d min-h-[44px] flex-1 text-xs font-black uppercase tracking-widest disabled:opacity-50">Aceitar convite</button>
            <button type="button" onClick={() => void acao(`convites/${e.convite!.id}/decidir`, { decisao: "NAO" })} className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Recusar</button></div>}
        </div>}
        {e.situacao === "NO_PAXONE" && <div className="bevel-3d rounded-lg p-3 space-y-2">
          <p className="font-black text-sm">PAXONE ATIVO desde {fmt(e.convite?.desde)}</p>
          <p className="text-xs">As ferramentas exclusivas do círculo serão liberadas aqui.</p>
          {!somenteLeitura && <button type="button" onClick={() => { if (window.confirm("Sair do PAXONE? Você continua PAX Member.")) void acao("sair"); }} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Sair do PAXONE</button>}
        </div>}
      </div>
    </section>
  );
}
