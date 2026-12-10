/**
 * Colaboradores x Clínicas (/professionals). Interface com rotas simuladas e dados 100% sintéticos, no formato
 * da resposta real de GET /api/professionals/por-clinica. Nada é gravado; nenhuma mensagem é enviada.
 * Cenário: pessoa X ligada a A e B; pessoa Y só em A; clínica C sem equipe.
 */
import { expect, test, type Page, type Route } from "@playwright/test";

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const A = 101, B = 102, C = 103;
const NOMES: Record<number, string> = { [A]: "Clínica Sintética A", [B]: "Clínica Sintética B", [C]: "Clínica Sintética C" };
const pessoa = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, professionalType: "nao_medico", category: "enfermagem", role: "Enfermeira", areaId: 2, areaName: "Enfermagem",
  specialtyId: 1, specialtyName: "Enfermagem geral", serviceTypes: ["clinic"], active: true, empresaOriginariaId: A, empresaOriginariaNome: NOMES[A],
  empresasVinculadas: [{ ordem: 1, empresaId: A, nome: NOMES[A], papel: "originario" }], registrationCouncil: "COREN-SP", registrationNumber: "000.000.001",
  ...extra,
});
const X = pessoa(26, "Pessoa X Sintética");
const Y = pessoa(27, "Pessoa Y Sintética", { active: false });
const ADM = pessoa(28, "Admin Sintético", { category: "administrador_clinica", areaId: null, areaName: null });
const clinica = (id: number, profissionais: any[]) => ({
  id, nome: NOMES[id], status: "ATIVO", ativa: true, total: profissionais.length, ativos: profissionais.filter((p) => p.active).length,
  profissionais: profissionais.map((p) => ({ ...p, vinculosNaClinica: ["origem"] })),
});
const TODAS = { clinicas: [clinica(A, [X, Y, ADM]), clinica(B, [X]), clinica(C, [])], totalGlobalPessoas: 3, escopo: "todas" };
const SO_A = { clinicas: [clinica(A, [X])], totalGlobalPessoas: 1, escopo: "propria" };

async function abrir(page: Page, dados: unknown, dono: boolean, viewport = { width: 1365, height: 1000 }) {
  const cabecalhosVinculos: (string | undefined)[] = [];
  await page.setViewportSize(viewport);
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 6, name: "Sessão sintética", role: "medico" }));
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const m = req.method();
    if (p === "/api/collaborator/me") return json(route, { professional: { id: 6, name: "Sessão sintética", isPlatformOwner: dono } });
    if (p === "/api/professionals/por-clinica") return json(route, dados);
    if (p === "/api/professionals" && m === "GET") return json(route, [X]);
    if (p === "/api/professional-areas") return json(route, [{ id: 2, name: "Enfermagem", professionalType: "nao_medico" }]);
    if (p === "/api/professional-specialties") return json(route, [{ id: 1, name: "Enfermagem geral", areaId: 2 }]);
    if (p === "/api/empresas") return json(route, [{ id: B, nome: NOMES[B], ativa: true }]);
    if (p === "/api/locations") return json(route, []);
    if (p === "/api/professionals/26/locations") { cabecalhosVinculos.push(req.headers()["x-empresa-id"]); return json(route, []); }
    if (p === "/api/professionals/26/empresas") { cabecalhosVinculos.push(req.headers()["x-empresa-id"]); return json(route, { professionalId: 26, limite: 5, vinculos: [{ ordem: 1, empresaId: A, nome: NOMES[A], papel: "originario" }] }); }
    if (p === "/api/professionals/26/agendas") return json(route, { agendas: [] });
    return json(route, []);
  });
  await page.goto("/professionals");
  await expect(page.getByTestId("colaboradores-clinicas")).toBeVisible();
  return cabecalhosVinculos;
}

test("CEO: Todas as clínicas lista A, B e C (C vazia) e a pessoa em duas clínicas aparece nas duas", async ({ page }) => {
  await abrir(page, TODAS, true);
  await expect(page.locator("h1", { hasText: "Colaboradores" })).toBeVisible();
  await expect(page.getByTestId("filtro-clinica")).toContainText("Todas as clínicas");
  await expect(page.getByTestId(`contagem-${A}`)).toHaveText("3 pessoas");
  await expect(page.getByTestId(`contagem-${B}`)).toHaveText("1 pessoa");
  await expect(page.getByTestId(`contagem-${C}`)).toHaveText("0 pessoas");
  await expect(page.getByTestId("total-global-pessoas")).toContainText("3 pessoas no total");
  // Painéis começam recolhidos em "Todas as clínicas"; expandir mostra o cartão.
  await expect(page.getByTestId(`cartao-${A}-26`)).toHaveCount(0);
  await page.getByTestId(`painel-clinica-${A}-toggle`).click();
  await page.getByTestId(`painel-clinica-${B}-toggle`).click();
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${B}-26`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${A}-26`)).toHaveCount(1); // não se duplica dentro da mesma clínica
  // C permanece, sem equipe.
  await page.getByTestId(`painel-clinica-${C}-toggle`).click();
  await expect(page.getByTestId(`vazia-${C}`)).toContainText("Nenhum colaborador vinculado");
  // Não sobra lista independente da clínica da sessão fora dos painéis.
  await expect(page.locator('[data-testid^="cartao-"]')).toHaveCount(4);
});

test("CEO: trocar A para B mostra só B; escolher C mostra clínica vazia; Todas volta", async ({ page }) => {
  await abrir(page, TODAS, true);
  const seletor = page.getByTestId("filtro-clinica");
  await seletor.click();
  await page.getByRole("option", { name: NOMES[A] }).click();
  await expect(page.getByTestId(`painel-clinica-${A}`)).toBeVisible();
  await expect(page.getByTestId(`painel-clinica-${B}`)).toHaveCount(0);
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible(); // clínica escolhida abre sozinha
  await seletor.click();
  await page.getByRole("option", { name: NOMES[B] }).click();
  await expect(page.getByTestId(`painel-clinica-${A}`)).toHaveCount(0);
  await expect(page.getByTestId(`cartao-${B}-26`)).toBeVisible();
  await seletor.click();
  await page.getByRole("option", { name: NOMES[C] }).click();
  await expect(page.getByTestId(`vazia-${C}`)).toBeVisible();
  await seletor.click();
  await page.getByRole("option", { name: "Todas as clínicas" }).click();
  await expect(page.getByTestId(`painel-clinica-${C}`)).toBeVisible();
});

test("situação Ativos/Inativos e busca respondem na mesma lista; recolher filtros preserva a escolha", async ({ page }) => {
  await abrir(page, TODAS, true);
  await page.getByTestId("filtro-clinica").click();
  await page.getByRole("option", { name: NOMES[A] }).click();
  await expect(page.getByTestId(`cartao-${A}-27`)).toBeVisible();
  await page.getByTestId("situacao-ativos").click();
  await expect(page.getByTestId(`cartao-${A}-27`)).toHaveCount(0);
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await expect(page.getByTestId(`contagem-${A}`)).toHaveText("2 de 3 pessoas");
  await page.getByTestId("situacao-inativos").click();
  await expect(page.getByTestId(`cartao-${A}-27`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${A}-26`)).toHaveCount(0);
  await page.getByTestId("situacao-todos").click();
  await page.getByTestId("filtro-busca").fill("pessoa x");
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${A}-27`)).toHaveCount(0);
  // Recolher: os campos somem, o resumo mostra a escolha, reabrir devolve os mesmos valores.
  await page.getByTestId("filtros-toggle").click();
  await expect(page.getByTestId("filtro-busca")).toBeHidden();
  await expect(page.getByTestId("filtros-resumo")).toContainText(NOMES[A]);
  await expect(page.getByTestId("filtros-resumo")).toContainText("pessoa x");
  await page.getByTestId("filtros-toggle").click();
  await expect(page.getByTestId("filtro-busca")).toHaveValue("pessoa x");
  await expect(page.getByTestId("filtro-clinica")).toContainText(NOMES[A]);
});

test("painel e subpainel de categoria expandem e recolhem", async ({ page }) => {
  await abrir(page, TODAS, true);
  await page.getByTestId("filtro-clinica").click();
  await page.getByRole("option", { name: NOMES[A] }).click();
  await page.getByTestId(`subpainel-${A}-2-toggle`).click();
  await expect(page.getByTestId(`cartao-${A}-26`)).toHaveCount(0);
  await expect(page.getByTestId(`cartao-${A}-28`)).toBeVisible(); // outro subpainel segue aberto
  await page.getByTestId(`subpainel-${A}-2-toggle`).click();
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await page.getByTestId(`painel-clinica-${A}-toggle`).click();
  await expect(page.getByTestId(`cartao-${A}-28`)).toHaveCount(0);
});

test("atalho Vínculos abre o mesmo cadastro na aba Vínculos, usa a clínica do cartão e o retorno preserva a seleção", async ({ page }) => {
  const cabecalhos = await abrir(page, TODAS, true);
  await page.getByTestId("filtro-clinica").click();
  await page.getByRole("option", { name: NOMES[B] }).click();
  await page.getByTestId("situacao-ativos").click();
  await page.getByTestId(`vinculos-${B}-26`).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByRole("tab", { name: "VÍNCULOS" })).toHaveAttribute("aria-selected", "true");
  await expect(dialogo.getByText("Editar — Pessoa X Sintética")).toBeVisible();
  expect(cabecalhos.length).toBeGreaterThan(0);
  expect(new Set(cabecalhos)).toEqual(new Set([String(B)]));
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
  // Seleção intacta, e o cartão não tem um segundo modal legado.
  await expect(page.getByTestId("filtro-clinica")).toContainText(NOMES[B]);
  await expect(page.getByTestId("situacao-ativos")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId(`cartao-${B}-26`)).toBeVisible();
  // O botão de editar abre na aba Dados.
  await page.getByRole("button", { name: "Editar Pessoa X Sintética" }).click();
  await expect(page.getByRole("dialog").getByRole("tab", { name: "DADOS" })).toHaveAttribute("aria-selected", "true");
});

test("administrador de clínica: só a própria clínica, sem 'Todas as clínicas' e sem seletor de outra", async ({ page }) => {
  await abrir(page, SO_A, false);
  await expect(page.getByTestId("filtro-clinica")).toContainText(NOMES[A]);
  await expect(page.getByTestId("filtro-clinica")).toBeDisabled();
  await expect(page.getByTestId("total-global-pessoas")).toHaveCount(0);
  await expect(page.getByTestId(`painel-clinica-${A}`)).toBeVisible();
  await expect(page.getByTestId(`painel-clinica-${B}`)).toHaveCount(0);
  await expect(page.getByText(NOMES[B])).toHaveCount(0);
  await expect(page.getByText(NOMES[C])).toHaveCount(0);
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
});

test("Equipe (Cadastro Interno) fica visível e desabilitada no menu; a rota direta não abre a tela", async ({ page }) => {
  await abrir(page, TODAS, true);
  const item = page.getByTestId("item-desabilitado");
  await expect(item).toBeVisible();
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await expect(item).toContainText("Equipe (Cadastro Interno)");
  await expect(page.locator('a[href="/cadastros/equipe"]')).toHaveCount(0);
  await page.goto("/cadastros/equipe");
  await expect(page).toHaveURL(/\/professionals$/);
  await expect(page.getByTestId("colaboradores-clinicas")).toBeVisible();
});

test("celular: faixa de filtros quebra em linhas, sem rolagem lateral, e a lista responde", async ({ page }) => {
  await abrir(page, TODAS, true, { width: 390, height: 844 });
  const semRolagemLateral = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  expect(await semRolagemLateral()).toBe(true);
  const faixa = page.getByTestId("filtros-colaboradores");
  const caixas = await Promise.all([page.getByTestId("filtro-clinica"), page.getByTestId("filtro-busca"), page.getByTestId("filtro-situacao")].map((l) => l.boundingBox()));
  // Cada controle ocupa a sua linha (empilhados), todos dentro da faixa.
  expect(caixas[1]!.y).toBeGreaterThan(caixas[0]!.y + caixas[0]!.height - 1);
  expect(caixas[2]!.y).toBeGreaterThan(caixas[1]!.y + caixas[1]!.height - 1);
  const f = (await faixa.boundingBox())!;
  for (const c of caixas) expect(c!.x + c!.width).toBeLessThanOrEqual(f.x + f.width + 1);
  await page.getByTestId("filtro-clinica").click();
  await page.getByRole("option", { name: NOMES[B] }).click();
  await expect(page.getByTestId(`cartao-${B}-26`)).toBeVisible();
  await page.getByTestId("filtros-toggle").click();
  await expect(page.getByTestId("filtros-resumo")).toContainText(NOMES[B]);
  expect(await semRolagemLateral()).toBe(true);
  await page.screenshot({ path: "generated-artifacts/colaboradores-celular.png" });
});
