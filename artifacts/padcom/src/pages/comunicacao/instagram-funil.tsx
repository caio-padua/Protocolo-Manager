// Aba Instagram da Central de Atendimento: estado verdadeiro da conexão, campanhas por publicação e leads de pacientes.
import { useCallback, useEffect, useState } from "react";
import { BASE } from "./_shared";
import { getCollabToken } from "@/lib/collab-auth";

const auth = (): Record<string, string> => { const t = getCollabToken(); return t ? { Authorization: `Bearer ${t}` } : {}; };
const J = { "Content-Type": "application/json" };
type Conta = { id: number; username: string | null; igUserId: string; status: string; tokenExpiraEm: string | null; tokenExpirado: boolean; diagnostico: string | null };
type Estado = { appConfigurado: boolean; webhookUrl: string; redirectUri: string; pendenciasMeta: string[]; contas: Conta[] };
type Camp = { id: number; nome: string; mediaId: string | null; palavrasChave: string[]; enviados: number; limiteEnvios: number | null; ativa: boolean; abertos: number; conversoes: number };
type Lead = { id: number; nome: string; contato: string; assunto: string | null; etapa: string; criadoEm: string };
const ETAPAS = ["concluido", "contato", "agendamento", "consulta"];
const ROT: Record<string, string> = { concluido: "Formulário concluído", contato: "Contato feito", agendamento: "Agendado", consulta: "Consulta realizada" };

export function InstagramFunil() {
  const [est, setEst] = useState<Estado | null>(null);
  const [camps, setCamps] = useState<Camp[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState({ nome: "", mediaId: "", palavras: "EU QUERO", mensagem: "Que bom seu interesse! Preencha seus dados neste link:", limite: "" });

  const carregar = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all(["status", "campanhas", "leads"].map((p) => fetch(`${BASE}/api/instagram/${p}`, { headers: auth() }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })));
      setEst(a); setCamps(b); setLeads(c); setMsg(null);
    } catch (e) { setMsg(`Não foi possível carregar o Instagram (erro ${(e as Error).message}).`); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const chamar = async (url: string, method: string, body?: unknown) => {
    const r = await fetch(`${BASE}/api/instagram/${url}`, { method, headers: { ...J, ...auth() }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg((j as { error?: string }).error ?? `Falhou (erro ${r.status}).`); else setMsg(null);
    await carregar(); return { r, j };
  };
  const conectar = async () => { const { r, j } = await chamar("oauth/iniciar", "POST"); if (r.ok) window.open((j as { url: string }).url, "_blank", "noopener"); };
  const criar = async () => {
    const conta = est?.contas.find((c) => c.status === "conectada");
    if (!conta) { setMsg("Conecte uma conta do Instagram antes de criar a campanha."); return; }
    await chamar("campanhas", "POST", { contaId: conta.id, nome: f.nome, mediaId: f.mediaId || null, palavrasChave: f.palavras.split(",").map((s) => s.trim()).filter(Boolean), mensagemInicial: f.mensagem, limiteEnvios: f.limite ? Number(f.limite) : null });
  };

  return (
    <div className="grid gap-4" data-testid="instagram-funil">
      {msg && <div role="alert" className="panel-3d-sub p-3 text-sm font-semibold">{msg}</div>}
      <section className="panel-3d p-4">
        <h3 className="text-[12px] font-black uppercase tracking-wide">Conexão com o Instagram</h3>
        {est && !est.appConfigurado && <p className="mt-2 text-sm">Conexão ainda não disponível: o aplicativo da Meta não está configurado.</p>}
        <ul className="mt-2 list-disc pl-5 text-sm">{est?.pendenciasMeta.map((p) => <li key={p}>{p}</li>)}</ul>
        {est && <p className="mt-2 text-xs">Endereço do webhook: <b>{est.webhookUrl}</b><br />Endereço de retorno do login: <b>{est.redirectUri}</b></p>}
        <div className="mt-3 grid gap-2">
          {est?.contas.map((c) => (
            <div key={c.id} className="panel-3d-sub flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span><b>@{c.username ?? c.igUserId}</b> — {c.status === "conectada" ? (c.tokenExpirado ? "autorização vencida" : "conectada") : c.status === "token_invalido" ? "autorização recusada pela Meta: reconecte" : c.status}{c.diagnostico ? ` (${c.diagnostico})` : ""}</span>
              <button type="button" className="bevel-3d px-3 py-2 text-xs font-black uppercase" onClick={() => chamar(`contas/${c.id}`, "DELETE")}>Desvincular</button>
            </div>
          ))}
          {est && !est.contas.length && <p className="text-sm">Nenhuma conta conectada a esta clínica.</p>}
        </div>
        <button type="button" disabled={!est?.appConfigurado} className="bevel-3d mt-3 px-4 py-2 text-xs font-black uppercase disabled:opacity-50" onClick={conectar}>Conectar conta do Instagram</button>
      </section>

      <section className="panel-3d p-4">
        <h3 className="text-[12px] font-black uppercase tracking-wide">Campanhas por publicação</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input className="concave-3d p-2 text-sm" placeholder="Nome da campanha" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          <input className="concave-3d p-2 text-sm" placeholder="Identificador da publicação (media id)" value={f.mediaId} onChange={(e) => setF({ ...f, mediaId: e.target.value })} />
          <input className="concave-3d p-2 text-sm" placeholder="Palavras-chave, separadas por vírgula" value={f.palavras} onChange={(e) => setF({ ...f, palavras: e.target.value })} />
          <input className="concave-3d p-2 text-sm" placeholder="Limite de envios (opcional)" inputMode="numeric" value={f.limite} onChange={(e) => setF({ ...f, limite: e.target.value.replace(/\D/g, "") })} />
          <textarea className="concave-3d p-2 text-sm sm:col-span-2" rows={2} value={f.mensagem} onChange={(e) => setF({ ...f, mensagem: e.target.value })} />
        </div>
        <p className="mt-1 text-xs">A campanha nasce desligada. O link do formulário é acrescentado ao final da mensagem automaticamente.</p>
        <button type="button" className="bevel-3d mt-2 px-4 py-2 text-xs font-black uppercase" onClick={criar}>Criar campanha</button>
        <div className="mt-3 grid gap-2">
          {camps.map((c) => (
            <div key={c.id} className="panel-3d-sub flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span><b>{c.nome}</b> — palavras: {c.palavrasChave.join(", ")} — enviados {c.enviados}{c.limiteEnvios ? `/${c.limiteEnvios}` : ""}; formulários abertos {c.abertos}; concluídos {c.conversoes}</span>
              <button type="button" aria-pressed={c.ativa} className="bevel-3d px-3 py-2 text-xs font-black uppercase" onClick={() => chamar(`campanhas/${c.id}`, "PATCH", { ativa: !c.ativa })}>{c.ativa ? "Ligada — desligar" : "Desligada — ligar"}</button>
            </div>
          ))}
        </div>
      </section>

      <section className="panel-3d p-4">
        <h3 className="text-[12px] font-black uppercase tracking-wide">Leads de pacientes vindos do Instagram</h3>
        <div className="mt-2 grid gap-2">
          {leads.map((l) => (
            <div key={l.id} className="panel-3d-sub flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span><b>{l.nome}</b> — {l.contato}{l.assunto ? ` — ${l.assunto}` : ""}</span>
              <select className="concave-3d p-2 text-xs" value={l.etapa} onChange={(e) => chamar(`leads/${l.id}`, "PATCH", { etapa: e.target.value })}>{ETAPAS.map((x) => <option key={x} value={x}>{ROT[x]}</option>)}</select>
            </div>
          ))}
          {!leads.length && <p className="text-sm">Nenhum lead ainda. Documento clínico só é emitido após a avaliação e a assinatura do profissional.</p>}
        </div>
      </section>
    </div>
  );
}
