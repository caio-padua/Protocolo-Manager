import { useQuery } from "@tanstack/react-query";
import { BookOpen, RotateCcw } from "lucide-react";
import { listarSolicitacoesEntrega } from "@/lib/cartorio-api";
import { Button } from "@/components/ui/button";

function dataBrasilia(iso: string | null): string {
  if (!iso) return "Não informada";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Não informada";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(date);
}

export default function CadernosEntregaPanel({ clientId }: { clientId: number }) {
  const query = useQuery({
    queryKey: ["cockpit-cadernos-entrega", clientId],
    queryFn: () => listarSolicitacoesEntrega(clientId),
    staleTime: 0,
    refetchInterval: 30_000,
    retry: false,
  });

  return (
    <section aria-label="Cadernos da Entrega" className="panel-3d-sub p-4 text-foreground">
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <BookOpen className="h-4 w-4 shrink-0 text-accent" />
          Cadernos da Entrega
        </h2>
        <Button type="button" className="btn-3d-soft min-h-11 shrink-0 gap-2"
          disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RotateCcw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
          Atualizar
        </Button>
      </header>
      <p className="mb-3 text-xs text-muted-foreground">
        Consentimentos da entrega dos protocolos deste cliente. Datas de Brasília.
      </p>
      {query.isPending ? (
        <p role="status" className="text-sm">Carregando cadernos…</p>
      ) : query.isError ? (
        <div role="alert" className="concave-3d p-3 text-sm">
          Não foi possível carregar os cadernos da entrega.
          <Button type="button" className="btn-3d-soft ml-2 min-h-11"
            disabled={query.isFetching} onClick={() => void query.refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : query.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum caderno de entrega encontrado para este cliente.
        </p>
      ) : (
        <ul className="space-y-2">
          {query.data.map(caderno => (
            <li key={caderno.id} className="concave-3d space-y-2 p-3 text-sm">
              <div className="break-words font-semibold">
                {caderno.titulo || `Caderno #${caderno.id}`}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">#{caderno.id}</span>
                <span className="bevel-3d px-2 py-1 text-xs font-semibold">
                  {caderno.status}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                {caderno.enviadoEm ? "Enviado" : "Criado"}{" "}
                <time dateTime={caderno.enviadoEm || caderno.criadoEm || undefined}>
                  {dataBrasilia(caderno.enviadoEm || caderno.criadoEm)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
