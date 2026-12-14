// Segundo andar odontológico: três botões abaixo da régua das 13 ferramentas.
// Só navegação. Cada subitem abre um painel real do cockpit com estado explícito.
import { ChevronDown, ClipboardList, Smile, ListChecks } from "lucide-react";
import { ODONTO_GRUPOS, subsDoGrupo, type OdontoGrupoId, type OdontoSubId } from "./odontoMapa";

const ICONES: Record<OdontoGrupoId, typeof Smile> = { avaliacao: ClipboardList, odontograma: Smile, plano: ListChecks };

interface Props {
  grupoAberto: OdontoGrupoId | null;
  subAtivo: OdontoSubId | null;
  onGrupo: (grupo: OdontoGrupoId | null) => void;
  onSub: (sub: OdontoSubId) => void;
}

export default function OdontoReguaSegundoAndar({ grupoAberto, subAtivo, onGrupo, onSub }: Props) {
  const subs = grupoAberto ? subsDoGrupo(grupoAberto) : [];
  return (
    <nav className="cc-odonto-rail" aria-label="Segundo andar odontológico" data-testid="odonto-regua">
      <div className="cc-odonto-botoes" role="group">
        {ODONTO_GRUPOS.map((grupo) => {
          const Icone = ICONES[grupo.id];
          const aberto = grupoAberto === grupo.id;
          const comSelecao = subsDoGrupo(grupo.id).some((s) => s.id === subAtivo);
          return (
            <button key={grupo.id} type="button" className="cc-odonto-botao" data-testid={`odonto-grupo-${grupo.id}`}
              data-active={aberto || comSelecao} aria-expanded={aberto} aria-controls="cc-odonto-submenu"
              onClick={() => onGrupo(aberto ? null : grupo.id)}>
              <Icone size={14} aria-hidden="true" />
              <span>{grupo.rotulo}</span>
              <ChevronDown size={13} aria-hidden="true" className={aberto ? "is-open" : ""} />
            </button>
          );
        })}
      </div>
      {grupoAberto && (
        <div id="cc-odonto-submenu" className="cc-odonto-submenu" role="group"
          aria-label={`Subtelas de ${ODONTO_GRUPOS.find((g) => g.id === grupoAberto)!.rotulo}`}>
          {subs.map((sub) => (
            <button key={sub.id} type="button" className="cc-odonto-sub" data-testid={`odonto-sub-${sub.id}`}
              data-active={subAtivo === sub.id} aria-current={subAtivo === sub.id ? "location" : undefined}
              onClick={() => onSub(sub.id)}>
              {sub.rotulo}
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}
