// Caso e 3D: ficha técnica, alerta de espessura, visualizador (indisponível, declarado) e esteira com avanço de etapa.
import { AlertTriangle, ArrowRight, FlaskConical } from "lucide-react";
import { avancarCaso } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, Vazio, dataBr, osCodigo, rotuloDaEtapa, ultimaOrdem, useAcao, type SecaoProps } from "../proteticoUi";
import { Valor } from "@/components/numeral/Numeral";

export function CasoEDentalWorks3D({ panorama: p, casoSel, irPara, somenteLeitura, empresaRef }: SecaoProps) {
  const acao = useAcao(empresaRef);
  const caso = p.casos.find((c) => c.id === casoSel) ?? p.casos[0];
  const ultima = ultimaOrdem(p);
  const maquina = caso ? p.equipamentos.find((e) => e.casoId === caso.id) : undefined;
  if (!caso) return <div data-testid="secao-caso"><Vazio>Nenhum caso. Use o botão de recebimento para registrar.</Vazio></div>;
  const fichas: [string, string][] = [
    ["Clínica de origem", caso.clinicaOrigemNome ?? "—"], ["Cliente", caso.clienteRef], ["Dente", caso.dente], ["Serviço", caso.servico],
    ["Material", caso.material ?? "—"], ["Cor", caso.cor ?? "—"], ["Prazo", dataBr(caso.prazo)],
    ["Espessura mínima", caso.espessuraMinMm === null ? "não medida" : `${caso.espessuraMinMm.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} mm`],
  ];
  return (
    <div className="flex flex-col gap-3" data-testid="secao-caso">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">{osCodigo(caso.id)}</p>
          <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Caso e visualizador 3D</h2>
          <p className="text-sm text-muted-foreground">Valor da ordem: <strong className="text-foreground"><Valor valor={caso.valorCentavos / 100} /></strong></p></div>
        <label className="text-[10px] font-black uppercase tracking-wider">Ordem de serviço
          <select data-testid="seletor-caso" className="field-engraved mt-1 block px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={caso.id}
            onChange={(e) => irPara("caso", { casoId: Number(e.target.value) })}>
            {p.casos.map((c) => <option key={c.id} value={c.id}>{osCodigo(c.id)} · {c.servico} · dente {c.dente}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <Cartao titulo="Ficha técnica" testid="zona-centro">
          <dl className="grid grid-cols-2 gap-2 text-xs">
            {fichas.map(([k, v]) => <div key={k} className="concave-3d px-2 py-1.5"><dt className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{k}</dt><dd className="font-bold">{v}</dd></div>)}
          </dl>
          {caso.espessuraCritica && (
            <p role="alert" data-testid="alerta-espessura" className="paxter-alert paxter-alert-amber flex items-center gap-2 px-3 py-2 text-xs font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" /> Espessura abaixo de 0,30 mm: revisar com o dentista antes de fresar.
            </p>
          )}
          <div className="concave-3d flex min-h-[150px] flex-1 flex-col items-center justify-center gap-1 p-3 text-center" data-testid="visualizador-indisponivel">
            <FlaskConical className="h-7 w-7 text-muted-foreground" />
            <strong className="text-xs uppercase tracking-wider">Visualizador STL: indisponível nesta etapa</strong>
            <span className="max-w-xs text-[11px] text-muted-foreground">Linha de término e mapa de espessura ainda não foram integrados. Nada é medido nesta tela.</span>
          </div>
        </Cartao>
        <Cartao titulo="Esteira de produção" testid="zona-direita">
          <ol className="flex flex-col gap-1" data-testid="esteira">
            {p.etapas.map((e) => {
              const atual = caso.etapaOrdem === e.ordem, feita = e.ordem < caso.etapaOrdem;
              return (
                <li key={e.ordem} data-atual={atual} className={`flex items-center gap-2 px-2.5 py-1.5 text-xs ${atual ? "bevel-3d font-black" : "concave-3d"} ${feita ? "text-muted-foreground" : ""}`}>
                  <span className={`paxter-led ${atual ? "paxter-led-amber paxter-led-on" : feita ? "paxter-led-green" : "paxter-led-off"}`} aria-hidden="true" />
                  {e.ordem}. {e.rotulo}
                </li>
              );
            })}
          </ol>
          <button type="button" data-testid="avancar-etapa" disabled={acao.ocupado || somenteLeitura || caso.etapaOrdem >= ultima} onClick={() => void acao.rodar(() => avancarCaso(caso.id))}
            className="btn-3d flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs font-black uppercase">
            Avançar para {caso.etapaOrdem >= ultima ? "—" : rotuloDaEtapa(p, caso.etapaOrdem + 1)} <ArrowRight className="h-4 w-4" />
          </button>
          {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
          <Aviso msg={acao.msg} />
          <p className="text-[11px] text-muted-foreground">Máquina: <strong className="text-foreground">{maquina ? maquina.nome : "nenhuma atribuída"}</strong></p>
        </Cartao>
      </div>
    </div>
  );
}
