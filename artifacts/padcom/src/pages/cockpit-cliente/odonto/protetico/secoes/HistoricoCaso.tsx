// Histórico das etapas do caso: só acrescenta. Cada linha guarda de qual etapa para qual etapa e quando.
import { History } from "lucide-react";
import { useHistoricoCaso, type CasoProtetico } from "../proteticoApi";
import { BotaoTentar, Cartao, Vazio } from "../proteticoUi";

const quando = (iso: string): string =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export function HistoricoCaso({ caso, empresaRef }: { caso: CasoProtetico; empresaRef: number | null }) {
  const h = useHistoricoCaso(caso.id, empresaRef, caso.etapaOrdem);
  return (
    <Cartao titulo="Histórico do caso" icone={<History className="h-3.5 w-3.5" />} testid="historico-caso">
      {h.isLoading && <p role="status" className="text-xs">Carregando o histórico…</p>}
      {h.isError && <div role="alert" className="text-xs"><p className="font-bold">Não foi possível carregar o histórico.</p><p className="text-muted-foreground">{(h.error as Error).message}</p><BotaoTentar onTentar={() => void h.refetch()} /></div>}
      {h.data && (h.data.length === 0 ? <Vazio>Sem registros para este caso.</Vazio> : (
        <ol className="flex flex-col gap-1">
          {h.data.map((e) => (
            <li key={e.id} data-testid="historico-linha" className="concave-3d flex flex-col gap-0.5 px-2.5 py-1.5 text-xs">
              <strong>{e.de ? `${e.de} → ${e.para}` : e.para}</strong>
              <small className="text-muted-foreground">{e.motivo} · {quando(e.em)}</small>
            </li>
          ))}
        </ol>
      ))}
    </Cartao>
  );
}
