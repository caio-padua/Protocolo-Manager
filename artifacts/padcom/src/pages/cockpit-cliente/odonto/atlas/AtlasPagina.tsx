// Entrada direta "Atlas 4D", fora do prontuário: sem paciente, sem exame, sem crédito.
import { AtlasCena } from "./AtlasCena";

export default function AtlasPagina() {
  return (
    <div className="mx-auto max-w-6xl space-y-3 p-4" data-testid="atlas-pagina">
      <h1 className="text-xl font-black uppercase tracking-wide">Atlas 4D — arcada básica</h1>
      <p className="text-xs text-muted-foreground">Referência anatômica original (DRESTEVES) com 32 dentes por FDI. Não pertence a nenhum paciente e não gera cobrança.</p>
      <AtlasCena altura="68vh" />
    </div>
  );
}
