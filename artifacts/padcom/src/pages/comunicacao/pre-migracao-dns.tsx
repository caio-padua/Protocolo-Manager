// Assistente de configuração do e-mail de um domínio clínico (Registro.br -> Cloudflare DNS -> Zoho Mail -> CAM). Somente o CEO vê.
import { useCallback, useEffect, useState } from "react";
import { BASE } from "./_shared";
import { collabAuthHeaders } from "@/lib/collab-auth";

type Reg = { tipo: string; nome: string; conteudo: string; prioridade?: number };
type Etapa = { ordem: number; etapa: string; dono: string; estado: "concluida" | "pendente" | "bloqueada"; bloqueadaPor?: string; evidencia?: string };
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
  etapas: Etapa[];
  papeis: Array<{ sistema: string; papel: string }>;
  vinculo: { empresaId: number; departamentosEsperados: number; departamentosComEnderecoPreparado: number; departamentosCriadosNoZoho: number };
  diagnosticoCloudflare: { orientacao: string; leituraDeZonas: string; contaInformada: boolean } | null;
  diagnosticoZoho: { conclusao: string; proximoPasso: string | null; tentativas: Array<{ regiao: string; host: string; status: number | null; leitura: string }> } | null;
  servidoresDeNomesDoCloudflare: string[]; trocaDeServidoresLiberada: boolean;
};
const TOKEN: Record<string, string> = { ausente: "Ausente: falta guardar no cofre", invalido: "Inválido: o Cloudflare recusou", valido: "Válido", indisponivel: "Cloudflare sem resposta" };
const ESTADO = { concluida: "Concluída", pendente: "Pendente", bloqueada: "Bloqueada" } as const;

export function PreMigracaoDns({ dominioId }: { dominioId: number }) {
  const [p, setP] = useState<Painel | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [dest, setDest] = useState("");
  const [valid, setValid] = useState<{ ok: boolean; motivo?: string; endereco?: string } | null>(null);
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
    const est = (j as { estado?: string }).estado;
    setMsg(!r.ok ? `Recusado (erro ${r.status}).` : est === "aguardando_credencial" ? "Aguardando o token do Cloudflare no cofre." : est === "aguardando_credencial_zoho" ? "Aguardando credencial do Zoho aceita pelo Zoho." : null);
    await carregar();
  };
  const validar = async () => {
    const r = await fetch(`${BASE}/api/dominios/${dominioId}/email-teste/validar`, { method: "POST", headers: { ...collabAuthHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ destinatario: dest }) });
    setValid(await r.json().catch(() => ({ ok: false, motivo: `Erro ${r.status}` })));
  };
  if (!p) return <p className="text-[12px]" data-testid="pre-migracao-dns">{msg ?? "Carregando configuração..."}</p>;
  return (
    <div className="space-y-3 text-[12px]" data-testid="pre-migracao-dns">
      <h3 className="text-[13px] font-black uppercase tracking-wide">Configuração do e-mail de {p.dominio}</h3>
      {msg && <p role="alert" className="font-bold">{msg}</p>}
      <p className="font-bold" data-testid="aviso-sem-email">Este domínio ainda NÃO recebe nem envia e-mail. Só será dado como funcionando depois do teste real de entrada e saída (etapa 11).</p>
      <table className="w-full" data-testid="papeis-dominio">
        <caption className="text-left font-black uppercase">Quem faz o quê</caption>
        <tbody>{p.papeis.map((x) => <tr key={x.sistema}><td className="font-black">{x.sistema}</td><td>{x.papel}</td></tr>)}</tbody>
      </table>
      <p>{p.registro.permanece}. Vence em {p.registro.expiraEm ?? "data não informada"}.</p>
      <table className="w-full" data-testid="etapas-onboarding-dominio">
        <caption className="text-left font-black uppercase">Checklist (estado real e evidência de cada etapa)</caption>
        <thead><tr><th>#</th><th>Etapa</th><th>Quem</th><th>Estado</th><th>Evidência</th></tr></thead>
        <tbody>{p.etapas.map((e) => <tr key={e.ordem}><td>{e.ordem}</td><td>{e.etapa}</td><td>{e.dono === "titular" ? "Titular" : "Sistema"}</td>
          <td><b>{ESTADO[e.estado]}</b>{e.bloqueadaPor ? ` (${e.bloqueadaPor.replace(/_/g, " ")})` : ""}</td><td>{e.evidencia}</td></tr>)}</tbody>
      </table>
      <p>{p.trocaDeServidoresLiberada ? `Troca de servidores liberada. Usar exatamente: ${p.servidoresDeNomesDoCloudflare.join(" e ")}.` : "Troca de servidores de nomes BLOQUEADA até existir zona no Cloudflare e o DS antigo ser removido no Registro.br."}</p>
      <table className="w-full" data-testid="guia-token-cloudflare">
        <caption className="text-left font-black uppercase">Token do Cloudflare: menor permissão possível (guardar só no cofre, nunca no chat)</caption>
        <tbody>
          <tr><td className="font-black">Token A (criar a zona)</td><td>Recursos: apenas a SUA conta ("All zones from an account", escolhendo a conta; nunca "All accounts"). Permissões: Zone &gt; Zone &gt; Edit, Zone &gt; Zone &gt; Read e Zone &gt; DNS &gt; Edit.</td></tr>
          <tr><td className="font-black">Token B (uso diário)</td><td>Depois que a zona existir, crie outro token com recurso "Specific zone" = {p.dominio} e permissões Zone &gt; Zone &gt; Read e Zone &gt; DNS &gt; Edit. Troque no cofre e apague o Token A no Cloudflare.</td></tr>
          <tr><td className="font-black">Onde guardar</td><td>Domínios &gt; Credenciais dos registradores &gt; Cloudflare: campos api_token e account_id. O sistema só confere por leitura e mostra o resultado.</td></tr>
          <tr><td className="font-black">Situação atual</td><td>{TOKEN[p.cloudflare.token] ?? p.cloudflare.token}. {p.diagnosticoCloudflare?.orientacao ?? ""}</td></tr>
        </tbody>
      </table>
      <table className="w-full" data-testid="diagnostico-zoho">
        <caption className="text-left font-black uppercase">Zoho Mail: região e permissão reais</caption>
        <tbody>
          <tr><td className="font-black">Resultado</td><td>{p.diagnosticoZoho?.conclusao ?? (p.zoho.regiao.confirmada ? `Região ${p.zoho.regiao.codigo} confirmada` : "Não confirmada")}</td></tr>
          {p.diagnosticoZoho?.proximoPasso && <tr><td className="font-black">Próximo passo</td><td>{p.diagnosticoZoho.proximoPasso}</td></tr>}
          {p.diagnosticoZoho?.tentativas.map((t) => <tr key={t.regiao}><td>{t.host}</td><td>{t.status ?? "sem resposta"}: {t.leitura}</td></tr>)}
        </tbody>
      </table>
      <table className="w-full">
        <caption className="text-left font-black uppercase">Vínculo e endereços departamentais</caption>
        <tbody>
          <tr><td>Domínio vinculado à empresa</td><td>Sim (empresa {p.vinculo.empresaId})</td></tr>
          <tr><td>Endereços preparados / criados no Zoho</td><td>{p.vinculo.departamentosComEnderecoPreparado} de {p.vinculo.departamentosEsperados} preparados; {p.vinculo.departamentosCriadosNoZoho} criados (só conta o que o Zoho confirmou)</td></tr>
          {p.departamentos.map((d) => <tr key={d.departamento_codigo}><td>{d.endereco}</td><td>{d.estado === "criado" ? "Criado no Zoho" : "Preparado, ainda NÃO criado no Zoho"}</td></tr>)}
        </tbody>
      </table>
      <table className="w-full">
        <caption className="text-left font-black uppercase">Situação técnica</caption>
        <tbody>
          <tr><td>Servidores de nomes no Registro.br</td><td>{p.dnsAtual.nameserversNoRegistro?.join(", ") ?? "não consultado"}</td></tr>
          <tr><td>DNSSEC</td><td>{p.dnssec.ativo === null ? "não consultado" : p.dnssec.ativo ? "ATIVO (remover o DS antes de trocar os servidores)" : "inativo"}</td></tr>
          <tr><td>Zona no Cloudflare</td><td>{p.cloudflare.zona ? `${p.cloudflare.zona.status} (${p.cloudflare.zona.id})` : "ainda não criada"}</td></tr>
          <tr><td>Servidores de nomes do Cloudflare</td><td>{p.cloudflare.zona?.nameserversAtribuidos.join(", ") || "só aparecem depois que a zona for criada"}</td></tr>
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
      <div data-testid="teste-destinatario" className="space-y-1">
        <p className="font-black uppercase">Teste de destinatário (só confere o endereço; este painel não envia mensagem)</p>
        <div className="flex flex-wrap gap-2">
          <input className="concave-3d px-2 py-1 min-w-[280px]" value={dest} onChange={(e) => { setDest(e.target.value); setValid(null); }} placeholder="Exemplo: nome@dominio.com.br" aria-label="Endereço de destino do teste" />
          <button type="button" className="bevel-3d px-3 py-2 font-black uppercase" onClick={() => void validar()}>Conferir endereço</button>
        </div>
        {valid && <p role="status" className="font-bold">{valid.ok ? `Endereço válido: ${valid.endereco}.` : `Bloqueado: ${valid.motivo}`}</p>}
      </div>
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
