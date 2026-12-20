// Forno: ciclos do dia. O tempo restante vem do servidor (relógio de Brasília); iniciar só quando parado ou concluído.
import { Flame } from "lucide-react";
import { Numeral } from "@/components/numeral/Numeral";
import { iniciarCicloForno } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, Selo, Vazio, useAcao, type SecaoProps } from "../proteticoUi";

export function Forno({ panorama: p, somenteLeitura, empresaRef }: SecaoProps) {
  const acao = useAcao(empresaRef);
  return (
    <div className="flex flex-col gap-3" data-testid="secao-forno">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Cristalização, sinterização e glaze</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Forno</h2>
        <p className="text-sm text-muted-foreground">Lotes e ciclos do forno. O início do ciclo é registrado aqui.</p></div>
      <Cartao titulo={`Lotes (${p.forno.length})`} icone={<Flame className="h-3.5 w-3.5" />}>
        {p.forno.length === 0 ? <Vazio>Nenhum lote cadastrado.</Vazio> : (
          <ul className="grid gap-2 md:grid-cols-2">
            {p.forno.map((l) => {
              const rodando = l.minutosRestantes !== null && l.minutosRestantes > 0;
              const concluido = l.minutosRestantes === 0;
              const feito = l.minutosRestantes === null ? 0 : Math.min(100, Math.round(((l.duracaoMin - l.minutosRestantes) / l.duracaoMin) * 100));
              return (
                <li key={l.id} data-testid={`lote-${l.id}`} data-estado={rodando ? "andamento" : concluido ? "concluido" : "parado"} className="concave-3d flex flex-col gap-2 p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span><strong className="block text-sm">{l.programa}</strong><small className="text-muted-foreground"><Numeral>{l.casos}</Numeral> {l.casos === 1 ? "caso" : "casos"} · <Numeral>{l.duracaoMin}</Numeral> min</small></span>
                    <Selo tom={rodando ? "atencao" : concluido ? "ok" : "neutro"}>{rodando ? "Em andamento" : concluido ? "Concluído" : "Aguardando"}</Selo>
                  </div>
                  <div className="h-1.5 w-full bg-border/60" role="progressbar" aria-valuenow={feito} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary" style={{ width: `${feito}%` }} /></div>
                  <p>{rodando ? <>Faltam <strong><Numeral>{l.minutosRestantes}</Numeral> min</strong></> : concluido ? "Ciclo concluído." : "Ainda não iniciado."}</p>
                  <button type="button" data-testid={`iniciar-${l.id}`} className="btn-3d self-start px-3 py-1.5 text-[11px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || rodando} onClick={() => void acao.rodar(() => iniciarCicloForno(l.id))}>
                    {concluido ? "Iniciar novo ciclo" : "Iniciar ciclo"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
        <Aviso msg={acao.msg} />
      </Cartao>
    </div>
  );
}
