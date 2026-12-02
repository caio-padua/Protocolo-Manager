import { test, expect } from "@playwright/test";
const json = (b: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
async function preparar(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "e2e-fake-token");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 1, name: "Teste", role: "medico" }));
  });
  await page.route("**/api/collaborator/me", (r) => r.fulfill(json({ professional: { id: 1, name: "Teste", role: "medico" } })));
  await page.route("**/api/vitrine-contatos/*/contato", (r) => { (globalThis as any).__c = r.request().postData(); return r.fulfill(json({ ok: true })); });
  await page.route("**/api/vitrine-convites/*/status", (r) => { (globalThis as any).__s = r.request().postData(); return r.fulfill(json({ ok: true })); });
  await page.route(/\/api\/vitrine-contatos(\?.*)?$/, (r) => r.fulfill(json({ contatos: [{ id: 1, nome: "Ana Sintetica", email: "a@x.com", telefone: null, clinica: "Clinica X", especialidade: "Endocrino", volume_protocolos: null, necessidade: "Quero conhecer", contatado: false, criado_em: new Date().toISOString() }] })));
  await page.route(/\/api\/vitrine-convites(\?.*)?$/, (r) => r.fulfill(json({ convites: [{ id: 2, protocolo: "PXM-ABCD-EFGH", nome: "Bia Sintetica", email: "b@x.com", crm: "12345", uf: "SP", especialidade: "Clinica", cidade: "Sao Paulo", clinica: null, mensagem: null, status: "recebida", criado_em: new Date().toISOString() }] })));
  await page.route(/\/api\/vitrine-leads(\?.*)?$/, (r) => r.fulfill(json({ leads: [] })));
}
test("cliques: toggle e salvar etapa enviam o corpo certo", async ({ page }) => {
  await preparar(page);
  await page.goto("/interessados/candidaturas");
  const req1 = page.waitForRequest("**/api/vitrine-contatos/1/contato");
  await page.getByRole("switch").first().click();
  expect((await req1).postDataJSON()).toEqual({ contatado: true });
  await page.getByTestId("aba-convites").click();
  const sel = page.getByLabel("Etapa de PXM-ABCD-EFGH");
  const btn = page.getByRole("button", { name: "Salvar etapa" });
  const antes = await btn.boundingBox();
  await sel.selectOption("aprovada");
  const req2 = page.waitForRequest("**/api/vitrine-convites/2/status");
  await btn.click();
  expect((await req2).postDataJSON()).toEqual({ status: "aprovada" });
  expect(await btn.boundingBox()).toEqual(antes);
});
test("celular: sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await preparar(page);
  await page.goto("/interessados/convites");
  await expect(page.getByText("PXM-ABCD-EFGH")).toBeVisible();
  const larg = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(larg[0]).toBeLessThanOrEqual(larg[1]);
  await page.screenshot({ path: "test-results/interessados-celular.png" });
});

test("pre-cadastro: lista pendente e completo, 4 abas alinhadas no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await preparar(page);
  await page.route(/\/api\/onboarding\/pre-cadastros$/, (r) => r.fulfill(json({ clinicaNome: "X", itens: [
    { id: 7, nome: "Carla Sintetica", telefone: "11999990000", email: null, completoEm: null, faltam: ["E-mail", "Endereço"] },
    { id: 8, nome: "Davi Sintetico", telefone: "11999990001", email: "d@x.com", completoEm: new Date().toISOString(), faltam: [] },
  ] })));
  await page.goto("/interessados/pre-cadastros");
  await expect(page.getByText("Faltam: E-mail, Endereço")).toBeVisible();
  await expect(page.getByText("CADASTRO COMPLETO")).toBeVisible();
  const caixas = await Promise.all(["candidaturas", "convites", "demonstracoes", "pre-cadastros"].map((a) => page.getByTestId(`aba-${a}`).boundingBox()));
  expect(new Set(caixas.map((c) => c!.y)).size).toBe(1);
  const larg = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(larg[0]).toBeLessThanOrEqual(larg[1]);
  await page.screenshot({ path: "test-results/interessados-pre-cadastro.png" });
});
