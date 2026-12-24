import { useEffect, useRef, useState } from "react";
import PaxMemberCadastroProgressivo from "@/components/pax-member/PaxMemberCadastroProgressivo";

// PM-MED-01: tela de homologação (só em desenvolvimento; a API responde 404 sem PM_HOMOLOGACAO_ATIVA=1). Limitações: docs/auditoria/pm-med-01/AMBIENTE-E-LIMITACOES.md
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Perfil = { chave: string; nome: string; descricao: string }; type Clinica = { chave: string; nome: string };
type Item = { campo: string; estado: string; valor?: number; unidade?: string; data?: string; origem?: string };

export default function PaxMemberHomologacaoPage() {
  const [perfis, setPerfis] = useState<Perfil[]>([]); const [clinicas, setClinicas] = useState<Clinica[]>([]);
  const [perfil, setPerfil] = useState(""); const [token, setToken] = useState(""); const [erro, setErro] = useState("");
  const [clinica, setClinica] = useState("horizonte"); const [leitura, setLeitura] = useState<{ status: number; corpo: { clinica?: string; itens?: Item[]; error?: string } } | null>(null);
  useEffect(() => { void fetch(`${API}/pax-member/homologacao/perfis`).then((r) => r.json()).then((j) => { setPerfis(j.perfis ?? []); setClinicas(j.clinicas ?? []); }).catch(() => setErro("Homologação indisponível neste ambiente.")); }, []);
  const seq = useRef(0);   // cada troca de perfil/clínica/alteração invalida respostas ainda em voo
  const descartarLeitura = () => { seq.current += 1; setLeitura(null); };
  function trocarClinica(c: string) { setClinica(c); descartarLeitura(); }
  async function entrar(chave: string) {
    descartarLeitura(); setPerfil(chave); setToken("");
    const r = await fetch(`${API}/pax-member/homologacao/entrar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: chave }) });
    const j = await r.json().catch(() => ({})); if (r.ok) setToken(j.token); else setErro(j.error ?? "Falha ao entrar.");
  }
  async function lerComoClinica() {
    const minha = ++seq.current; const alvoPerfil = perfil, alvoClinica = clinica;
    const r = await fetch(`${API}/pax-member/homologacao/profissional/leitura?perfil=${alvoPerfil}&clinica=${alvoClinica}`); const corpo = await r.json().catch(() => ({}));
    if (minha !== seq.current) return;           // resposta atrasada de outra clínica, ficha ou estado anterior
    setLeitura({ status: r.status, corpo });
  }
  async function reiniciar() { descartarLeitura(); await fetch(`${API}/pax-member/homologacao/reiniciar`, { method: "POST" }); if (perfil) await entrar(perfil); }
  return (
    <main className="min-h-screen p-4 max-w-4xl mx-auto space-y-4" data-testid="pm-homologacao">
      <header className="panel-3d rounded-xl p-4"><p className="text-[9px] font-black uppercase tracking-widest">PAX MEMBER · PAX MED</p>
        <h1 className="font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>PAX Member: cadastro progressivo e autorização por campo</h1>
        <p className="text-sm">Escolha um perfil para abrir o cadastro. O que você salvar fica gravado.</p></header>
      {erro && <p role="alert" className="text-red-700 text-sm">{erro}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Perfis">{perfis.map((p) => <button key={p.chave} type="button" data-testid={`pm-perfil-${p.chave}`} aria-pressed={perfil === p.chave} onClick={() => void entrar(p.chave)} className={`min-h-[44px] px-4 text-left ${perfil === p.chave ? "btn-3d" : "bevel-3d"}`}><b className="text-xs uppercase tracking-widest">{p.nome}</b><br /><span className="text-[11px]">{p.descricao}</span></button>)}
        <button type="button" onClick={() => void reiniciar()} className="bevel-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Recomeçar os 3 perfis</button></div>
      {token && <PaxMemberCadastroProgressivo token={token} comCartaoCadastral={false} onAlterou={descartarLeitura} />}
      {token && <section className="panel-3d rounded-xl p-4 space-y-2" data-testid="pm-visao-profissional" aria-label="Visão do profissional">
        <h2 className="font-black text-lg">Visão do profissional (PAX Med)</h2>
        <p className="text-xs">O profissional lê pelo servidor, com a sessão da própria clínica. Só aparece o que o titular autorizou e que ainda vale.</p>
        <div className="flex flex-wrap gap-2 items-end"><label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Clínica do profissional</span>
          <select value={clinica} onChange={(e) => trocarClinica(e.target.value)} className="concave-3d min-h-[44px] rounded-lg px-3 text-sm bg-transparent block">{clinicas.map((c) => <option key={c.chave} value={c.chave}>{c.nome}</option>)}</select></label>
          <button type="button" onClick={() => void lerComoClinica()} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Ler como esta clínica</button></div>
        {leitura && <div role="status" className="concave-3d rounded-lg p-3 text-sm" data-testid="pm-leitura">
          <p><b>Resposta do servidor: {leitura.status}</b> {leitura.corpo.error ?? ""}</p>
          {leitura.corpo.itens?.length === 0 && <p>Nenhum campo liberado para esta clínica.</p>}
          <ul>{leitura.corpo.itens?.map((i) => <li key={i.campo}>{i.campo}: {i.estado === "consentido" ? `${String(i.valor).replace(".", ",")} ${i.unidade} (${i.data}, ${i.origem === "relato_titular" ? "informado pelo titular" : "medido"})` : "dado mudou: aguardando novo aceite do titular"}</li>)}</ul></div>}
      </section>}
    </main>
  );
}
