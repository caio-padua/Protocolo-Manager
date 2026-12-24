// Caso e 3D: ficha técnica, alerta de espessura por material, Odontograma 3D (atlas de referência), visualizador (indisponível, declarado),
// esteira com avanço de etapa, histórico e parâmetros de espessura.
import type { ReactNode } from "react";
import { AlertTriangle, ArrowRight, FlaskConical, Lock, Smile } from "lucide-react";
import { avancarCaso } from "../proteticoApi";
import {
  Aviso, Cartao, ROTULO_CLINICA_ORIGEM, ROTULO_PACIENTE, ResumoValorCaso, SOMENTE_LEITURA_TEXTO, Vazio, acessoDoModulo, dataBr, descricaoDente, osCodigo, quantidadeDe, rotuloDaEtapa, textoMotivo,
  trabalhoDoCaso, ultimaOrdem, useAcao, type SecaoProps,
} from "../proteticoUi";
import { Medida } from "@/components/numeral/Numeral";
import { AceitePeca } from "./AceitePeca";
import { HistoricoCaso } from "./HistoricoCaso";
import { ParametrosEspessura } from "./ParametrosEspessura";

export function CasoEDentalWorks3D({ panorama: p, casoSel, irPara, somenteLeitura, empresaRef, onOdontograma }: SecaoProps) {
  const acao = useAcao(empresaRef);
  const caso = p.casos.find((c) => c.id === casoSel) ?? p.casos[0];
  const ultima = ultimaOrdem(p);
  const maquina = caso ? p.equipamentos.find((e) => e.casoId === caso.id) : undefined;
  const odonto = acessoDoModulo(p, "odontograma_3d");
  if (!caso) return <div data-testid="secao-caso"><Vazio>Nenhum caso. Use o botão de recebimento para registrar.</Vazio></div>;
  const mm = (v: number | null): ReactNode => (v === null ? "—" : <Medida valor={v} unidade="mm" casas={2} />);
  const fichas: [string, ReactNode][] = [
    [ROTULO_CLINICA_ORIGEM, caso.clinicaOrigemNome ?? "—"], [ROTULO_PACIENTE, caso.clienteRef], [quantidadeDe(caso) > 1 ? "Dentes" : "Dente", caso.dente], ["Serviço", trabalhoDoCaso(caso)],
    ["Material", caso.material ?? "—"], ["Cor", caso.cor ?? "—"], ["Prazo", dataBr(caso.prazo)],
    ["Espessura informada", caso.espessuraMinMm === null ? "não informada" : mm(caso.espessuraMinMm)],
    ["Mínimo para este material", caso.limiteEspessuraMm === null ? "sem limite cadastrado" : mm(caso.limiteEspessuraMm)],
  ];
  return (
    <div className="flex flex-col gap-3" data-testid="secao-caso">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">{osCodigo(caso.id)}</p>
          <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Caso e visualizador 3D</h2>
          <p className="text-sm text-muted-foreground">Valor da ordem: <strong data-testid="valor-ordem" className="text-foreground"><ResumoValorCaso caso={caso} /></strong></p></div>
        <label className="min-w-0 max-w-full text-[10px] font-black uppercase tracking-wider">Ordem de serviço
          <select data-testid="seletor-caso" className="field-engraved mt-1 block max-w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={caso.id}
            onChange={(e) => irPara("caso", { casoId: Number(e.target.value) })}>
            {p.casos.map((c) => <option key={c.id} value={c.id}>{osCodigo(c.id)} · {c.clienteRef} · {trabalhoDoCaso(c)} · {descricaoDente(c.dente).toLowerCase()}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <Cartao titulo="Ficha técnica" testid="zona-centro">
          <dl className="grid grid-cols-2 gap-2 text-xs">
            {fichas.map(([k, v]) => <div key={k} className="concave-3d px-2 py-1.5"><dt className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{k}</dt><dd className="font-bold">{v}</dd></div>)}
          </dl>
          {caso.espessuraCritica && caso.espessuraMinMm !== null && caso.limiteEspessuraMm !== null && (
            <p role="alert" data-testid="alerta-espessura" className="paxter-alert paxter-alert-amber flex items-center gap-2 px-3 py-2 text-xs font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Espessura informada de {mm(caso.espessuraMinMm)}, abaixo do mínimo de {mm(caso.limiteEspessuraMm)} para {caso.material} em {caso.servico}: revisar com o dentista antes de fresar.</span>
            </p>
          )}
          {caso.espessuraEstado === "sem_limite" && (
            <p data-testid="aviso-sem-limite" className="text-[11px] text-muted-foreground">Sem mínimo cadastrado para {caso.material ?? "este material"} em {caso.servico}: nenhum alerta de espessura é emitido para este caso.</p>
          )}
          <div className="concave-3d flex min-h-[150px] flex-1 flex-col items-center justify-center gap-1 p-3 text-center" data-testid="visualizador-indisponivel">
            <FlaskConical className="h-7 w-7 text-muted-foreground" />
            <strong className="text-xs uppercase tracking-wider">Visualizador STL: indisponível nesta etapa</strong>
            <span className="max-w-xs text-[11px] text-muted-foreground">Linha de término e mapa de espessura ainda não foram integrados. Nada é medido nesta tela.</span>
            <button type="button" data-testid="abrir-odontograma" data-bloqueado={!odonto.liberado} disabled={!odonto.liberado} onClick={onOdontograma}
              title={odonto.liberado ? "Abre o Odontograma 3D e o atlas anatômico de referência (não carrega o arquivo deste caso)" : textoMotivo(odonto.motivo)}
              className="btn-3d-soft mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-black uppercase">
              {odonto.liberado ? <Smile className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />} Abrir Odontograma 3D (atlas de referência)
            </button>
          </div>
        </Cartao>
        <div className="flex min-w-0 flex-col gap-3">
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
          <button type="button" data-testid="avancar-etapa" disabled={acao.ocupado || somenteLeitura || caso.etapaOrdem >= ultima || caso.aceite === "pendente"} title={caso.aceite === "pendente" ? "Registre o aceite da peça para avançar." : undefined} onClick={() => void acao.rodar(() => avancarCaso(caso.id, caso.etapaOrdem))}
            className="btn-3d flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs font-black uppercase">
            Avançar para {caso.etapaOrdem >= ultima ? "—" : rotuloDaEtapa(p, caso.etapaOrdem + 1)} <ArrowRight className="h-4 w-4" />
          </button>
          {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
          <Aviso msg={acao.msg} />
          <p className="text-[11px] text-muted-foreground">Máquina: <strong className="text-foreground">{maquina ? maquina.nome : "nenhuma atribuída"}</strong></p>
        </Cartao>
        <AceitePeca caso={caso} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />
        <HistoricoCaso caso={caso} empresaRef={empresaRef} />
        </div>
      </div>
      <ParametrosEspessura espessuras={p.espessuras} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />
    </div>
  );
}
