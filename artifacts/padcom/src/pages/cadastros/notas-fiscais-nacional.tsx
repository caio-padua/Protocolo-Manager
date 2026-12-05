import { useCallback, useEffect, useState } from "react";
import { FileText, Download, Eye } from "lucide-react";
import { ConsoleShell } from "@/pages/comunicacao/_shared";
import { PaxterClientSelector } from "@/components/PaxterClientSelector";
import { apiJson } from "@/lib/api-fetch";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Nota = { id: number; empresaId: number; empresaNome: string | null; clientId: number | null; clienteNome: string | null; ambiente: string; numero: string | null; chave: string; valorCentavos: number; criadoEm: string };
type Empresa = { id: number; nome: string };
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function abrirPdf(n: Nota, baixar: boolean) {
  const r = await fetch(`${BASE}/api/ceo/empresas/${n.empresaId}/nfse-nacional/${n.chave}/pdf${baixar ? "?baixar=1" : ""}`, { headers: collabAuthHeaders() });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Erro ${r.status}`);
  const url = URL.createObjectURL(await r.blob());
  if (baixar) { const a = document.createElement("a"); a.href = url; a.download = `NFSe-${n.numero ?? n.chave.slice(-8)}.pdf`; a.click(); }
  else window.open(url, "_blank");
}

export default function NotasFiscaisNacional() {
  const [notas, setNotas] = useState<Nota[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaId, setEmpresaId] = useState("");
  const [clientId, setClientId] = useState<number | null>(() => { const v = Number(new URLSearchParams(window.location.search).get("clienteId")); return Number.isSafeInteger(v) && v > 0 ? v : null; });
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [codigo, setCodigo] = useState("040101");
  const [real, setReal] = useState(false);
  const [confirmou, setConfirmou] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    try { setNotas((await apiJson<{ notas: Nota[] }>("/ceo/nfse-nacional/notas")).notas); }
    catch (e) { setMsg({ tipo: "erro", texto: e instanceof Error ? e.message : "Falha ao carregar as notas." }); }
  }, []);
  useEffect(() => {
    void carregar();
    apiJson<Empresa[]>("/empresas").then(setEmpresas).catch((e) => setMsg({ tipo: "erro", texto: e instanceof Error ? e.message : "Falha ao carregar empresas." }));
  }, [carregar]);

  const centavos = Math.round(Number(valor.replace(/\./g, "").replace(",", ".")) * 100);
  const pronto = !!empresaId && !!clientId && Number.isInteger(centavos) && centavos > 0 && descricao.trim().length > 3 && /^\d{6}$/.test(codigo) && (!real || confirmou);

  async function emitir() {
    setEnviando(true); setMsg(null);
    try {
      const r = await apiJson<{ numero: string; chaveAcesso: string }>(`/ceo/empresas/${empresaId}/nfse-nacional/emitir`, {
        method: "POST",
        body: JSON.stringify({ clientId, valorCentavos: centavos, descricao: descricao.trim(), codigoTribNacional: codigo, ambiente: real ? "producao" : "homologacao", confirmarProducao: real && confirmou }),
      });
      setMsg({ tipo: "ok", texto: `Nota número ${r.numero} emitida${real ? "" : " (teste, sem validade fiscal)"}.` });
      setConfirmou(false); await carregar();
    } catch (e) { setMsg({ tipo: "erro", texto: e instanceof Error ? e.message : "Falha ao emitir." }); }
    finally { setEnviando(false); }
  }

  return (
    <ConsoleShell icon={FileText} title="Notas fiscais de serviço" subtitle="Motor próprio, padrão nacional (só CEO)">
      <section className="panel-3d space-y-3 p-4">
        <h2 className="text-xs font-black uppercase tracking-wide text-[#16294a]">Emitir nota</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[10px] font-black uppercase tracking-wider">Empresa emissora
            <select className="field-engraved mt-1 w-full rounded-md p-2 text-sm normal-case" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} data-testid="nf-empresa">
              <option value="">Selecione…</option>
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </label>
          <div className="text-[10px] font-black uppercase tracking-wider">Cliente (tomador)
            <div className="field-engraved mt-1 rounded-md p-1"><PaxterClientSelector serverSearch value={clientId} onChange={setClientId} placeholder="Selecionar cliente…" /></div>
          </div>
          <label className="text-[10px] font-black uppercase tracking-wider">Valor em reais
            <input className="field-engraved mt-1 w-full rounded-md p-2 text-sm" inputMode="decimal" placeholder="5,00" value={valor} onChange={(e) => setValor(e.target.value)} data-testid="nf-valor" />
          </label>
          <label className="text-[10px] font-black uppercase tracking-wider">Código de tributação nacional (6 dígitos)
            <input className="field-engraved mt-1 w-full rounded-md p-2 text-sm" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </label>
        </div>
        <label className="block text-[10px] font-black uppercase tracking-wider">Descrição do serviço
          <textarea className="field-engraved mt-1 w-full rounded-md p-2 text-sm" rows={2} value={descricao} onChange={(e) => setDescricao(e.target.value)} data-testid="nf-descricao" />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={real} onChange={(e) => { setReal(e.target.checked); setConfirmou(false); }} /> Emissão REAL (valor fiscal)</label>
          <label className={`inline-flex items-center gap-2 text-xs font-bold ${real ? "" : "opacity-40"}`}><input type="checkbox" disabled={!real} checked={confirmou} onChange={(e) => setConfirmou(e.target.checked)} /> Confirmo emitir nota real</label>
          <button type="button" className="btn-3d px-4 py-2 text-[10px] font-bold uppercase tracking-wider disabled:opacity-40" disabled={!pronto || enviando} onClick={emitir} data-testid="nf-emitir">
            {enviando ? "Emitindo…" : "Emitir nota"}
          </button>
        </div>
        <div className="min-h-[1.5rem] text-xs font-bold" role="status">{msg && <span className={msg.tipo === "ok" ? "text-emerald-700" : "text-red-700"}>{msg.texto}</span>}</div>
      </section>

      <section className="panel-3d mt-4 space-y-2 p-4">
        <h2 className="text-xs font-black uppercase tracking-wide text-[#16294a]">Notas emitidas</h2>
        {notas.length === 0 && <p className="text-xs text-[#647c97]">Nenhuma nota emitida ainda.</p>}
        {notas.map((n) => (
          <div key={n.id} className="concave-3d flex flex-wrap items-center justify-between gap-2 rounded-md p-3" data-testid={`nf-linha-${n.id}`}>
            <div className="min-w-0 text-xs">
              <div className="font-black uppercase">NFS-e nº {n.numero ?? "—"} <span className="ml-2 font-bold text-[#647c97]">{n.ambiente === "producao" ? "REAL" : "TESTE"}</span></div>
              <div>{n.empresaNome ?? `Empresa ${n.empresaId}`} para {n.clienteNome ?? "—"} · {reais(n.valorCentavos)} · {new Date(n.criadoEm).toLocaleDateString("pt-BR")}</div>
            </div>
            <div className="flex gap-2">
              <button type="button" className="bevel-3d inline-flex items-center gap-1 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider" onClick={() => abrirPdf(n, false).catch((e) => setMsg({ tipo: "erro", texto: e.message }))}><Eye size={12} /> Ver nota</button>
              <button type="button" className="btn-3d inline-flex items-center gap-1 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider" onClick={() => abrirPdf(n, true).catch((e) => setMsg({ tipo: "erro", texto: e.message }))}><Download size={12} /> Baixar PDF</button>
            </div>
          </div>
        ))}
      </section>
    </ConsoleShell>
  );
}
