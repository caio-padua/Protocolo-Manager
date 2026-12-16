import { useEffect, useState } from "react";
import { useRoute } from "wouter";
import { TermoEscolhas, escolhasParaApi, type EmpresaDto, type Escolhas, type TermoDto } from "@/components/pax-member/TermoEscolhas";

// Terminal/link do titular. Pública: a identidade é provada por CPF + nascimento, e só o titular escolhe.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Pedido = { primeiroNome: string; canal: string; expiraEm: string; termo: TermoDto; empresas: EmpresaDto[] };

export default function PaxMemberAceitePage() {
  const [, params] = useRoute("/pax-member/aceite/:token");
  const token = params?.token ?? "";
  const [p, setP] = useState<Pedido | null>(null);
  const [erro, setErro] = useState("");
  const [cpf, setCpf] = useState(""); const [nasc, setNasc] = useState("");
  const [leu, setLeu] = useState(false); const [esc, setEsc] = useState<Escolhas>({ vinculos: {}, canais: [] });
  const [fim, setFim] = useState<{ estado: string; paxId: string | null } | null>(null);
  const [envia, setEnvia] = useState(false);

  useEffect(() => { (async () => {
    const r = await fetch(`${API}/pax-member/aceite/${encodeURIComponent(token)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErro(j.error ?? "Link inválido."); else setP(j);
  })(); }, [token]);

  async function enviar() {
    setEnvia(true); setErro("");
    try {
      const r = await fetch(`${API}/pax-member/aceite/${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf, nascimento: nasc, leuTermo: leu, escolhas: escolhasParaApi(esc) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErro(j.error ?? "Não foi possível registrar."); else setFim(j);
    } finally { setEnvia(false); }
  }

  return (
    <div className="min-h-screen p-4 flex justify-center">
      <div className="w-full max-w-2xl space-y-4" data-testid="pax-member-aceite">
        <header className="panel-3d rounded-xl overflow-hidden"><div className="login-card-topbar px-5 py-4">
          <p className="text-accent text-[9px] font-black uppercase tracking-widest">PAX MEMBER</p>
          <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Adesão gratuita e escolhas</h1>
          {p && <p className="text-xs text-muted-foreground mt-1">Olá, {p.primeiroNome}. A decisão é só sua. Abrir esta página não aceita nada.</p>}
        </div></header>
        <div role="status" aria-live="polite" className="min-h-[20px] text-sm text-red-600">{erro}</div>
        {fim && <section className="panel-3d rounded-xl p-5 space-y-2" data-testid="aceite-final">
          {fim.estado === "aceito" ? <>
            <p className="font-black text-lg">PAX MEMBER ATIVO</p><p className="text-sm">PAX ID: <b>{fim.paxId}</b></p>
            <p className="text-sm font-bold">ZAPSIGN PENDENTE DE ASSINATURA</p>
            <p className="text-xs text-muted-foreground">A assinatura eletrônica formaliza as escolhas já registradas. Ela não cria opção que você não escolheu.</p></>
            : <p className="font-black text-lg">Recusa registrada. Seu atendimento não muda.</p>}
        </section>}
        {p && !fim && <>
          <section className="panel-3d rounded-xl p-4 space-y-3">
            <h2 className="font-black text-xs uppercase tracking-widest">1. Confirme que é você</h2>
            <label className="block text-xs font-bold">CPF<input inputMode="numeric" autoComplete="off" value={cpf} onChange={(e) => setCpf(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>
            <label className="block text-xs font-bold">Data de nascimento (dia/mês/ano)<input inputMode="numeric" autoComplete="off" value={nasc} onChange={(e) => setNasc(e.target.value)} placeholder="DD/MM/AAAA" className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>
          </section>
          <TermoEscolhas termo={p.termo} empresas={p.empresas} valor={esc} onChange={setEsc} leu={leu} onLeu={setLeu} />
          <button type="button" disabled={envia || !leu || !esc.adesao || !cpf || !nasc} onClick={() => void enviar()} className="btn-3d min-h-[48px] w-full text-sm font-black uppercase tracking-widest disabled:opacity-50">
            {envia ? "Registrando…" : "Registrar minha decisão"}</button>
        </>}
      </div>
    </div>
  );
}
