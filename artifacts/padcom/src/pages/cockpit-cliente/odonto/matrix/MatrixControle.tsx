// Estado do botão principal "RECONSTRUIR MINHA ARCADA • PAX MATRIX 6D" (aba Painéis). Só memória do navegador.
// Três estados distintos: EXECUTAR (nada feito), RESULTADO EXISTENTE (já separado nesta sessão) e REVER (animação, sem novo trabalho).
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type FaseMatrix = "ocioso" | "executando" | "pronto";
export interface EstadoMatrix {
  /** A sessão de reconstrução existe (em andamento ou concluída) para os STL atuais. */
  ligado: boolean;
  /** true = mostra a separação; false = mostra o original (resultado continua guardado, sem refazer). */
  exibindo: boolean;
  fase: FaseMatrix;
  /** Sobe a cada pedido de rever a animação. Nunca dispara nova compilação. */
  reverToken: number;
}
export interface ControleMatrix extends EstadoMatrix {
  executar: () => void;
  descartar: () => void;
  mostrarSeparacao: (v: boolean) => void;
  rever: () => void;
  informarFase: (f: FaseMatrix) => void;
}

export const ESTADO_INICIAL: EstadoMatrix = { ligado: false, exibindo: false, fase: "ocioso", reverToken: 0 };

const Ctx = createContext<ControleMatrix | null>(null);
export const useControleMatrix = (): ControleMatrix | null => useContext(Ctx);

export function useMatrixEstado(): ControleMatrix {
  const [e, setE] = useState<EstadoMatrix>(ESTADO_INICIAL);
  const executar = useCallback(() => setE((a) => a.ligado ? { ...a, exibindo: true } : { ligado: true, exibindo: true, fase: "executando", reverToken: 0 }), []);
  const descartar = useCallback(() => setE(ESTADO_INICIAL), []);
  const mostrarSeparacao = useCallback((v: boolean) => setE((a) => a.ligado ? { ...a, exibindo: v } : a), []);
  const rever = useCallback(() => setE((a) => a.fase === "pronto" ? { ...a, exibindo: true, reverToken: a.reverToken + 1 } : a), []);
  const informarFase = useCallback((fase: FaseMatrix) => setE((a) => a.fase === fase ? a : { ...a, fase }), []);
  return useMemo(() => ({ ...e, executar, descartar, mostrarSeparacao, rever, informarFase }), [e, executar, descartar, mostrarSeparacao, rever, informarFase]);
}

export function ProvedorMatrix({ valor, children }: { valor: ControleMatrix; children: ReactNode }) {
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const ROTULO_BOTAO_PRINCIPAL = "RECONSTRUIR MINHA ARCADA • PAX MATRIX 6D";

/** Texto e ação do botão principal em cada estado. Função pura (testável). */
export function descreverBotao(temExame: boolean, e: EstadoMatrix): { estado: "sem_exame" | "executar" | "executando" | "existente" | "pronto_exibindo"; rotulo: string; habilitado: boolean; dica: string } {
  if (!temExame) return { estado: "sem_exame", rotulo: ROTULO_BOTAO_PRINCIPAL, habilitado: false, dica: "Abra um exame com STL (aba Arquivos ou exame gravado) para reconstruir." };
  if (!e.ligado) return { estado: "executar", rotulo: ROTULO_BOTAO_PRINCIPAL, habilitado: true, dica: "Executa o motor neste navegador sobre o STL selecionado. Nada é enviado e nada é cobrado nesta etapa." };
  if (e.fase === "executando") return { estado: "executando", rotulo: "RECONSTRUINDO • ACOMPANHE NO VISOR", habilitado: false, dica: "O andamento mostra o trabalho real do motor." };
  if (!e.exibindo) return { estado: "existente", rotulo: "ABRIR RESULTADO EXISTENTE", habilitado: true, dica: "Reabre o resultado já calculado nesta sessão, sem executar de novo." };
  return { estado: "pronto_exibindo", rotulo: "RESULTADO EXISTENTE EXIBIDO", habilitado: false, dica: "Use Rever animação ou Ver original." };
}
