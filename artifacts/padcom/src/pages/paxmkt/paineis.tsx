import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Check, RefreshCw, Plus, ImageOff } from "lucide-react";
import { PlacaTitulo } from "@/components/ui/placa-titulo";
import { Numeral, Percentual, Valor } from "@/components/numeral/Numeral";
import {
  chamarPainel, useDados, type Campanha, type Etapa, type Lead, type Negocio, type Pagina, type Peca, type PontoSerie, type Visao,
} from "./api";

// Painéis de dados da central PAXMKT. Regras: dado ausente = travessão (nunca zero); sem fonte, estado vazio explicado;
// ação de risco só no servidor (licença, papel, empresa). Toda lista tem estado de carregando, erro com "Tentar novamente" e vazio.

const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const dataHoraBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Contagem({ n }: { n: number | null | undefined }) {
  return typeof n === "number" && Number.isFinite(n) ? <Numeral peso={800}>{n.toLocaleString("pt-BR")}</Numeral> : <Valor valor={null} />;
}

function Kpi({ id, rotulo, children, fonte }: { id: string; rotulo: string; children: ReactNode; fonte?: string }) {
  return (
    <div data-testid={`paxmkt-kpi-${id}`} className="space-y-1">
      <span className="bevel-3d flex h-7 items-center px-2 text-[9px] font-black uppercase tracking-widest text-primary">{rotulo}</span>
      <div className="concave-3d rounded-lg px-3 py-2 min-h-[3.25rem] flex flex-col justify-center">
        <div className="text-xl text-primary">{children}</div>
        {fonte && <span className="text-[10px] text-muted-foreground">{fonte}</span>}
      </div>
    </div>
  );
}

function Estado({ carregando, erro, onRetry, vazio, children }: { carregando?: boolean; erro?: string; onRetry?: () => void; vazio?: string; children?: ReactNode }) {
  if (carregando) return <p data-testid="paxmkt-painel-carregando" className="concave-3d rounded-lg p-3 text-xs text-muted-foreground">Carregando dados desta empresa.</p>;
  if (erro) {
    return (
      <div data-testid="paxmkt-painel-erro" className="paxter-alert paxter-alert-red concave-3d rounded-lg p-3 text-xs space-y-2" role="alert">
        <p>{erro}</p>
        <button type="button" onClick={onRetry} className="btn-3d inline-flex items-center gap-2 px-4 min-h-[44px] text-[11px] font-black uppercase tracking-widest"><RefreshCw className="w-4 h-4" />Tentar novamente</button>
      </div>
    );
  }
  if (vazio) return <p data-testid="paxmkt-painel-vazio" className="paxter-alert paxter-alert-amber concave-3d rounded-lg p-3 text-xs" role="status">{vazio}</p>;
  return <>{children}</>;
}

/** Leitura padrão: resolve os três estados antes de entregar o dado já tipado. */
function Leitura<T>({ caminho, vazio, children }: { caminho: string; vazio: (d: T) => string | null; children: (d: T, recarregar: () => void) => ReactNode }) {
  const { r, recarregar } = useDados<T>(caminho);
  if (r.tipo === "carregando") return <Estado carregando />;
  if (r.tipo === "erro") return <Estado erro={r.mensagem} onRetry={recarregar} />;
  const v = vazio(r.dados);
  return <>{v && <Estado vazio={v} />}{children(r.dados, recarregar)}</>;
}

// ---- Cockpit ------------------------------------------------------------------------------------------------
export function PainelCockpit() {
  return (
    <Leitura<Visao> caminho="overview?days=30" vazio={(d) => (d.funnel.length === 0 ? "Funil indisponível: agendamentos e atendimentos ainda não têm fonte conectada. Os números abaixo mostram só o que existe de verdade, em 30 dias." : null)}>
      {(d) => (
        <div className="space-y-3" data-testid="paxmkt-cockpit">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Kpi id="investimento" rotulo="Investimento"><Valor valor={d.totals.investimento} semCentavos /></Kpi>
            <Kpi id="cliques" rotulo="Cliques"><Contagem n={d.totals.cliques} /></Kpi>
            <Kpi id="leads" rotulo="Interessados"><Contagem n={d.totals.leads} /></Kpi>
            <Kpi id="agendamentos" rotulo="Agendamentos" fonte={d.totals.agendamentos === null ? "Sem fonte" : undefined}><Contagem n={d.totals.agendamentos} /></Kpi>
            <Kpi id="atendimentos" rotulo="Atendimentos" fonte={d.totals.atendimentos === null ? "Sem fonte" : undefined}><Contagem n={d.totals.atendimentos} /></Kpi>
            <Kpi id="receita" rotulo="Receita fechada" fonte="Negócios fechados no CRM"><Valor valor={d.totals.receita} semCentavos /></Kpi>
          </div>
          {d.funnel.length > 0 && (
            <div className="space-y-2" data-testid="paxmkt-funil">
              {d.funnel.map((e, i) => (
                <div key={e.label} className="grid grid-cols-[8rem_1fr_auto] items-center gap-3">
                  <span className="bevel-3d h-7 flex items-center px-2 text-[9px] font-black uppercase tracking-widest text-primary truncate">{e.label}</span>
                  <div className="concave-3d h-7 rounded overflow-hidden"><div className="h-full bg-primary" style={{ width: `${Math.max(2, (e.value / Math.max(d.funnel[0].value, 1)) * 100)}%` }} /></div>
                  <span className="text-sm text-primary min-w-[4rem] text-right"><Contagem n={e.value} /></span>
                  {i < d.funnel.length - 1 && null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Leitura>
  );
}

// ---- Tráfego -------------------------------------------------------------------------------------------------
type TrafegoDados = { series: PontoSerie[]; campaigns: Campanha[] };
export function PainelTrafego() {
  return (
    <Leitura<TrafegoDados> caminho="traffic?days=30" vazio={(d) => (d.series.length === 0 && d.campaigns.length === 0 ? "Sem dados de tráfego: Google Ads e Meta Ads constam como desconectados. Nada é estimado." : null)}>
      {(d) => {
        const max = Math.max(1, ...d.series.map((p) => p.investimento));
        return (
          <div className="space-y-3" data-testid="paxmkt-trafego">
            {d.series.length > 0 && (
              <div className="concave-3d rounded-lg p-3 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Investimento por dia (30 dias)</span>
                <div className="flex items-end gap-[3px] h-28" role="img" aria-label="Investimento por dia">
                  {d.series.map((p) => (
                    <div key={p.day} className="flex-1 min-w-[4px] bg-primary rounded-t-[2px]" style={{ height: `${Math.max(3, (p.investimento / max) * 100)}%` }}
                      title={`${dataBR(p.day)}: ${p.investimento.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, ${p.leads} interessados`} />
                  ))}
                </div>
              </div>
            )}
            {d.campaigns.length > 0 && (
              <div className="overflow-x-auto"><table className="w-full text-xs" data-testid="paxmkt-campanhas">
                <thead><tr className="text-left text-[9px] uppercase tracking-widest text-muted-foreground"><th className="py-1">Campanha</th><th>Canal</th><th className="text-right">Investimento</th><th className="text-right">Cliques</th><th className="text-right">Interessados</th><th className="text-right">Custo por interessado</th></tr></thead>
                <tbody>{d.campaigns.map((c) => (
                  <tr key={c.id} className="border-t border-border/40 min-h-[44px]">
                    <td className="py-2 font-bold text-primary">{c.name}</td><td>{c.channel}</td>
                    <td className="text-right"><Valor valor={c.investimento} semCentavos /></td>
                    <td className="text-right"><Contagem n={c.cliques} /></td><td className="text-right"><Contagem n={c.leads} /></td>
                    <td className="text-right"><Valor valor={c.leads > 0 ? c.investimento / c.leads : null} /></td>
                  </tr>))}</tbody></table></div>
            )}
          </div>
        );
      }}
    </Leitura>
  );
}

// ---- Captação ------------------------------------------------------------------------------------------------
const corNota = (n: number) => (n >= 70 ? "#2f7d4f" : n >= 40 ? "#8a6d2f" : "#9b2c2c");
export function PainelCaptacao() {
  return (
    <Leitura<{ pages: Pagina[]; leads: Lead[] }> caminho="lead?limit=20" vazio={(d) => (d.pages.length === 0 && d.leads.length === 0 ? "Sem interessados: as páginas de captura ainda não têm fonte conectada." : null)}>
      {(d) => (
        <div className="space-y-3" data-testid="paxmkt-captacao">
          {d.pages.length > 0 && (
            <div className="space-y-2">{d.pages.map((p) => (
              <div key={p.id} className="concave-3d rounded-lg px-3 py-2 grid grid-cols-[1fr_5rem_5rem_5rem] items-center gap-2 text-xs min-h-[44px]">
                <div className="min-w-0"><p className="font-bold text-primary truncate">{p.name}</p><p className="text-[10px] text-muted-foreground truncate">{p.path}</p></div>
                <div className="text-right"><Contagem n={p.visitas} /><p className="text-[9px] uppercase text-muted-foreground">visitas</p></div>
                <div className="text-right"><Contagem n={p.leads} /><p className="text-[9px] uppercase text-muted-foreground">interessados</p></div>
                <div className="text-right"><Percentual valor={p.visitas > 0 ? (p.leads / p.visitas) * 100 : null} /><p className="text-[9px] uppercase text-muted-foreground">conversão</p></div>
              </div>))}</div>
          )}
          {d.leads.length > 0 && (
            <div className="space-y-2" data-testid="paxmkt-leads">{d.leads.map((l) => (
              <div key={l.id} className="panel-3d-sub rounded-lg px-3 py-2 grid grid-cols-[1fr_4rem] items-center gap-3 min-h-[52px]">
                <div className="min-w-0"><p className="text-sm font-bold text-primary truncate">{l.name}</p>
                  <p className="text-[10px] text-muted-foreground truncate">{[l.location, l.page, l.origin].filter(Boolean).join(" · ")} · {dataHoraBR(l.createdAt)}</p></div>
                <div className="concave-3d rounded h-8 flex items-center justify-center text-sm font-black" style={{ color: corNota(l.score) }} title="Nota de 0 a 100"><Contagem n={l.score} /></div>
              </div>))}</div>
          )}
        </div>
      )}
    </Leitura>
  );
}

// ---- CRM -----------------------------------------------------------------------------------------------------
type CrmDados = { stages: Etapa[]; deals: Negocio[] };
export function PainelCrm() {
  return (
    <Leitura<CrmDados> caminho="crm" vazio={() => null}>
      {(d, recarregar) => <Quadro dados={d} recarregar={recarregar} />}
    </Leitura>
  );
}
function Quadro({ dados, recarregar }: { dados: CrmDados; recarregar: () => void }) {
  const [movendo, setMovendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [titulo, setTitulo] = useState(""); const [contato, setContato] = useState(""); const [valor, setValor] = useState(""); const [criando, setCriando] = useState(false);
  const abertos = dados.deals.filter((x) => x.stage !== "fechado").reduce((s, x) => s + x.value, 0);
  const fechados = dados.deals.filter((x) => x.stage === "fechado").reduce((s, x) => s + x.value, 0);

  async function mover(n: Negocio, para: string) {
    if (movendo) return;
    setMovendo(n.id); setAviso(null);
    const r = await chamarPainel("PATCH", `crm/deals/${n.id}`, { stage: para });
    setMovendo(null);
    if (!r.ok) { setAviso(r.mensagem); return; }
    recarregar();
  }
  async function criar() {
    if (criando) return;
    const v = valor.trim() === "" ? 0 : Number(valor.replace(/\./g, "").replace(",", "."));
    if (!titulo.trim() || !contato.trim() || !Number.isFinite(v) || v < 0) { setAviso("Informe título, contato e um valor válido (exemplo: 480,00)."); return; }
    setCriando(true); setAviso(null);
    const r = await chamarPainel("POST", "crm/deals", { title: titulo.trim(), contact: contato.trim(), value: v });
    setCriando(false);
    if (!r.ok) { setAviso(r.mensagem); return; }
    setTitulo(""); setContato(""); setValor(""); recarregar();
  }
  return (
    <div className="space-y-3" data-testid="paxmkt-crm">
      <div className="grid grid-cols-3 gap-3">
        <Kpi id="crm-aberto" rotulo="Em negociação"><Valor valor={abertos} semCentavos /></Kpi>
        <Kpi id="crm-fechado" rotulo="Fechado"><Valor valor={fechados} semCentavos /></Kpi>
        <Kpi id="crm-total" rotulo="Negócios"><Contagem n={dados.deals.length} /></Kpi>
      </div>
      <div className="concave-3d rounded-lg p-3 grid grid-cols-1 sm:grid-cols-[1fr_1fr_8rem_auto] gap-2 items-end">
        {[["Título", titulo, setTitulo, "paxmkt-novo-titulo"], ["Contato", contato, setContato, "paxmkt-novo-contato"], ["Valor (R$)", valor, setValor, "paxmkt-novo-valor"]].map(([r, v, f, id]) => (
          <label key={id as string} className="text-[9px] font-black uppercase tracking-widest text-muted-foreground space-y-1 block">{r as string}
            <input data-testid={id as string} value={v as string} onChange={(e) => (f as (x: string) => void)(e.target.value)} inputMode={id === "paxmkt-novo-valor" ? "decimal" : undefined} maxLength={200}
              className="field-engraved w-full min-h-[44px] px-2 text-sm normal-case tracking-normal text-primary" />
          </label>))}
        <button type="button" onClick={() => void criar()} disabled={criando} data-testid="paxmkt-novo-negocio" className="btn-3d inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-[11px] font-black uppercase tracking-widest"><Plus className="w-4 h-4" />Adicionar negócio</button>
      </div>
      {aviso && <p role="alert" data-testid="paxmkt-crm-aviso" className="paxter-alert paxter-alert-amber concave-3d rounded-lg p-3 text-xs">{aviso}</p>}
      {dados.deals.length === 0 && <Estado vazio="Nenhum negócio cadastrado. Adicione o primeiro acima; nada de exemplo é exibido." />}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {dados.stages.map((et, ei) => (
          <div key={et.id} className="panel-3d-sub rounded-lg p-2 space-y-2" data-testid={`paxmkt-etapa-${et.id}`}>
            <PlacaTitulo titulo={et.label} />
            {dados.deals.filter((x) => x.stage === et.id).map((n) => (
              <div key={n.id} className="concave-3d rounded-lg p-2 space-y-1" data-testid={`paxmkt-negocio-${n.id}`}>
                <p className="text-xs font-bold text-primary break-words">{n.title}</p>
                <p className="text-[10px] text-muted-foreground break-words">{n.contact}{n.note ? ` · ${n.note}` : ""}</p>
                <div className="flex items-center justify-between gap-1">
                  {/* Lugar fixo: as duas setas sempre ocupam o mesmo espaço; a que não vale fica invisible, nunca some. */}
                  <button type="button" aria-label={`Mover ${n.title} para a etapa anterior`} onClick={() => void mover(n, dados.stages[ei - 1].id)} disabled={!!movendo} className={`bevel-3d w-11 h-11 flex items-center justify-center ${ei === 0 ? "invisible" : ""}`}><ChevronLeft className="w-4 h-4" /></button>
                  <span className="text-sm text-primary"><Valor valor={n.value} semCentavos /></span>
                  <button type="button" aria-label={`Mover ${n.title} para a próxima etapa`} onClick={() => void mover(n, dados.stages[ei + 1].id)} disabled={!!movendo} className={`bevel-3d w-11 h-11 flex items-center justify-center ${ei === dados.stages.length - 1 ? "invisible" : ""}`}><ChevronRight className="w-4 h-4" /></button>
                </div>
              </div>))}
          </div>))}
      </div>
    </div>
  );
}

// ---- Marca ---------------------------------------------------------------------------------------------------
export function PainelMarca() {
  return (
    <Leitura<Peca[]> caminho="brand" vazio={() => null}>
      {(d, recarregar) => <Galeria pecas={d} recarregar={recarregar} />}
    </Leitura>
  );
}
const PROPORCAO: Record<string, string> = { "Feed 1:1": "1 / 1", "Stories 9:16": "9 / 16", "Banner 16:9": "16 / 9" };
function Galeria({ pecas, recarregar }: { pecas: Peca[]; recarregar: () => void }) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [titulo, setTitulo] = useState(""); const [formato, setFormato] = useState("Feed 1:1"); const [campanha, setCampanha] = useState("");
  async function alternar(p: Peca) {
    if (ocupada) return;
    setOcupada(p.id); setAviso(null);
    const r = await chamarPainel("PUT", `brand/creatives/${p.id}/approval`, { status: p.status === "aprovado" ? "em_revisao" : "aprovado" });
    setOcupada(null);
    if (!r.ok) { setAviso(r.mensagem); return; }
    recarregar();
  }
  const [criando, setCriando] = useState(false);
  async function criar() {
    if (criando) return;
    if (!titulo.trim()) { setAviso("Informe o título da peça."); return; }
    setAviso(null); setCriando(true);
    const r = await chamarPainel("POST", "brand/creatives", { title: titulo.trim(), format: formato, campaign: campanha.trim() });
    setCriando(false);
    if (!r.ok) { setAviso(r.mensagem); return; }
    setTitulo(""); setCampanha(""); recarregar();
  }
  return (
    <div className="space-y-3" data-testid="paxmkt-marca">
      <div className="concave-3d rounded-lg p-3 grid grid-cols-1 sm:grid-cols-[1fr_9rem_1fr_auto] gap-2 items-end">
        <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block space-y-1">Título<input data-testid="paxmkt-peca-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} className="field-engraved w-full min-h-[44px] px-2 text-sm normal-case tracking-normal text-primary" /></label>
        <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block space-y-1">Formato<select data-testid="paxmkt-peca-formato" value={formato} onChange={(e) => setFormato(e.target.value)} className="field-engraved w-full min-h-[44px] px-2 text-sm normal-case tracking-normal text-primary">{Object.keys(PROPORCAO).map((f) => <option key={f}>{f}</option>)}</select></label>
        <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block space-y-1">Campanha<input value={campanha} onChange={(e) => setCampanha(e.target.value)} maxLength={200} className="field-engraved w-full min-h-[44px] px-2 text-sm normal-case tracking-normal text-primary" /></label>
        <button type="button" onClick={() => void criar()} disabled={criando} data-testid="paxmkt-nova-peca" className="btn-3d inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-[11px] font-black uppercase tracking-widest"><Plus className="w-4 h-4" />Cadastrar peça</button>
      </div>
      {aviso && <p role="alert" data-testid="paxmkt-marca-aviso" className="paxter-alert paxter-alert-amber concave-3d rounded-lg p-3 text-xs">{aviso}</p>}
      {pecas.length === 0 && <Estado vazio="Nenhuma peça cadastrada. Os arquivos das peças só aparecem quando o armazenamento assinado for conectado." />}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {pecas.map((p) => (
          <div key={p.id} className="panel-3d-sub rounded-lg p-2 space-y-2" data-testid={`paxmkt-peca-${p.id}`}>
            <div className="concave-3d rounded flex items-center justify-center overflow-hidden" style={{ aspectRatio: PROPORCAO[p.format] ?? "1 / 1", maxHeight: "12rem" }}>
              {p.previewUrl ? <img src={p.previewUrl} alt={p.title} className="w-full h-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-[10px] text-muted-foreground"><ImageOff className="w-5 h-5" />Sem arquivo</span>}
            </div>
            <p className="text-xs font-bold text-primary truncate" title={p.title}>{p.title}</p>
            <p className="text-[10px] text-muted-foreground truncate">{p.format}{p.campaign ? ` · ${p.campaign}` : ""}</p>
            <div className="flex items-center justify-between gap-2">
              <span className="concave-3d rounded-[4px] min-w-[6.5rem] px-2 py-1 text-center text-[9px] font-black uppercase tracking-widest" style={{ color: p.status === "aprovado" ? "#2f7d4f" : "#8a6d2f" }}>{p.status === "aprovado" ? "Aprovado" : "Em revisão"}</span>
              <button type="button" onClick={() => void alternar(p)} disabled={!!ocupada} aria-label={p.status === "aprovado" ? "Devolver para revisão" : "Aprovar peça"} data-testid={`paxmkt-aprovar-${p.id}`} className="bevel-3d inline-flex items-center gap-1 px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest"><Check className="w-4 h-4" />{p.status === "aprovado" ? "Revisar" : "Aprovar"}</button>
            </div>
          </div>))}
      </div>
    </div>
  );
}

// ---- Credits -------------------------------------------------------------------------------------------------
type Lancamento = { id: string; key: string; kind: "consumo" | "estorno"; center: string; description: string; amount: number; createdAt: string };
type CreditsDados = { items: Lancamento[]; byCenter: { center: string; net: number; entries: number }[]; totalNet: number; note: string };
const NOME_CENTRO: Record<string, string> = { traffic: "Tráfego", lead: "Captação", crm: "Relacionamento", brand: "Marca", geral: "Geral" };
export function PainelCredits() {
  return (
    <Leitura<CreditsDados> caminho="credits?limit=50" vazio={(d) => (d.items.length === 0 ? "Nenhum consumo registrado. Este livro não guarda saldo nem recebe dinheiro." : null)}>
      {(d) => d.items.length > 0 && (
        <div className="space-y-3" data-testid="paxmkt-credits">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Kpi id="credits-total" rotulo="Consumo líquido" fonte="Consumos menos estornos"><Valor valor={d.totalNet} /></Kpi>
            {d.byCenter.map((c) => <Kpi key={c.center} id={`credits-${c.center}`} rotulo={NOME_CENTRO[c.center] ?? c.center} fonte={`${c.entries} lançamento(s)`}><Valor valor={c.net} /></Kpi>)}
          </div>
          <div className="overflow-x-auto"><table className="w-full text-xs" data-testid="paxmkt-extrato">
            <thead><tr className="text-left text-[9px] uppercase tracking-widest text-muted-foreground"><th className="py-1">Data</th><th>Centro</th><th>Descrição</th><th>Tipo</th><th className="text-right">Valor</th></tr></thead>
            <tbody>{d.items.map((l) => (
              <tr key={l.id} className="border-t border-border/40"><td className="py-2">{dataHoraBR(l.createdAt)}</td><td>{NOME_CENTRO[l.center] ?? l.center}</td><td className="break-words">{l.description}</td>
                <td>{l.kind === "consumo" ? "Consumo" : "Estorno"}</td><td className="text-right"><Valor valor={l.kind === "consumo" ? l.amount : -l.amount} /></td></tr>))}</tbody></table></div>
          <p className="text-[10px] text-muted-foreground">{d.note}</p>
        </div>
      )}
    </Leitura>
  );
}

// ---- Licenciamento -------------------------------------------------------------------------------------------
type LicencaDados = { modules: Record<string, string>; subscription: { modules: string[]; monthly: number; invoices: unknown[] } };
const NOME_ESTADO: Record<string, string> = { nao_contratado: "Não contratado", solicitado: "Solicitado", em_implantacao: "Em implantação", ativo: "Ativo", suspenso: "Suspenso" };
const NOME_MODULO: Record<string, string> = { traffic: "PAXTRAFFIC", lead: "PAXLEAD", crm: "PAXCRM", brand: "PAXBRAND" };
export function PainelLicenca() {
  return (
    <Leitura<LicencaDados> caminho="licenca" vazio={() => null}>
      {(d, recarregar) => <Licencas dados={d} recarregar={recarregar} />}
    </Leitura>
  );
}
function Licencas({ dados, recarregar }: { dados: LicencaDados; recarregar: () => void }) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  async function pedir(m: string) {
    if (ocupado) return;
    setOcupado(m); setAviso(null);
    const r = await chamarPainel("POST", `licenca/${m}/ativacao`, {});
    setOcupado(null);
    if (!r.ok) { setAviso(r.mensagem); return; }
    recarregar();
  }
  async function trocar(m: string, state: string) {
    if (ocupado) return;
    setOcupado(m); setAviso(null);
    const r = await chamarPainel("PUT", `licenca/${m}`, { state });
    setOcupado(null);
    if (!r.ok) { setAviso(r.mensagem); return; }
    recarregar();
  }
  return (
    <div className="space-y-3" data-testid="paxmkt-licenca">
      <Kpi id="mensalidade" rotulo="Mensalidade calculada" fonte="Cálculo de leitura. Esta tela não cobra."><Valor valor={dados.subscription.monthly} semCentavos /></Kpi>
      {aviso && <p role="alert" data-testid="paxmkt-licenca-aviso" className="paxter-alert paxter-alert-amber concave-3d rounded-lg p-3 text-xs">{aviso}</p>}
      <div className="space-y-2">
        {Object.entries(NOME_MODULO).map(([m, nome]) => {
          const est = dados.modules[m] ?? "nao_contratado";
          return (
            <div key={m} className="panel-3d-sub rounded-lg px-3 py-2 grid grid-cols-1 sm:grid-cols-[8rem_9rem_1fr_auto] items-center gap-2" data-testid={`paxmkt-licenca-${m}`}>
              <span className="text-sm font-black text-primary">{nome}</span>
              <span className="concave-3d rounded-[4px] px-2 py-1 text-center text-[9px] font-black uppercase tracking-widest text-primary">{NOME_ESTADO[est] ?? est}</span>
              <span className="min-h-[44px] flex items-center">
                <button type="button" onClick={() => void pedir(m)} disabled={!!ocupado || est !== "nao_contratado"} data-testid={`paxmkt-pedir-${m}`} className={`btn-3d px-4 min-h-[44px] text-[10px] font-black uppercase tracking-widest ${est !== "nao_contratado" ? "invisible" : ""}`}>Pedir ativação</button>
              </span>
              <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">Situação (dono)
                <select aria-label={`Situação de ${nome}`} value={est} disabled={!!ocupado} onChange={(e) => void trocar(m, e.target.value)} className="field-engraved min-h-[44px] px-2 text-xs normal-case tracking-normal text-primary">
                  {Object.entries(NOME_ESTADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Fontes e conectores -------------------------------------------------------------------------------------
type Fonte = { id: string; name: string; scope: string; purpose: string; state: string };
export function PainelFontes() {
  return (
    <Leitura<Fonte[]> caminho="fontes" vazio={(d) => (d.length === 0 ? "Nenhuma fonte cadastrada." : null)}>
      {(d) => (
        <div className="space-y-2" data-testid="paxmkt-fontes">
          {d.map((f) => (
            <div key={f.id} className="concave-3d rounded-lg px-3 py-2 grid grid-cols-[1fr_auto] items-center gap-2 min-h-[44px]">
              <div className="min-w-0"><p className="text-sm font-bold text-primary">{f.name}</p><p className="text-[10px] text-muted-foreground">{f.purpose}</p></div>
              <span className="bevel-3d px-2 py-1 text-[9px] font-black uppercase tracking-widest min-w-[6.5rem] text-center" style={{ color: f.state === "desconectada" ? "#6b7280" : "#2f7d4f" }}>{f.state === "desconectada" ? "Desconectada" : f.state}</span>
            </div>))}
          <p className="text-[10px] text-muted-foreground">Nenhum conector é simulado. A conexão com Meta e Google exige credenciais e aprovação do titular.</p>
        </div>
      )}
    </Leitura>
  );
}

// ---- Melhoria contínua (Kaizen) ------------------------------------------------------------------------------
type Proposta = { id: string; module: string; origin: string; title: string; evidence: string; action: string; status: "proposta" | "aprovada" | "recusada"; reason: string };
export function PainelKaizen() {
  const [aviso, setAviso] = useState<string | null>(null); // fica aqui para sobreviver ao recarregamento da lista
  return (
    <Leitura<{ items: Proposta[]; note: string }> caminho="kaizen" vazio={(d) => (d.items.length === 0 ? "Nenhuma proposta. Elas surgem de dados reais de módulos ativos quando o administrador gera a análise." : null)}>
      {(d, recarregar) => <Propostas itens={d.items} nota={d.note} recarregar={recarregar} aviso={aviso} setAviso={setAviso} />}
    </Leitura>
  );
}
function Propostas({ itens, nota, recarregar, aviso, setAviso }: { itens: Proposta[]; nota: string; recarregar: () => void; aviso: string | null; setAviso: (v: string | null) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState<Record<string, string>>({});
  async function gerar() {
    if (ocupado) return;
    setOcupado(true); setAviso(null);
    const r = await chamarPainel<{ generated: number }>("POST", "kaizen/gerar", {});
    setOcupado(false);
    if (!r.ok) { setAviso(r.mensagem); return; }
    setAviso(r.dados.generated === 0 ? "Nenhuma proposta nova com os dados atuais." : `${r.dados.generated} proposta(s) nova(s).`);
    recarregar();
  }
  async function decidir(p: Proposta, decision: "aprovada" | "recusada") {
    if (ocupado) return;
    setOcupado(true); setAviso(null);
    const r = await chamarPainel("PUT", `kaizen/${p.id}/decisao`, { decision, reason: motivo[p.id] ?? "" });
    setOcupado(false);
    if (!r.ok) { setAviso(r.mensagem); return; }
    recarregar();
  }
  return (
    <div className="space-y-3" data-testid="paxmkt-kaizen">
      <button type="button" onClick={() => void gerar()} disabled={ocupado} data-testid="paxmkt-kaizen-gerar" className="btn-3d inline-flex items-center gap-2 px-4 min-h-[44px] text-[11px] font-black uppercase tracking-widest"><RefreshCw className="w-4 h-4" />Gerar análise</button>
      {aviso && <p role="status" data-testid="paxmkt-kaizen-aviso" className="paxter-alert paxter-alert-amber concave-3d rounded-lg p-3 text-xs">{aviso}</p>}
      {itens.map((p) => (
        <div key={p.id} className="panel-3d-sub rounded-lg p-3 space-y-2" data-testid={`paxmkt-kaizen-${p.id}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-bold text-primary break-words">{p.title}</p>
            <span className="concave-3d rounded-[4px] min-w-[6.5rem] px-2 py-1 text-center text-[9px] font-black uppercase tracking-widest shrink-0" style={{ color: p.status === "aprovada" ? "#2f7d4f" : p.status === "recusada" ? "#9b2c2c" : "#8a6d2f" }}>{p.status === "proposta" ? "Aguardando" : p.status === "aprovada" ? "Aprovada" : "Recusada"}</span>
          </div>
          {p.evidence && <p className="text-xs text-muted-foreground">{p.evidence}</p>}
          <p className="text-xs text-primary">{p.action}</p>
          {p.status === "proposta" ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex-1 min-w-[10rem] text-[9px] font-black uppercase tracking-widest text-muted-foreground">Motivo (obrigatório para recusar)
                <input value={motivo[p.id] ?? ""} onChange={(e) => setMotivo({ ...motivo, [p.id]: e.target.value })} maxLength={300} className="field-engraved w-full min-h-[44px] px-2 text-sm normal-case tracking-normal text-primary" /></label>
              <button type="button" onClick={() => void decidir(p, "aprovada")} disabled={ocupado} data-testid={`paxmkt-aprovar-kaizen-${p.id}`} className="bevel-3d inline-flex items-center gap-1 px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest"><Check className="w-4 h-4" />Aprovar</button>
              <button type="button" onClick={() => void decidir(p, "recusada")} disabled={ocupado} data-testid={`paxmkt-recusar-kaizen-${p.id}`} className="bevel-3d px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest">Recusar</button>
            </div>
          ) : p.reason ? <p className="text-[10px] text-muted-foreground">Motivo: {p.reason}</p> : null}
        </div>))}
      <p className="text-[10px] text-muted-foreground">{nota}</p>
    </div>
  );
}

// ---- CAM e agenda --------------------------------------------------------------------------------------------
type AgendaDados = { from: string; to: string; days: number; byStatus: Record<string, number>; total: number; note: string };
const NOME_SESSAO: Record<string, string> = { scheduled: "Agendadas", completed: "Realizadas", cancelled: "Canceladas" };
export function PainelAgenda() {
  return (
    <Leitura<AgendaDados> caminho="agenda?days=30" vazio={(d) => (d.total === 0 ? "Nenhuma sessão na agenda nos próximos 30 dias." : null)}>
      {(d) => d.total > 0 && (
        <div className="space-y-3" data-testid="paxmkt-agenda">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Kpi id="agenda-total" rotulo="Total na janela" fonte={`${d.from.split("-").reverse().join("/")} a ${d.to.split("-").reverse().join("/")}`}><Contagem n={d.total} /></Kpi>
            {Object.entries(d.byStatus).map(([k, v]) => <Kpi key={k} id={`agenda-${k}`} rotulo={NOME_SESSAO[k] ?? k}><Contagem n={v} /></Kpi>)}
          </div>
          <p className="text-[10px] text-muted-foreground">{d.note}</p>
        </div>
      )}
    </Leitura>
  );
}
