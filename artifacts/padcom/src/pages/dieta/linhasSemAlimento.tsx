import { AlertTriangle } from "lucide-react";

export interface ItemComAlimento {
  alimentoId: number | null;
}

export function contarLinhasSemAlimento(
  itens: ReadonlyArray<ItemComAlimento>,
): number {
  return itens.reduce((acc, it) => (it.alimentoId ? acc : acc + 1), 0);
}

/**
 * Empty rows (alimentoId = null) are filtered out on save and are intentionally
 * non-blocking as long as at least one row has a food selected; the amber notice
 * warns the user so empty rows are never silently dropped.
 */
export function podeSalvarCardapio(params: {
  clientId: number | null;
  itens: ReadonlyArray<ItemComAlimento>;
  algumForaJanela: boolean;
}): boolean {
  return (
    Boolean(params.clientId) &&
    params.itens.some((it) => Boolean(it.alimentoId)) &&
    !params.algumForaJanela
  );
}

export function mensagemLinhasSemAlimento(quantidade: number): string | null {
  if (quantidade <= 0) return null;
  if (quantidade === 1) {
    return "1 linha sem alimento será ignorada ao salvar.";
  }
  return `${quantidade} linhas sem alimento serão ignoradas ao salvar.`;
}

interface AvisoLinhasSemAlimentoProps {
  quantidade: number;
}

export function AvisoLinhasSemAlimento({
  quantidade,
}: AvisoLinhasSemAlimentoProps) {
  const mensagem = mensagemLinhasSemAlimento(quantidade);
  if (!mensagem) return null;

  return (
    <div
      role="status"
      data-testid="aviso-linhas-sem-alimento"
      className="panel-3d-sub border-l-4 border-amber-500 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-2"
    >
      <AlertTriangle
        className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
      <span>{mensagem}</span>
    </div>
  );
}
