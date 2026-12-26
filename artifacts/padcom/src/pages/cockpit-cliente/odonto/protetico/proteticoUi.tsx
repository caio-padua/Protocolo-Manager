// Peças compartilhadas das seções do Pax Protético (vocabulário 3D do Paxter; cantos quadrados).
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, RefreshCw } from "lucide-react";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import { chavePanorama, type AcessoModulo, type CasoProtetico, type MotivoBloqueio, type PanoramaProtetico } from "./proteticoApi";

export type SecaoId = "visao-geral" | "ordens" | "caso" | "fresadora" | "forno" | "estoque" | "arquivos" | "clinicas" | "financeiro" | "modulos";
export interface FiltroOrdens { etapa: number | null; clinica: string | null }

export interface SecaoProps {
  panorama: PanoramaProtetico;
  somenteLeitura: boolean;
  empresaRef: number | null;
  irPara: (s: SecaoId, ajuste?: { casoId?: number; filtro?: Partial<FiltroOrdens> }) => void;
  casoSel: number | null;
  filtro: FiltroOrdens;
  onReceber: () => void;
  /** Abre o Odontograma 3D (e o atlas de referência) ao lado do DentalWorks. */
  onOdontograma: () => void;
}

/** Módulo que cada área exige. O servidor repete a mesma regra e é quem decide; aqui só desenha o cadeado. */
export const MODULO_DA_SECAO: Record<SecaoId, string> = {
  "visao-geral": "base", ordens: "base", caso: "base", clinicas: "base", modulos: "base", arquivos: "base",
  fresadora: "maquinas", forno: "maquinas", estoque: "estoque", financeiro: "financeiro",
};
export const acessoDoModulo = (p: PanoramaProtetico, chave: string): AcessoModulo => p.acessos[chave] ?? { liberado: false, motivo: "nao_contratado" };
export const acessoDaSecao = (p: PanoramaProtetico, s: SecaoId): AcessoModulo => acessoDoModulo(p, MODULO_DA_SECAO[s]);
export const textoMotivo = (m: MotivoBloqueio | null): string => (m === "sem_permissao" ? "Sem permissão" : "Não contratado");

/** Área bloqueada: diz qual módulo e por quê (assinatura da empresa ou permissão do perfil). */
export function CartaoBloqueio({ nomeModulo, motivo, area }: { nomeModulo: string; motivo: MotivoBloqueio | null; area: string }) {
  const semPermissao = motivo === "sem_permissao";
  return (
    <section data-testid="secao-bloqueada" data-motivo={motivo ?? "nao_contratado"} className="panel-3d-sub mx-auto mt-6 flex max-w-lg flex-col items-center gap-2 p-6 text-center" aria-label={`${area} bloqueada`}>
      <span className="concave-3d flex h-12 w-12 items-center justify-center text-primary"><Lock className="h-6 w-6" /></span>
      <h3 className="text-sm font-black uppercase tracking-wider">{area}: {semPermissao ? "sem permissão" : "módulo não contratado"}</h3>
      <p className="text-xs text-muted-foreground">
        {semPermissao
          ? `Seu perfil não tem permissão para o módulo "${nomeModulo}". Peça ao administrador do laboratório para liberar.`
          : `O módulo "${nomeModulo}" não está contratado por este laboratório. Veja a seção Módulos para conhecer o que ele inclui.`}
      </p>
    </section>
  );
}

/** Dinheiro vindo do servidor: número quando liberado; cadeado quando o módulo Financeiro está bloqueado. */
export function ValorOuBloqueio({ centavos }: { centavos: number | null }) {
  if (centavos === null) return <span data-testid="valor-restrito" className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground"><Lock className="h-3 w-3" aria-hidden="true" />Restrito</span>;
  return <Valor valor={centavos / 100} />;
}

/** Três coisas diferentes na tela: o produto (PAX DentalWorks), a empresa (laboratório e clínica de origem) e o paciente. */
export const ROTULO_PACIENTE = "Paciente (referência autorizada)";
export const ROTULO_CLINICA_ORIGEM = "Clínica de origem";

export const quantidadeDe = (c: Pick<CasoProtetico, "quantidade">): number => (Number.isInteger(c.quantidade) && c.quantidade >= 1 ? c.quantidade : 1);
/** Valor unitário só quando o total se divide exatamente pela quantidade; nunca arredonda para fechar a conta. */
export const unitarioDe = (c: Pick<CasoProtetico, "quantidade" | "valorCentavos">): number | null =>
  c.valorCentavos === null || c.valorCentavos < 0 || c.valorCentavos % quantidadeDe(c) !== 0 ? null : c.valorCentavos / quantidadeDe(c);
/** "Dente 11", "Dentes 12, 11, 21, 22", "Dentes 45-47" ou "Arcada superior". */
export const descricaoDente = (dente: string): string => {
  const t = dente.trim();
  return /^arcada/i.test(t) ? t : /[,\-\u2013]/.test(t) ? `Dentes ${t}` : `Dente ${t}`;
};
/** "4 × Lente de contato dental" (uma peça mostra só o serviço). */
export const trabalhoDoCaso = (c: Pick<CasoProtetico, "quantidade" | "servico">): string => (quantidadeDe(c) > 1 ? `${quantidadeDe(c)}\u00A0×\u00A0${c.servico}` : c.servico);

/** Valor da ordem: "4 × R$ 650,00 cada = R$ 2.600,00". Sem acesso ao Financeiro mostra o cadeado (o servidor nem envia o número). */
export function ResumoValorCaso({ caso }: { caso: Pick<CasoProtetico, "quantidade" | "valorCentavos"> }) {
  if (caso.valorCentavos === null) return <ValorOuBloqueio centavos={null} />;
  const q = quantidadeDe(caso), unit = unitarioDe(caso);
  if (q === 1) return <Valor valor={caso.valorCentavos / 100} />;
  // Espaços de verdade entre as partes (e não só margem de CSS): copiar e buscar na página entregam "4 × R$ 650,00 cada = R$ 2.600,00".
  return (
    <span data-testid="resumo-valor">
      <Numeral>{q}</Numeral>{" × "}
      {unit === null ? "peças" : <><Valor valor={unit / 100} />{" cada"}</>}
      {" = "}<Valor valor={caso.valorCentavos / 100} />
    </span>
  );
}

/** Célula de tabela: total da ordem em cima e, para várias peças, "N × R$ unitário" embaixo. */
export function ValorDaLinha({ caso }: { caso: Pick<CasoProtetico, "quantidade" | "valorCentavos"> }) {
  const q = quantidadeDe(caso), unit = unitarioDe(caso);
  return (
    <>
      <ValorOuBloqueio centavos={caso.valorCentavos} />
      {q > 1 && unit !== null && <small data-testid="valor-unitario" className="block font-normal text-muted-foreground"><Numeral>{q}</Numeral>{"\u00A0×\u00A0"}<Valor valor={unit / 100} /></small>}
    </>
  );
}

/**
 * Tabela de ordens que vira lista de cartões no celular (abaixo de 768 px), sem trocar o HTML: o mesmo <table> e os mesmos testids.
 * Cada linha vira um cartão: [Ordem | Clínica e paciente | Entrega] / [Trabalho] / [Etapa | Valor]. Do tablet para cima segue como tabela.
 */
export const TABELA_ORDENS = "w-full text-xs max-md:block max-md:min-w-0";
export const TBODY_ORDENS = "max-md:flex max-md:flex-col max-md:gap-2";
export const LINHA_ORDENS = "border-t border-border/50 max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:items-start max-md:gap-x-2 max-md:gap-y-1 max-md:border max-md:border-border/60 max-md:p-2";
export const CELULA_ORDEM = "p-1.5 max-md:p-0";
export const CELULA_CLINICA = "p-1.5 max-md:col-start-2 max-md:row-start-1 max-md:p-0";
export const CELULA_TRABALHO = "p-1.5 max-md:col-span-3 max-md:row-start-2 max-md:p-0";
export const CELULA_ETAPA = "p-1.5 max-md:col-span-2 max-md:row-start-3 max-md:p-0";
export const CELULA_ENTREGA = "p-1.5 whitespace-nowrap max-md:col-start-3 max-md:row-start-1 max-md:p-0";
export const CELULA_VALOR = "p-1.5 text-right font-bold max-md:col-start-3 max-md:row-start-3 max-md:p-0";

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
    try { await fn(); await qc.invalidateQueries({ queryKey: chavePanorama(empresaRef) }); await qc.invalidateQueries({ queryKey: ["protetico-aceite"] }); return true; }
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
