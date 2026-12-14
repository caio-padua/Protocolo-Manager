// Segundo andar odontológico: três botões abaixo da régua das 13 ferramentas.
// Só navegação. Cada subitem abre um painel real do cockpit com estado explícito.
import { ChevronDown, ClipboardList, Smile, ListChecks } from "lucide-react";
import { ODONTO_GRUPOS, subsDoGrupo, type OdontoGrupoId } from "./odontoMapa";

const ICONES: Record<OdontoGrupoId, typeof Smile> = { avaliacao: ClipboardList, odontograma: Smile, plano: ListChecks };

interface Props {
  grupoAberto: OdontoGrupoId | null;
  onGrupo: (grupo: OdontoGrupoId | null) => void;
}

export default function OdontoReguaSegundoAndar({ grupoAberto, onGrupo }: Props) {
  return (
    <nav className="cc-odonto-rail" aria-label="Segundo andar odontológico" data-testid="odonto-regua">
      <div className="cc-odonto-botoes" role="group">
        {ODONTO_GRUPOS.map((grupo) => {
          const Icone = ICONES[grupo.id];
          const aberto = grupoAberto === grupo.id;
          return (
            <button key={grupo.id} type="button" className="cc-context-button" data-testid={`odonto-grupo-${grupo.id}`}
              data-active={aberto} aria-haspopup="dialog"
              onClick={() => onGrupo(grupo.id)}>
              <Icone size={15} aria-hidden="true" />
              <span><strong>{grupo.rotulo.toUpperCase()}</strong><small>{subsDoGrupo(grupo.id).length} subtelas</small></span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
