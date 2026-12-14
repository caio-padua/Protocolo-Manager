// Subtela interna do andar odontológico: janela grande, subtelas em abas deslizantes na horizontal, no alto.
// Mesmo desenho dos modais de avaliação (Dialog + panel-3d + maximizar). Somente navegação e estado explícito.
import { useEffect, useState } from "react";
import { ClipboardList, Smile, ListChecks, Images, Maximize2, Minimize2, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AbasRolaveis } from "@/components/AbasRolaveis";
import { ODONTO_GRUPOS, HOF_ROTULO, subsDoGrupo, type OdontoGrupoAbertoId, type OdontoGrupoId } from "./odontoMapa";
import { HofAntesDepois } from "./HofAntesDepois";
import { OdontoIndisponivel } from "./OdontoIndisponivel";
import { MinhaArcadaPrevia } from "./MinhaArcadaPrevia";

const ICONES: Record<OdontoGrupoAbertoId, typeof Smile> = { avaliacao: ClipboardList, odontograma: Smile, plano: ListChecks, hof: Images };

export function OdontoModal({ grupo, clienteNome, clienteId, escuro, onClose }: {
  grupo: OdontoGrupoAbertoId | null; clienteNome: string; clienteId?: number; escuro: boolean; onClose: () => void;
}) {
  const [subId, setSubId] = useState<string>("");
  const [maximizado, setMaximizado] = useState(false);
  const subs = grupo && grupo !== "hof" ? subsDoGrupo(grupo as OdontoGrupoId) : [];

  useEffect(() => { setSubId(subs[0]?.id ?? ""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [grupo]);

  if (!grupo) return null;
  const hof = grupo === "hof";
  const def = hof ? { rotulo: HOF_ROTULO } : ODONTO_GRUPOS.find((g) => g.id === grupo)!;
  const Icone = ICONES[grupo];
  const sub = subs.find((s) => s.id === subId) ?? subs[0];

  return (
    <Dialog open onOpenChange={(o) => { if (!o) { setMaximizado(false); onClose(); } }}>
      <DialogContent data-testid="odonto-modal"
        className={`${escuro ? "dark " : ""}panel-3d flex max-h-[94vh] flex-col gap-0 overflow-hidden border-none p-0 text-foreground transition-[width,max-width,height] duration-200 ${
          maximizado ? "h-[96vh] w-[98vw] max-w-none" : "h-[80vh] w-[min(96vw,1100px)] max-w-none"}`}>
        <header className="flex flex-wrap items-center gap-3 border-b border-border/60 py-3 pl-5 pr-24">
          <span className="concave-3d flex h-10 w-10 shrink-0 items-center justify-center text-primary"><Icone className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-black uppercase leading-tight tracking-wide">{def.rotulo}</DialogTitle>
            <DialogDescription className="truncate text-xs text-muted-foreground">{clienteNome}</DialogDescription>
          </div>
          <button type="button" onClick={() => setMaximizado((m) => !m)} aria-pressed={maximizado}
            aria-label={maximizado ? "Restaurar tamanho" : "Maximizar"} title={maximizado ? "Restaurar tamanho" : "Maximizar"}
            className="btn-3d-soft absolute right-12 top-3 flex h-8 w-8 items-center justify-center">
            {maximizado ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </header>
        {!hof && <div className="shrink-0 px-5 pt-3" data-testid="odonto-modal-abas">
          <AbasRolaveis ativa={sub?.id ?? ""} onChange={setSubId} testidPrefixo="odonto-sub"
            abas={subs.map((s) => ({ value: s.id, label: s.rotulo, Icon: FileText }))} />
        </div>}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4" data-odonto-painel={hof ? "hof-antes-depois" : sub?.id}>
          {hof && <HofAntesDepois />}
          {!hof && (sub?.id === "paineis" || sub?.id === "arquivos") && <MinhaArcadaPrevia vista={sub.id} escuro={escuro} clienteNome={clienteNome} clienteId={clienteId} />}
          {!hof && sub && sub.id !== "paineis" && sub.id !== "arquivos" && <OdontoIndisponivel titulo={sub.rotulo} finalidade={sub.finalidade} pendente={sub.pendente} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
