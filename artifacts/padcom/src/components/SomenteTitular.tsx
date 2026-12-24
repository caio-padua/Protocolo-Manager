import type { ReactNode } from "react";
import { usePermissoes } from "@/lib/permissoes";

// Acesso direto restrito ao titular da plataforma (a API também recusa: 403). Falha fechada enquanto carrega.
export function SomenteTitular({ children }: { children: ReactNode }) {
  const { me, loading } = usePermissoes();
  if (loading) return <p role="status" className="p-6 text-sm">Verificando acesso…</p>;
  if (!me?.isPlatformOwner) return (
    <div role="alert" data-testid="acesso-restrito-titular" className="panel-3d-sub p-6 max-w-xl mx-auto text-center space-y-2">
      <h2 className="font-semibold uppercase">Acesso restrito</h2>
      <p className="text-sm">Esta tela é só do titular da plataforma.</p>
    </div>
  );
  return <>{children}</>;
}
