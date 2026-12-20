// Pax Protético (a Coroa): cockpit do laboratório em 3 zonas. Tudo lido do banco por empresa (SANDBOX / DADOS SIMULADOS DE PROTÓTIPO).
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Factory, FlaskConical, Flame, Maximize2, Minimize2, Package, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { avancarCaso, chavePanorama, type CasoProtetico, type PanoramaProtetico } from "./proteticoApi";

interface Props {
  aberto: boolean; escuro: boolean; onClose: () => void;
  panorama: PanoramaProtetico | undefined; carregando: boolean; erro: Error | null; onTentar: () => void;
  /** Prévia do CEO em outra empresa: leitura apenas. */
  somenteLeitura: boolean; empresaRef: number | null;
}

const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "sem prazo");
const brl = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PaxProteticoModal({ aberto, escuro, onClose, panorama, carregando, erro, onTentar, somenteLeitura, empresaRef }: Props) {
  const [maximizado, setMaximizado] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const qc = useQueryClient();
  if (!aberto) return null;

  const casos = panorama?.casos ?? [];
  const etapas = panorama?.etapas ?? [];
  const caso: CasoProtetico | undefined = casos.find((c) => c.id === sel) ?? casos[0];
  const ultima = etapas.length ? etapas[etapas.length - 1].ordem : 0;
  const rotuloEtapa = (o: number) => etapas.find((e) => e.ordem === o)?.rotulo ?? `Etapa ${o}`;

  async function avancar() {
    if (!caso) return;
    setOcupado(true); setMsg(null);
    try { await avancarCaso(caso.id); await qc.invalidateQueries({ queryKey: chavePanorama(empresaRef) }); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Falha ao avançar."); }
    finally { setOcupado(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) { setMaximizado(false); onClose(); } }}>
      <DialogContent data-testid="pax-protetico-modal"
        className={`${escuro ? "dark " : ""}panel-3d flex max-h-[94vh] flex-col gap-0 overflow-hidden border-none p-0 text-foreground transition-[width,max-width,height] duration-200 ${
          maximizado ? "h-[96vh] w-[98vw] max-w-none" : "h-[84vh] w-[min(97vw,1280px)] max-w-none"}`}>
        <header className="flex flex-wrap items-center gap-3 border-b border-border/60 py-3 pl-5 pr-24">
          <span className="concave-3d flex h-10 w-10 shrink-0 items-center justify-center text-primary"><Factory className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-black uppercase leading-tight tracking-wide">Pax Protético · A Coroa</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Produção do laboratório. Dados de protótipo (simulados), lidos do banco da empresa.
            </DialogDescription>
          </div>
          <button type="button" onClick={() => setMaximizado((m) => !m)} aria-pressed={maximizado}
            aria-label={maximizado ? "Restaurar tamanho" : "Maximizar"} className="btn-3d-soft absolute right-12 top-3 flex h-8 w-8 items-center justify-center">
            {maximizado ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </header>

        {carregando && <p role="status" className="p-6 text-sm">Carregando a produção do laboratório…</p>}
        {erro && (
          <div role="alert" className="m-5 panel-3d-sub p-4 text-sm" data-testid="pax-protetico-erro">
            <p className="font-bold">Não foi possível carregar o Pax Protético.</p>
            <p className="text-muted-foreground">{erro.message}</p>
            <button type="button" className="btn-3d-soft mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black uppercase" onClick={onTentar}>
              <RefreshCw className="h-3.5 w-3.5" /> Tentar novamente
            </button>
          </div>
        )}
        {panorama && (
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-3 overflow-y-auto p-4 lg:grid-cols-[minmax(240px,1fr)_minmax(300px,1.4fr)_minmax(280px,1.1fr)]">
            {/* ZONA ESQUERDA: ordens de serviço e ficha */}
            <section className="panel-3d-sub flex flex-col gap-2 p-3 lg:min-h-0" aria-label="Ordens de serviço" data-testid="zona-os">
              <h3 className="bevel-3d px-2 py-1 text-[11px] font-black uppercase tracking-widest">Ordens de serviço ({casos.length})</h3>
              {casos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum caso. Use o botão de recebimento para registrar.</p>}
              <ul className="flex flex-col gap-1.5 overflow-y-auto">
                {casos.map((c) => (
                  <li key={c.id}>
                    <button type="button" data-testid={`os-${c.id}`} data-active={caso?.id === c.id} onClick={() => setSel(c.id)}
                      className={`w-full px-2.5 py-2 text-left text-xs ${caso?.id === c.id ? "concave-3d" : "btn-3d-soft"}`}>
                      <strong className="block text-[12px]">OS {String(c.id).padStart(4, "0")} · {c.servico}</strong>
                      <span className="block text-muted-foreground">Dente {c.dente} · {c.clienteRef}</span>
                      <span className="block font-bold">{rotuloEtapa(c.etapaOrdem)} · prazo {dataBr(c.prazo)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            {/* ZONA CENTRAL: ficha técnica + visualizador */}
            <section className="panel-3d-sub flex flex-col gap-3 p-3 lg:min-h-0" aria-label="Ficha técnica e visualizador" data-testid="zona-centro">
              <h3 className="bevel-3d px-2 py-1 text-[11px] font-black uppercase tracking-widest">Ficha técnica</h3>
              {caso ? (
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    ["Clínica de origem", caso.clinicaOrigemNome ?? "—"], ["Cliente", caso.clienteRef], ["Dente", caso.dente], ["Serviço", caso.servico],
                    ["Material", caso.material ?? "—"], ["Cor", caso.cor ?? "—"], ["Prazo", dataBr(caso.prazo)],
                    ["Espessura mínima", caso.espessuraMinMm === null ? "não medida" : `${caso.espessuraMinMm.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} mm`],
                  ].map(([k, v]) => (
                    <div key={k} className="concave-3d px-2 py-1.5"><dt className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{k}</dt><dd className="font-bold">{v}</dd></div>
                  ))}
                </dl>
              ) : <p className="text-sm text-muted-foreground">Selecione uma ordem de serviço.</p>}
              {caso?.espessuraCritica && (
                <p role="alert" data-testid="alerta-espessura" className="paxter-alert paxter-alert-amber flex items-center gap-2 px-3 py-2 text-xs font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> Espessura abaixo de 0,30 mm: revisar com o dentista antes de fresar.
                </p>
              )}
              <div className="concave-3d flex min-h-[150px] flex-1 flex-col items-center justify-center gap-1 p-3 text-center" data-testid="visualizador-indisponivel">
                <FlaskConical className="h-7 w-7 text-muted-foreground" />
                <strong className="text-xs uppercase tracking-wider">Visualizador STL: indisponível nesta etapa</strong>
                <span className="max-w-xs text-[11px] text-muted-foreground">Linha de término e mapa de espessura ainda não foram integrados. Nada é medido nesta tela.</span>
              </div>
            </section>

            {/* ZONA DIREITA: esteira, estoque e forno */}
            <section className="flex flex-col gap-3 lg:min-h-0" aria-label="Esteira, estoque e forno" data-testid="zona-direita">
              <div className="panel-3d-sub p-3">
                <h3 className="bevel-3d mb-2 px-2 py-1 text-[11px] font-black uppercase tracking-widest">Esteira de produção</h3>
                <ol className="flex flex-col gap-1" data-testid="esteira">
                  {etapas.map((e) => {
                    const atual = caso?.etapaOrdem === e.ordem, feita = caso ? e.ordem < caso.etapaOrdem : false;
                    return (
                      <li key={e.ordem} data-atual={atual} className={`flex items-center gap-2 px-2.5 py-1.5 text-xs ${atual ? "bevel-3d font-black" : "concave-3d"} ${feita ? "text-muted-foreground" : ""}`}>
                        <span className={`paxter-led ${atual ? "paxter-led-amber paxter-led-on" : feita ? "paxter-led-green" : "paxter-led-off"}`} aria-hidden="true" />
                        {e.ordem}. {e.rotulo}
                      </li>
                    );
                  })}
                </ol>
                <button type="button" data-testid="avancar-etapa" disabled={!caso || ocupado || somenteLeitura || caso.etapaOrdem >= ultima} onClick={avancar}
                  className="btn-3d mt-2 flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs font-black uppercase">
                  Avançar etapa <ArrowRight className="h-4 w-4" />
                </button>
                {somenteLeitura && <p className="mt-1 text-[11px] text-muted-foreground">Prévia do CEO em outra empresa: somente leitura.</p>}
                {msg && <p role="alert" className="mt-1 text-[11px] font-bold text-red-600">{msg}</p>}
              </div>

              <div className="panel-3d-sub p-3" data-testid="estoque">
                <h3 className="bevel-3d mb-2 flex items-center gap-1.5 px-2 py-1 text-[11px] font-black uppercase tracking-widest"><Package className="h-3.5 w-3.5" /> Estoque</h3>
                <ul className="flex flex-col gap-1">
                  {panorama.estoque.map((i) => (
                    <li key={i.id} data-baixo={i.abaixoDoMinimo} className="concave-3d flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                      <span>{i.item}{i.cor && i.cor !== "—" ? ` ${i.cor}` : ""}</span>
                      <span className={`whitespace-nowrap font-black ${i.abaixoDoMinimo ? "text-red-600" : ""}`}>
                        {i.quantidade.toLocaleString("pt-BR")} {i.unidade} <small className="font-normal text-muted-foreground">(mín. {i.minimo.toLocaleString("pt-BR")} · {brl(i.custoCentavos)})</small>
                        {i.abaixoDoMinimo && <span className="ml-1 uppercase">repor</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="panel-3d-sub p-3" data-testid="forno">
                <h3 className="bevel-3d mb-2 flex items-center gap-1.5 px-2 py-1 text-[11px] font-black uppercase tracking-widest"><Flame className="h-3.5 w-3.5" /> Forno</h3>
                <ul className="flex flex-col gap-1">
                  {panorama.forno.map((l) => (
                    <li key={l.id} className="concave-3d flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                      <span>{l.programa} · {l.casos} {l.casos === 1 ? "caso" : "casos"}</span>
                      <strong>{l.minutosRestantes === null ? "aguardando" : l.minutosRestantes === 0 ? "concluído" : `faltam ${l.minutosRestantes} min`}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
