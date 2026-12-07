// Aba E-mail (Gmail) da Central de Atendimento: mesmas regras dos outros canais, sem mostrar o corpo dos e-mails.
import { useCallback, useEffect, useState } from "react";
import { BASE } from "./_shared";
import { getCollabToken } from "@/lib/collab-auth";

const auth = (): Record<string, string> => { const t = getCollabToken(); return t ? { Authorization: `Bearer ${t}` } : {}; };
type Conta = { id: number; endereco: string; provedor: "gmail" | "zoho"; ativo: boolean; envio_automatico: boolean; estado_conexao: string };
type Linha = { id: number; assunto: string; estado: string; motivo: string | null; categoria: string | null; identidade: string | null; de: string; resposta_id: number | null; resposta_estado: string | null; resposta_erro: string | null };
const ESTADO: Record<string, string> = { pendente_aprovacao: "Resposta pronta, aguardando aprovação", enviando: "Enviando", aceito: "Aceito pelo provedor (ainda não é entrega)", enviado: "Conferido em Enviados", entregue: "Entregue (com prova)", erro: "Erro", resultado_incerto: "Resultado incerto: conferir antes de repetir" };

type Dep = { codigo: string; rotulo: string; modo: string; prioridade_humana: boolean; sla_horas: number };
type End = { departamento_codigo: string; endereco: string | null; modo: string; estado: string; erro: string | null };
type Painel = { departamentos: Dep[]; enderecos: End[]; auditoria: Array<{ departamento_codigo: string | null; evento: string; em: string }>; solicitacoes: Array<{ id: number; pedido: string; status: string }>; metricas: Array<{ departamento: string | null; total: number }>; dominiosDaEmpresa: Array<{ id: number; dominio: string; zoho_verificado: boolean }>; podeProvisionar: boolean };
const ROTULO_ESTADO: Record<string, string> = { pendente_dominio: "Pendente: falta domínio da clínica verificado", pendente_provisionamento: "Pendente de provisionamento", criado: "Criado no Zoho", duplicado_existente: "Já existia no Zoho", erro: "Erro (pode tentar de novo)", recusado: "Recusado pelo Zoho" };

function EmailDepartamentos() {
  const [p, setP] = useState<Painel | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pedido, setPedido] = useState("");
  const carregar = useCallback(async () => {
    const r = await fetch(`${BASE}/api/central-atendimento/email-departamentos`, { headers: auth() });
    if (!r.ok) { setMsg(`Não foi possível carregar os e-mails departamentais (erro ${r.status}).`); return; }
    setP(await r.json()); setMsg(null);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const post = async (url: string, body?: unknown) => {
    const r = await fetch(`${BASE}/api/central-atendimento/email-departamentos/${url}`, { method: "POST", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const j = await r.json().catch(() => ({}));
    setMsg(!r.ok ? `Falhou (erro ${r.status}).` : (j as { motivoBloqueio?: string }).motivoBloqueio ? `Bloqueado: ${(j as { motivoBloqueio: string }).motivoBloqueio}` : null);
    await carregar();
  };
  if (!p) return <p className="text-[12px]">{msg ?? "Carregando e-mails departamentais..."}</p>;
  const dominio = p.dominiosDaEmpresa.find((d) => d.zoho_verificado);
  return (
    <div className="space-y-3" data-testid="email-departamentos">
      <h2 className="text-[13px] font-black uppercase tracking-wide">E-mails departamentais da clínica</h2>
      {msg && <p role="alert" className="text-[12px] font-bold">{msg}</p>}
      <p className="text-[12px]">Domínio da clínica verificado: {dominio ? dominio.dominio : "nenhum cadastrado para esta clínica"}</p>
      {p.podeProvisionar && (
        <button type="button" className="bevel-3d px-4 py-2 text-[12px] font-black uppercase disabled:opacity-50" disabled={!dominio} data-testid="provisionar-emails"
          onClick={() => post("provisionar", { dominioId: dominio!.id })}>Provisionar endereços no Zoho</button>
      )}
      <table className="w-full text-[12px]">
        <caption className="text-left font-black uppercase">Endereços por departamento</caption>
        <thead><tr><th className="text-left">Departamento</th><th className="text-left">Endereço</th><th className="text-left">Tipo</th><th className="text-left">Situação</th><th className="text-left">Prioridade humana</th></tr></thead>
        <tbody>{p.enderecos.map((e) => { const d = p.departamentos.find((x) => x.codigo === e.departamento_codigo); return (
          <tr key={e.departamento_codigo}><td>{d?.rotulo ?? e.departamento_codigo}</td><td>{e.endereco ?? "a definir"}</td><td>{e.modo === "caixa" ? "Caixa individual" : "Alias compartilhado"}</td>
            <td>{ROTULO_ESTADO[e.estado] ?? e.estado}{e.erro ? ` (${e.erro})` : ""}</td><td>{d?.prioridade_humana ? "Sim" : "Não"}</td></tr>); })}</tbody>
      </table>
      <table className="w-full text-[12px]">
        <caption className="text-left font-black uppercase">Recebidos por departamento (apenas contagem)</caption>
        <tbody>{p.metricas.map((m) => <tr key={m.departamento ?? "sem"}><td>{m.departamento ?? "sem departamento"}</td><td>{m.total}</td></tr>)}
          {!p.metricas.length && <tr><td>Nenhum e-mail recebido ainda.</td></tr>}</tbody>
      </table>
      <div className="flex gap-2">
        <input className="concave-3d flex-1 px-3 py-2 text-[12px]" value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Pedir alteração de um endereço (o CEO analisa)" aria-label="Pedido de alteração" />
        <button type="button" className="bevel-3d px-4 py-2 text-[12px] font-black uppercase" onClick={async () => { await post("solicitacoes", { pedido }); setPedido(""); }}>Solicitar</button>
      </div>
      <ul className="text-[12px]">{p.solicitacoes.map((q) => <li key={q.id}>{q.pedido} ({q.status})</li>)}</ul>
      <details><summary className="text-[12px] font-black uppercase">Auditoria recente</summary>
        <ul className="text-[11px]">{p.auditoria.map((a, i) => <li key={i}>{new Date(a.em).toLocaleString("pt-BR")} · {a.departamento_codigo ?? "geral"} · {a.evento}</li>)}</ul></details>
    </div>
  );
}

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
      <EmailDepartamentos />
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[13px] font-black uppercase tracking-wide">Caixa de e-mail da clínica</h2>
        <button type="button" className="bevel-3d px-4 py-2 text-[12px] font-black uppercase" onClick={() => acao("sincronizar")} data-testid="gmail-sincronizar">Buscar novos e-mails</button>
      </div>
      {msg && <p role="alert" className="text-[12px] font-bold">{msg}</p>}
      <table className="w-full text-[12px]">
        <caption className="text-left font-black uppercase">Contas mapeadas para esta clínica</caption>
        <thead><tr><th className="text-left">Endereço</th><th className="text-left">Conexão</th><th className="text-left">Envio automático</th></tr></thead>
        <tbody>{contas.map((c) => <tr key={c.id}><td>{c.endereco} — {c.provedor === "zoho" ? "Zoho" : "Gmail"}</td><td>{c.estado_conexao}</td><td>{c.provedor === "zoho" ? "Desligado durante a homologação" : c.envio_automatico ? "Ligado" : "Desligado (aprovação humana)"}</td></tr>)}
          {!contas.length && <tr><td colSpan={3}>Nenhuma conta de e-mail mapeada.</td></tr>}</tbody>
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
