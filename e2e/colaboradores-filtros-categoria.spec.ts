/**
 * Colaboradores x Clínicas — filtros por categoria/especialidade da EMPRESA, grupos no dropdown e foto no seletor. Interface com rotas simuladas e dados 100% sintéticos, no formato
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
const X = pessoa(26, "Pessoa X Sintética", { photoUrl: "/api/storage/objects/foto-sintetica.png" });
const Y = pessoa(27, "Pessoa Y Sintética", { active: false });
const ADM = pessoa(28, "Admin Sintético", { category: "administrador_clinica", areaId: null, areaName: null });
const CAT = {
  med: { slug: "medicina", nome: "Medicina", especialidades: [{ slug: "medicina-integrativa", nome: "Medicina Integrativa" }] },
  odo: { slug: "odontologia", nome: "Odontologia", especialidades: [{ slug: "estetica-dental", nome: "Estética Dental" }] },
  odoImpl: { slug: "odontologia", nome: "Odontologia", especialidades: [{ slug: "implantodontia", nome: "Implantodontia" }] },
};
const CATALOGO = [
  { id: 1, slug: "medicina", nome: "Medicina", especialidades: [{ id: 11, slug: "medicina-integrativa", nome: "Medicina Integrativa" }, { id: 12, slug: "dermatologia", nome: "Dermatologia" }] },
  { id: 2, slug: "odontologia", nome: "Odontologia", especialidades: [{ id: 21, slug: "estetica-dental", nome: "Estética Dental" }, { id: 22, slug: "implantodontia", nome: "Implantodontia" }] },
];
const clinica = (id: number, profissionais: any[], categorias: any[] = []) => ({
  categorias,
  id, nome: NOMES[id], status: "ATIVO", ativa: true, total: profissionais.length, ativos: profissionais.filter((p) => p.active).length,
  profissionais: profissionais.map((p) => ({ ...p, vinculosNaClinica: ["origem"] })),
});

const DADOS = {
  // A: multicategoria (Medicina Integrativa + Odontologia Estética Dental). B: só Odontologia Implantodontia. C: sem categoria.
  clinicas: [clinica(A, [X, Y], [CAT.med, CAT.odo]), clinica(B, [X], [CAT.odoImpl]), clinica(C, [ADM])],
  totalGlobalPessoas: 3, escopo: "todas", catalogo: CATALOGO,
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const EVID = "generated-artifacts/colaboradores-filtros";

async function abrir(page: Page, viewport = { width: 1365, height: 900 }) {
  await page.setViewportSize(viewport);
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 6, name: "Sessão sintética", role: "medico" }));
    sessionStorage.removeItem("padcom_colaboradores_filtros");
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p.startsWith("/api/storage/objects/")) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    if (req.method() !== "GET") return json(route, { ok: true });
    if (p === "/api/collaborator/me") return json(route, { professional: { id: 6, name: "Sessão sintética", isPlatformOwner: true } });
    if (p === "/api/professionals/por-clinica") return json(route, DADOS);
    if (p === "/api/professionals") return json(route, [X, Y]);
    return json(route, []);
  });
  await page.goto("/professionals");
  await expect(page.getByTestId("colaboradores-clinicas")).toBeVisible({ timeout: 30000 });
}
const busca = (page: Page) => page.getByTestId("filtro-busca-seletor").locator("input:visible");
const escolher = async (page: Page, id: string, nome: string) => {
  await page.getByTestId(id).click();
  await page.getByRole("option", { name: nome }).first().click();
};

test("seletor de pessoa: foto na lista e depois da seleção; sem foto mostra iniciais; limpar volta", async ({ page }) => {
  await abrir(page);
  await busca(page).click();
  await expect(page.locator('img[src*="foto-sintetica.png"]').first()).toBeVisible();
  await busca(page).fill("pessoa y");
  await page.getByRole("button", { name: /Pessoa Y/ }).first().click();
  await expect(page.getByTestId("seletor-selecionado-nome")).toContainText("Pessoa Y");
  await expect(page.getByTestId("seletor-selecionado-avatar")).toContainText("PS"); // sem foto: iniciais do nome
  await page.getByTestId("seletor-limpar").click();
  await busca(page).fill("pessoa x");
  await page.getByRole("button", { name: /Pessoa X/ }).first().click();
  await expect(page.getByTestId("seletor-selecionado-avatar").locator("img")).toBeVisible(); // com foto
  await page.screenshot({ path: `${EVID}/desktop-selecionado-com-foto.png` });
  await page.getByTestId("seletor-limpar").click();
  await expect(page.getByTestId("seletor-selecionado-nome")).toHaveCount(0);
});

test("dropdown de clínicas agrupa por categoria real; multicategoria aparece em cada grupo; não classificada tem grupo próprio", async ({ page }) => {
  await abrir(page);
  await page.getByTestId("filtro-clinica").click();
  await expect(page.getByTestId("grupo-clinica-medicina")).toContainText(NOMES[A]);
  await expect(page.getByTestId("grupo-clinica-odontologia")).toContainText(NOMES[A]);
  await expect(page.getByTestId("grupo-clinica-odontologia")).toContainText(NOMES[B]);
  await expect(page.getByTestId("grupo-clinica-medicina")).not.toContainText(NOMES[B]);
  await expect(page.getByTestId("grupo-clinica-__sem_categoria")).toContainText(NOMES[C]);
  await page.screenshot({ path: `${EVID}/desktop-dropdown-clinicas.png` });
  await page.keyboard.press("Escape");
});

test("categoria > especialidade encadeadas, combinam com situação e clínica; multicategoria não duplica; limpar", async ({ page }) => {
  await abrir(page);
  await expect(page.getByTestId("filtro-especialidade")).toBeDisabled();
  await escolher(page, "filtro-categoria", "Odontologia");
  // Odontologia: A e B; C (sem categoria) some.
  await expect(page.getByTestId(`painel-clinica-${A}`)).toHaveCount(1);
  await expect(page.getByTestId(`painel-clinica-${B}`)).toHaveCount(1);
  await expect(page.getByTestId(`painel-clinica-${C}`)).toHaveCount(0);
  await escolher(page, "filtro-especialidade", "Estética Dental");
  await expect(page.getByTestId(`painel-clinica-${A}`)).toHaveCount(1);
  await expect(page.getByTestId(`painel-clinica-${B}`)).toHaveCount(0);
  // Só aparecem clínicas que têm a especialidade; o dropdown de clínicas respeita o filtro.
  await page.getByTestId("filtro-clinica").click();
  await expect(page.getByRole("option", { name: NOMES[B] })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // Combina com situação: inativos na clínica A = só Pessoa Y.
  await page.getByTestId("situacao-inativos").click();
  await page.getByTestId(`painel-clinica-${A}-toggle`).click().catch(() => {});
  await expect(page.getByTestId(`contagem-${A}`)).toContainText("1 de 2");
  await page.screenshot({ path: `${EVID}/desktop-filtros-combinados.png` });
  // Trocar a categoria zera a especialidade.
  await escolher(page, "filtro-categoria", "Medicina");
  await expect(page.getByTestId("filtro-especialidade")).toContainText("Todas as especialidades");
  // Sem categoria.
  await escolher(page, "filtro-categoria", "Sem categoria cadastrada");
  await expect(page.getByTestId(`painel-clinica-${C}`)).toHaveCount(1);
  await expect(page.getByTestId(`painel-clinica-${A}`)).toHaveCount(0);
  await page.getByTestId("filtros-limpar").click();
  await expect(page.getByTestId("filtro-categoria")).toContainText("Todas as categorias");
  await expect(page.getByTestId("filtro-clinica")).toContainText("Todas as clínicas");
  for (const id of [A, B, C]) await expect(page.getByTestId(`painel-clinica-${id}`)).toHaveCount(1);
});

test("celular: filtros empilhados sem rolagem horizontal", async ({ page }) => {
  await abrir(page, { width: 390, height: 844 });
  const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(largura).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${EVID}/celular-filtros.png`, fullPage: false });
});
