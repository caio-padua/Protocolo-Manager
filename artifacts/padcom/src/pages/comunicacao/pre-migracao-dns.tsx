// Painel de pré-migração do DNS (Registro.br -> Cloudflare) de um domínio clínico vinculado a empresa. Somente o CEO vê.
import { useCallback, useEffect, useState } from "react";
import { BASE } from "./_shared";
import { collabAuthHeaders } from "@/lib/collab-auth";

type Reg = { tipo: string; nome: string; conteudo: string; prioridade?: number };
type Painel = {
  ok: boolean; motivo?: string; dominio: string;
  registro: { registrador: string | null; expiraEm: string | null; permanece: string };
  dnsAtual: { registros: Reg[]; nameserversNoRegistro: string[] | null };
  dnssec: { ativo: boolean | null; aviso: string | null };
  cloudflare: { token: string; zona: { id: string; status: string; nameserversAtribuidos: string[] } | null };
  zoho: { credenciais: boolean; regiao: { codigo: string; confirmada: boolean }; dominioVerificado: boolean };
  registrosPlanejados: Array<Reg & { situacaoHoje: string; aplicavel: boolean }>;
  departamentos: Array<{ departamento_codigo: string; endereco: string | null; estado: string }>;
  acoesPendentes: Array<{ quem: string; acao: string }>;
  etapas: Array<{ ordem: number; etapa: string; dono: string; estado: "concluida" | "pendente" | "bloqueada"; bloqueadaPor?: string }>;
  servidoresDeNomesDoCloudflare: string[]; trocaDeServidoresLiberada: boolean;
};
const TOKEN: Record<string, string> = { ausente: "Ausente: falta colar no cofre", invalido: "Inválido: o Cloudflare recusou", valido: "Válido", indisponivel: "Cloudflare sem resposta" };

export function PreMigracaoDns({ dominioId }: { dominioId: number }) {
  const [p, setP] = useState<Painel | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(`${BASE}/api/dominios/${dominioId}/pre-migracao`, { headers: collabAuthHeaders() });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) { setP(null); setMsg(j?.motivo ? `Fora do escopo: ${j.motivo}` : `Não foi possível carregar (erro ${r.status}).`); return; }
    setP(j); setMsg(null);
  }, [dominioId]);
  useEffect(() => { void carregar(); }, [carregar]);
  const acao = async (caminho: string) => {
    const r = await fetch(`${BASE}/api/dominios/${dominioId}/${caminho}`, { method: "POST", headers: { ...collabAuthHeaders(), "Content-Type": "application/json" }, body: "{}" });
    const j = await r.json().catch(() => ({}));
    setMsg(!r.ok ? `Recusado (erro ${r.status}).` : (j as { estado?: string }).estado === "aguardando_credencial" ? "Aguardando o token do Cloudflare no cofre." : (j as { estado?: string }).estado === "aguardando_credencial_zoho" ? "Aguardando credencial do Zoho aceita pelo Zoho." : null);
    await carregar();
  };
  if (!p) return <p className="text-[12px]" data-testid="pre-migracao-dns">{msg ?? "Carregando pré-migração..."}</p>;
  return (
    <div className="space-y-3 text-[12px]" data-testid="pre-migracao-dns">
      <h3 className="text-[13px] font-black uppercase tracking-wide">Pré-migração do DNS de {p.dominio}</h3>
      {msg && <p role="alert" className="font-bold">{msg}</p>}
      <p>{p.registro.permanece}. Vence em {p.registro.expiraEm ?? "data não informada"}.</p>
      <table className="w-full" data-testid="etapas-onboarding-dominio">
        <caption className="text-left font-black uppercase">Etapas do onboarding do domínio (estado real)</caption>
        <tbody>{p.etapas.map((e) => <tr key={e.ordem}><td>{e.ordem}</td><td>{e.etapa}</td><td>{e.dono === "titular" ? "Titular" : "Sistema"}</td><td><b>{e.estado === "concluida" ? "Concluída" : e.estado === "bloqueada" ? "Bloqueada" : "Pendente"}</b>{e.bloqueadaPor ? ` (${e.bloqueadaPor.replace(/_/g, " ")})` : ""}</td></tr>)}</tbody>
      </table>
      <p>{p.trocaDeServidoresLiberada ? `Troca de servidores liberada. Usar exatamente: ${p.servidoresDeNomesDoCloudflare.join(" e ")}.` : "Troca de servidores de nomes BLOQUEADA até existir zona no Cloudflare e o DS antigo ser removido no Registro.br."}</p>
      <table className="w-full">
        <caption className="text-left font-black uppercase">Situação atual</caption>
        <tbody>
          <tr><td>Servidores de nomes no Registro.br</td><td>{p.dnsAtual.nameserversNoRegistro?.join(", ") ?? "não consultado"}</td></tr>
          <tr><td>DNSSEC</td><td>{p.dnssec.ativo === null ? "não consultado" : p.dnssec.ativo ? "ATIVO (remover o DS antes de trocar os servidores)" : "inativo"}</td></tr>
          <tr><td>Token do Cloudflare</td><td>{TOKEN[p.cloudflare.token] ?? p.cloudflare.token}</td></tr>
          <tr><td>Zona no Cloudflare</td><td>{p.cloudflare.zona ? `${p.cloudflare.zona.status} (${p.cloudflare.zona.id})` : "ainda não criada"}</td></tr>
          <tr><td>Servidores de nomes atribuídos pelo Cloudflare</td><td>{p.cloudflare.zona?.nameserversAtribuidos.join(", ") || "só aparecem depois que a zona for criada"}</td></tr>
          <tr><td>Zoho: credencial / região / domínio verificado</td><td>{p.zoho.credenciais ? "presente" : "ausente"} / {p.zoho.regiao.confirmada ? p.zoho.regiao.codigo : "não confirmada"} / {p.zoho.dominioVerificado ? "sim" : "não"}</td></tr>
        </tbody>
      </table>
      <table className="w-full">
        <caption className="text-left font-black uppercase">DNS público atual</caption>
        <tbody>{p.dnsAtual.registros.map((r, i) => <tr key={i}><td>{r.tipo}</td><td>{r.nome}</td><td>{r.prioridade ?? ""} {r.conteudo}</td></tr>)}
          {!p.dnsAtual.registros.length && <tr><td>Nenhum registro encontrado.</td></tr>}</tbody>
      </table>
      <table className="w-full">
        <caption className="text-left font-black uppercase">Registros planejados do Zoho (não aplicados sem autorização)</caption>
        <tbody>{p.registrosPlanejados.map((r, i) => <tr key={i}><td>{r.tipo}</td><td>{r.prioridade ?? ""} {r.conteudo}</td><td>{r.situacaoHoje}{r.aplicavel ? "" : " (região do Zoho não confirmada)"}</td></tr>)}</tbody>
      </table>
      <table className="w-full">
        <caption className="text-left font-black uppercase">Endereços departamentais</caption>
        <tbody>{p.departamentos.map((d) => <tr key={d.departamento_codigo}><td>{d.endereco}</td><td>{d.estado === "criado" ? "Criado no Zoho" : "Pendente de provisionamento"}</td></tr>)}</tbody>
      </table>
      <ol className="list-decimal pl-5">{p.acoesPendentes.map((a, i) => <li key={i}><b>{a.quem === "titular" ? "Titular" : "Sistema"}:</b> {a.acao}</li>)}</ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="bevel-3d px-3 py-2 font-black uppercase" onClick={() => acao("departamentos/preparar")}>Preparar endereços pendentes</button>
        <button type="button" className="bevel-3d px-3 py-2 font-black uppercase" onClick={() => acao("cloudflare/zona")}>Criar zona no Cloudflare</button>
        <button type="button" className="bevel-3d px-3 py-2 font-black uppercase" onClick={() => acao("zoho/preparar")}>Adicionar domínio no Zoho e aplicar verificação</button>
        <button type="button" className="bevel-3d px-3 py-2 font-black uppercase" onClick={() => void carregar()}>Atualizar</button>
      </div>
    </div>
  );
}
