// Subtela do terceiro botão do segundo andar (HOF / Bucomaxilo): mesmo padrão do Odontograma
// (janela que expande, faixa horizontal deslizante com setas, tema claro/escuro, riscas diagonais).
// O estado fica aqui, montado enquanto o cliente está aberto: fechar e reabrir não perde o que foi importado.
import { useEffect, useState } from "react";
import { FileText, Images, Maximize2, Minimize2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AbasRolaveis } from "@/components/AbasRolaveis";
import type { EspecialidadeFacial } from "@/lib/categoria-contexto";
import { Arquivos, Face3D, Historico, Implantes, SimulacaoHof } from "./Abas";
import { Paineis } from "./Paineis";
import { useEstudio } from "./estado";

export const TITULO_FACIAL: Record<EspecialidadeFacial, string> = { hof: "HOF · Estúdio Facial", bucomaxilo: "Bucomaxilo · Face e Implantes" };
export const ABAS_FACIAIS: Record<EspecialidadeFacial, ReadonlyArray<{ id: string; rotulo: string }>> = {
  hof: [{ id: "paineis", rotulo: "Painéis" }, { id: "arquivos", rotulo: "Capturas e Arquivos" }, { id: "face3d", rotulo: "Face 3D" }, { id: "simulacao", rotulo: "Simulação HOF" }, { id: "historico", rotulo: "Histórico" }],
  bucomaxilo: [{ id: "paineis", rotulo: "Painéis" }, { id: "arquivos", rotulo: "Exames e Arquivos" }, { id: "face3d", rotulo: "Face 3D" }, { id: "implantes", rotulo: "Implantes Faciais" }, { id: "historico", rotulo: "Histórico" }],
};

export function EstudioFacial({ especialidade, aberto, clienteId, clienteNome, escuro, onClose }: {
  especialidade: EspecialidadeFacial; aberto: boolean; clienteId: number; clienteNome: string; escuro: boolean; onClose: () => void;
}) {
  const e = useEstudio(clienteId, aberto);
  const [aba, setAba] = useState("paineis");
  const [maximizado, setMaximizado] = useState(false);
  useEffect(() => { if (aberto) setAba("paineis"); }, [aberto]); // Painéis é sempre a primeira aba ao abrir
  const abas = ABAS_FACIAIS[especialidade];

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) { setMaximizado(false); onClose(); } }}>
      <DialogContent data-testid="estudio-facial" data-especialidade={especialidade}
        className={`${escuro ? "dark " : ""}estudio-facial-janela panel-3d flex max-h-[94vh] flex-col gap-0 overflow-hidden border-none p-0 text-foreground transition-[width,max-width,height] duration-200 ${
          maximizado ? "h-[96vh] w-[98vw] max-w-none" : "h-[84vh] w-[min(96vw,1200px)] max-w-none"}`}>
        <header className="flex flex-wrap items-center gap-3 border-b border-border/60 py-3 pl-5 pr-24">
          <span className="concave-3d flex h-10 w-10 shrink-0 items-center justify-center text-primary"><Images className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-black uppercase leading-tight tracking-wide" data-testid="estudio-titulo">{TITULO_FACIAL[especialidade]}</DialogTitle>
            <DialogDescription className="truncate text-xs text-muted-foreground">{clienteNome}</DialogDescription>
          </div>
          <button type="button" onClick={() => setMaximizado((m) => !m)} aria-pressed={maximizado} aria-label={maximizado ? "Restaurar tamanho" : "Maximizar"} title={maximizado ? "Restaurar tamanho" : "Maximizar"}
            className="btn-3d-soft absolute right-12 top-3 flex h-8 w-8 items-center justify-center">{maximizado ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
        </header>
        <div className="shrink-0 px-5 pt-3" data-testid="estudio-abas">
          <AbasRolaveis ativa={aba} onChange={setAba} testidPrefixo="estudio-aba" abas={abas.map((a) => ({ value: a.id, label: a.rotulo, Icon: FileText }))} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
          {e.erro && <div role="alert" data-testid="estudio-erro" className="panel-3d-sub mb-2 p-3 text-xs font-bold text-red-600">{e.erro}</div>}
          {e.persist.mensagem && (
            <div data-testid="estudio-persistencia" data-estado={e.persist.estado} className={`panel-3d-sub mb-2 p-2 text-[11px] font-bold ${e.persist.estado === "falha" ? "text-red-600" : ""}`}>{e.persist.mensagem}</div>
          )}
          {e.aviso && !e.erro && <div data-testid="estudio-aviso" className="panel-3d-sub mb-2 p-2 text-[11px] font-bold">{e.aviso}</div>}
          {aba === "paineis" && <Paineis e={e} esp={especialidade} escuro={escuro} irAba={setAba} />}
          {aba === "arquivos" && <Arquivos e={e} esp={especialidade} />}
          {aba === "face3d" && <Face3D e={e} escuro={escuro} />}
          {aba === "simulacao" && <SimulacaoHof e={e} />}
          {aba === "implantes" && <Implantes e={e} escuro={escuro} />}
          {aba === "historico" && <Historico />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
