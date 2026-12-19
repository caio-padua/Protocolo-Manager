// Controles 3D compartilhados pelas abas do Estúdio (Saliente = btn-3d-soft; selecionado = Côncavo; rótulo = bevel).
import type { ReactNode } from "react";

export const Escolha = ({ ativo, children, onClick, teste, desabilitado }: { ativo: boolean; children: ReactNode; onClick: () => void; teste?: string; desabilitado?: boolean }) =>
  <button type="button" data-testid={teste} aria-pressed={ativo} disabled={desabilitado} onClick={onClick} className={`${ativo ? "concave-3d" : "btn-3d-soft"} px-2 py-1 text-xs font-semibold`}>{children}</button>;
export const Rotulo = ({ children }: { children: ReactNode }) => <span className="bevel-3d px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">{children}</span>;
