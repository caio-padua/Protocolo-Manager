// Recebimento do caso no laboratório: registra a chegada de um trabalho enviado pela clínica (etapa "Recebido").
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PackageOpen } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { chavePanorama, registrarCasoProtetico } from "./proteticoApi";
import { ROTULO_CLINICA_ORIGEM } from "./proteticoUi";

const CAMPOS = [
  { id: "clinicaOrigemNome", rotulo: ROTULO_CLINICA_ORIGEM, obrigatorio: false },
  { id: "clienteRef", rotulo: "Paciente (referência autorizada)", obrigatorio: true },
  { id: "dente", rotulo: "Dente ou arcada", obrigatorio: true },
  { id: "servico", rotulo: "Serviço", obrigatorio: true },
  { id: "material", rotulo: "Material", obrigatorio: false },
  { id: "cor", rotulo: "Cor", obrigatorio: false },
] as const;

export function RecepcaoModal({ aberto, escuro, rotulo, onClose, somenteLeitura, empresaRef }: {
  aberto: boolean; escuro: boolean; rotulo: string; onClose: () => void; somenteLeitura: boolean; empresaRef: number | null;
}) {
  const [v, setV] = useState<Record<string, string>>({});
  const [prazo, setPrazo] = useState("");
  const [valor, setValor] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [estado, setEstado] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const qc = useQueryClient();
  if (!aberto) return null;
  const reais = valor.trim() === "" ? 0 : Number(valor.replace(/\./g, "").replace(",", "."));
  const valorRuim = !Number.isFinite(reais) || reais < 0;
  const qtd = quantidade.trim() === "" ? 1 : Number(quantidade);
  const quantidadeRuim = !Number.isInteger(qtd) || qtd < 1 || qtd > 99;
  const faltando = valorRuim || quantidadeRuim || CAMPOS.some((c) => c.obrigatorio && !(v[c.id] ?? "").trim());

  async function salvar() {
    setOcupado(true); setEstado(null);
    try {
      await registrarCasoProtetico({ ...v, clienteRef: v.clienteRef ?? "", dente: v.dente ?? "", servico: v.servico ?? "", prazo: prazo || undefined, valorCentavos: Math.round(reais * 100), quantidade: qtd });
      await qc.invalidateQueries({ queryKey: chavePanorama(empresaRef) });
      setEstado({ tipo: "ok", texto: "Caso recebido na etapa Recebido." }); setV({}); setPrazo(""); setValor(""); setQuantidade("1");
    } catch (e) { setEstado({ tipo: "erro", texto: e instanceof Error ? e.message : "Falha ao registrar." }); }
    finally { setOcupado(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="recepcao-modal" className={`${escuro ? "dark " : ""}panel-3d max-h-[92vh] w-[min(96vw,560px)] overflow-y-auto border-none p-5 text-foreground`}>
        <div className="flex items-center gap-3">
          <span className="concave-3d flex h-10 w-10 items-center justify-center text-primary"><PackageOpen className="h-5 w-5" /></span>
          <div>
            <DialogTitle className="text-lg font-black uppercase tracking-wide">{rotulo}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Registre o trabalho que chegou da clínica.</DialogDescription>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CAMPOS.map((c) => (
            <label key={c.id} className="text-[10px] font-black uppercase tracking-wider">{c.rotulo}{c.obrigatorio ? " *" : ""}
              <input className="field-engraved mt-1 w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" data-testid={`campo-${c.id}`}
                value={v[c.id] ?? ""} onChange={(e) => setV((a) => ({ ...a, [c.id]: e.target.value }))} />
            </label>
          ))}
          <label className="text-[10px] font-black uppercase tracking-wider">Prazo
            <input type="date" className="field-engraved mt-1 w-full px-2 py-1.5 text-sm font-normal" data-testid="campo-prazo" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
          </label>
          <label className="text-[10px] font-black uppercase tracking-wider">Quantidade de peças
            <input inputMode="numeric" className="field-engraved mt-1 w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" data-testid="campo-quantidade" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          </label>
          <label className="text-[10px] font-black uppercase tracking-wider">Valor total (R$)
            <input inputMode="decimal" placeholder="0,00" className="field-engraved mt-1 w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" data-testid="campo-valor" value={valor} onChange={(e) => setValor(e.target.value)} />
          </label>
        </div>
        {valorRuim && <p role="alert" className="mt-1 text-[11px] font-bold text-red-600">Valor inválido.</p>}
        {quantidadeRuim && <p role="alert" className="mt-1 text-[11px] font-bold text-red-600">A quantidade deve ser um número inteiro de 1 a 99.</p>}
        {somenteLeitura && <p className="mt-2 text-[11px] text-muted-foreground">Prévia do CEO em outra empresa: somente leitura.</p>}
        {estado && <p role={estado.tipo === "erro" ? "alert" : "status"} data-testid="recepcao-estado" className={`mt-2 text-xs font-bold ${estado.tipo === "erro" ? "text-red-600" : "text-emerald-700"}`}>{estado.texto}</p>}
        <div className="mt-4 flex justify-end">
          <button type="button" data-testid="recepcao-salvar" className="btn-3d px-4 py-2 text-xs font-black uppercase" disabled={faltando || ocupado || somenteLeitura} onClick={salvar}>
            Registrar chegada
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
