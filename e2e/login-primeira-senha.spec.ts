import { test, expect } from "@playwright/test";

test("login com senha provisoria mostra a troca obrigatoria e entra apos salvar", async ({ page }) => {
  await page.route("**/api/collaborator/login", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ mustChangePassword: true }) }),
  );
  let enviado: Record<string, string> | null = null;
  await page.route("**/api/collaborator/first-password", (r) => {
    enviado = r.request().postDataJSON();
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ token: "t", professional: { id: 1, name: "Teste Sintetico", role: "medico" } }),
    });
  });
  await page.goto("/login");
  await page.getByTestId("input-username").fill("teste@sintetico.com.br");
  await page.getByTestId("input-password").fill("Sintetico1234@");
  await page.getByTestId("button-entrar").click();
  const form = page.getByTestId("form-primeira-senha");
  await expect(form).toBeVisible();
  await page.screenshot({ path: "test-results/primeira-senha.png" });
  await form.getByLabel("Nova senha", { exact: true }).fill("fracasenha1!");
  await form.getByLabel("Confirmar nova senha").fill("fracasenha1!");
  await form.getByRole("button", { name: "Salvar senha" }).click();
  await expect(form.getByRole("alert")).toBeVisible();
  expect(enviado).toBeNull();
  await form.getByLabel("Nova senha", { exact: true }).fill("Definitiva#2026");
  await form.getByLabel("Confirmar nova senha").fill("Definitiva#2026");
  await form.getByRole("button", { name: "Salvar senha" }).click();
  await expect.poll(() => enviado?.newPassword).toBe("Definitiva#2026");
  expect(enviado?.currentPassword).toBe("Sintetico1234@");
});
