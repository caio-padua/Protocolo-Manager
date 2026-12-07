import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  for (const dark of [false, true]) {
    test(`aviso de cadastro ausente em ${width}px, escuro=${dark}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.route("**/api/**", route => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/protocols/123/emit-document") {
          return route.fulfill({ json: {
            emailSent: false, emailError: "Cliente sem e-mail cadastrado.",
            driveUploaded: true, rasFapGenerated: true,
          } });
        }
        if (path === "/api/protocols/123") {
          return route.fulfill({ json: {
            id: 123, clientId: 123, clientName: "CLIENTE SINTÉTICO", clientCpf: "",
            title: "PROTOCOLO SINTÉTICO", status: "suggested", totalSessions: 0,
            completedSessions: 0, totalValue: 0, startDate: "2026-12-07",
            createdAt: "2026-12-07T12:00:00Z", items: [], sessions: [], emissoes: [],
          } });
        }
        return route.fulfill({ json: { items: [] } });
      });
      await page.goto("/protocols/123");
      await page.evaluate(value => document.documentElement.classList.toggle("dark", value), dark);
      await page.getByRole("button", { name: "Emitir ao Paciente", exact: true }).click();
      await page.getByRole("button", { name: "Confirmar", exact: true }).click();
      const title = page.getByText("E-mail não enviado — falta cadastrar o endereço", { exact: true });
      await expect(title).toBeVisible();
      const warning = title.locator("xpath=../..");
      await expect(warning.getByText(/Cadastre o e-mail no cadastro do cliente/)).toBeVisible();
      await expect(warning).toHaveClass(/border-amber-500/);
      const box = await warning.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      await expect(page.getByRole("button", { name: "Emitir ao Paciente", exact: true })).toBeEnabled();
    });
  }
}
