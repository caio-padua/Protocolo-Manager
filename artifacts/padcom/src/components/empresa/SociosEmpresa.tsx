import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { ceoApi } from "@/lib/ceo-api";

interface Outro { nome: string; cpf: string; cota: string }
interface Quadro { proprietario: { nome: string; cpf: string | null; cota: number; funcao: string } | null; outros: Array<{ nome: string; cpf: string | null; cota: number }>; somaOutros: number }

const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
function cpfBR(v: string | null): string {
  const d = (v ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : "—";
}

/** Quadro societário: o responsável empresarial é sócio proprietário com o que sobrar de 100%; outros sócios entram com a cota. */
export function SociosEmpresa({ empresaId, versao }: { empresaId: number; versao?: unknown }) {
  const { toast } = useToast();
  const [q, setQ] = useState<Quadro | null>(null);
  const [outros, setOutros] = useState<Outro[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const d = await ceoApi<Quadro>(`/ceo/empresas/${empresaId}/socios`);
      setQ(d); setErro(null);
      setOutros(d.outros.map((o) => ({ nome: o.nome, cpf: cpfBR(o.cpf) === "—" ? "" : cpfBR(o.cpf), cota: String(o.cota).replace(".", ",") })));
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar os sócios."); }
  }, [empresaId]);
  useEffect(() => { void carregar(); }, [carregar, versao]);

  const soma = outros.reduce((a, o) => a + (Number(o.cota.replace(",", ".")) || 0), 0);
  const donoCota = Math.round((100 - soma) * 100) / 100;

  async function salvar() {
    setSalvando(true);
    try {
      const d = await ceoApi<Quadro>(`/ceo/empresas/${empresaId}/socios`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outros }),
      });
      setQ(d); toast({ title: "Sócios salvos" });
    } catch (e) { toast({ title: e instanceof Error ? e.message : "Falha ao salvar os sócios", variant: "destructive" }); }
    finally { setSalvando(false); }
  }
  const mudar = (i: number, campo: keyof Outro, v: string) => setOutros((l) => l.map((o, k) => (k === i ? { ...o, [campo]: v } : o)));

  if (erro) return <p role="alert" className="concave-3d p-3 text-xs text-red-600">{erro}</p>;
  if (!q) return <Loader2 className="h-4 w-4 animate-spin" />;

  return (
    <div className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }} data-testid="socios-empresa">
      <div className="flex items-center gap-2"><Users className="h-4 w-4" /><h4 className="text-[13px] font-bold uppercase tracking-[0.06em]">Sócios e cotas</h4></div>
      {q.proprietario ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[2fr_1fr_1fr_90px]">
          <div><label className="lbl">Sócio proprietário</label><Input readOnly className="field-engraved" value={q.proprietario.nome} /></div>
          <div><label className="lbl">CPF</label><Input readOnly className="field-engraved font-mono" value={cpfBR(q.proprietario.cpf)} /></div>
          <div><label className="lbl">Função</label><Input readOnly className="field-engraved" value={q.proprietario.funcao} /></div>
          <div><label className="lbl">Cota</label><Input readOnly className="field-engraved font-mono" value={pct(donoCota)} /></div>
        </div>
      ) : <p className="concave-3d p-3 text-xs">Defina o responsável empresarial para ele aparecer como sócio proprietário.</p>}
      <p className="m-0 text-[11px] font-extrabold uppercase tracking-widest">Outros sócios</p>
      {outros.length === 0 && <p className="concave-3d p-3 text-xs">Sem outros sócios: o proprietário tem 100%.</p>}
      {outros.map((o, i) => (
        <div key={i} className="grid grid-cols-1 items-end gap-3 md:grid-cols-[2fr_1fr_90px_auto]">
          <div><label className="lbl">Nome do sócio</label><Input className="field-engraved" value={o.nome} onChange={(e) => mudar(i, "nome", e.target.value)} /></div>
          <div><label className="lbl">CPF</label><Input className="field-engraved font-mono" placeholder="000.000.000-00" value={o.cpf} onChange={(e) => mudar(i, "cpf", e.target.value)} /></div>
          <div><label className="lbl">Cota (%)</label><Input className="field-engraved font-mono" inputMode="decimal" value={o.cota} onChange={(e) => mudar(i, "cota", e.target.value)} /></div>
          <Button type="button" variant="outline" aria-label="Remover sócio" onClick={() => setOutros((l) => l.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      {donoCota <= 0 && <p role="alert" className="m-0 text-xs text-red-600">A soma dos outros sócios precisa ficar abaixo de 100%.</p>}
      <div className="flex gap-2">
        <Button type="button" className="btn-3d-soft" onClick={() => setOutros((l) => [...l, { nome: "", cpf: "", cota: "" }])}><Plus className="mr-2 h-4 w-4" />Adicionar sócio</Button>
        <Button type="button" className="btn-3d" disabled={salvando || donoCota <= 0} onClick={() => void salvar()}>{salvando ? "Salvando..." : "Salvar sócios"}</Button>
      </div>
    </div>
  );
}
