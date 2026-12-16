import { useState } from "react";

// PAXCARE > Dados cadastrais. É o MESMO cadastro do PAXMED: gravar aqui muda lá; o valor antigo fica no histórico do PAXMED.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Campo = "name" | "email" | "phone" | "address" | "complemento" | "pais" | "instagram";
type Dados = { cpfMascarado: string | null; nascimento: string | null; campos: Record<Campo, string> };
const ROTULOS: [Campo, string, string][] = [["name", "Nome completo", "text"], ["email", "E-mail", "email"], ["phone", "Telefone (com DDD)", "tel"], ["address", "Endereço", "text"], ["complemento", "Complemento", "text"], ["pais", "País", "text"], ["instagram", "Instagram", "text"]];
const nasc = (n: string | null) => (n && /^\d{4}-\d{2}-\d{2}/.test(n) ? n.slice(0, 10).split("-").reverse().join("/") : n ?? "—");

export default function PaxCareDadosCadastrais({ token, somenteLeitura = false }: { token: string; somenteLeitura?: boolean }) {
  const h = { Authorization: `Bearer ${token}` };
  const [aberto, setAberto] = useState(false); const [d, setD] = useState<Dados | null>(null); const [f, setF] = useState<Record<Campo, string> | null>(null);
  const [msg, setMsg] = useState(""); const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);

  async function abrir() {
    if (aberto) { setAberto(false); return; }
    const r = await fetch(`${API}/area-paciente/pax-member/cadastro`, { headers: h }); const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErro(j.error ?? "Não foi possível carregar seus dados."); setAberto(true); return; }
    setD(j); setF(j.campos); setErro(""); setMsg(""); setAberto(true);
  }
  async function salvar() {
    if (!d || !f) return; setSalvando(true); setErro(""); setMsg("");
    const mudou = Object.fromEntries((Object.keys(f) as Campo[]).filter((k) => f[k] !== d.campos[k]).map((k) => [k, f[k]]));
    if (!Object.keys(mudou).length) { setSalvando(false); setMsg("Nenhuma alteração para salvar."); return; }
    const r = await fetch(`${API}/area-paciente/pax-member/cadastro`, { method: "PUT", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify(mudou) });
    const j = await r.json().catch(() => ({})); setSalvando(false);
    if (!r.ok) { setErro(j.error ?? "Não foi possível salvar."); return; }
    setD(j); setF(j.campos); setMsg("Dados atualizados. Eles valem também no PAXMED; o dado anterior fica guardado lá.");
  }

  return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="paxcare-dados-cadastrais" aria-label="Dados cadastrais">
      <div className="login-card-topbar px-4 py-3 flex items-center justify-between gap-2">
        <div><p className="text-accent text-[9px] font-black uppercase tracking-widest">PAXCARE</p><h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>Dados cadastrais</h2></div>
        <button type="button" aria-expanded={aberto} onClick={() => void abrir()} className="btn-3d min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">{aberto ? "Fechar" : "Dados cadastrais"}</button>
      </div>
      {aberto && <div className="p-4 space-y-3">
        <div role="status" aria-live="polite" className="text-sm min-h-[20px]"><span className="text-red-600">{erro}</span><span className="text-emerald-700">{msg}</span></div>
        {d && f && <>
          <p className="text-xs text-muted-foreground">É o mesmo cadastro usado pelo PAXMED. Se você mudar algo aqui, muda lá; o dado antigo fica guardado no histórico do PAXMED e não pode ser apagado.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="concave-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">CPF (não muda)</p><p className="font-black">{d.cpfMascarado ?? "—"}</p></div>
            <div className="concave-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">Nascimento (não muda)</p><p className="font-black">{nasc(d.nascimento)}</p></div>
            {ROTULOS.map(([k, rot, tipo]) => <label key={k} className="block"><span className="text-[9px] font-black uppercase tracking-widest">{rot}</span>
              <input type={tipo} value={f[k]} disabled={somenteLeitura} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>)}
          </div>
          {!somenteLeitura && <button type="button" disabled={salvando} onClick={() => void salvar()} className="btn-3d min-h-[44px] px-5 text-xs font-black uppercase tracking-widest disabled:opacity-50">{salvando ? "Salvando…" : "Salvar alterações"}</button>}
        </>}
      </div>}
    </section>
  );
}
