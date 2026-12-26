// Espaço de trabalho do laboratório (PAX DentalWorks): 10 seções. Tudo lido do banco por empresa; cada área respeita a assinatura (módulo) e a permissão do perfil.
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { BarChart3, Box, FolderOpen, ClipboardList, Cog, Flame, LayoutDashboard, Lock, Package, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { type PanoramaProtetico } from "./proteticoApi";
import { PAX_PROTETICO_ROTULO } from "../odontoMapa";
import { BotaoTentar, CartaoBloqueio, MODULO_DA_SECAO, acessoDaSecao, type FiltroOrdens, type SecaoId, type SecaoProps } from "./proteticoUi";
import { VisaoGeral } from "./secoes/VisaoGeral";
import { OrdensServico } from "./secoes/OrdensServico";
import { CasoEDentalWorks3D } from "./secoes/CasoEDentalWorks3D";
import { Fresadora } from "./secoes/Fresadora";
import { Forno } from "./secoes/Forno";
import { EstoqueCompras } from "./secoes/EstoqueCompras";
import { Clinicas } from "./secoes/Clinicas";
import { ArquivosLiberados } from "./secoes/ArquivosLiberados";
import { Financeiro } from "./secoes/Financeiro";
import { Modulos } from "./secoes/Modulos";

interface Props {
  aberto: boolean; escuro: boolean; onClose: () => void;
  panorama: PanoramaProtetico | undefined; carregando: boolean; erro: Error | null; onTentar: () => void;
  /** Prévia do CEO em outra empresa: leitura apenas. */
  somenteLeitura: boolean; empresaRef: number | null;
  /** Abre o botão de recebimento do caso. */
  onReceber: () => void;
  /** Abre o Odontograma 3D (fecha este espaço de trabalho). */
  onOdontograma: () => void;
  /** Área pedida por um atalho do cockpit; consumida assim que o espaço de trabalho abre nela. */
  secaoPedida: SecaoId | null; onSecaoConsumida: () => void;
}

const SECOES: { id: SecaoId; rotulo: string; icone: ReactNode; Tela: (p: SecaoProps) => ReactElement }[] = [
  { id: "visao-geral", rotulo: "Visão geral", icone: <LayoutDashboard className="h-4 w-4" />, Tela: VisaoGeral },
  { id: "ordens", rotulo: "Ordens de serviço", icone: <ClipboardList className="h-4 w-4" />, Tela: OrdensServico },
  { id: "caso", rotulo: "Caso e 3D", icone: <Box className="h-4 w-4" />, Tela: CasoEDentalWorks3D },
  { id: "fresadora", rotulo: "Fresadora", icone: <Cog className="h-4 w-4" />, Tela: Fresadora },
  { id: "forno", rotulo: "Forno", icone: <Flame className="h-4 w-4" />, Tela: Forno },
  { id: "estoque", rotulo: "Estoque e compras", icone: <Package className="h-4 w-4" />, Tela: EstoqueCompras },
  { id: "arquivos", rotulo: "Arquivos liberados", icone: <FolderOpen className="h-4 w-4" />, Tela: ArquivosLiberados },
  { id: "clinicas", rotulo: "Clínicas", icone: <Users className="h-4 w-4" />, Tela: Clinicas },
  { id: "financeiro", rotulo: "Financeiro", icone: <BarChart3 className="h-4 w-4" />, Tela: Financeiro },
  { id: "modulos", rotulo: "Módulos", icone: <Lock className="h-4 w-4" />, Tela: Modulos },
];

export function PaxProteticoModal({ aberto, escuro, onClose, panorama, carregando, erro, onTentar, somenteLeitura, empresaRef, onReceber, onOdontograma, secaoPedida, onSecaoConsumida }: Props) {
  const [secao, setSecao] = useState<SecaoId>("visao-geral");
  const [casoSel, setCasoSel] = useState<number | null>(null);
  const [filtro, setFiltro] = useState<FiltroOrdens>({ etapa: null, clinica: null });
  useEffect(() => {
    if (aberto && secaoPedida) { setSecao(secaoPedida); onSecaoConsumida(); }
  }, [aberto, secaoPedida, onSecaoConsumida]);
  if (!aberto) return null;

  const irPara: SecaoProps["irPara"] = (s, ajuste) => {
    if (ajuste?.casoId !== undefined) setCasoSel(ajuste.casoId);
    if (ajuste?.filtro) setFiltro((f) => ({ ...f, ...ajuste.filtro }));
    setSecao(s);
  };
  const atual = SECOES.find((s) => s.id === secao) ?? SECOES[0];
  const nomeProduto = panorama?.rotulos.produto_nome ?? PAX_PROTETICO_ROTULO;
  const subtitulo = panorama?.rotulos.produto_subtitulo ?? "Manufatura odontológica";

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="pax-protetico-modal"
        className={`${escuro ? "dark " : ""}panel-3d flex h-[94vh] max-h-[94vh] w-[min(98vw,1480px)] max-w-none flex-col gap-0 overflow-hidden border-none p-0 text-foreground lg:flex-row [&>button.absolute]:z-10 [&>button.absolute]:text-[#e0c99c] [&>button.absolute]:opacity-100 lg:[&>button.absolute]:text-foreground lg:[&>button.absolute]:opacity-70`}>
        <aside data-testid="menu-lateral" className="flex shrink-0 flex-col text-[#cbd2d8] lg:w-[232px]" style={{ background: "linear-gradient(155deg,#17263b,#101a2b 75%)" }}>
          <div className="flex items-baseline gap-2 py-3 pl-4 pr-12 lg:flex-col lg:gap-0 lg:border-b lg:border-white/10 lg:px-5 lg:pb-5 lg:pt-6">
            <span data-testid="marca-produto" className="whitespace-nowrap text-base font-extrabold lg:whitespace-normal uppercase tracking-[0.14em] text-[#e0c99c] lg:text-xl lg:tracking-[0.18em]" style={{ fontFamily: "var(--app-font-display)" }}>{nomeProduto}</span>
            <span className="truncate text-[9px] uppercase tracking-[0.12em] text-[#a0a9b1] lg:mt-2 lg:text-[10px] lg:tracking-[0.16em]">{subtitulo}</span>
          </div>
          {panorama?.empresaNome && (
            <div className="mx-4 mt-3 hidden border border-white/10 bg-white/5 px-3 py-2 lg:block">
              <small className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#929fab]">Área de trabalho</small>
              <strong data-testid="empresa-nome" className="block text-sm text-white">{panorama.empresaNome}</strong>
            </div>
          )}
          <nav aria-label="Seções do laboratório" className="flex gap-1 overflow-x-auto px-3 pb-2 pt-1 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:px-3 lg:pt-4">
            {SECOES.map((s) => {
              const ativo = s.id === secao;
              const bloqueada = panorama ? !acessoDaSecao(panorama, s.id).liberado : false;
              return (
                <button key={s.id} type="button" data-testid={`menu-${s.id}`} data-bloqueada={bloqueada} aria-current={ativo ? "page" : undefined} onClick={() => setSecao(s.id)}
                  className={`flex shrink-0 items-center gap-2.5 px-3 py-2 text-left text-xs font-bold lg:w-full ${ativo ? "bevel-3d text-[#16284a]" : "text-[#bec8cf] hover:bg-white/10 hover:text-white"}`}>
                  {s.icone}<span className="flex-1">{s.rotulo}</span>{bloqueada && <Lock className="h-3 w-3 shrink-0" aria-label="Bloqueado" />}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-2 border-b border-border/60 py-3 pl-5 pr-14">
            <DialogTitle className="text-sm font-black uppercase tracking-wider">{nomeProduto} <span className="font-normal normal-case tracking-normal text-muted-foreground">/ {atual.rotulo}</span></DialogTitle>
            <DialogDescription className="sr-only">Espaço de trabalho do laboratório de prótese: produção, máquinas, estoque e finanças.</DialogDescription>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {carregando && <p role="status" className="p-2 text-sm">Carregando a produção do laboratório…</p>}
            {erro && (
              <div role="alert" className="panel-3d-sub p-4 text-sm" data-testid="pax-protetico-erro">
                <p className="font-bold">Não foi possível carregar o {nomeProduto}.</p>
                <p className="text-muted-foreground">{erro.message}</p>
                <BotaoTentar onTentar={onTentar} />
              </div>
            )}
            {panorama && (acessoDaSecao(panorama, atual.id).liberado
              ? <atual.Tela panorama={panorama} somenteLeitura={somenteLeitura} empresaRef={empresaRef} irPara={irPara} casoSel={casoSel} filtro={filtro} onReceber={onReceber} onOdontograma={onOdontograma} />
              : <CartaoBloqueio area={atual.rotulo} motivo={acessoDaSecao(panorama, atual.id).motivo}
                  nomeModulo={panorama.modulos.find((m) => m.chave === MODULO_DA_SECAO[atual.id])?.nome ?? MODULO_DA_SECAO[atual.id]} />)}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
