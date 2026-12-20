// Segundo andar odontológico: três botões abaixo da régua das 13 ferramentas.
// Só navegação. Cada subitem abre um painel real do cockpit com estado explícito.
import { ChevronDown, ClipboardList, Smile, ListChecks, Images, Factory, Lock, PackageOpen } from "lucide-react";
import type { AcessoModulo } from "./protetico/proteticoApi";
import { gruposDaRegua, subsDoGrupo, type OdontoGrupoAbertoId, type OdontoGrupoId } from "./odontoMapa";

const ICONES: Record<OdontoGrupoAbertoId, typeof Smile> = { avaliacao: ClipboardList, odontograma: Smile, plano: ListChecks, hof: Images, bucomaxilo: Images, "pax-protetico": Factory, recepcao: PackageOpen };

interface Props {
  grupoAberto: OdontoGrupoAbertoId | null;
  onGrupo: (grupo: OdontoGrupoAbertoId | null) => void;
  /** Contexto HOF: o terceiro botão passa a ser "HOF — Antes e Depois". */
  hof?: boolean | "hof" | "bucomaxilo" | null;
  /** Categoria Protético: botões do produto do laboratório, Odontograma 3D e recebimento do caso. */
  protetico?: boolean;
  /** Nome do botão de recebimento, vindo do banco. */
  rotuloRecepcao?: string;
  /** Nome do produto do laboratório, vindo do banco. */
  rotuloProduto?: string;
  /** Laboratório: licença do módulo Odontograma 3D. Bloqueado = cadeado e botão inerte; sem a prop, a régua é a de sempre. */
  odontogramaBloqueio?: AcessoModulo;
}

export default function OdontoReguaSegundoAndar({ grupoAberto, onGrupo, hof = false, protetico = false, rotuloRecepcao, rotuloProduto, odontogramaBloqueio }: Props) {
  return (
    <nav className="cc-odonto-rail" aria-label="Segundo andar odontológico" data-testid="odonto-regua">
      <div className="cc-odonto-botoes" role="group">
        {gruposDaRegua(hof, protetico, rotuloRecepcao, rotuloProduto).map((grupo) => {
          const Icone = ICONES[grupo.id];
          const aberto = grupoAberto === grupo.id;
          const trancado = protetico && grupo.id === "odontograma" && odontogramaBloqueio !== undefined && !odontogramaBloqueio.liberado;
          const apoio = trancado ? (odontogramaBloqueio?.motivo === "sem_permissao" ? "Sem permissão" : "Não contratado")
            : grupo.id === "pax-protetico" ? "A Coroa" : grupo.id === "recepcao" ? "Receber caso" : grupo.id === "hof" || grupo.id === "bucomaxilo" ? "5 subtelas" : `${subsDoGrupo(grupo.id).length} subtelas`;
          return (
            <button key={grupo.id} type="button" className="cc-context-button" data-testid={`odonto-grupo-${grupo.id}`}
              data-active={aberto} data-bloqueado={trancado ? "true" : undefined} aria-haspopup="dialog" aria-disabled={trancado || undefined}
              onClick={() => { if (!trancado) onGrupo(grupo.id); }}>
              <Icone size={15} aria-hidden="true" />
              <span><strong>{grupo.rotulo.toUpperCase()}</strong><small>{apoio}</small></span>
              {trancado ? <Lock size={13} aria-label="Bloqueado" /> : <ChevronDown size={13} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
