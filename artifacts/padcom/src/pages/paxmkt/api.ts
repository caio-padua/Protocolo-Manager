import { useCallback, useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";

// Cliente das rotas do painel PAXMKT (mesmo contrato v1.1 do Lovable, escopo = empresa selecionada no PAXMED).
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export type EstadoLicencaModulo = "nao_contratado" | "solicitado" | "em_implantacao" | "ativo" | "suspenso";
export type ModulosV1 = Record<"traffic" | "lead" | "crm" | "brand", EstadoLicencaModulo>;
export type Totais = { investimento: number | null; cliques: number | null; leads: number | null; agendamentos: number | null; atendimentos: number | null; receita: number | null };
export type Visao = { totals: Totais; funnel: { label: string; value: number; dropped: number; droppedLabel: string; pending: number; pendingLabel: string }[] };
export type PontoSerie = { day: string; investimento: number; cliques: number; leads: number; cpl: number | null };
export type Campanha = { id: string; name: string; channel: string; investimento: number; cliques: number; leads: number };
export type Pagina = { id: string; name: string; path: string; visitas: number; leads: number };
export type Lead = { id: string; name: string; location: string; page: string; origin: string; score: number; createdAt: string };
export type Etapa = { id: string; label: string };
export type Negocio = { id: string; title: string; contact: string; value: number; stage: string; note: string };
export type Peca = { id: string; title: string; format: string; status: "aprovado" | "em_revisao"; campaign: string; previewUrl: string | null; downloadUrl: string | null };

export type Resultado<T> = { tipo: "carregando" } | { tipo: "erro"; status: number; mensagem: string } | { tipo: "ok"; dados: T };

export async function chamarPainel<T>(metodo: string, caminho: string, corpo?: unknown): Promise<{ ok: true; dados: T } | { ok: false; status: number; mensagem: string }> {
  try {
    const r = await fetch(`${BASE}/api/paxmkt/painel/${caminho}`, {
      method: metodo, cache: "no-store",
      headers: collabAuthHeaders(corpo ? { "Content-Type": "application/json" } : {}), body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const j = await r.json().catch(() => null);
    if (r.ok) return { ok: true, dados: j as T };
    return { ok: false, status: r.status, mensagem: (j as { error?: string } | null)?.error ?? "Não foi possível concluir. Tente novamente." };
  } catch {
    return { ok: false, status: 0, mensagem: "Sem conexão com o servidor. Nada foi alterado." };
  }
}

/** Leitura com estados explícitos; `recarregar` refaz a chamada e a resposta atrasada de uma consulta antiga é descartada. */
export function useDados<T>(caminho: string): { r: Resultado<T>; recarregar: () => void } {
  const [r, setR] = useState<Resultado<T>>({ tipo: "carregando" });
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    setR({ tipo: "carregando" });
    void chamarPainel<T>("GET", caminho).then((x) => { if (vivo) setR(x.ok ? { tipo: "ok", dados: x.dados } : { tipo: "erro", status: x.status, mensagem: x.mensagem }); });
    return () => { vivo = false; };
  }, [caminho, n]);
  const recarregar = useCallback(() => setN((v) => v + 1), []);
  return { r, recarregar };
}
