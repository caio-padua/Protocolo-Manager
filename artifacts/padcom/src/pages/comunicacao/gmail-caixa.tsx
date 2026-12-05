// Aba E-mail (Gmail) da Central de Atendimento: mesmas regras dos outros canais, sem mostrar o corpo dos e-mails.
import { useCallback, useEffect, useState } from "react";
import { BASE } from "./_shared";
import { getCollabToken } from "@/lib/collab-auth";

const auth = (): Record<string, string> => { const t = getCollabToken(); return t ? { Authorization: `Bearer ${t}` } : {}; };
type Conta = { id: number; endereco: string; ativo: boolean; envio_automatico: boolean; estado_conexao: string };
type Linha = { id: number; assunto: string; estado: string; motivo: string | null; categoria: string | null; identidade: string | null; de: string; resposta_id: number | null; resposta_estado: string | null; resposta_erro: string | null };
const ESTADO: Record<string, string> = { pendente_aprovacao: "Resposta pronta, aguardando aprovação", enviando: "Enviando", aceito: "Aceito pelo Gmail (ainda não é entrega)", enviado: "Conferido em Enviados", entregue: "Entregue (com prova)", erro: "Erro", resultado_incerto: "Resultado incerto: conferir antes de repetir" };

export function GmailCaixa() {
  const [contas, setContas] = useState<Conta[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(`${BASE}/api/central-atendimento/gmail`, { headers: auth() });
    if (!r.ok) { setMsg(`Não foi possível carregar os e-mails (erro ${r.status}).`); return; }
    const j = await r.json(); setContas(j.contas); setLinhas(j.mensagens); setMsg(null);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const acao = async (url: string) => {
    const r = await fetch(`${BASE}/api/central-atendimento/gmail/${url}`, { method: "POST", headers: auth() });
    setMsg(r.ok ? null : `Falhou (erro ${r.status}).`); await carregar();
  };
  return (
    <div className="panel-3d p-5 space-y-4" data-testid="gmail-caixa">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[13px] font-black uppercase tracking-wide">Caixa de e-mail da clínica</h2>
        <button type="button" className="bevel-3d px-4 py-2 text-[12px] font-black uppercase" onClick={() => acao("sincronizar")} data-testid="gmail-sincronizar">Buscar novos e-mails</button>
      </div>
      {msg && <p role="alert" className="text-[12px] font-bold">{msg}</p>}
      <table className="w-full text-[12px]">
        <caption className="text-left font-black uppercase">Contas mapeadas para esta clínica</caption>
        <thead><tr><th className="text-left">Endereço</th><th className="text-left">Conexão</th><th className="text-left">Envio automático</th></tr></thead>
        <tbody>{contas.map((c) => <tr key={c.id}><td>{c.endereco}</td><td>{c.estado_conexao}</td><td>{c.envio_automatico ? "Ligado" : "Desligado (aprovação humana)"}</td></tr>)}
          {!contas.length && <tr><td colSpan={3}>Nenhuma conta Gmail mapeada.</td></tr>}</tbody>
      </table>
      <table className="w-full text-[12px]">
        <caption className="text-left font-black uppercase">E-mails recebidos (sem corpo da mensagem)</caption>
        <thead><tr><th className="text-left">Remetente</th><th className="text-left">Assunto</th><th className="text-left">Identidade</th><th className="text-left">Situação</th><th className="text-left">Resposta</th><th /></tr></thead>
        <tbody>{linhas.map((l) => (
          <tr key={l.id}>
            <td>{l.de}</td><td>{l.assunto}</td><td>{l.identidade ?? "-"}</td>
            <td>{l.estado}{l.motivo ? ` (${l.motivo})` : ""}</td>
            <td>{l.resposta_estado ? (ESTADO[l.resposta_estado] ?? l.resposta_estado) : "-"}{l.resposta_erro ? `: ${l.resposta_erro}` : ""}</td>
            <td className="space-x-2">
              {l.resposta_estado === "pendente_aprovacao" && <button type="button" className="bevel-3d px-2 py-1 font-black uppercase" onClick={() => acao(`respostas/${l.resposta_id}/aprovar-envio`)}>Aprovar envio</button>}
              {l.resposta_estado === "aceito" && <button type="button" className="bevel-3d px-2 py-1 font-black uppercase" onClick={() => acao(`respostas/${l.resposta_id}/conferir`)}>Conferir envio</button>}
            </td>
          </tr>))}
          {!linhas.length && <tr><td colSpan={6}>Nenhum e-mail recebido ainda.</td></tr>}</tbody>
      </table>
    </div>
  );
}
