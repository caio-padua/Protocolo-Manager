import { useCallback, useEffect, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";

// Liberar arquivo odontológico a um laboratório, arquivo a arquivo. Vale para o cliente (PaxCare, com token) e para a clínica (com clienteId).
// Regras vêm do servidor: o cliente só libera o que ele enviou; a clínica só libera o que ela produziu; qualquer um dos dois retira.
const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface Lab { empresaId: number; nome: string; liberado: boolean }
interface Arquivo { id: number; nome: string; rotulo: string; dataExame: string | null; origem: "paciente" | "clinica"; podeLiberar: boolean; podeRevogar: boolean; laboratorios: Lab[] }
const dataBR = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "sem data");

export default function LiberarArquivosLaboratorio({ token, clienteId, recarregarEm }: { token?: string; clienteId?: number; recarregarEm?: number }) {
  const clinica = clienteId !== undefined;
  const base = clinica ? `${API_BASE}/api/clients/${clienteId}/cofre-exames/odonto/liberacao-laboratorio` : `${API_BASE}/api/client-portal/cofre/odonto/liberacao-laboratorio`;
  const cab: Record<string, string> = clinica ? collabAuthHeaders() : { Authorization: `Bearer ${token}` };
  const [arquivos, setArquivos] = useState<Arquivo[] | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { headers: cab }); const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Não consegui ler as liberações.");
      setArquivos(d.arquivos); setErro("");
    } catch (e) { setErro((e as Error).message); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, token]);
  useEffect(() => { void carregar(); }, [carregar, recarregarEm]);

  const alterar = async (a: Arquivo, l: Lab, liberado: boolean) => {
    setOcupado(`${a.id}:${l.empresaId}`); setErro("");
    try {
      const r = await fetch(`${base}/${a.id}`, { method: "PUT", headers: { ...cab, "Content-Type": "application/json" }, body: JSON.stringify({ laboratorioEmpresaId: l.empresaId, liberado }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Não consegui gravar a liberação.");
      setArquivos(d.arquivos);
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(""); }
  };

  if (arquivos === null && !erro) return <p className="text-xs flex items-center gap-2" role="status"><Loader2 className="animate-spin" size={14} aria-hidden="true" />Carregando arquivos...</p>;
  const comLab = (arquivos ?? []).filter((a) => a.laboratorios.length > 0);
  return (
    <div className="space-y-3" data-testid="liberar-laboratorio">
      <p className="text-primary text-xs font-black uppercase tracking-widest">LIBERAR ARQUIVO AO LABORATÓRIO</p>
      <p className="text-muted-foreground text-[11px]">Cada arquivo é liberado a um laboratório de cada vez. Retirar vale na hora e fica registrado no histórico. Nada é apagado.</p>
      {erro && <div role="alert" className="text-red-600 text-xs font-bold">{erro} <button type="button" className="btn-3d-soft px-2 py-1 ml-2 text-xs" onClick={() => void carregar()}>Tentar novamente</button></div>}
      {arquivos !== null && comLab.length === 0 && <p className="concave-3d px-3 py-4 text-center text-xs text-muted-foreground" data-testid="liberar-laboratorio-vazio">{(arquivos ?? []).length === 0 ? "Nenhum arquivo odontológico para liberar." : "Nenhum laboratório está vinculado à clínica deste arquivo."}</p>}
      <ul className="space-y-2">
        {comLab.map((a) => (
          <li key={a.id} className="bevel-3d rounded-xl p-3 space-y-2" data-testid={`liberar-lab-arquivo-${a.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b className="text-xs font-black uppercase tracking-wide break-words">{a.rotulo}</b>
              <small className="text-[10px] text-muted-foreground">{dataBR(a.dataExame)} · enviado {a.origem === "paciente" ? "pelo cliente" : "pela clínica"}</small>
            </div>
            {a.laboratorios.map((l) => {
              const chave = `${a.id}:${l.empresaId}`;
              const podeAgir = l.liberado ? a.podeRevogar : a.podeLiberar;
              return (
                <div key={l.empresaId} className="concave-3d flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="text-xs"><b>{l.nome}</b> <span className={l.liberado ? "text-green-700 font-black" : "text-muted-foreground"}>{l.liberado ? "LIBERADO" : "não liberado"}</span></span>
                  {podeAgir ? (
                    <button type="button" disabled={ocupado !== ""} onClick={() => void alterar(a, l, !l.liberado)} data-testid={`liberar-lab-${a.id}-${l.empresaId}`}
                      className={`${l.liberado ? "btn-3d-soft" : "btn-3d"} px-3 py-1.5 text-xs font-black uppercase tracking-wider flex items-center gap-1`}>
                      {ocupado === chave && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{l.liberado ? "Retirar liberação" : "Liberar ao laboratório"}
                    </button>
                  ) : <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Lock size={11} aria-hidden="true" />{a.origem === "paciente" ? "Só o cliente libera" : "Só a clínica libera"}</span>}
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}
