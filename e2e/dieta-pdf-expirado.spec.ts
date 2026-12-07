import { test, expect } from "@playwright/test";

// A API e o storage reais têm testes próprios. Aqui só dados sintéticos;
// nenhuma chamada de download/reenvio pode escapar para o servidor.
for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "celular", width: 390, height: 844 },
]) {
  for (const theme of ["light", "dark"]) {
    test(`histórico preserva plano expirado sem ações (${viewport.name}, ${theme})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((theme) => {
        localStorage.setItem("padcom_collab_token", "e2e-synthetic-token");
        localStorage.setItem("padcom_collab_prof", JSON.stringify({
          id: 41, name: "Medico Sintetico", role: "medico",
        }));
        localStorage.setItem("paxter.theme", theme);
      }, theme);

      const forbiddenRequests: string[] = [];
      const browserErrors: string[] = [];
      page.on("pageerror", (error) => browserErrors.push(error.message));
      const basePlan = {
        clienteId: 42, nomePaciente: "Cliente Sintetico",
        professionalId: 41, locationId: 31,
        objetivo: "Manutenção", estrategia: "Personalizada",
        caloriasAlvo: 2200, pesoKg: 70, alturaCm: 170,
        emailDestino: "cliente@example.invalid",
        emailEnviado: true, emailStatus: "sent",
        emailEnviadoPor: 41, emailEnviadoEm: null, pdfBytes: 1234,
        emitidoEm: "2025-01-01T12:00:00Z",
      };
      await page.route("**/api/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (value: unknown) => route.fulfill({
          status: 200, contentType: "application/json", body: JSON.stringify(value),
        });
        if (/\/planos-emitidos\/\d+\/(pdf|reenviar)$/.test(path)) {
          forbiddenRequests.push(path);
          return route.abort();
        }
        if (path === "/api/collaborator/me") {
          return json({ professional: { id: 41, name: "Medico Sintetico", role: "medico" } });
        }
        if (path === "/api/clients") return json([{
          id: 42, name: "Cliente Sintetico", cpf: null, phone: null, photoUrl: null,
        }]);
        if (path === "/api/dieta/planos-emitidos") return json([
          { ...basePlan, id: 901, temPdf: false, pdfExpirado: true },
          { ...basePlan, id: 902, temPdf: true, pdfExpirado: false },
          { ...basePlan, id: 903, temPdf: false, pdfExpirado: false },
        ]);
        return json([]);
      });

      await page.goto("/dieta");
      // A tela usa os tokens globais .dark, sem seletor próprio de tema.
      // Exercita esses tokens explicitamente; localStorage sozinho não os aplica.
      await page.evaluate((theme) => {
        document.documentElement.classList.toggle("dark", theme === "dark");
      }, theme);
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
      await page.getByRole("tab", { name: "Histórico de Planos" }).click();
      await page.getByRole("button", { name: /Selecionar cliente/ }).click();
      await page.getByText("Cliente Sintetico", { exact: true }).click();

      // Cada cartão mantém seus dados e a disponibilidade correta de ações.
      const card = (id: number) => page.locator(".divide-y > div").filter({
        has: page.getByText(`#${id}`, { exact: true }),
      });
      const expired = card(901);
      await expect(expired.getByText("PDF expirado", { exact: true })).toBeVisible();
      await expect(expired.getByText("Manutenção", { exact: false })).toBeVisible();
      await expect(expired.getByText("cliente@example.invalid", { exact: false })).toBeVisible();
      await expect(expired.getByRole("button")).toHaveCount(0);
      await expect(expired.locator("a")).toHaveCount(0);

      const available = card(902);
      await expect(available.getByRole("button", { name: "Baixar PDF" })).toBeVisible();
      await expect(available.getByRole("button", { name: "Reenviar", exact: true })).toBeVisible();
      await expect(available.getByText("PDF expirado", { exact: true })).toHaveCount(0);

      const unavailable = card(903);
      await expect(unavailable.getByText("PDF indisponível", { exact: true })).toBeVisible();
      await expect(unavailable.getByRole("button")).toHaveCount(0);
      expect(forbiddenRequests).toEqual([]);
      expect(browserErrors).toEqual([]);
      await expired.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `generated-artifacts/dieta-pdf-expirado-${viewport.name}-${theme}.png`,
        fullPage: true,
      });
    });
  }
}
