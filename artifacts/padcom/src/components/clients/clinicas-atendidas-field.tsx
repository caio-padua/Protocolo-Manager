import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { collabAuthHeaders } from "@/lib/collab-auth";

type Vinculo = { id: number; empresaId: number; nome: string; criadoEm: string; ativo: boolean; revogadoEm: string | null };
type ListaVinculos = { principalId: number; vinculos: Vinculo[]; podeAlterar: boolean };
type Clinica = { id: number; nome: string };

const API = import.meta.env.VITE_API_URL || "/api";
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Clínicas adicionais atendidas pelo cliente. Não altera a empresa responsável pelo prontuário. */
export function ClinicasAtendidasField({ clienteId }: { clienteId: number }) {
  const qc = useQueryClient();
  const chave = ["clinicas-atendidas", clienteId];
  const [escolha, setEscolha] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const lista = useQuery<ListaVinculos>({
    queryKey: chave,
    queryFn: async () => {
      const r = await fetch(`${API}/clients/${clienteId}/clinicas-vinculadas`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("Não foi possível carregar as clínicas atendidas.");
      return r.json();
    },
  });
  const clinicas = useQuery<{ clinicas: Clinica[] }>({
    queryKey: ["clinicas-origem-cliente-atendidas"],
    queryFn: async () => {
      const r = await fetch(`${API}/clients/clinicas-origem`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("Não foi possível carregar as clínicas.");
      return r.json();
    },
  });

  const ativos = (lista.data?.vinculos ?? []).filter(v => v.ativo);
  const jaTem = new Set(ativos.map(v => v.empresaId));
  const opcoes = (clinicas.data?.clinicas ?? []).filter(c => !jaTem.has(c.id) && c.id !== lista.data?.principalId);
  const podeAlterar = lista.data?.podeAlterar === true;

  async function chamar(metodo: "POST" | "DELETE", empresaId: number, ok: string) {
    setOcupado(true);
    try {
      const r = await fetch(`${API}/clients/${clienteId}/clinicas-vinculadas${metodo === "DELETE" ? `/${empresaId}` : ""}`, {
        method: metodo, headers: { ...collabAuthHeaders(), "Content-Type": "application/json" },
        body: metodo === "POST" ? JSON.stringify({ empresaId }) : undefined,
      });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Não foi possível salvar.");
      toast.success(ok);
      setEscolha("");
      await qc.invalidateQueries({ queryKey: chave });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setOcupado(false); }
  }

  return (
    <div className="md:col-span-2 space-y-2" data-testid="clinicas-atendidas">
      <div className="uppercase tracking-widest text-[10px] font-extrabold text-muted-foreground flex items-center gap-1.5">
        <Building2 className="h-3 w-3 text-primary" /> Outras clínicas que atendem este cliente
      </div>
      {lista.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
      {lista.isError && <p role="alert" className="text-destructive text-xs">Não foi possível carregar as clínicas atendidas. <button type="button" className="underline" onClick={() => lista.refetch()}>Tentar novamente</button></p>}
      {!lista.isLoading && !lista.isError && (
        <ul className="space-y-1.5">
          {ativos.length === 0 && <li className="text-xs text-muted-foreground">Nenhuma clínica adicional.</li>}
          {ativos.map(v => (
            <li key={v.id} className="concave-3d px-3 py-2 flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 break-words">{v.nome} <span className="text-xs text-muted-foreground">desde {dataBR(v.criadoEm)}</span></span>
              {podeAlterar && (
                <button type="button" disabled={ocupado} aria-label={`Remover ${v.nome}`} className="bevel-3d p-1 shrink-0"
                  onClick={() => chamar("DELETE", v.empresaId, "Clínica removida do cliente. O histórico foi mantido.")}><X className="h-3.5 w-3.5" /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      {podeAlterar ? (
        <div className="flex items-center gap-2">
          <div className="concave-3d p-1 flex-1 min-w-0">
            <Select value={escolha} onValueChange={setEscolha} disabled={ocupado || clinicas.isLoading}>
              <SelectTrigger className="h-auto min-h-9 border-none bg-transparent shadow-none focus:ring-0"><SelectValue placeholder="Escolha a clínica para acrescentar..." /></SelectTrigger>
              <SelectContent>{opcoes.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <button type="button" disabled={!escolha || ocupado} className="btn-3d-soft px-3 py-2 text-xs font-bold uppercase inline-flex items-center gap-1.5"
            onClick={() => chamar("POST", Number(escolha), "Clínica acrescentada ao cliente.")}>
            <Plus className="h-3.5 w-3.5" /> Acrescentar
          </button>
        </div>
      ) : <p className="text-xs text-muted-foreground">Somente o dono da plataforma acrescenta ou remove clínicas.</p>}
      <p className="text-xs text-muted-foreground">Cada clínica entrega somente o que ela mesma emitiu. A empresa responsável pelo prontuário não muda.</p>
    </div>
  );
}
