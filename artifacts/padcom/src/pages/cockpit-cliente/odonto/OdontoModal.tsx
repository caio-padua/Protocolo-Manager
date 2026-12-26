// Subtela interna do andar odontológico: janela grande, subtelas em abas deslizantes na horizontal, no alto.
// Mesmo desenho dos modais de avaliação (Dialog + panel-3d + maximizar). Somente navegação e estado explícito.
import { useEffect, useState } from "react";
import { ClipboardList, Smile, ListChecks, Maximize2, Minimize2, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AbasRolaveis } from "@/components/AbasRolaveis";
import { ODONTO_GRUPOS, subsDoGrupo, type OdontoGrupoId } from "./odontoMapa";
import { OdontoIndisponivel } from "./OdontoIndisponivel";
import { MinhaArcadaPrevia } from "./MinhaArcadaPrevia";
import { PainelRecolhivel } from "@/components/ui/painel-recolhivel";
import { LinhaUnicaPainel } from "./linha/LinhaUnicaPainel";
import { AtlasCena } from "./atlas/AtlasCena";
import { CaraCoroaDemo } from "./caracoroa/CaraCoroaDemo";
import { EstudosReaisPainel } from "./estudos-reais/EstudosReaisPainel";
import { PinturaArcadaPainel } from "./pintura-arcada/PinturaArcadaPainel";
import { PainelArquivosCliente } from "./arquivos/PainelArquivosCliente";

const ICONES: Record<OdontoGrupoId, typeof Smile> = { avaliacao: ClipboardList, odontograma: Smile, plano: ListChecks };

export function OdontoModal({ grupo, clienteNome, clienteId, clienteCpf, clienteNascimento, escuro, onClose, paxOdonto = true }: {
  /** false em Protético/DentalWorks: a Pintura da Arcada existe só no PAXODONTO. */ paxOdonto?: boolean;
  grupo: OdontoGrupoId | null; clienteNome: string; clienteId?: number; clienteCpf?: string | null; clienteNascimento?: string | null; escuro: boolean; onClose: () => void;
}) {
  const [subId, setSubId] = useState<string>("");
  const [maximizado, setMaximizado] = useState(false);
  const [caraCoroa, setCaraCoroa] = useState(false);
  const subs = grupo ? subsDoGrupo(grupo, paxOdonto) : [];

  useEffect(() => { setSubId(subs[0]?.id ?? ""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [grupo]);

  if (!grupo) return null;
  const def = ODONTO_GRUPOS.find((g) => g.id === grupo)!;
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
        <div className="shrink-0 px-5 pt-3" data-testid="odonto-modal-abas">
          <AbasRolaveis ativa={sub?.id ?? ""} onChange={setSubId} testidPrefixo="odonto-sub"
            abas={subs.map((s) => ({ value: s.id, label: s.rotulo, Icon: FileText }))} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4" data-odonto-painel={sub?.id}>
          {(sub?.id === "paineis" || sub?.id === "arquivos") && <MinhaArcadaPrevia key={clienteId} vista={sub.id} escuro={escuro} clienteNome={clienteNome} clienteId={clienteId} clienteCpf={clienteCpf} clienteNascimento={clienteNascimento} />}
          {sub?.id === "arquivos" && <div className="mt-4"><PainelArquivosCliente key={clienteId} clienteId={clienteId} /></div>}
          {sub?.id === "paineis" && (
            <div className="mt-4" data-testid="cara-coroa-entrada">
              <PainelRecolhivel chave="odonto-cara-coroa" titulo="PAX ODONTO CARA E COROA (HOMOLOGAÇÃO, CASO SINTÉTICO)" padraoAberto testId="cara-coroa-recolhivel">
                {!caraCoroa
                  ? <div className="space-y-2 text-sm"><p>CARA é a estação do dentista; COROA, a do protético. Mesmo caso versionado, acessos diferentes, dados fictícios gravados no banco de homologação.</p>
                      <button type="button" data-testid="experimentar-caso" className="btn-3d px-4 py-2 text-sm font-bold uppercase" onClick={() => setCaraCoroa(true)}>Experimentar caso</button></div>
                  : <CaraCoroaDemo />}
              </PainelRecolhivel>
              <div className="mt-3" data-testid="linha-unica-entrada">
                <PainelRecolhivel chave="odonto-linha-unica" titulo="PAX ODONTO LINHA ÚNICA 3D (ESTUDO, CASO SINTÉTICO)" padraoAberto testId="linha-unica-recolhivel">
                  <LinhaUnicaPainel />
                </PainelRecolhivel>
              </div>
            </div>
          )}
          {sub?.id === "estudio-lentes" && (
            <div className="space-y-2" data-testid="estudio-lentes-atlas"><p className="text-xs font-bold">Estúdio de Lentes no atlas de referência (sem cliente, sem cobrança). Em exame real, a lente só liberta após revisão da segmentação e confirmação de elegibilidade; o exame nunca é trocado pelo atlas.</p><AtlasCena altura="min(52vh, 440px)" /></div>
          )}
          {sub?.id === "estudos-ia" && <EstudosReaisPainel key={clienteId} clienteId={clienteId} />}
          {sub?.id === "pintura-arcada" && <PinturaArcadaPainel key={clienteId} clienteId={clienteId} />}
          {sub && sub.id !== "paineis" && sub.id !== "arquivos" && sub.id !== "estudio-lentes" && sub.id !== "estudos-ia" && sub.id !== "pintura-arcada" && <OdontoIndisponivel titulo={sub.rotulo} finalidade={sub.finalidade} pendente={sub.pendente} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
