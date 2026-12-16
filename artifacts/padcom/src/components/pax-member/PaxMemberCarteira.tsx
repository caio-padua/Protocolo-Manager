import { useCallback, useEffect, useState } from "react";
import { TermoEscolhas, escolhasParaApi, type EmpresaDto, type Escolhas, type TermoDto } from "./TermoEscolhas";

// PAX MEMBER > contrato e adesão (carteira). O PAXONE é outro cartão (convite do PAXCARE). Separado dos planos Silver/Gold. Aceitar só aqui, pelo titular autenticado.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Cart = { nome: string; cpfMascarado: string | null; identidade: { paxId: string; estado: string; desde: string } | null;
  status: { member: string; zapsign: string; zapsignDetalhe: string | null };
  pedidos: { id: number; empresa: string; canal: string; estado: string; expiraEm: string }[];
  vinculos: { empresaId: number; empresa: string; estado: string; desde: string; revogadoEm: string | null }[];
  preferencias: { ofertas: boolean; canais: string[] }; formalizacao: { status: string; alerta: string | null } | null; aviso: string };
const fmt = (i: string | null) => (i ? new Date(i).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export default function PaxMemberCarteira({ token, somenteLeitura = false }: { token: string; somenteLeitura?: boolean }) {
  const h = { Authorization: `Bearer ${token}` };
  const [c, setC] = useState<Cart | null>(null); const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<{ pedidoId: number; termo: TermoDto; empresas: EmpresaDto[] } | null>(null);
  const [esc, setEsc] = useState<Escolhas>({ vinculos: {}, canais: [] }); const [leu, setLeu] = useState(false);
  const carregar = useCallback(async () => { const r = await fetch(`${API}/area-paciente/pax-member`, { headers: h }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Não foi possível carregar."); else { setC(j); setErro(""); } }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void carregar(); }, [carregar]);

  async function abrir(id: number) { const r = await fetch(`${API}/area-paciente/pax-member/pedidos/${id}/termo`, { headers: h }); const j = await r.json(); if (r.ok) { setAberto({ pedidoId: id, ...j }); setEsc({ vinculos: {}, canais: [] }); setLeu(false); } else setErro(j.error); }
  async function decidir() { if (!aberto) return; const r = await fetch(`${API}/area-paciente/pax-member/pedidos/${aberto.pedidoId}/decidir`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ leuTermo: leu, escolhas: escolhasParaApi(esc) }) }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha."); else { setAberto(null); setErro(""); void carregar(); } }
  async function revogar(alvo: "adesao" | "vinculo", empresaId?: number) { const r = await fetch(`${API}/area-paciente/pax-member/revogar`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ alvo, empresaId }) }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha."); else void carregar(); }

  if (!c) return <div className="concave-3d rounded-lg px-4 py-3 text-sm" role="status">{erro || "Carregando PAX Member…"}</div>;
  const pend = c.pedidos.filter((p) => p.estado === "pendente");
  const ativo = c.status.member === "ATIVO";
  async function iniciar() { const r = await fetch(`${API}/area-paciente/pax-member/iniciar`, { method: "POST", headers: h }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha."); else await abrir(j.pedidoId); }
  return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="pax-member-carteira" aria-label="PAX Member">
      <div className="login-card-topbar px-4 py-3"><p className="text-accent text-[9px] font-black uppercase tracking-widest">PAX MEMBER</p><h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>Contrato e adesão</h2></div>
      <div className="p-4 space-y-4">
        <p className="text-xs text-muted-foreground">{c.aviso}</p>
        <div role="status" aria-live="polite" className="text-sm text-red-600 min-h-[20px]">{erro}</div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="bevel-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">Carteira</p><p className="font-black">{c.status.member === "ATIVO" ? "PAX MEMBER ATIVO" : c.status.member.replace("_", " ")}</p>{c.identidade && <p className="text-xs">PAX ID {c.identidade.paxId} · desde {fmt(c.identidade.desde)}</p>}</div>
          <div className="bevel-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">Formalização</p><p className="font-black">{c.status.zapsign === "PENDENTE_DE_ASSINATURA" ? "ZAPSIGN PENDENTE DE ASSINATURA" : c.status.zapsign === "ASSINADO" ? "ZAPSIGN ASSINADO" : c.status.zapsign.replace(/_/g, " ")}</p>{c.formalizacao?.alerta && <p className="text-xs text-amber-700">{c.formalizacao.alerta}</p>}</div>
        </div>

        {!ativo && pend.length === 0 && !aberto && !somenteLeitura && <div className="bevel-3d rounded-lg p-3 space-y-2">
          <p className="text-sm">Ser PAX Member é uma escolha sua. Leia as condições e clique para aceitar. Se não aceitar, nada muda no seu atendimento.</p>
          <button type="button" onClick={() => void iniciar()} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Ler as condições e aceitar</button></div>}
        {ativo && c.status.zapsign !== "ASSINADO" && <p className="text-xs">Você é PAX Member. A ZapSign segue para o e-mail do seu cadastro, com o mesmo texto do aceite. Se não assinar, continua membro sem prejuízo; para o PAXONE a assinatura é necessária.</p>}

        {pend.length > 0 && <div className="space-y-2"><h3 className="font-black text-xs uppercase tracking-widest">Pedidos aguardando você</h3>
          {pend.map((p) => <div key={p.id} className="concave-3d rounded-lg p-3 flex flex-wrap justify-between items-center gap-2"><span className="text-sm">{p.empresa} · vale até {fmt(p.expiraEm)}</span>
            {!somenteLeitura && <button type="button" onClick={() => void abrir(p.id)} className="btn-3d min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Ler e decidir</button>}</div>)}</div>}

        {aberto && <div className="space-y-3"><TermoEscolhas termo={aberto.termo} empresas={aberto.empresas} valor={esc} onChange={setEsc} leu={leu} onLeu={setLeu} />
          <div className="flex gap-2"><button type="button" disabled={!leu || !esc.adesao} onClick={() => void decidir()} className="btn-3d min-h-[44px] flex-1 text-xs font-black uppercase tracking-widest disabled:opacity-50">Registrar minha decisão</button>
            <button type="button" onClick={() => setAberto(null)} className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Voltar</button></div></div>}

        <div className="space-y-2"><h3 className="font-black text-xs uppercase tracking-widest">Empresas vinculadas</h3>
          {c.vinculos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum vínculo. Vínculo cadastral não libera exames nem documentos.</p>}
          {c.vinculos.map((v) => <div key={v.empresaId} className="concave-3d rounded-lg p-3 flex flex-wrap justify-between items-center gap-2"><span className="text-sm">{v.empresa} · {v.estado === "ativo" ? `ativo desde ${fmt(v.desde)}` : `revogado em ${fmt(v.revogadoEm)}`}</span>
            {!somenteLeitura && v.estado === "ativo" && <button type="button" onClick={() => void revogar("vinculo", v.empresaId)} className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest">Revogar vínculo</button>}</div>)}</div>

        {c.identidade?.estado === "ativa" && <div className="space-y-1"><h3 className="font-black text-xs uppercase tracking-widest">Ofertas</h3>
          <p className="text-sm">{c.preferencias.ofertas ? `Ativas pelos canais: ${c.preferencias.canais.join(", ")}` : "Desativadas (padrão)."}</p>
          {!somenteLeitura && <button type="button" onClick={() => { if (window.confirm("Revogar a adesão ao PAX Member? Seus vínculos e ofertas serão encerrados. O atendimento não muda.")) void revogar("adesao"); }} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Revogar adesão</button>}</div>}
      </div>
    </section>
  );
}
