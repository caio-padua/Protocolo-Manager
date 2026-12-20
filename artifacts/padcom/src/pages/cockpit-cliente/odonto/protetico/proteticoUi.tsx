// Peças compartilhadas das seções do Pax Protético (vocabulário 3D do Paxter; cantos quadrados).
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { chavePanorama, type CasoProtetico, type PanoramaProtetico } from "./proteticoApi";

export type SecaoId = "visao-geral" | "ordens" | "caso" | "fresadora" | "forno" | "estoque" | "clinicas" | "financeiro" | "modulos";
export interface FiltroOrdens { etapa: number | null; clinica: string | null }

export interface SecaoProps {
  panorama: PanoramaProtetico;
  somenteLeitura: boolean;
  empresaRef: number | null;
  irPara: (s: SecaoId, ajuste?: { casoId?: number; filtro?: Partial<FiltroOrdens> }) => void;
  casoSel: number | null;
  filtro: FiltroOrdens;
  onReceber: () => void;
}

export const dataBr = (iso: string | null): string => (iso ? iso.split("-").reverse().join("/") : "sem prazo");
export const osCodigo = (id: number): string => `OS ${String(id).padStart(4, "0")}`;
export const rotuloDaEtapa = (p: PanoramaProtetico, ordem: number): string => p.etapas.find((e) => e.ordem === ordem)?.rotulo ?? `Etapa ${ordem}`;
export const ultimaOrdem = (p: PanoramaProtetico): number => (p.etapas.length ? Math.max(...p.etapas.map((e) => e.ordem)) : 0);

/** Título de bloco em placa Saliente (Padrão 3 do Paxter). */
export function Placa({ children, icone }: { children: ReactNode; icone?: ReactNode }) {
  return <h3 className="bevel-3d flex items-center gap-1.5 px-2 py-1 text-[11px] font-black uppercase tracking-widest">{icone}{children}</h3>;
}

export function Cartao({ titulo, icone, acao, children, testid, className = "" }: {
  titulo: string; icone?: ReactNode; acao?: ReactNode; children: ReactNode; testid?: string; className?: string;
}) {
  return (
    <section data-testid={testid} className={`panel-3d-sub flex min-w-0 flex-col gap-2 p-3 ${className}`} aria-label={titulo}>
      <div className="flex items-center justify-between gap-2"><Placa icone={icone}>{titulo}</Placa>{acao}</div>
      {children}
    </section>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="concave-3d px-3 py-4 text-center text-xs text-muted-foreground">{children}</p>;
}

/** Selo de situação: verde = concluído, âmbar = atenção, neutro = demais (status nunca vira cor de marca). */
export function Selo({ tom = "neutro", children }: { tom?: "neutro" | "ok" | "atencao" | "erro"; children: ReactNode }) {
  const cor = { neutro: "bg-slate-100 text-slate-700 border-slate-300", ok: "bg-green-100 text-green-700 border-green-300",
    atencao: "bg-amber-100 text-amber-800 border-amber-300", erro: "bg-red-100 text-red-700 border-red-300" }[tom];
  return <span className={`inline-block whitespace-nowrap rounded-[3px] border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${cor}`}>{children}</span>;
}

export function seloDaEtapa(p: PanoramaProtetico, c: CasoProtetico): ReactNode {
  const ultima = c.etapaOrdem >= ultimaOrdem(p);
  return <Selo tom={ultima ? "ok" : c.comAlerta ? "atencao" : "neutro"}>{rotuloDaEtapa(p, c.etapaOrdem)}</Selo>;
}

/** Ação gravada: controla "ocupado" e mensagem de erro, e recarrega o panorama ao terminar. */
export function useAcao(empresaRef: number | null) {
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function rodar(fn: () => Promise<unknown>): Promise<boolean> {
    setOcupado(true); setMsg(null);
    try { await fn(); await qc.invalidateQueries({ queryKey: chavePanorama(empresaRef) }); return true; }
    catch (e) { setMsg(e instanceof Error ? e.message : "Falha ao gravar."); return false; }
    finally { setOcupado(false); }
  }
  return { ocupado, msg, rodar };
}

export function Aviso({ msg }: { msg: string | null }) {
  return msg ? <p role="alert" className="text-[11px] font-bold text-red-600">{msg}</p> : null;
}

export function BotaoTentar({ onTentar }: { onTentar: () => void }) {
  return (
    <button type="button" className="btn-3d-soft mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black uppercase" onClick={onTentar}>
      <RefreshCw className="h-3.5 w-3.5" /> Tentar novamente
    </button>
  );
}

export const SOMENTE_LEITURA_TEXTO = "Prévia do CEO em outra empresa: somente leitura.";
