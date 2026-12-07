/**
 * Rodar antes:
 * pnpm --filter @workspace/api-server exec vitest run src/tests/cadernos-entrega-cockpit-postgres.test.ts --maxWorkers=1
 *
 * A integração grava o contrato real em PostgreSQL descartável. Aqui isolamos
 * a renderização do Cockpit atual, sem login/contato de pessoas reais.
 */
import { test, expect, type Page } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";

const output = "generated-artifacts/cadernos-entrega";
const clients = [
  { id: 10, name: "Cliente Sintético A", empresaId: 5, locationId: 8, status: "active", email: "cliente@example.test", phone: "11900000000", photoUrl: null },
  { id: 11, name: "Cliente Sintético B", empresaId: 5, locationId: 8, status: "active", email: "outro@example.test", phone: null, photoUrl: null },
];

async function isolate(page: Page, control = { fail: false, delay: false }) {
  const { cadernos } = JSON.parse(readFileSync(`${output}/emitidos.json`, "utf8"));
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "isolated-ui-token");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 1, name: "Médico Sintético", role: "executor" }));
  });
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({
      status, contentType: "application/json", body: JSON.stringify(body),
    });
    if (url.pathname === "/api/collaborator/me")
      return json({ professional: { id: 1, name: "Médico Sintético", role: "executor" } });
    if (url.pathname === "/api/clients") return json(clients);
    if (/\/fotos-corpo$/.test(url.pathname)) return json({ angulos: [], series: [] });
    if (/^\/api\/clients\/\d+$/.test(url.pathname))
      return json(clients.find(c => c.id === Number(url.pathname.split("/").at(-1))));
    if (/^\/api\/clinical-context\/\d+$/.test(url.pathname))
      return json({
        client: clients.find(c => c.id === Number(url.pathname.split("/").at(-1))),
        professional: { id: 1, name: "Médico Sintético", crm: "TESTE", uf: "SP" },
        clinic: { id: 8, empresaId: 5, name: "Clínica Sintética A" },
        canPrescribe: true, canRequestExams: true, issue: null,
      });
    if (url.pathname === "/api/assinaturas/solicitacoes-entrega") {
      if (control.delay) await new Promise(resolve => setTimeout(resolve, 800));
      if (control.fail) return json({ error: "erro_cadernos_entrega" }, 503);
      return json({ cadernos: url.searchParams.get("pacienteId") === "10" ? cadernos : [] });
    }
    if (url.pathname === "/api/assinaturas/timeline") return json({ itens: [] });
    return json([]);
  });
  return cadernos;
}

test("mostra título, ENVIADO e data do registro persistido nos dois temas e tamanhos", async ({ page }) => {
  const cadernos = await isolate(page);
  expect(cadernos.length).toBeGreaterThan(0);
  // Browser em Tóquio: a data do painel precisa continuar sendo a de Brasília.
  await page.goto("/cockpit/10/documentos");
  const section = page.getByRole("region", { name: "Cadernos da Entrega", exact: true });
  await expect(section).toBeVisible();
  for (const caderno of cadernos) {
    const row = section.getByRole("listitem").filter({ hasText: caderno.titulo });
    await expect(row).toContainText("ENVIADO");
    const date = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo",
    }).format(new Date(caderno.enviadoEm));
    await expect(row).toContainText(`Enviado ${date}`);
  }
  mkdirSync(output, { recursive: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["claro", "escuro"]) {
      const toggle = page.getByRole("button", { name: `Mudar para tema ${theme}` });
      if (await toggle.count()) await toggle.click();
      await expect(section).toBeVisible();
      await section.scrollIntoViewIfNeeded();
      await section.screenshot({ path: `${output}/${width}-${theme}.jpg` });
      const box = await section.boundingBox();
      expect(box!.width).toBeLessThanOrEqual(width);
    }
  }
  await page.reload();
  await expect(section.getByText("ENVIADO", { exact: true })).toHaveCount(cadernos.length);
});

test("erro de consulta não aparece como lista vazia e permite tentar novamente", async ({ page }) => {
  const control = { fail: true, delay: false };
  const cadernos = await isolate(page, control);
  await page.goto("/cockpit/10/documentos");
  const section = page.getByRole("region", { name: "Cadernos da Entrega", exact: true });
  await expect(section.getByRole("alert")).toContainText("Não foi possível carregar");
  await expect(section.getByText("Nenhum caderno", { exact: false })).toHaveCount(0);
  control.fail = false;
  await section.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(section.getByText("ENVIADO", { exact: true })).toHaveCount(cadernos.length);
});

test("atualiza manualmente e não conserva cadernos ao trocar de cliente", async ({ page }) => {
  const control = { fail: false, delay: false };
  await isolate(page, control);
  await page.goto("/cockpit/10/documentos");
  const section = page.getByRole("region", { name: "Cadernos da Entrega", exact: true });
  await expect(section.getByText("ENVIADO", { exact: true }).first()).toBeVisible();
  control.delay = true;
  await section.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(section.getByRole("button", { name: "Atualizar", exact: true })).toBeDisabled();
  await page.goto("/cockpit/11/documentos");
  await expect(section).toContainText("Nenhum caderno de entrega encontrado para este cliente.");
  await expect(section.getByText("ENVIADO", { exact: true })).toHaveCount(0);
});

test.use({ timezoneId: "Asia/Tokyo" });
