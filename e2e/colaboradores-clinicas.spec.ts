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

const campoBusca = (page: Page) => page.getByTestId("filtro-busca-seletor").locator("input:visible");
const escritas: string[] = [];
async function abrir(page: Page, dados: unknown, dono: boolean, viewport = { width: 1365, height: 1000 }, inicio = "/professionals") {
  escritas.length = 0;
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
    if (m !== "GET") { escritas.push(`${m} ${p}`); return json(route, { ok: true }); }
    if (p === "/api/collaborator/me") return json(route, { professional: { id: 6, name: "Sessão sintética", isPlatformOwner: dono } });
    if (p === "/api/professionals/por-clinica") return json(route, dados);
    if (p === "/api/professionals" && m === "GET") return json(route, [X, Y]);
    if (p === "/api/locations" ) return json(route, [{ id: 1, name: "Local Sintético A", empresaId: A, active: true }, { id: 2, name: "Local Sintético B", empresaId: B, active: true }]);
    if (p === "/api/agenda-calendars") return json(route, { calendars: [] });
    if (p === "/api/professional-areas") return json(route, [{ id: 2, name: "Enfermagem", professionalType: "nao_medico" }]);
    if (p === "/api/professional-specialties") return json(route, [{ id: 1, name: "Enfermagem geral", areaId: 2 }]);
    if (p === "/api/empresas") return json(route, [{ id: B, nome: NOMES[B], ativa: true }]);
    if (p === "/api/professionals/26/locations") { cabecalhosVinculos.push(req.headers()["x-empresa-id"]); return json(route, []); }
    if (p === "/api/professionals/27/empresas") return json(route, { professionalId: 27, limite: 5, vinculos: [{ ordem: 1, empresaId: A, nome: NOMES[A], papel: "originario" }] });
    if (p === "/api/professionals/26/empresas") { cabecalhosVinculos.push(req.headers()["x-empresa-id"]); return json(route, { professionalId: 26, limite: 5, vinculos: [{ ordem: 1, empresaId: A, nome: NOMES[A], papel: "originario" }, { ordem: 2, empresaId: B, nome: NOMES[B], papel: "adicional" }] }); }
    if (p === "/api/professionals/26/agendas") return json(route, { agendas: [] });
    return json(route, []);
  });
  await page.goto(inicio);
  if (inicio === "/professionals") await expect(page.getByTestId("colaboradores-clinicas")).toBeVisible({ timeout: 30000 });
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
  await campoBusca(page).fill("pessoa x");
  await campoBusca(page).press("Escape");
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${A}-27`)).toHaveCount(0);
  // Recolher: os campos somem, o resumo mostra a escolha, reabrir devolve os mesmos valores.
  await page.getByTestId("filtros-toggle").click();
  await expect(campoBusca(page)).toBeHidden();
  await expect(page.getByTestId("filtros-resumo")).toContainText(NOMES[A]);
  await expect(page.getByTestId("filtros-resumo")).toContainText("pessoa x");
  await page.getByTestId("filtros-toggle").click();
  await expect(campoBusca(page)).toHaveValue("pessoa x");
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

test("Equipe (Cadastro Interno) está ativa no menu e a rota abre a tela original", async ({ page }) => {
  await abrir(page, TODAS, true);
  await expect(page.getByTestId("item-desabilitado")).toHaveCount(0);
  const link = page.locator('a[href$="/cadastros/equipe"]').first();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/cadastros\/equipe$/);
  await expect(page.getByTestId("colaboradores-clinicas")).toHaveCount(0);
});

test("celular: faixa de filtros quebra em linhas, sem rolagem lateral, e a lista responde", async ({ page }) => {
  await abrir(page, TODAS, true, { width: 390, height: 844 });
  const semRolagemLateral = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  expect(await semRolagemLateral()).toBe(true);
  const faixa = page.getByTestId("filtros-colaboradores");
  const caixas = await Promise.all([page.getByTestId("filtro-busca-seletor"), page.getByTestId("filtro-clinica"), page.getByTestId("filtro-situacao")].map((l) => l.boundingBox()));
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

test("título, menu e cartões: nome 'Colaboradores × Clínicas', situação como indicador e vínculos em duas clínicas ou uma só", async ({ page }) => {
  await abrir(page, { ...TODAS, clinicas: [clinica(A, [{ ...X, empresasVinculadas: [{ ordem: 1, empresaId: A, nome: NOMES[A], papel: "originario" }, { ordem: 2, empresaId: B, nome: NOMES[B], papel: "adicional" }] }, Y])] }, true);
  await expect(page.locator("h1", { hasText: "Colaboradores × Clínicas" })).toBeVisible();
  await expect(page.locator('a[href$="/professionals"]', { hasText: "Colaboradores × Clínicas" }).first()).toBeVisible();
  const ativo = page.getByTestId("situacao-101-26");
  await expect(ativo).toHaveText("Ativo");
  await expect(page.getByTestId("situacao-101-27")).toHaveText("Inativo");
  // Indicador: não é botão (nenhum clique o transforma em ação).
  expect(await ativo.evaluate((el) => el.tagName)).toBe("SPAN");
  await expect(ativo).toHaveAttribute("title", /somente leitura/);
  // Duas clínicas: o botão informa a empresa de origem mais uma clínica; uma só: sem "e mais".
  await expect(page.getByTestId("vinculos-101-26")).toHaveAttribute("title", /e mais 1 clínica/);
  await expect(page.getByTestId("vinculos-101-27")).not.toHaveAttribute("title", /e mais/);
  await page.getByTestId("vinculos-101-26").click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByRole("tab", { name: "VÍNCULOS" })).toHaveAttribute("aria-selected", "true");
  await expect(dialogo.getByText(NOMES[B]).first()).toBeVisible();
  expect(escritas).toEqual([]);
  await page.screenshot({ path: "generated-artifacts/colaboradores-cartoes.png" });
});

test("Equipe (Cadastro Interno): abre cartões, ficha e vínculos, mas nenhuma ação grava", async ({ page }) => {
  await abrir(page, TODAS, true, { width: 1365, height: 1000 }, "/cadastros/equipe");
  await expect(page.getByTestId("equipe-aviso-consulta")).toBeVisible();
  await expect(page.getByRole("button", { name: /NOVO PROFISSIONAL/ })).toBeDisabled();
  await expect(page.getByText("Pessoa X Sintética")).toBeVisible();
  // Ativar/desativar bloqueado.
  const chaves = page.locator('[data-testid^="profissional-ativo-"]');
  expect(await chaves.count()).toBeGreaterThan(0);
  for (let i = 0; i < await chaves.count(); i++) await expect(chaves.nth(i)).toBeDisabled();
  // Ficha abre, campos travados, salvar bloqueado.
  await page.getByRole("button", { name: /CONSULTAR/ }).first().click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByText("CONSULTAR PROFISSIONAL")).toBeVisible();
  await expect(dialogo.getByPlaceholder("Nome completo")).toBeDisabled();
  await expect(dialogo.getByRole("button", { name: /SALVAR|CADASTRAR/ })).toBeDisabled();
  await dialogo.getByRole("button", { name: "FECHAR" }).click();
  // Vínculos abrem, ações bloqueadas.
  await page.getByTitle("Vínculos com clínicas e agendas").first().click();
  const vinc = page.getByRole("dialog");
  await expect(vinc.getByText(/VÍNCULOS —/)).toBeVisible();
  await expect(vinc.getByRole("button", { name: /VINCULAR|DESVINCULAR/ }).first()).toBeDisabled();
  expect(escritas).toEqual([]);
  await page.screenshot({ path: "generated-artifacts/equipe-consulta.png" });
});

test("busca: parcial, sem acento e em maiúsculas abre as clínicas, mostra resultados e avisa onde não há", async ({ page }) => {
  await abrir(page, TODAS, true);
  // Sem busca, as clínicas começam fechadas.
  await expect(page.getByTestId(`painel-clinica-${A}-toggle`)).toHaveAttribute("aria-expanded", "false");
  await campoBusca(page).fill("SINTETICA");
  await campoBusca(page).press("Escape");
  // Pessoa X está em A e B: ambas abrem; C (sem ninguém) também abre e explica.
  await expect(page.getByTestId("resultado-busca")).toContainText("colaborador");
  for (const id of [A, B, C]) await expect(page.getByTestId(`painel-clinica-${id}-toggle`)).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${B}-26`)).toBeVisible();
  await expect(page.getByTestId(`vazia-${C}`)).toBeVisible();
  // Parcial curto.
  await campoBusca(page).fill("pess");
  await expect(page.getByRole("button", { name: /Pessoa X/ }).first()).toBeVisible();
  // Lista suspensa do seletor mostra a pessoa uma vez, com as clínicas onde atua.
  const lista = page.getByRole("button", { name: /Pessoa X/ });
  await expect(lista.first()).toContainText(NOMES[A]);
  await expect(lista.first()).toContainText(NOMES[B]);
  await expect(campoBusca(page)).toHaveCSS("color", /rgb\((?!255, 255, 255)/);
  await page.screenshot({ path: "generated-artifacts/busca-colaboradores.png" });
  // Escolher na lista filtra exatamente aquela pessoa.
  await lista.first().click();
  await expect(page.getByTestId("resultado-busca")).toContainText("Pessoa X");
  await expect(page.getByTestId(`cartao-${A}-27`)).toHaveCount(0);
  // Zero resultado.
  await page.getByTestId("busca-limpar").click();
  await campoBusca(page).fill("zzzz");
  await campoBusca(page).press("Escape");
  await expect(page.getByTestId("resultado-busca")).toContainText("Nenhum colaborador encontrado");
  await expect(page.getByTestId(`vazia-${A}`)).toContainText("Nenhum resultado nesta clínica");
  // Limpar devolve tudo e fecha de novo as clínicas.
  await page.getByTestId("busca-limpar").click();
  await expect(page.getByTestId("resultado-busca")).toHaveCount(0);
  await expect(campoBusca(page)).toHaveValue("");
  await expect(page.getByTestId(`painel-clinica-${A}-toggle`)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId(`contagem-${A}`)).toHaveText("3 pessoas");
});

test("busca respeita filtros de clínica e situação e o acesso da clínica própria", async ({ page }) => {
  await abrir(page, TODAS, true);
  await page.getByTestId("situacao-inativos").click();
  await campoBusca(page).fill("pessoa");
  await campoBusca(page).press("Escape");
  await expect(page.getByTestId(`cartao-${A}-27`)).toBeVisible();
  await expect(page.getByTestId(`cartao-${A}-26`)).toHaveCount(0);
  await page.getByTestId("situacao-todos").click();
  await page.getByTestId("filtro-clinica").click();
  await page.getByRole("option", { name: NOMES[B] }).click();
  await campoBusca(page).fill("pessoa");
  await campoBusca(page).press("Escape");
  await expect(page.getByTestId(`cartao-${B}-26`)).toBeVisible();
  await expect(page.getByTestId(`painel-clinica-${A}`)).toHaveCount(0);
});

test("administrador de clínica: a busca só enxerga o que o servidor autorizou", async ({ page }) => {
  await abrir(page, SO_A, false);
  await campoBusca(page).fill("pessoa");
  await expect(page.getByTestId(`cartao-${A}-26`)).toBeVisible();
  await expect(page.getByTestId(`painel-clinica-${B}`)).toHaveCount(0);
  await campoBusca(page).focus();
  await expect(page.getByRole("button", { name: /Pessoa Y/ })).toHaveCount(0);
});
