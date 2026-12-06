import { test, expect } from "@playwright/test";

// Limites de estoque dentro do cadastro da substância. Grava +1 no mínimo e devolve o original.
test("cadastro da substancia - minimo e maximo proprios", async ({ page, request }) => {
  test.setTimeout(150_000);
  const identifier = process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN;
  const password = process.env.PAXTER_OPERATOR_PASSWORD;
  if (!identifier || !password) throw new Error("Credenciais operacionais não configuradas.");
  const login = await request.post("/api/collaborator/login", { data: { identifier, password } });
  expect(login.status()).toBe(200);
  const session = await login.json();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(({ token, professional }) => {
    localStorage.setItem("padcom_collab_token", token);
    localStorage.setItem("padcom_collab_prof", JSON.stringify(professional));
  }, session);
  await page.goto("/substances");
  const editar = page.locator('button[aria-controls^="subs-edit-"]').first();
  await editar.click({ timeout: 60_000 });
  const bloco = page.getByTestId("limites-estoque-substancia");
  await bloco.scrollIntoViewIfNeeded({ timeout: 30_000 });
  const min = bloco.getByLabel("Estoque mínimo");
  await expect(min).toBeEnabled({ timeout: 30_000 });
  const antes = await min.inputValue();
  const novo = String(Number(antes) + 1);
  await min.fill(novo);
  let r = page.waitForResponse((x) => x.url().includes("/api/compras/limites/") && x.request().method() === "PUT");
  await bloco.getByRole("button", { name: "Gravar limites" }).click();
  expect((await r).status()).toBe(200);
  await page.screenshot({ path: "/tmp/substancia-limites.png" });
  await min.fill(antes);
  r = page.waitForResponse((x) => x.url().includes("/api/compras/limites/") && x.request().method() === "PUT");
  await bloco.getByRole("button", { name: "Gravar limites" }).click();
  expect((await r).status()).toBe(200);
});
