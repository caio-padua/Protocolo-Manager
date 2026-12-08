import { test, expect } from "@playwright/test";

test("o painel mostra a ausência do certificado e atualiza ao re-verificar", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "teste-certificado-saude");
    localStorage.setItem(
      "padcom_collab_prof",
      JSON.stringify({ id: 41, name: "Médico sintético", role: "medico" }),
    );
  });

  let healthChecks = 0;
  let allowHealthyResponse = false;
  let failWithNetwork = false;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (body: unknown, status = 200) => route.fulfill({ status, json: body });

    if (path === "/api/collaborator/me") {
      return reply({
        professional: {
          id: 41,
          name: "Médico sintético",
          role: "medico",
          category: "medico",
          isPlatformOwner: true,
        },
      });
    }
    if (path === "/api/settings/certificate") {
      return reply({ isSet: false, hasPassword: false, fileName: null, cpf: null, updatedAt: null });
    }
    if (path === "/api/protocols/carta-pdf-certcheck") {
      healthChecks += 1;
      if (failWithNetwork) return route.abort();
      if (!allowHealthyResponse) {
        return reply({
          ok: false,
          state: "unavailable",
          message: "Certificado não configurado ou senha incorreta.",
          details: "Nenhum certificado A1 foi localizado. Envie um arquivo .pfx/.p12.",
        }, 503);
      }
      return reply({
        ok: true,
        state: "valid",
        message: "Certificado global válido; assinatura digital disponível.",
        cert: {
          issuer: "Autoridade de teste",
          serial: "123",
          validFrom: "2025-01-01T00:00:00.000Z",
          validTo: "2027-01-01T00:00:00.000Z",
        },
      });
    }
    return reply([]);
  });

  await page.goto("/configuracoes/certificados", { waitUntil: "domcontentloaded" });

  const card = page.locator(".panel-3d-sub").filter({
    hasText: "Assinatura PAdES — Verificação Ao Vivo",
  });
  await expect(card.getByText("Cert não configurado", { exact: true })).toBeVisible();
  await expect(card).toContainText("Certificado não configurado ou senha incorreta.");
  await expect(card).toContainText("Nenhum certificado A1 foi localizado.");
  await expect(card.locator(".paxter-led")).toHaveClass(/paxter-led-red/);
  await expect(card.getByText("Cert não configurado", { exact: true })).toHaveClass(/text-rose-700/);

  await page.setViewportSize({ width: 402, height: 874 });
  await expect(card.getByText("Cert não configurado", { exact: true })).toBeVisible();
  const mobileCard = await card.boundingBox();
  expect(mobileCard).not.toBeNull();
  expect(mobileCard!.x + mobileCard!.width).toBeLessThanOrEqual(402);

  await page.setViewportSize({ width: 1280, height: 720 });
  const previousChecks = healthChecks;
  allowHealthyResponse = true;
  await card.getByRole("button", { name: "Tentar novamente" }).click();
  await expect.poll(() => healthChecks).toBeGreaterThan(previousChecks);
  await expect(card.getByText("Cert ICP-Brasil: OK", { exact: true })).toBeVisible();
  await expect(card).toContainText("Certificado global válido; assinatura digital disponível.");

  const successfulChecks = healthChecks;
  failWithNetwork = true;
  await card.getByRole("button", { name: "Re-verificar" }).click();
  await expect.poll(() => healthChecks).toBeGreaterThan(successfulChecks);
  await expect(card.getByText("Verificação indisponível", { exact: true })).toBeVisible();
  await expect(card.getByText("Cert ICP-Brasil: OK", { exact: true })).toHaveCount(0);
  await expect(card.locator(".paxter-led")).toHaveClass(/paxter-led-red/);
});
