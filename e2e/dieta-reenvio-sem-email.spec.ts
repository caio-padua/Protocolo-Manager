import { test, expect } from "@playwright/test";

// Verificação da tela real com fronteiras externas interceptadas.
// Nenhum paciente, banco compartilhado ou serviço de e-mail é usado.
for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "celular", width: 390, height: 844 },
]) {
  for (const theme of ["light", "dark"]) {
    test(`plano sem e-mail permite corrigir e confirmar (${viewport.name}, ${theme})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(() => {
        localStorage.setItem("padcom_collab_token", "e2e-synthetic-token");
        localStorage.setItem("padcom_collab_prof", JSON.stringify({
          id: 41, name: "Medico Sintetico", role: "medico",
        }));
      });
      const browserErrors: string[] = [];
      page.on("pageerror", (error) => browserErrors.push(error.message));
      const requests: unknown[] = [];
      let historyReads = 0;
      let plan = {
        id: 901, clienteId: 42, nomePaciente: "Cliente Sintetico",
        professionalId: 41, locationId: 31, objetivo: "Manutenção",
        estrategia: "Personalizada", caloriasAlvo: 2200, pesoKg: 70,
        alturaCm: 170, emailDestino: null as string | null,
        emailEnviado: false, emailStatus: "not_sent",
        emailEnviadoPor: null as number | null, emailEnviadoEm: null as string | null,
        pdfBytes: 1234, emitidoEm: "2026-12-01T12:00:00Z",
        temPdf: true, pdfExpirado: false,
      };
      await page.route("**/api/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (value: unknown) => route.fulfill({
          status: 200, contentType: "application/json", body: JSON.stringify(value),
        });
        if (path === "/api/collaborator/me") {
          return json({ professional: { id: 41, name: "Medico Sintetico", role: "medico" } });
        }
        if (path === "/api/clients") return json([{
          id: 42, name: "Cliente Sintetico", email: null, cpf: null,
          phone: null, photoUrl: null,
        }]);
        if (path === "/api/dieta/planos-emitidos") {
          historyReads++;
          return json([plan]);
        }
        if (path === "/api/dieta/planos-emitidos/901/reenviar") {
          expect(request.method()).toBe("POST");
          expect(request.headers().authorization).toBe("Bearer e2e-synthetic-token");
          const body = request.postDataJSON();
          requests.push(body);
          expect(body).toEqual({ clientId: 42, email: "destino@example.invalid" });
          plan = {
            ...plan, emailDestino: body.email, emailEnviado: true,
            emailStatus: "sent", emailEnviadoPor: 41,
            emailEnviadoEm: "2026-12-01T12:05:00Z",
          };
          return json({ ok: true, emailDestino: body.email, email: { success: true } });
        }
        return json([]);
      });

      await page.goto("/dieta");
      await page.evaluate((theme) => {
        document.documentElement.classList.toggle("dark", theme === "dark");
      }, theme);
      await page.getByRole("tab", { name: "Histórico de Planos" }).click();
      await page.getByRole("button", { name: /Selecionar cliente/ }).click();
      await page.getByText("Cliente Sintetico", { exact: true }).click();

      const card = page.locator(".divide-y > div").filter({
        has: page.getByText("#901", { exact: true }),
      });
      await expect(card.getByText("Sem e-mail", { exact: true })).toBeVisible();
      await card.getByRole("button", { name: "Reenviar", exact: true }).click();
      const input = card.locator('input[type="email"]');
      const confirm = card.getByRole("button", { name: "Confirmar envio", exact: true });
      const warning = card.getByText("Informe um e-mail válido antes de confirmar o envio.", { exact: true });
      await expect(input).toHaveValue("");
      await confirm.click();
      await expect(warning).toBeVisible();
      expect(requests).toEqual([]);
      await expect(confirm).toBeEnabled();
      await card.screenshot({
        path: `generated-artifacts/dieta-reenvio-vazio-${viewport.name}-${theme}.png`,
      });

      await input.fill("destino@example.invalid");
      await expect(warning).toHaveCount(0);
      await confirm.click();
      await expect(card.getByText("E-mail enviado", { exact: true })).toBeVisible();
      await expect(card.getByText("destino@example.invalid", { exact: false })).toBeVisible();
      await expect(card.getByText("Sem e-mail", { exact: true })).toHaveCount(0);
      await expect(input).toHaveCount(0);
      await expect(page.getByText("E-mail reenviado", { exact: true }).first()).toBeVisible();
      expect(requests).toEqual([{ clientId: 42, email: "destino@example.invalid" }]);
      expect(historyReads).toBeGreaterThanOrEqual(2);
      expect(browserErrors).toEqual([]);
      await card.screenshot({
        path: `generated-artifacts/dieta-reenvio-enviado-${viewport.name}-${theme}.png`,
      });
    });
  }
}
