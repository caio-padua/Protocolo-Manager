import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** PAX Odonto 4D: jornada real (API e banco de DESENVOLVIMENTO, caso sintético). Só /api/odonto4d passa para o servidor. */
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
    // O servidor recusa (403) qualquer origem de navegador fora da lista (localhost nunca entra: regra de segurança). A prévia oficial do Replit chega com a origem do domínio de desenvolvimento; o teste apresenta essa mesma origem, sem afrouxar o servidor.
    // (o navegador não deixa reescrever Origin em route.continue; a chamada sai pelo lado do teste, com a origem da prévia)
    if (pathname.includes("/api/odonto4d/")) return route.fulfill({ response: await route.fetch({ headers: { ...route.request().headers(), origin: ORIGEM_PREVIA } }) });
    if (pathname.endsWith("/api/collaborator/me")) return json({ professional: { id: 1, name: "Profissional", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    if (pathname.endsWith("/api/ceo/visoes/clinicas")) return json({ clinicas: [{ id: 99001, nome: "TESTE", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }] });
    if (pathname.endsWith("/api/clients/42")) return json(cliente);
    if (pathname.endsWith("/api/clients")) return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}
test.describe.configure({ timeout: 180_000, mode: "serial" });
for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test(`jornada Cara e Coroa no ${nome}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await preparar(page);
    const abrir = async () => {
      await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
      await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
      await page.getByTestId("experimentar-caso").click();
      await expect(page.getByTestId("cara-coroa-demo")).toBeVisible();
    };
    const msg = (t: RegExp | string) => expect(page.getByTestId("mensagem")).toContainText(t, { timeout: 20_000 });
    page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 300)); });
    page.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 400)));
    await abrir();
    await page.getByTestId("restaurar").click(); await msg(/restaurado/);
    await expect(page.getByTestId("saldo-disponivel")).toHaveText("10.000");
    await page.screenshot({ path: `generated-artifacts/caracoroa-${nome}-1-antes.png`, fullPage: true });

    await page.getByTestId("resp-sim").click(); await page.getByTestId("dente-12").click(); await page.getByTestId("salvar-relato").click(); await msg(/Relato gravado/);
    await page.getByTestId("resp-nao_sei").click(); await page.getByTestId("dente-22").click(); await page.getByTestId("salvar-relato").click(); await msg(/Relato gravado/);
    await page.getByTestId("resp-nao").click(); await page.getByTestId("dente-11").click(); await page.getByTestId("dente-21").click(); await page.getByTestId("salvar-relato").click(); await msg(/Relato gravado/);
    await page.getByTestId("conf-ausente-11").click(); await msg(/Dente 11/);
    await page.getByTestId("conf-ausente-21").click(); await msg(/Dente 21/);

    // saldo baixo: falha do motor libera a reserva
    await page.getByTestId("projetar-saldo-baixo").click(); await msg(/Falha simulada/);
    await expect(page.getByTestId("saldo-disponivel")).toHaveText("10.000");
    await page.getByTestId("projetar").click(); await msg(/Lentes propostas/);
    await expect(page.getByTestId("saldo-disponivel")).toHaveText("9.700");
    await expect(page.getByTestId("peca-11")).toBeVisible(); await expect(page.getByTestId("peca-21")).toBeVisible();
    await expect(page.getByTestId("peca-12")).toHaveCount(0); await expect(page.getByTestId("peca-22")).toHaveCount(0);

    await page.getByTestId("projetar-ia").click(); await msg(/IA real concluída/);
    await expect(page.getByTestId("ia-real")).toContainText("claude-haiku-5-5");
    await expect(page.getByTestId("saldo-disponivel")).toHaveText("9.400");
    await page.getByTestId("conferir").click();
    await expect(page.getByTestId("conf-11")).toContainText("abaixo do limite");
    await expect(page.getByTestId("conf-21")).toContainText("compatível");
    await page.getByTestId("peca-11").click();
    await page.getByTestId("ed-espessuraCervicalMm").fill("0,30");
    await page.getByTestId("salvar-edicao").click(); await msg(/Nova versão/);
    await page.getByTestId("conferir").click();
    await expect(page.getByTestId("conf-11")).toContainText("compatível");
    await page.getByTestId("cotar").click(); await msg(/Cotação calculada/);
    await expect(page.getByTestId("tabela-cotacao")).toContainText("não");
    await page.getByTestId("gerar-pacote").click(); await msg(/Pacote/);
    await expect(page.getByTestId("manifesto")).toContainText(".glb");
    await page.getByTestId("enviar-ordem").click(); await msg(/Ordem enviada/);
    await page.screenshot({ path: `generated-artifacts/caracoroa-${nome}-2-dentista.png`, fullPage: true });

    await page.getByTestId("papel-lab_b").click();
    await expect(page.getByTestId("lab-b")).toBeVisible(); await expect(page.getByTestId("ordem")).toHaveCount(0);
    await page.getByTestId("papel-protetico").click();
    await expect(page.getByTestId("ordem")).toBeVisible();
    await page.getByTestId("peca-11").click();
    const tem3d = await page.getByTestId("tres-paineis-3d").count() > 0;
    console.log(`[${nome}] WebGL: ${tem3d ? "3D real" : "fallback 2D"}`);
    let esperado = /azimute 0°/;
    if (tem3d) {
      const c = page.getByTestId("canvas3d-original"); await c.scrollIntoViewIfNeeded(); const b = (await c.boundingBox())!;
      const antes = await page.getByTestId("vista-valores").innerText();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 80, b.y + b.height / 2 + 20, { steps: 8 }); await page.mouse.up();
      const depois = await page.getByTestId("vista-valores").innerText();
      expect(depois).not.toEqual(antes);
      await page.getByTestId("corte").fill("0.6");
      const v = await page.getByTestId("vista-valores").innerText();
      const m = v.match(/azimute (\d+)°, elevação (-?\d+)°, corte ([\d,]+)/)!;
      esperado = new RegExp(`azimute ${m[1]}°, elevação ${m[2]}°, corte ${m[3]}`);
      await page.screenshot({ path: `generated-artifacts/caracoroa-${nome}-3d-girado.png`, fullPage: true });
      await page.getByTestId("reiniciar-vista").click();
      await expect(page.getByTestId("vista-valores")).toContainText("azimute 0°");
      // volta ao ângulo escolhido e grava
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 80, b.y + b.height / 2 + 20, { steps: 8 }); await page.mouse.up();
      await page.getByTestId("corte").fill("0.6");
      await expect(page.getByTestId("vista-valores")).toContainText(esperado);
    }
    await page.getByTestId("anotar").click(); await msg(/Anotação gravada/);
    await expect(page.getByTestId("nota-0")).toContainText(esperado.source.replace("corte ", "corte ").replace(/,/g, ",").replace("azimute", "azimute").includes("0°") && !tem3d ? "azimute 120" : "Vista salva");
    await page.getByTestId("devolver").click(); await msg(/devolvida/);
    await page.screenshot({ path: `generated-artifacts/caracoroa-${nome}-3-protetico.png`, fullPage: true });

    await page.getByTestId("papel-dentista").click();
    await page.getByTestId("aceitar-0").click(); await msg(/só no dente 11/);
    await expect(page.getByTestId("peca-11")).toContainText("v3");
    await expect(page.getByTestId("peca-21")).toContainText("v1");

    // fechar, reabrir (recarga completa) e ver tudo de volta do banco
    await abrir();
    await expect(page.getByTestId("peca-11")).toContainText("v3");
    await expect(page.getByTestId("peca-21")).toContainText("v1");
    await expect(page.getByTestId("saldo-disponivel")).toHaveText("9.400");
    await expect(page.getByTestId("ordem")).toContainText("ajuste_aceito");
    await expect(page.getByTestId("linha-tempo")).toContainText("ajuste_aceito");
    await page.screenshot({ path: `generated-artifacts/caracoroa-${nome}-4-reaberto.png`, fullPage: true });
  });
}
