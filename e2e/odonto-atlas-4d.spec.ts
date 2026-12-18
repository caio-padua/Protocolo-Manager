import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** PAX Odonto 4D: jornada real (API e banco de DESENVOLVIMENTO, caso sintético). Só /api/odonto4d passa para o servidor. */
const token = () => {
  const exp = Date.now() + 3600_000, payload = `collab:1:executor:0:${exp}`;
  const sig = createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex");
  return Buffer.from(`${payload}:${sig}`).toString("base64url");
};
async function preparar(page: Page) {
  const t = token();
  await page.addInitScript((tk) => {
    localStorage.setItem("padcom_collab_token", tk);
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 1, name: "Profissional", role: "executor" }));
  }, t);
  const cliente = { id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000", status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null, clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z" };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (pathname.includes("/api/odonto4d/") || pathname.includes("/api/odonto/atlas/")) return route.fallback();
    if (pathname.endsWith("/api/collaborator/me")) return json({ professional: { id: 1, name: "Profissional", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    if (pathname.endsWith("/api/ceo/visoes/clinicas")) return json({ clinicas: [{ id: 99001, nome: "TESTE", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }] });
    if (pathname.endsWith("/api/clients/42")) return json(cliente);
    if (pathname.endsWith("/api/clients")) return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}
test.describe.configure({ timeout: 420_000, mode: "serial" });
for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test(`Atlas 4D no ${nome}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await preparar(page);
    const erros: string[] = [];
    page.on("pageerror", (e) => erros.push(String(e).slice(0, 300)));
    page.on("console", (m) => { if (m.type() === "error") erros.push(m.text().slice(0, 300)); });
    const baixados: string[] = [];
    page.on("response", (r) => { if (r.url().includes("/api/odonto/atlas/modelo/")) baixados.push(`${r.status()} ${r.url().split("/").pop()}`); });
    await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
    await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
    // 1) primeiro acesso, sem exame: atlas visível sozinho
    await expect(page.getByTestId("vitrine-atlas")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("atlas-vista-pax")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("atlas-carregando")).toHaveCount(0, { timeout: 60_000 });
    await page.waitForTimeout(2500);
    await expect(page.getByTestId("vitrine").getByText("INDISPONÍVEL NESTA ETAPA")).toHaveCount(0);
    await expect(page.getByTestId("odonto-modal").getByText("PROTÓTIPO DE INTERFACE")).toHaveCount(0);
    await page.screenshot({ path: `generated-artifacts/atlas-${nome}-1-primeiro-acesso.png` });
    // 2) comparar
    await page.getByTestId("atlas-modo-comparar").scrollIntoViewIfNeeded(); await page.getByTestId("atlas-modo-comparar").click();
    await expect(page.getByTestId("atlas-vista-original")).toBeVisible(); await expect(page.getByTestId("atlas-vista-pax")).toBeVisible();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `generated-artifacts/atlas-${nome}-2-comparar.png` });
    // 3) inferior, dente 36, isolar, corte
    await page.getByTestId("atlas-modo-pax").click(); await page.getByTestId("atlas-parte-inferior").click();
    await page.getByTestId("atlas-dente").selectOption("36"); await page.getByTestId("atlas-espelhar").click();
    await expect(page.getByTestId("atlas-dente")).toHaveValue("46");
    await page.getByTestId("atlas-corte-eixo").selectOption("sagital");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `generated-artifacts/atlas-${nome}-3-inferior-46-corte.png` });
    // 4) salvar e reabrir sem deslocamento
    await page.getByTestId("atlas-salvar").click();
    await page.getByTestId("atlas-padrao").click();
    await expect(page.getByTestId("atlas-dente")).toHaveValue("");
    await page.getByTestId("atlas-reabrir").click();
    await expect(page.getByTestId("atlas-dente")).toHaveValue("46");
    await expect(page.getByTestId("atlas-corte-eixo")).toHaveValue("sagital");
    await expect(page.getByTestId("atlas-aviso")).toContainText("reaberto");
    console.log("MODELOS", JSON.stringify(baixados)); console.log("ERROS", JSON.stringify(erros.slice(0, 5)));
    expect(baixados.every((b) => b.startsWith("200"))).toBe(true);
  });
}
test("entrada direta /atlas-4d", async ({ page }) => {
  await preparar(page);
  await page.goto("/atlas-4d", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("atlas-pagina")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("atlas-vista-pax")).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: "generated-artifacts/atlas-direto.png" });
});
