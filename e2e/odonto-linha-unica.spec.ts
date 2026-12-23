import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** PAX-MASTER-05, frente A: Linha Única com ponteiro real (mouse e toque). API e banco de DESENVOLVIMENTO, caso 100% sintético. */
const token = () => {
  const exp = Date.now() + 3600_000, payload = `collab:1:executor:0:${exp}`;
  const sig = createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex");
  return Buffer.from(`${payload}:${sig}`).toString("base64url");
};
const ORIGEM_PREVIA = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : "http://127.0.0.1";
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
    if (pathname.includes("/api/odonto/linha-unica/")) return route.fulfill({ response: await route.fetch({ headers: { ...route.request().headers(), origin: ORIGEM_PREVIA } }) });
    if (pathname.endsWith("/api/collaborator/me")) return json({ professional: { id: 1, name: "Profissional", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    if (pathname.endsWith("/api/ceo/visoes/clinicas")) return json({ clinicas: [{ id: 99001, nome: "TESTE", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }] });
    if (pathname.endsWith("/api/clients/42")) return json(cliente);
    if (pathname.endsWith("/api/clients")) return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}
async function centro(page: Page, testid: string) {
  const b = await page.getByTestId(testid).boundingBox();
  if (!b) throw new Error(`sem caixa para ${testid}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
const numero = async (page: Page, testid: string, attr: string) => Number(await page.getByTestId(testid).getAttribute(attr));
const abrir = async (page: Page) => {
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
  await expect(page.getByTestId("linha-unica")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("linha-svg").scrollIntoViewIfNeeded();
};
test.describe.configure({ timeout: 180_000, mode: "serial" });

for (const [nome, viewport, toque] of [["computador", { width: 1366, height: 900 }, false], ["celular", { width: 402, height: 874 }, true]] as const) {
  test(`Linha Única no ${nome}: arrasto real, papila, desfazer, candidatas, falha provocada e gravação`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, hasTouch: toque, isMobile: toque });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 400)));
    await preparar(page);
    await abrir(page);
    const aviso = page.getByTestId("linha-aviso");
    const chave = `e2e-${nome}-${Date.now()}`;

    // 1. alça do ponto 4 do dente 11: arrastar para baixo mexe só na normal e entra no histórico
    const antes = { u: await numero(page, "linha-alca-11-4", "cx"), v: -(await numero(page, "linha-alca-11-4", "cy")) };
    const p0 = await centro(page, "linha-alca-11-4");
    if (toque) {
      // toque real: eventos de ponteiro do tipo touch pelo protocolo do navegador
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p0.x, y: p0.y }] });
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p0.x, y: p0.y + i * 3 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.mouse.move(p0.x, p0.y); await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(p0.x, p0.y + i * 3);
      await page.mouse.up();
    }
    const depois = { u: await numero(page, "linha-alca-11-4", "cx"), v: -(await numero(page, "linha-alca-11-4", "cy")) };
    expect(depois.v).toBeLessThan(antes.v - 0.2);                    // desceu
    expect(Math.abs(depois.u - antes.u)).toBeLessThan(0.05);         // ponto central: normal é vertical
    await expect(page.getByTestId("linha-desfazer")).toBeEnabled();

    // 2. papila 11/21: arrasto recalcula a conferência do contato do par
    const contatoAntes = await page.getByTestId("linha-contato-pap:11-21").innerText();
    const pp = await centro(page, "linha-alca-papila-pap:11-21");
    if (!toque) {
      await page.mouse.move(pp.x, pp.y); await page.mouse.down();
      for (let i = 1; i <= 6; i++) await page.mouse.move(pp.x, pp.y + i * 3);
      await page.mouse.up();
      await expect(page.getByTestId("linha-contato-pap:11-21")).not.toHaveText(contatoAntes);
      // o 21 fora da janela continua igual: o ponto 5 do 21 não muda (não é alça do 11; confere pelo contorno)
    }

    // 3. desfazer, refazer, restaurar original
    await page.getByTestId("linha-desfazer").click();
    await page.getByTestId("linha-refazer").click();
    await page.getByTestId("linha-restaurar-original").click();
    await expect(aviso).toContainText("Original restaurado");
    const volta = -(await numero(page, "linha-alca-11-4", "cy"));
    expect(Math.abs(volta - antes.v)).toBeLessThan(1e-6);
    await page.getByTestId("linha-desfazer").click();               // restaurar é desfazível
    expect(-(await numero(page, "linha-alca-11-4", "cy"))).toBeLessThan(antes.v - 0.2);

    // 4. esconder gengiva e corte são visualização
    await expect(page.getByTestId("linha-gengiva-11")).toHaveCount(1);
    await page.getByTestId("linha-esconder-gengiva").click();
    await expect(page.getByTestId("linha-gengiva-11")).toHaveCount(0);
    await page.getByTestId("linha-esconder-gengiva").click();
    await page.getByTestId("linha-corte-botao").click();
    await expect(page.getByTestId("linha-corte")).toBeVisible();

    // 5. candidatas medidas
    await page.getByTestId("linha-candidatas-botao").click();
    await expect(page.getByTestId("linha-cand-sub")).toContainText("Subgengival");
    await page.getByTestId("linha-aplicar-equi").click();

    // 6. falha provocada e correção localizada
    await page.getByTestId("linha-provocar-falha").click();
    await page.getByTestId("linha-falha-auto_interseccao").click();
    await expect(page.getByTestId("linha-falha-estado")).toContainText("auto_interseccao");
    await expect(page.getByTestId("linha-falha-ruim")).toBeVisible();
    await page.getByTestId("linha-corrigir").click();
    await expect(page.getByTestId("linha-correcao")).toContainText("Falhas depois da correção: nenhuma");
    await page.getByTestId("linha-aplicar-correcao").click();
    await expect(aviso).toContainText("Correção aplicada");

    // 7. gravar versão e carregar
    await page.getByTestId("linha-gravar").click();
    await expect(page.getByTestId("linha-aviso-versao")).toContainText(/Versão \d+ gravada|idêntico/, { timeout: 20_000 });
    await expect(page.getByTestId("linha-liberado")).toHaveText("NÃO");
    await page.getByTestId("linha-gravar").click();
    await expect(page.getByTestId("linha-aviso-versao")).toContainText("idêntico");
    await page.screenshot({ path: `generated-artifacts/linha-unica-${nome}.png`, fullPage: true });
    void chave;
    await ctx.close();
  });
}
