import { useCallback, useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import VincularMembroClinica from "@/components/pax-member/VincularMembroClinica";

// PAXMED > recepção: localizar, conferir documento, pedir vínculo. O funcionário NUNCA aceita pelo paciente.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const J = { "Content-Type": "application/json" };
type St = { member: string; paxId: string | null; zapsign: string; zapsignDetalhe: string | null };
type Achado = { resultado: string; orientacao?: string; clientId?: number; nome?: string; cpfMascarado?: string; divergencia?: boolean; status?: St; empresaId?: number };
type Pedido = { id: number; nome: string; canal: string; estado: string; expiraEm: string; reenvios: number; sintetico: boolean };
const ROT: Record<string, string> = { ATIVO: "PAX MEMBER ATIVO", REVOGADO: "PAX MEMBER REVOGADO", CONVITE_PENDENTE: "CONVITE PENDENTE", RECUSOU: "RECUSOU", NAO_CONVIDADO: "NÃO CONVIDADO" };
const ZAP: Record<string, string> = { NAO_APLICAVEL: "ZAPSIGN: NÃO SE APLICA", PENDENTE_DE_ASSINATURA: "ZAPSIGN PENDENTE DE ASSINATURA", ASSINADO: "ZAPSIGN ASSINADO", RECUSADO: "ZAPSIGN RECUSADO" };

export default function PaxMemberRecepcaoPage() {
  const [cpf, setCpf] = useState(""); const [nome, setNome] = useState(""); const [nasc, setNasc] = useState(""); const [tel, setTel] = useState("");
  const [ach, setAch] = useState<Achado | null>(null); const [erro, setErro] = useState(""); const [msg, setMsg] = useState("");
  const [doc, setDoc] = useState(""); const [canal, setCanal] = useState("presencial");
  const [uni, setUni] = useState("paxlab"); const [unis, setUnis] = useState<{ id: string; nome: string }[]>([]);
  const [rcpf, setRcpf] = useState(""); const [rnasc, setRnasc] = useState(""); const [rfin, setRfin] = useState("");
  const [rec, setRec] = useState<{ reconhecido: boolean; mensagem?: string; status?: string; unidade?: { nome: string; ambiente: string }; elegibilidade?: { situacao: string; beneficio: string | null; observacao: string | null }; acao?: string | null } | null>(null);
  const [terminal, setTerminal] = useState(""); const [peds, setPeds] = useState<Pedido[]>([]);

  const lista = useCallback(async () => { const r = await fetch(`${API}/pax-member/recepcao/pedidos`, { headers: collabAuthHeaders() }); if (r.ok) setPeds((await r.json()).pedidos); }, []);
  useEffect(() => { void lista(); }, [lista]);

  useEffect(() => { void (async () => { const r = await fetch(`${API}/pax-member/unidades`, { headers: collabAuthHeaders() }); if (r.ok) setUnis((await r.json()).unidades); })(); }, []);
  async function reconhecer() {
    setErro(""); setMsg(""); setRec(null);
    const r = await fetch(`${API}/pax-member/unidades/${uni}/reconhecer`, { method: "POST", headers: collabAuthHeaders(J), body: JSON.stringify({ cpf: rcpf, nascimento: rnasc, contexto: "atendimento" }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha na consulta."); else setRec(j);
  }
  async function solicitarUnidade() {
    setErro(""); const r = await fetch(`${API}/pax-member/unidades/${uni}/solicitar-vinculo`, { method: "POST", headers: collabAuthHeaders(J), body: JSON.stringify({ cpf: rcpf, nascimento: rnasc, finalidade: rfin }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Não foi possível solicitar."); else setMsg(j.mensagem);
  }
  async function localizar() {
    setErro(""); setMsg(""); setAch(null); setTerminal("");
    const r = await fetch(`${API}/pax-member/recepcao/localizar`, { method: "POST", headers: collabAuthHeaders(J), body: JSON.stringify({ cpf, nome: nome || undefined, nascimento: nasc || undefined }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha ao localizar."); else setAch(j);
  }
  async function pedir() {
    if (!ach?.clientId) return; setErro(""); setMsg("");
    const r = await fetch(`${API}/pax-member/recepcao/pedidos`, { method: "POST", headers: collabAuthHeaders(J), body: JSON.stringify({ clientId: ach.clientId, canal, documentoTipo: canal === "presencial" ? doc : undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErro(j.error ?? "Não foi possível criar o pedido."); return; }
    if (j.caminhoTerminal) setTerminal(j.caminhoTerminal); else setMsg(j.mensagem);
    void lista();
  }
  async function cancelar(id: number) { await fetch(`${API}/pax-member/recepcao/pedidos/${id}/cancelar`, { method: "POST", headers: collabAuthHeaders() }); void lista(); }

  return (
    <div className="space-y-4 max-w-4xl" data-testid="pax-member-recepcao">
      <header className="panel-3d rounded-xl overflow-hidden"><div className="login-card-topbar px-5 py-4">
        <p className="text-accent text-[9px] font-black uppercase tracking-widest">PAXMED · RECEPÇÃO</p>
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Cadastro e convite PAX Member</h1>
        <p className="text-muted-foreground text-xs mt-1">Conhecer nome, CPF, nascimento e telefone não é autorização. Só o paciente aceita, no terminal ou no link dele.</p>
      </div></header>

      <section className="panel-3d rounded-xl p-4 grid sm:grid-cols-2 gap-3" aria-label="Dados do paciente">
        {([["CPF", cpf, setCpf], ["Nome completo", nome, setNome], ["Nascimento (DD/MM/AAAA)", nasc, setNasc], ["Telefone", tel, setTel]] as const).map(([r, v, s]) => (
          <label key={r} className="text-xs font-bold">{r}<input value={v} onChange={(e) => s(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>))}
        <button type="button" onClick={() => void localizar()} className="btn-3d min-h-[44px] sm:col-span-2 text-xs font-black uppercase tracking-widest">Localizar paciente</button>
      </section>
      <div role="status" aria-live="polite" className="min-h-[20px] text-sm text-red-600">{erro}</div>
      {msg && <p className="concave-3d rounded-lg px-4 py-3 text-sm">{msg}</p>}

      {ach && <section className="panel-3d rounded-xl p-4 space-y-3" data-testid="achado">
        {ach.resultado === "sua_clinica" && <>
          <p className="font-black text-lg break-words">{ach.nome}</p><p className="text-xs">CPF {ach.cpfMascarado}</p>
          {ach.divergencia && <p className="concave-3d rounded-lg px-3 py-2 text-xs text-amber-700">Nome ou nascimento digitados diferem do cadastro. Confira o documento antes de seguir.</p>}
          <div className="flex flex-wrap gap-2">
            <span className="bevel-3d px-3 py-2 text-[10px] font-black uppercase tracking-widest">{ROT[ach.status!.member]}</span>
            <span className="bevel-3d px-3 py-2 text-[10px] font-black uppercase tracking-widest">{ZAP[ach.status!.zapsign]}</span>
          </div>
          {ach.status!.member !== "ATIVO" && <div className="space-y-2">
            <label className="text-xs font-bold block">Canal do pedido
              <select value={canal} onChange={(e) => setCanal(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base">
                <option value="presencial">Presencial (terminal da clínica)</option><option value="email">Link por e-mail</option><option value="whatsapp">Link por WhatsApp</option><option value="telegram">Link por Telegram</option></select></label>
            {canal === "presencial" && <label className="text-xs font-bold block">Documento de identidade conferido (tipo)
              <input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="Exemplo: RG, CNH" className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>}
            <button type="button" onClick={() => void pedir()} disabled={canal === "presencial" && !doc.trim()} className="btn-3d min-h-[44px] w-full text-xs font-black uppercase tracking-widest disabled:opacity-50">Pedir vínculo ao paciente</button>
          </div>}
        </>}
        {ach.resultado !== "sua_clinica" && <p className="text-sm">{ach.resultado === "cpf_invalido" ? "CPF inválido." : ach.orientacao}</p>}
        {terminal && <div className="concave-3d rounded-lg p-3 space-y-2"><p className="text-sm font-bold">Entregue o aparelho ao paciente. Só ele escolhe SIM AUTORIZO ou NÃO AUTORIZO.</p>
          <a href={`${import.meta.env.BASE_URL.replace(/\/$/, "")}${terminal}`} target="_blank" rel="noreferrer" className="btn-3d inline-flex items-center min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Abrir terminal do paciente</a></div>}
      </section>}

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Reconhecimento por unidade" data-testid="reconhecimento-unidade">
        <h2 className="font-black text-xs uppercase tracking-widest">Reconhecer membro em uma unidade PAX</h2>
        <p className="text-xs text-muted-foreground">Use só quando o próprio cliente informar o CPF e provar a identidade. A resposta não mostra clínica de origem nem dados de saúde.</p>
        <label className="text-xs font-bold block">Unidade<select value={uni} onChange={(e) => setUni(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base">{unis.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs font-bold">CPF do cliente<input value={rcpf} onChange={(e) => setRcpf(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>
          <label className="text-xs font-bold">Nascimento (DD/MM/AAAA)<input value={rnasc} onChange={(e) => setRnasc(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>
        </div>
        <button type="button" onClick={() => void reconhecer()} className="btn-3d min-h-[44px] w-full text-xs font-black uppercase tracking-widest">Reconhecer PAX Member</button>
        {rec && (rec.reconhecido ? <div className="concave-3d rounded-lg p-3 space-y-2" data-testid="resultado-reconhecimento">
          <span className="bevel-3d inline-block px-3 py-2 text-[10px] font-black uppercase tracking-widest">{rec.status}</span>
          <p className="text-sm">{rec.unidade?.nome} · {rec.elegibilidade?.situacao === "ELEGIVEL" ? "ELEGÍVEL aos benefícios desta unidade" : "ONBOARDING PRÓPRIO"}</p>
          <p className="text-xs">{rec.elegibilidade?.beneficio ?? rec.elegibilidade?.observacao}</p>
          {rec.acao && <><label className="text-xs font-bold block">Finalidade do vínculo<input value={rfin} onChange={(e) => setRfin(e.target.value)} className="concave-3d w-full min-h-[44px] px-3 mt-1 text-base" /></label>
            <button type="button" onClick={() => void solicitarUnidade()} disabled={rfin.trim().length < 10} className="btn-3d min-h-[44px] w-full text-xs font-black uppercase tracking-widest disabled:opacity-50">SOLICITAR VÍNCULO</button></>}
        </div> : <p className="concave-3d rounded-lg px-3 py-2 text-sm">{rec.mensagem}</p>)}
      </section>

      <VincularMembroClinica />

      <section className="space-y-2" aria-label="Pedidos"><h2 className="font-black text-xs uppercase tracking-widest">Pedidos desta clínica</h2>
        {peds.length === 0 && <p className="concave-3d rounded-lg px-4 py-3 text-sm">Nenhum pedido ainda.</p>}
        {peds.map((p) => <div key={p.id} className="panel-3d rounded-xl p-3 flex flex-wrap items-center justify-between gap-2" data-testid={`pedido-${p.id}`}>
          <div><p className="font-bold break-words">{p.nome}{p.sintetico ? " (teste)" : ""}</p><p className="text-xs text-muted-foreground">{p.canal} · {p.estado.toUpperCase()} · reenvios {p.reenvios}</p></div>
          {p.estado === "pendente" && <button type="button" onClick={() => void cancelar(p.id)} className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest">Cancelar pedido</button>}
        </div>)}
      </section>
    </div>
  );
}
