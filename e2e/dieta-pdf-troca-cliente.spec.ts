import { test, expect } from "@playwright/test";

// Exercita a tela real com dados sintéticos e API inteiramente interceptada.
// Não gera planos no banco nem envia e-mails.
for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "celular", width: 390, height: 844 },
]) {
  for (const popupBlocked of [false, true]) {
    test(`trocar cliente descarta confirmação pendente (${viewport.name}, popup ${popupBlocked ? "bloqueado" : "aberto"})`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((blocked) => {
        localStorage.setItem("padcom_collab_token", "e2e-synthetic-token");
        localStorage.setItem("padcom_collab_prof", JSON.stringify({
          id: 41, name: "Medico Sintetico", role: "medico",
        }));
        if (blocked) window.open = () => null;
      }, popupBlocked);

      const emissions: unknown[] = [];
      const unexpectedRequests: string[] = [];
      const browserErrors: string[] = [];
      page.on("pageerror", (error) => browserErrors.push(error.message));
      await page.route("**/api/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (data: unknown) => route.fulfill({
          status: 200, contentType: "application/json", body: JSON.stringify(data),
        });
        if (path === "/api/dieta/emitir-pdf" && request.method() === "POST") {
          emissions.push(request.postDataJSON());
          return route.fulfill({
            status: 200,
            contentType: "application/pdf",
            headers: {
              "X-Dieta-Plan-Id": "77",
              "X-Dieta-Email-Target": "cliente-a@example.invalid",
            },
            body: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"),
          });
        }
        // Inclui a rota de envio: qualquer escrita não prevista falha sem
        // alcançar a API real, mesmo que o comportamento da tela regrida.
        if (request.method() !== "GET") {
          unexpectedRequests.push(`${request.method()} ${path}`);
          return route.abort();
        }
        if (path === "/api/collaborator/me") {
          return json({ professional: { id: 41, name: "Medico Sintetico", role: "medico" } });
        }
        if (path === "/api/clients") {
          return json([
            { id: 42, name: "Cliente A Sintetico", email: "cliente-a@example.invalid", cpf: null, phone: null, photoUrl: null },
            { id: 43, name: "Cliente B Sintetico", email: "cliente-b@example.invalid", cpf: null, phone: null, photoUrl: null },
          ]);
        }
        return json([]);
      });

      await page.goto("/dieta");
      await expect(page.getByRole("heading", { name: "Órgão Dieta" })).toBeVisible();
      const clientSelector = page.getByRole("button", { name: "Cliente", exact: true });
      await clientSelector.click();
      await page.getByText(/^Cliente A Sintetico$/i).click();
      await page.getByLabel("Peso (kg)").fill("75");
      await page.getByLabel("Altura (cm)").fill("175");
      await page.getByLabel("Idade", { exact: true }).fill("35");
      await page.locator("label").filter({ hasText: /Enviar por e-mail/ })
        .locator('input[type="checkbox"]').check();

      const generate = page.getByRole("button", { name: /Gerar PDF para Revisão/ });
      await generate.click();
      const confirmation = page.getByRole("button", { name: /Confirmar envio/ });
      await expect(confirmation).toBeVisible();
      // Volta da aba de revisão para a tela: o Radix pausa avisos enquanto
      // a janela está sem foco, mesmo que o Playwright consiga clicar nela.
      await page.bringToFront();
      await expect(page.getByText("Enviar para Cliente A Sintetico?", { exact: true })).toBeVisible();
      await expect(generate).toBeDisabled();
      await expect(page.getByLabel(popupBlocked ? "PDF baixado" : "PDF aberto em nova aba", { exact: true })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("antes-da-troca.png") });

      await clientSelector.click();
      await page.getByText("Cliente B Sintetico", { exact: true }).click();
      // A mudança deve estar refletida no próximo frame, sem aguardar rede,
      // resposta de geração ou expiração do aviso.
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
      expect(await confirmation.count()).toBe(0);
      expect(await page.getByText(/Revisar e confirmar envio/).count()).toBe(0);
      await expect(clientSelector).toContainText("Cliente B Sintetico");
      await expect(generate).toBeEnabled();
      const cancellationToast = page.getByRole("region", { name: "Notifications (F8)" }).getByRole("listitem")
        .filter({ hasText: "Envio pendente cancelado" });
      await expect(cancellationToast).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("depois-da-troca.png") });
      // Deixa o mouse fora do toast para não pausar o timer do Radix.
      await page.mouse.move(viewport.width - 1, viewport.height / 2);
      await expect(cancellationToast).not.toBeVisible({ timeout: 10_000 });

      expect(emissions).toHaveLength(1);
      expect(emissions[0]).toMatchObject({ clientId: 42, enviarEmail: false });
      expect(unexpectedRequests).toEqual([]);
      expect(browserErrors).toEqual([]);
      await testInfo.attach("depois-da-troca", {
        path: testInfo.outputPath("depois-da-troca.png"), contentType: "image/png",
      });
    });
  }
}
