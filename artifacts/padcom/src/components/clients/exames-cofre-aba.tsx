import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Download } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import UploadOdontologico, { SUBTIPOS_ODONTO } from "@/components/area/UploadOdontologico";
import LiberarArquivosLaboratorio from "@/components/area/LiberarArquivosLaboratorio";

// Aba EXAMES do cadastro do cliente: cofre único (médicos + odontológicos), nomes padronizados,
// seletor de rigor da conferência de identidade (CEO vence a clínica quando força) e envio pela equipe.
const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type OdontoRow = { id: number; subtipo: string | null; categoria: string; papel: string | null; nome_arquivo: string; data_exame: string | null; criado_em: string; origem: string; conferencia: string | null; bytes: number; area?: string; natureza?: string };
type MedicoRow = { fonte: "cofre" | "doc"; id: number; tipo: string; nome_arquivo: string; data_exame: string | null; criado_em: string; origem: string; conferencia: string | null; tem_arquivo: boolean; area?: string; natureza?: string };
type Regra = { rigor: "nome" | "nome_cpf" | "completo"; origem: string };
type Lista = { odontologico: OdontoRow[]; medico: MedicoRow[]; regras: { medico: Regra; odontologico: Regra } };
type PerfilSit = { efetiva: Regra; clinica: string | null; global: { rigor: string; forcado: boolean } | null };
type Situacao = { isCeo: boolean; podeEditarClinica: boolean; empresaId: number; perfis: { medico: PerfilSit; odontologico: PerfilSit } };

const TIPOS_MEDICOS: Record<string, string> = {
  exame_sangue: "SANGUE / BIOQUÍMICA", ultrassom: "ULTRASSOM", tomografia: "TOMOGRAFIA", ressonancia: "RESSONÂNCIA", densitometria: "DENSITOMETRIA",
  laudo: "LAUDO", foto: "FOTO / IMAGEM", receita: "RECEITA", atestado: "ATESTADO", comprovante_pagamento: "COMPROVANTE", outro: "OUTRO",
};
const ROTULO_ODONTO = Object.fromEntries(SUBTIPOS_ODONTO.map((s) => [s.id, s.rotulo]));
const ORIGEM_REGRA: Record<string, string> = { ceo: "CEO (forçado)", empresa: "CLÍNICA", padrao_ceo: "PADRÃO DO CEO", padrao: "PADRÃO DO SISTEMA" };
const RIGOR_ROTULO = { nome: "NÍVEL 1 — SÓ O NOME", nome_cpf: "NÍVEL 2 — NOME + CPF", completo: "NÍVEL 3 — NOME + CPF + NASCIMENTO" } as const;
const brData = (iso: string) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

async function baixar(url: string, nome: string) {
  const r = await fetch(url, { headers: collabAuthHeaders() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Não consegui baixar.");
  const b = await r.blob(); const a = document.createElement("a");
  a.href = URL.createObjectURL(b); a.download = nome; a.click(); URL.revokeObjectURL(a.href);
}

function SeletorRigor({ perfil, rotulo, sit, recarregar }: { perfil: "medico" | "odontologico"; rotulo: string; sit: Situacao; recarregar: () => void }) {
  const p = sit.perfis[perfil];
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const forcadoCeo = p.global?.forcado === true;
  const podeClinica = sit.podeEditarClinica && (!forcadoCeo || sit.isCeo);
  const enviar = async (url: string, metodo: string, corpo: object) => {
    setSalvando(true); setErro("");
    try {
      const r = await fetch(`${API_BASE}${url}`, { method: metodo, headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não foi possível salvar.");
      recarregar();
    } catch (e) { setErro((e as Error).message); } finally { setSalvando(false); }
  };
  return (
    <div className="bevel-3d rounded-xl p-4 space-y-2">
      <p className="text-primary text-xs font-black uppercase tracking-widest">RIGOR — {rotulo}</p>
      <div className="grid grid-cols-[150px_1fr] gap-2 items-baseline"><span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">VALE AGORA</span><span className="text-sm font-semibold text-primary">{RIGOR_ROTULO[p.efetiva.rigor]} · {ORIGEM_REGRA[p.efetiva.origem] ?? p.efetiva.origem}</span></div>
      <div className="grid grid-cols-[150px_1fr] gap-2 items-center">
        <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">DESTA CLÍNICA</span>
        <select disabled={!podeClinica || salvando} value={p.clinica ?? ""} onChange={(e) => void enviar("/api/exames-rigor/clinica", "PUT", { perfil, rigor: e.target.value })}
          className="concave-3d h-10 px-3 text-sm rounded-lg disabled:opacity-50">
          <option value="" disabled>— não definido —</option>
          <option value="nome">{RIGOR_ROTULO.nome}</option>
          <option value="nome_cpf">{RIGOR_ROTULO.nome_cpf}</option>
          <option value="completo">{RIGOR_ROTULO.completo}</option>
        </select>
      </div>
      {sit.isCeo && (
        <div className="grid grid-cols-[150px_1fr] gap-2 items-center">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">CEO — TODAS</span>
          <div className="flex gap-2 items-center flex-wrap">
            <select disabled={salvando} value={p.global ? `${p.global.rigor}|${p.global.forcado}` : ""}
              onChange={(e) => { const [rigor, f] = e.target.value.split("|"); void enviar("/api/exames-rigor/config", "PUT", { escopo: "global", perfil, rigor, forcado: f === "true" }); }}
              className="concave-3d h-10 px-3 text-sm rounded-lg">
              <option value="" disabled>— sem regra do CEO —</option>
              <option value="nome|false">NÍVEL 1 — padrão (clínica pode mudar)</option>
              <option value="nome_cpf|false">NÍVEL 2 — padrão (clínica pode mudar)</option>
              <option value="completo|false">NÍVEL 3 — padrão (clínica pode mudar)</option>
              <option value="nome|true">NÍVEL 1 — FORÇADO (vence a clínica)</option>
              <option value="nome_cpf|true">NÍVEL 2 — FORÇADO (vence a clínica)</option>
              <option value="completo|true">NÍVEL 3 — FORÇADO (vence a clínica)</option>
            </select>
          </div>
        </div>
      )}
      {forcadoCeo && !sit.isCeo && <p className="text-[11px] text-muted-foreground">O CEO forçou este rigor. A clínica não pode alterá-lo.</p>}
      {perfil === "medico" && <p className="text-[11px] text-muted-foreground">Exames médicos: a regra fica registrada, mas a conferência dos PDFs médicos continua pelo motor de identidade já existente. Ligar os dois ainda não foi feito.</p>}
      {erro && <p className="text-red-600 text-xs">{erro}</p>}
    </div>
  );
}

export default function ExamesCofreAba({ clientId, clienteNome }: { clientId: number; clienteNome: string }) {
  const [lista, setLista] = useState<Lista | null>(null);
  const [sit, setSit] = useState<Situacao | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [aviso, setAviso] = useState("");
  const [odontoAtualizadoEm, setOdontoAtualizadoEm] = useState(0);
  const [termos, setTermos] = useState<Array<{ id: number; rigor_aplicado: string; versao_termo: string; aceito_em: string; nome_digitado: string | null; codigo_autenticidade: string | null }>>([]);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [a, b] = await Promise.all([
        fetch(`${API_BASE}/api/clients/${clientId}/cofre-exames`, { headers: collabAuthHeaders() }),
        fetch(`${API_BASE}/api/exames-rigor/situacao`, { headers: collabAuthHeaders() }),
      ]);
      const da = await a.json(); const db = await b.json();
      if (!a.ok) throw new Error(da.error || "Não consegui listar os exames.");
      if (!b.ok) throw new Error(db.error || "Não consegui ler o rigor.");
      setLista(da); setSit(db);
      const t = await fetch(`${API_BASE}/api/clients/${clientId}/cofre-exames/termos`, { headers: collabAuthHeaders() });
      const dt = await t.json();
      if (!t.ok) throw new Error(dt.error || "Não consegui listar os termos assinados.");
      setTermos(dt.termos);
    } catch (e) { setErro((e as Error).message); }
  }, [clientId]);
  useEffect(() => { void carregar(); }, [carregar]);

  const linhas = useMemo(() => {
    if (!lista) return [] as Array<{ chave: string; sub: string; perfil: string; nome: string; data: string | null; criado: string; origem: string; conf: string | null; baixar: (() => Promise<void>) | null }>;
    const o = lista.odontologico.map((r) => ({
      chave: `o${r.id}`, sub: `odo:${r.subtipo ?? r.categoria}`, perfil: `ODONTOLOGIA · ${(r.natureza ?? "exame").toUpperCase()}`, nome: r.nome_arquivo, data: r.data_exame, criado: r.criado_em, origem: r.origem, conf: r.conferencia,
      baixar: () => baixar(`${API_BASE}/api/odonto/exames/${r.id}/arquivo`, r.nome_arquivo),
    }));
    const m = lista.medico.map((r) => ({
      chave: `m${r.fonte}${r.id}`, sub: `med:${r.tipo}`, perfil: `${(r.area ?? "medicina").toUpperCase()} · ${(r.natureza ?? "exame").toUpperCase()}`, nome: r.nome_arquivo, data: r.data_exame, criado: r.criado_em, origem: r.origem, conf: r.conferencia,
      baixar: r.tem_arquivo ? () => baixar(`${API_BASE}/api/clients/${clientId}/cofre-exames/medico/${r.fonte}/${r.id}/arquivo`, r.nome_arquivo) : null,
    }));
    return [...o, ...m].sort((a, b) => b.criado.localeCompare(a.criado));
  }, [lista, clientId]);

  const filtros = useMemo(() => {
    const cont = new Map<string, number>();
    for (const l of linhas) cont.set(l.sub, (cont.get(l.sub) ?? 0) + 1);
    return [...cont.entries()].map(([k, n]) => ({ k, n, rotulo: k.startsWith("odo:") ? `ODONTO · ${ROTULO_ODONTO[k.slice(4)] ?? k.slice(4).toUpperCase()}` : (TIPOS_MEDICOS[k.slice(4)] ?? k.slice(4).toUpperCase()) }));
  }, [linhas]);
  const visiveis = filtro === "todos" ? linhas : linhas.filter((l) => l.sub === filtro);

  return (
    <div className="space-y-4">
      {erro && <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-red-600 text-sm">{erro} <button className="underline ml-2" onClick={() => void carregar()}>Tentar novamente</button></div>}
      {sit && (
        <div className="grid gap-4 md:grid-cols-2">
          <SeletorRigor perfil="odontologico" rotulo="EXAMES ODONTOLÓGICOS" sit={sit} recarregar={() => void carregar()} />
          <SeletorRigor perfil="medico" rotulo="EXAMES MÉDICOS" sit={sit} recarregar={() => void carregar()} />
        </div>
      )}

      <div className="panel-3d rounded-xl p-4 space-y-3">
        <p className="text-primary text-xs font-black uppercase tracking-widest">ENVIAR EXAME ODONTOLÓGICO PELA CLÍNICA</p>
        <UploadOdontologico clienteId={clientId} clienteNome={clienteNome} onEnviado={() => { setAviso("Arquivos gravados no cofre do cliente."); setOdontoAtualizadoEm((v) => v + 1); void carregar(); }} />
        <LiberarArquivosLaboratorio clienteId={clientId} recarregarEm={odontoAtualizadoEm} />
        {aviso && <p className="text-xs text-green-700">{aviso}</p>}
        <p className="text-[11px] text-muted-foreground">Exame médico (sangue, ultrassom…) segue pelo envio do cliente no PaxCare ou pelo fluxo de exames do cockpit.</p>
      </div>

      <div className="panel-3d rounded-xl p-4 space-y-3">
        <p className="text-primary text-xs font-black uppercase tracking-widest">TERMOS ASSINADOS PELO CLIENTE ({termos.length})</p>
        {termos.length === 0 && <p className="text-sm text-muted-foreground">— nenhum termo assinado ainda —</p>}
        {termos.map((t) => (
          <div key={t.id} className="bevel-3d rounded-lg p-3 grid gap-1 sm:grid-cols-[1fr_auto] items-center">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-primary">{RIGOR_ROTULO[t.rigor_aplicado as keyof typeof RIGOR_ROTULO] ?? t.rigor_aplicado}</p>
              <p className="text-[11px] text-muted-foreground">ASSINADO EM: {brData(t.aceito_em)} · POR: {t.nome_digitado ?? "—"} · VERSÃO: {t.versao_termo} · CÓDIGO: {t.codigo_autenticidade ?? "—"}</p>
            </div>
            <button onClick={() => void baixar(`${API_BASE}/api/clients/${clientId}/cofre-exames/termos/${t.id}/pdf`, `TERMO COFRE ${t.id}.pdf`).catch((e: Error) => setErro(e.message))} className="btn-3d-soft h-9 px-3 text-[11px] font-black uppercase flex items-center gap-1"><Download className="w-4 h-4" /> BAIXAR PDF</button>
          </div>
        ))}
      </div>

      <div className="panel-3d rounded-xl p-4 space-y-3">
        <p className="text-primary text-xs font-black uppercase tracking-widest">COFRE DE EXAMES DO CLIENTE ({linhas.length})</p>
        <div className="flex gap-2 overflow-x-auto pb-1" style={{ touchAction: "pan-x" }}>
          <button onClick={() => setFiltro("todos")} className={`${filtro === "todos" ? "btn-3d" : "btn-3d-soft"} px-3 h-9 text-[11px] font-black uppercase whitespace-nowrap`}>TODOS ({linhas.length})</button>
          {filtros.map((f) => <button key={f.k} onClick={() => setFiltro(f.k)} className={`${filtro === f.k ? "btn-3d" : "btn-3d-soft"} px-3 h-9 text-[11px] font-black uppercase whitespace-nowrap`}>{f.rotulo} ({f.n})</button>)}
        </div>
        {!lista && !erro && <Loader2 className="w-5 h-5 animate-spin" />}
        {lista && visiveis.length === 0 && <p className="text-sm text-muted-foreground">— nenhum exame nesta categoria —</p>}
        {visiveis.map((l) => (
          <div key={l.chave} className="bevel-3d rounded-lg p-3 grid gap-1 sm:grid-cols-[1fr_auto] items-center">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-primary break-words">{l.nome}</p>
              <p className="text-[11px] text-muted-foreground">{l.perfil} · DATA DO EXAME: {l.data || "—"} · RECEBIDO: {brData(l.criado)} · ORIGEM: {l.origem === "paciente" ? "CLIENTE (PaxCare)" : "CLÍNICA"} · IDENTIDADE: {l.conf === "confirmado" ? "CONFIRMADA" : l.conf === "nao_confirmado" ? "NÃO CONFIRMADA" : "—"}</p>
            </div>
            {l.baixar && <button onClick={() => void l.baixar!().catch((e: Error) => setErro(e.message))} className="btn-3d-soft h-9 px-3 text-[11px] font-black uppercase flex items-center gap-1"><Download className="w-4 h-4" /> BAIXAR</button>}
          </div>
        ))}
      </div>
    </div>
  );
}
