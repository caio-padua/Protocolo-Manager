import { test, expect } from "@playwright/test";

const json = (b: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(b) });

test("Interessados: abas fixas, toggle e etapa sem mover nada", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "e2e-fake-token");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 1, name: "Teste", role: "medico" }));
  });
  await page.route("**/api/collaborator/me", (r) => r.fulfill(json({ professional: { id: 1, name: "Teste", role: "medico" } })));
  await page.route("**/api/vitrine-contatos**", (r) => r.fulfill(json({ contatos: [{ id: 1, nome: "Ana Sintetica", email: "a@x.com", telefone: null, clinica: "Clinica X", especialidade: "Endocrino", volume_protocolos: "1 a 10", necessidade: "Quero conhecer", contatado: false, criado_em: new Date().toISOString() }] })));
  await page.route("**/api/vitrine-convites**", (r) => r.fulfill(json({ convites: [{ id: 2, protocolo: "PXM-ABCD-EFGH", nome: "Bia Sintetica", email: "b@x.com", crm: "12345", uf: "SP", especialidade: "Clinica", cidade: "Sao Paulo", clinica: null, mensagem: null, status: "recebida", criado_em: new Date().toISOString() }] })));
  await page.route("**/api/vitrine-leads**", (r) => r.fulfill(json({ leads: [] })));
  await page.goto("/interessados/candidaturas");
  await expect(page.getByTestId("interessados")).toBeVisible();
  const abas = ["candidaturas", "convites", "demonstracoes"].map((a) => page.getByTestId(`aba-${a}`));
  const caixas = await Promise.all(abas.map((a) => a.boundingBox()));
  expect(new Set(caixas.map((c) => c!.height)).size).toBe(1);
  expect(new Set(caixas.map((c) => c!.y)).size).toBe(1);
  await page.screenshot({ path: "test-results/interessados-candidaturas.png" });
  await abas[1].click();
  await expect(page.getByText("PXM-ABCD-EFGH")).toBeVisible();
  const depois = await Promise.all(abas.map((a) => a.boundingBox()));
  expect(depois.map((c) => [c!.x, c!.y])).toEqual(caixas.map((c) => [c!.x, c!.y]));
  await page.screenshot({ path: "test-results/interessados-convites.png" });
  await abas[2].click();
  await expect(page.getByText("Nenhum interessado nesta lista.")).toBeVisible();
});
