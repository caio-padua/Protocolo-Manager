import { expect, test, type Page } from "@playwright/test";

async function stubManagerAuthentication(page: Page) {
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/api/collaborator/bootstrap-status") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ needsBootstrap: false, staff: [] }),
      });
      return;
    }
    if (pathname === "/api/healthz") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "ok" }),
      });
      return;
    }
    if (pathname === "/api/collaborator/login") {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ error: "Credenciais inválidas para teste." }),
      });
      return;
    }
    if (pathname === "/api/collaborator/password-recovery/request") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ message: "Pedido de teste recebido." }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubManagerAuthentication(page);
});

test("o botão Sou Paciente abre a área atual do paciente", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("paxmed-professional-login")).toBeVisible();
  await page.getByTestId("button-sou-paciente").click();
  await expect(page).toHaveURL(/\/area$/);
});

test("credencial inválida não abre desafio e a recuperação de senha continua acessível", async ({ page }) => {
  const challenges: string[] = [];
  let authenticationDialogOpened = false;
  page.on("response", (response) => {
    const challenge = response.headers()["www-authenticate"];
    if (challenge) challenges.push(`${new URL(response.url()).pathname}: ${challenge}`);
  });
  page.on("dialog", async (dialog) => {
    authenticationDialogOpened = true;
    await dialog.dismiss();
  });

  await page.goto("/login");
  await page.getByTestId("input-username").fill("medico-sintetico@example.invalid");
  await page.getByTestId("input-password").fill("senha-invalida-sintetica");
  await page.getByTestId("button-entrar").click();
  await expect(page.getByTestId("text-error")).toContainText("Credenciais inválidas para teste.");

  await page.getByText("Esqueci minha senha").click();
  await expect(page.getByRole("heading", { name: "Recuperar acesso" })).toBeVisible();
  await page.getByLabel("E-mail, Cadastro de Pessoas Físicas ou usuário")
    .fill("conta-sintetica@example.invalid");
  await page.getByText("Enviar instruções").click();
  await expect(page.getByRole("status")).toContainText("Pedido de teste recebido.");

  expect(challenges).toEqual([]);
  expect(authenticationDialogOpened).toBe(false);
});
