import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesDefault } from "@workspace/governanca";
import { FaixaEmpresaConfig } from "./FaixaEmpresaConfig";

const state = vi.hoisted(() => ({ values: [] as unknown[] }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: () => [state.values.shift(), vi.fn()],
}));

const teto = permissoesDefault();
const payload = (over: Record<string, unknown> = {}) => ({
  empresaId: 11, visao: "empresa", teto, reducoes: { agenda: { medico: true } }, efetiva: teto,
  vagas: { medico: 2 }, precos: { medico: 50000 }, usadas: { medico: 3 },
  resumo: { totalCentavos: 100000, linhas: [{ papelId: "medico", vagas: 2, usadas: 3, livres: 0, excedente: 1, precoCentavos: 50000, subtotalCentavos: 100000 }] },
  papeisVisiveis: ["medico"], podeEditarTeto: false, podeReduzir: true, ...over,
});
const render = (dados: unknown, erro: string | null = null, reducoes: unknown = {}, empresaId: number | null = 11) => {
  state.values = [dados, erro, null, false, reducoes, { medico: "2" }, { medico: "500,00" }];
  return renderToStaticMarkup(<FaixaEmpresaConfig empresaId={empresaId} empresaNome="Clínica sintética" />);
};
beforeEach(() => { state.values = []; });

describe("FaixaEmpresaConfig (semântico)", () => {
  it("sem empresa escolhida orienta e não mostra valores", () => {
    const html = render(null, null, {}, null);
    expect(html).toContain("Escolha uma empresa");
    expect(html).not.toContain("total-mensal");
  });
  it("erro de carga mostra alerta e botão de nova tentativa, sem inventar dados", () => {
    const html = render(null, "O servidor recusou a consulta da empresa (código 403).");
    expect(html).toContain("código 403");
    expect(html).toContain("Tentar de novo");
    expect(html).not.toContain("total-mensal");
  });
  it("visão da empresa: só o cargo contratado, estados reduzida/liberada, excedente e total", () => {
    const html = render(payload(), null, { agenda: { medico: true } });
    expect(html).toContain("Médico");
    expect(html).not.toContain(">Recepção<");
    expect(html).toContain('data-estado="reduzida"');
    expect(html).toContain('data-estado="liberada"');
    expect(html).toContain("1 acima das vagas");
    expect(html).toMatch(/aria-label="R\$ 1\.000,00"/);
    expect(html).not.toContain("Salvar vagas");
  });
  it("tela fora do teto aparece travada e não clicável", () => {
    const t = JSON.parse(JSON.stringify(teto)); t.agenda.medico = false;
    const html = render(payload({ teto: t }), null, {});
    expect(html).toContain('data-estado="fora_do_teto"');
  });
  it("sem poder de reduzir: botões desabilitados", () => {
    const html = render(payload({ podeReduzir: false }), null, {});
    expect(html).toContain("Somente leitura");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-estado="liberada"|data-estado="liberada"[^>]*disabled/);
  });
  it("visão do CEO: edita vagas e preços", () => {
    const html = render(payload({ visao: "ceo", papeisVisiveis: ["medico", "enfermagem", "recepcao", "administrativo", "financeiro"] }));
    expect(html).toContain("Salvar vagas");
    expect(html).toContain("Salvar preços simulados");
  });
});
