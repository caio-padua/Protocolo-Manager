import { expect, test, type Page } from "@playwright/test";

// Dados sintéticos: apenas leitura de telas; nenhuma gravação e nenhum envio.
async function entrar(page: Page, request: any, viewport: { width: number; height: number }) {
  const identifier = process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN;
  const password = process.env.PAXTER_OPERATOR_PASSWORD;
  if (!identifier || !password) throw new Error("Credenciais operacionais não configuradas.");
  const login = await request.post("/api/collaborator/login", { data: { identifier, password } });
  expect(login.status()).toBe(200);
  const session = await login.json();
  await page.setViewportSize(viewport);
  await page.addInitScript(({ token, professional }: any) => {
    localStorage.setItem("padcom_collab_token", token);
    localStorage.setItem("padcom_collab_prof", JSON.stringify(professional));
    localStorage.setItem("paxter.sidebar.collapsed", "0");
  }, session);
  await page.goto("/dashboard");
}

test("computador: esfera inteira na borda, entre logotipo e busca; recolher mantém faixa de ícones de 78px", async ({ page, request }) => {
  test.setTimeout(90_000);
  await entrar(page, request, { width: 1366, height: 800 });
  const esfera = page.getByTestId("menu-esfera");
  await expect(esfera).toBeVisible({ timeout: 40_000 });
  const busca = page.getByRole("combobox", { name: "Buscar no menu" });
  const side = page.locator("div.fixed.inset-y-0").first();
  const e = (await esfera.boundingBox())!;
  const b = (await busca.boundingBox())!;
  const s = (await side.boundingBox())!;
  // tamanho 29px (24px +20%)
  expect(Math.round(e.width)).toBe(29);
  // inteira dentro da janela (sem meia-lua)
  expect(e.x).toBeGreaterThanOrEqual(0);
  expect(e.x + e.width).toBeLessThanOrEqual(1366);
  // centro da esfera na borda do menu (metade dentro, metade fora)
  const centro = e.x + e.width / 2;
  expect(Math.abs(centro - (s.x + s.width))).toBeLessThanOrEqual(2);
  // acima da busca (na transição), alinhada na vertical entre logotipo e seletor
  expect(e.y + e.height / 2).toBeLessThanOrEqual(b.y + 2);
  // recolher
  await esfera.click();
  await expect.poll(async () => Math.round((await side.boundingBox())!.width)).toBe(78);
  const e2 = (await esfera.boundingBox())!;
  // continua na transição entre logotipo e busca (acima da lupa), mesmo com o logotipo menor
  const lupa = (await page.getByRole("button", { name: "Buscar no menu" }).boundingBox())!;
  expect(e2.y + e2.height / 2).toBeLessThanOrEqual(lupa.y + 2);
  expect(e2.x + e2.width).toBeLessThanOrEqual(1366);
  // faixa de ícones: lupa compacta presente e rótulos ocultos
  await expect(page.getByRole("button", { name: "Buscar no menu" })).toBeVisible();
  await expect(page.locator("nav").getByText("Dashboard", { exact: true })).toHaveCount(0);
  // expandir de novo
  await esfera.click();
  await expect.poll(async () => Math.round((await side.boundingBox())!.width)).toBe(256);
});

test("celular: sem X ao lado da marca, esfera só com menu aberto e inteira, rodapé do perfil visível", async ({ page, request }) => {
  test.setTimeout(90_000);
  await entrar(page, request, { width: 390, height: 844 });
  const esfera = page.getByTestId("menu-esfera");
  await page.getByRole("button", { name: "Abrir menu", exact: true }).click({ timeout: 40_000 });
  await expect(esfera).toBeVisible();
  const e = (await esfera.boundingBox())!;
  expect(e.x).toBeGreaterThanOrEqual(0);
  expect(e.x + e.width).toBeLessThanOrEqual(390);
  expect(Math.round(e.width)).toBe(29);
  // o X antigo não existe: só um controle "Fechar menu" (a esfera)
  await expect(page.getByRole("button", { name: "Fechar menu" })).toHaveCount(1);
  // rodapé do perfil inteiro dentro da janela (sem faixa fina cortada)
  const conta = page.getByTestId("button-sidebar-account");
  await expect(conta).toBeVisible();
  const c = (await conta.boundingBox())!;
  expect(c.y + c.height).toBeLessThanOrEqual(844);
  expect(c.height).toBeGreaterThanOrEqual(40);
  await page.screenshot({ path: "generated-artifacts/menu-premium-celular-aberto.png" });
  // fechar pela esfera
  await esfera.click();
  await expect(esfera).toBeHidden();
  await page.screenshot({ path: "generated-artifacts/menu-premium-celular-fechado.png" });
});

test("painel de controle: indicadores em duas colunas no celular e quatro no computador", async ({ page, request }) => {
  test.setTimeout(90_000);
  await entrar(page, request, { width: 390, height: 844 });
  const kpis = page.getByTestId("dashboard-kpis");
  await expect(kpis).toBeVisible({ timeout: 40_000 });
  const cards = kpis.locator("> *");
  await expect(cards).toHaveCount(4);
  const a = (await cards.nth(0).boundingBox())!;
  const b = (await cards.nth(1).boundingBox())!;
  const c = (await cards.nth(2).boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(2);
  expect(c.y).toBeGreaterThan(a.y + a.height - 2);
  expect(b.x + b.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "generated-artifacts/painel-premium-celular.png" });
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.waitForTimeout(500);
  const x0 = (await cards.nth(0).boundingBox())!;
  const x3 = (await cards.nth(3).boundingBox())!;
  expect(Math.abs(x0.y - x3.y)).toBeLessThanOrEqual(2);
});
