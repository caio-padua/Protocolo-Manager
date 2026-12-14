import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
// Vídeo real enviado pelo Dr. Caio, usado como referência no Estúdio Facial (API simulada; nada gravado em prontuário).
const VIDEO = "attached_assets/WhatsApp_Video_2026-12-12_at_20.35.01_1797261341553.mp4";
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1366, height: 900 } });
test("vídeo MP4 real vira referência, é guardado e toca", async ({ page }) => {
  const buf = readFileSync(VIDEO);
  let enviado = 0;
  await page.addInitScript(() => { localStorage.setItem("padcom_collab_token", "s"); localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "P", role: "admin" })); });
  const cliente = { id: 42, name: "Cliente Sintético", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000", status: "active", empresaId: 5, locationId: null, clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z" };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "P", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "o", especialidades: ["harmonizacao-orofacial-hof"] } } });
    if (/estudio-facial$/.test(pathname)) {
      if (route.request().method() === "POST") { enviado = route.request().postDataBuffer()!.length; return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: 1, slot: "referencia", vista: "unica", tipo: "video", mime: "video/mp4", nome: "v.mp4", tomadaEm: null, origem: "x", bytes: buf.length, sha256: "x" }) }); }
      return json({ arquivos: [] });
    }
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-hof").click({ timeout: 90_000 });
  await page.getByTestId("estudio-abas").getByRole("tab").nth(1).click();
  await page.getByTestId("input-referencia").setInputFiles(VIDEO);
  await expect(page.getByTestId("referencia-nome")).toContainText("vídeo MP4", { timeout: 30_000 });
  await expect(page.getByTestId("estudio-persistencia")).toContainText("Guardado com segurança");
  expect(enviado).toBeGreaterThan(buf.length);
  await page.getByTestId("estudio-abas").getByRole("tab").first().click();
  await page.getByTestId("estudio-painel-3").click();
  await page.getByTestId("estudio-conteudo-3").click();
  await page.getByTestId("estudio-c3-referencia").click();
  const v = page.getByTestId("estudio-area-3").locator("video");
  await expect(v).toBeVisible();
  const info = await v.evaluate(async (el: HTMLVideoElement) => { await new Promise((r) => { if (el.readyState >= 1) r(0); else { el.onloadedmetadata = () => r(0); el.onerror = () => r(1); setTimeout(() => r(2), 15000); } }); return { dur: el.duration, w: el.videoWidth, erro: el.error?.code ?? null }; });
  console.log("VIDEO", JSON.stringify(info));
  await page.screenshot({ path: "generated-artifacts/estudio-video-real.png" });
  expect(info.erro).toBeNull();
  expect(info.dur).toBeGreaterThan(40);
});
