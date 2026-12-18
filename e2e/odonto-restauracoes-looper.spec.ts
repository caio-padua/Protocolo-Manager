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
test.describe.configure({ timeout: 240_000, mode: "serial" });
for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test(`Implante, lente e Paxter Looper no ${nome}`, async ({ page }) => {
    await page.setViewportSize(viewport); await preparar(page);
    const erros: string[] = [];
    page.on("pageerror", (e) => erros.push(String(e).slice(0, 300)));
    await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
    await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
    await expect(page.getByTestId("atlas-vista-pax")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("atlas-carregando")).toHaveCount(0, { timeout: 60_000 });
    // fundo branco puro por padrão
    await expect(page.getByTestId("atlas-vista-pax")).toHaveAttribute("data-fundo", "#ffffff");
    await page.getByTestId("projeto-ver-implante-lente").scrollIntoViewIfNeeded(); await page.getByTestId("projeto-ver-implante-lente").click();
    await page.waitForTimeout(4000);
    await expect(page.getByTestId("projeto-resumo")).toContainText("1 implantes, 1 lentes");
    await page.getByTestId("atlas-vista-pax").scrollIntoViewIfNeeded();
    await page.getByTestId("atlas-vista-pax").screenshot({ path: `generated-artifacts/restauracao-${nome}-1-implante-corte.png` });
    // lente do 11: com e sem no mesmo ângulo
    await page.getByTestId("projeto-dente").selectOption("11");
    await page.getByTestId("lente-sem").click(); await page.getByTestId("atlas-vista-pax").scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
    await page.getByTestId("atlas-vista-pax").scrollIntoViewIfNeeded();
    await page.getByTestId("atlas-vista-pax").screenshot({ path: `generated-artifacts/restauracao-${nome}-2-lente-desligada.png` });
    await page.getByTestId("lente-com").click(); await page.waitForTimeout(1500);
    await expect(page.getByTestId("lente-perfil")).toContainText("fechado");
    await page.getByTestId("atlas-vista-pax").screenshot({ path: `generated-artifacts/restauracao-${nome}-3-lente-ligada.png` });
    // comando natural
    await page.getByTestId("projeto-comando").fill("mostrar o 11 sem lente sem apagar o projeto"); await page.getByTestId("projeto-comando-ok").click();
    await expect(page.getByTestId("projeto-resp")).toContainText("projeto foi mantido");
    await expect(page.getByTestId("projeto-resumo")).toContainText("1 implantes");
    // peça isolada
    await page.getByTestId("projeto-dente").selectOption("16"); await page.getByTestId("projeto-iso").click(); await page.waitForTimeout(2500);
    await expect(page.getByTestId("atlas-vista-isolada")).toBeVisible();
    await page.getByTestId("atlas-vista-isolada").scrollIntoViewIfNeeded();
    await page.getByTestId("atlas-vista-isolada").screenshot({ path: `generated-artifacts/restauracao-${nome}-4-implante-isolado.png` });
    await page.getByTestId("projeto-parte-coroa").click(); await page.getByTestId("projeto-parte-pilar").click(); await page.waitForTimeout(800);
    await page.getByTestId("atlas-vista-isolada").screenshot({ path: `generated-artifacts/restauracao-${nome}-5-sem-coroa-sem-pilar.png` });
    await page.getByTestId("projeto-iso").click();
    // salvar e reabrir
    await page.getByTestId("projeto-salvar").click(); await expect(page.getByTestId("projeto-msg")).toContainText("salvo", { timeout: 20_000 });
    await page.getByTestId("projeto-retirar").click(); await expect(page.getByTestId("projeto-resumo")).toContainText("0 implantes");
    await page.getByTestId("projeto-abrir").click(); await expect(page.getByTestId("projeto-msg")).toContainText("reaberto", { timeout: 20_000 });
    await expect(page.getByTestId("projeto-resumo")).toContainText("1 implantes");
    // looper: seis luzes
    await page.getByTestId("atlas-vista-pax").scrollIntoViewIfNeeded();
    await page.getByTestId("looper-botao-a").click();
    await page.getByTestId("atlas-vista-pax").screenshot({ path: `generated-artifacts/restauracao-${nome}-6-seletor-luz.png` });
    await page.getByTestId("looper-modo-contraluz").click(); await expect(page.getByTestId("atlas-vista-pax")).toHaveAttribute("data-luz", "contraluz");
    await page.getByTestId("looper-modo-branco_clinico").click();
    if (nome === "computador") await page.getByTestId("looper-ajustes-a").click(); else await page.getByTestId("looper-ajustes-a").click();
    await page.getByTestId("looper-prancha-a").click(); await expect(page.getByTestId("prancha-a")).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(800);
    await page.getByTestId("atlas-vista-pax").screenshot({ path: `generated-artifacts/restauracao-${nome}-7-prancha-seis-luzes.png` });
    await expect(page.getByTestId("prancha-a").locator("img")).toHaveCount(6);
    console.log("ERROS", JSON.stringify(erros.slice(0, 5)));
    expect(erros).toEqual([]);
  });
}
