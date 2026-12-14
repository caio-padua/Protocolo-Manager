import { expect, test } from "@playwright/test";
// Painel "Entrar com" no cadastro do cliente: sessão e API sintéticas, só interface.
test("aba ACESSO do cliente mostra CPF, e-mail e senha", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Sintético", role: "admin" }));
  });
  const cliente = { id: 42, name: "Cliente Sintético", cpf: "52998224725", email: "x@example.invalid", status: "active", empresaId: 5,
    classificacao: "D", plano: "ouro", preferredAgendaResourceIds: [], visitPreferencesRevision: 1, createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z" };
  const acesso = { nome: "Cliente Sintético", loginPorCpf: true, loginPorEmail: false, temCpf: true, temEmail: true, cpfMascarado: "***.982.***-25", emailMascarado: "x@***", temSenha: true };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Sintético", role: "admin", category: "admin", isPlatformOwner: true } });
    if (pathname === "/api/clients/42/acesso-login") return json(acesso);
    if (pathname === "/api/clients/42") return json(cliente);
    if (/clinica/.test(pathname)) return json({ clinicas: [], recursos: [] });
    if (/sexo/.test(pathname)) return json({ historico: [], atual: null });
    return json([]);
  });
  await page.goto("/clients/42/edit", { waitUntil: "domcontentloaded" });
  const aba = page.getByRole("tab", { name: /ACESSO/ });
  await aba.waitFor({ timeout: 90_000 });
  await page.waitForTimeout(3000);
  await aba.click();
  await expect(page.getByTestId("acesso-por-cpf")).toBeChecked();
  await expect(page.getByTestId("acesso-por-email")).not.toBeChecked();
  await expect(page.getByTestId("acesso-senha")).toBeVisible();
});
