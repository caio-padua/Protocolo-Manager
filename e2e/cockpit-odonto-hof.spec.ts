import { expect, test, type Page } from "@playwright/test";

// Dados SINTÉTICOS: clínica e cliente fictícios; nenhuma imagem real. PNG de 1 pixel gerado em memória.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function preparar(page: Page, categoria: string, especialidades: string[], escuro = false) {
  await page.addInitScript((dark) => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
    if (dark) { localStorage.setItem("paxter.cockpit.theme", "dark"); }
  }, escuro);
  const cliente = {
    id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET" && /odonto|hof|exame|foto/i.test(r.url())) posts.push(r.url()); });
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: categoria, nome: categoria, especialidades } } });
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
  return posts;
}

test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1366, height: 900 } });

test("HOF: terceiro botão vira Antes e Depois e compara duas imagens locais", async ({ page }) => {
  const posts = await preparar(page, "odontologia", ["harmonizacao-orofacial-hof"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  const regua = page.getByTestId("odonto-regua");
  await expect(regua.getByTestId("odonto-grupo-hof")).toContainText("HOF — ANTES E DEPOIS", { timeout: 90_000 });
  await expect(regua.locator("button")).toHaveCount(3);
  await expect(regua.getByTestId("odonto-grupo-avaliacao")).toBeVisible();
  await expect(regua.getByTestId("odonto-grupo-odontograma")).toBeVisible();
  await expect(regua.getByTestId("odonto-grupo-plano")).toHaveCount(0);
  await page.screenshot({ path: "generated-artifacts/hof-regua.png" });
  await regua.getByTestId("odonto-grupo-hof").click();
  const tela = page.getByTestId("hof-antes-depois");
  await expect(tela.getByTestId("hof-vazio-antes")).toContainText("Nenhuma imagem de antes");
  await expect(tela.getByTestId("hof-vazio-depois")).toContainText("Nenhuma imagem de depois");
  await page.screenshot({ path: "generated-artifacts/hof-vazio.png" });
  await tela.getByTestId("hof-input-antes").setInputFiles({ name: "antes.png", mimeType: "image/png", buffer: PNG });
  await tela.getByTestId("hof-input-depois").setInputFiles({ name: "depois.png", mimeType: "image/png", buffer: PNG });
  await expect(tela.getByTestId("hof-imagem-antes")).toBeVisible();
  await expect(tela.getByTestId("hof-imagem-depois")).toBeVisible();
  const a = (await tela.getByTestId("hof-antes").boundingBox())!, d = (await tela.getByTestId("hof-depois").boundingBox())!;
  expect(d.x).toBeGreaterThan(a.x + a.width - 2); // lado a lado
  expect(Math.abs(d.y - a.y)).toBeLessThan(2);
  await tela.getByTestId("hof-input-antes").setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(tela.getByTestId("hof-erro")).toContainText("não é uma imagem");
  await page.screenshot({ path: "generated-artifacts/hof-comparando.png" });
  expect(posts).toEqual([]); // nada enviado
});

test("Odontologia sem HOF mantém o terceiro botão atual", async ({ page }) => {
  await preparar(page, "odontologia", ["estetica-dental"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  const regua = page.getByTestId("odonto-regua");
  await expect(regua.getByTestId("odonto-grupo-plano")).toContainText("PLANO DE TRATAMENTO", { timeout: 90_000 });
  await expect(regua.getByTestId("odonto-grupo-hof")).toHaveCount(0);
  await expect(regua.locator("button")).toHaveCount(3);
});

test("Medicina não mostra o andar odontológico nem HOF", async ({ page }) => {
  await preparar(page, "medicina", ["harmonizacao-orofacial-hof"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("cockpit-tabs").or(page.locator("main")).first()).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
  await expect(page.getByTestId("odonto-grupo-hof")).toHaveCount(0);
});

test("HOF no tema escuro", async ({ page }) => {
  await preparar(page, "odontologia", ["harmonizacao-orofacial-hof"], true);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-hof").click({ timeout: 90_000 });
  await expect(page.getByTestId("hof-antes-depois")).toBeVisible();
  await page.screenshot({ path: "generated-artifacts/hof-escuro.png" });
});
