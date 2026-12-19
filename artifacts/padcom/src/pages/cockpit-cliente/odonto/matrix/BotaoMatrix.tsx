// Botão principal da aba Painéis, ACIMA de todos os painéis. Só desenvolvimento nesta etapa.
import { descreverBotao, type ControleMatrix } from "./MatrixControle";

export function BotaoMatrix({ temExame, controle }: { temExame: boolean; controle: ControleMatrix }) {
  const d = descreverBotao(temExame, controle);
  const pronto = controle.ligado && controle.fase === "pronto";
  return (
    <div className="panel-3d-sub space-y-2 p-2" data-testid="matrix-topo" data-estado={d.estado}>
      <button type="button" data-testid="matrix-botao-principal" disabled={!d.habilitado} title={d.dica}
        className="btn-3d w-full px-4 py-3 text-sm font-black uppercase tracking-wide disabled:opacity-60"
        onClick={() => controle.executar()}>{d.rotulo}</button>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="mr-auto font-bold" data-testid="matrix-dica">{d.dica}</span>
        {pronto && <button type="button" data-testid="matrix-rever" className="btn-3d-soft px-2 py-1 text-xs" onClick={() => controle.rever()}>Rever animação (sem cobrança)</button>}
        {controle.ligado && <button type="button" data-testid="matrix-descartar" className="btn-3d-soft px-2 py-1 text-xs" onClick={() => controle.descartar()}>Descartar resultado e executar de novo</button>}
      </div>
      <p className="text-[10px] text-muted-foreground" data-testid="matrix-aviso">Desenvolvimento. Roda só neste navegador, sobre o STL aberto; não usa o Atlas, não envia nada, não grava e não cobra. A separação é uma estimativa automática, não diagnóstico, e o original não é alterado.</p>
    </div>
  );
}
