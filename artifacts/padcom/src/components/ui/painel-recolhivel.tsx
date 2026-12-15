import { useState, type ReactNode } from "react";
import { BarraGrupo } from "./barra-grupo";
import { SanfonaVertical } from "./sanfona-vertical";

/**
 * Painel recolhível na horizontal (Padrão 40): moldura `panel-3d-sub` + `BarraGrupo` (título à esquerda,
 * "+" ou "−" na ponta direita) + `SanfonaVertical`. O conteúdo continua montado quando fechado: nada se perde.
 * O estado aberto/fechado fica gravado no navegador, por `chave`.
 */
export function PainelRecolhivel({ chave, titulo, children, padraoAberto = true, testId }: {
  chave: string;
  titulo: string;
  children: ReactNode;
  padraoAberto?: boolean;
  testId?: string;
}) {
  const armazenamento = `painel-recolhivel:${chave}`;
  const [aberto, setAberto] = useState<boolean>(() => {
    try {
      const salvo = localStorage.getItem(armazenamento);
      if (salvo === "1") return true;
      if (salvo === "0") return false;
    } catch { /* sem armazenamento */ }
    return padraoAberto;
  });
  const alternar = () => {
    const proximo = !aberto;
    setAberto(proximo);
    try { localStorage.setItem(armazenamento, proximo ? "1" : "0"); } catch { /* sem armazenamento */ }
  };
  return (
    <section className="panel-3d-sub p-3 sm:p-4" data-testid={testId} aria-label={titulo}>
      <BarraGrupo titulo={titulo} aberto={aberto} onAlternar={alternar} testIdControle={testId ? `${testId}-alternar` : undefined} />
      <SanfonaVertical aberta={aberto}>
        <div className="pt-4">{children}</div>
      </SanfonaVertical>
    </section>
  );
}
