// Estado explícito de "ainda não integrado". Nunca mostra número, lista ou sucesso inventado.
import { Lock } from "lucide-react";

export function OdontoIndisponivel({ titulo, finalidade, pendente }: { titulo: string; finalidade?: string; pendente: string }) {
  return (
    <div className="panel-3d-sub odonto-indisponivel" role="status" data-testid="odonto-indisponivel">
      <div className="odonto-indisponivel-icone" aria-hidden="true"><Lock size={18} /></div>
      <div className="min-w-0">
        <strong>{titulo}</strong>
        {finalidade && <p>{finalidade}</p>}
        <p className="odonto-indisponivel-estado">INDISPONÍVEL NESTA ETAPA</p>
        <p>{pendente}</p>
      </div>
    </div>
  );
}
