import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import Cockpit from "./index";

const state = vi.hoisted(() => ({
  cliente: { id: 1, telefone: null as string | null, email: null as string | null },
  pending: false,
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => [initial === null ? 1 : initial, vi.fn()],
}));
vi.mock("wouter", () => ({ useLocation: () => ["/cockpit", vi.fn()] }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/PaxterClientSelector", () => ({ PaxterClientSelector: () => null }));
vi.mock("@/components/branding/PaxterLogo", () => ({ default: () => null }));
vi.mock("./panels/EvolucaoExamesPanel", () => ({ default: () => null }));
vi.mock("./panels/PedidosExamesPanel", () => ({ default: () => null }));
vi.mock("./panels/PrescricaoFormulasPanel", () => ({ default: () => null }));
vi.mock("./panels/Injetaveis", () => ({ default: () => null }));
vi.mock("./panels/ReceituarioAlertaPanel", () => ({ ReceituarioAlertaPanel: () => null }));
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ isPending: state.pending, mutate: vi.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    refetch: vi.fn(),
    data: queryKey[0] === "cockpit" ? {
      cliente: state.cliente,
      passado: { protocolos: [], orcamentos: [], respostasAnamnese: 0 },
      presente: { gradeGlobal: "", blocos: [], doencas: [], sintomas: [], alarmes: [] },
      futuro: { formulas: [], exames: [], injetaveis: [], implantes: [], dieta: null, treino: null },
    } : queryKey[0] === "cockpit-cadernos-entrega"
      ? [{ id: 10, status: "EXPIRADO", titulo: "Caderno sintético" },
         { id: 11, status: "REJEITADO", titulo: "Caderno sintético rejeitado" }]
      : [],
  }),
}));

describe("reenvio de cadernos por canal do paciente", () => {
  it.each([
    [null, null, false],
    ["", "", false],
    ["  ", "\t", false],
    ["11999990000", null, true],
    [null, "sintetico@example.test", true],
    ["11999990000", "sintetico@example.test", true],
  ])("telefone=%s email=%s habilita=%s", (telefone, email, enabled) => {
    state.cliente = { id: 1, telefone, email };
    state.pending = false;
    const html = renderToStaticMarkup(<TooltipProvider><Cockpit /></TooltipProvider>);
    const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)!
      .filter((button) => button.includes("Reenviar"));
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button.includes('disabled=""')).toBe(!enabled);
    expect(html.includes('aria-label="Paciente sem canal de entrega"')).toBe(!enabled);
  });

  it("mantém o bloqueio durante um envio mesmo com canal cadastrado", () => {
    state.cliente = { id: 1, telefone: null, email: "sintetico@example.test" };
    state.pending = true;
    const html = renderToStaticMarkup(<TooltipProvider><Cockpit /></TooltipProvider>);
    const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)!
      .filter((button) => button.includes("Reenviar"));
    expect(buttons.every((button) => button.includes('disabled=""'))).toBe(true);
  });
});
