import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Estudos reais com 3 IAs por data. A API é interceptada, mas o conteúdo é o REGISTRO REAL gravado no banco (fixture exportada do estudo 2 de 24/12/2026 e do estudo 1 que falhou).
 */
const ESTUDOS = JSON.parse(readFileSync("e2e/fixtures/estudos-reais-1924.json", "utf8"));
// PNG 1x1 cinza para as miniaturas
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+hc2rNAAAAABJRU5ErkJggg==", "base64");

async function preparar(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
  });
  const cliente = { id: 42, name: "Caio Henrique (ficha 1924)", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000", status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z" };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [{ id: 99001, nome: "TESTE VISUAL Odontologia", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/\/api\/odonto\/clientes\/42\/estudos-reais$/.test(pathname)) return json({ estudos: ESTUDOS });
    if (/\/api\/odonto\/exames\/\d+\/arquivo$/.test(pathname)) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}
test.describe.configure({ timeout: 120_000 });
for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test(`estudos com 3 IAs por data no ${nome}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await preparar(page);
    await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
    await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
    const modal = page.getByTestId("odonto-modal");
    await modal.getByRole("tab", { name: "Estudos com 3 IAs (por data)" }).click();
    const painel = modal.getByTestId("estudos-reais");
    await expect(painel).toBeVisible();
    await expect(painel.getByTestId("marcar-estudo-2")).toContainText("24/12/2026");
    await expect(painel.getByTestId("estudo-real-2")).toContainText("Consolidado");
    await expect(painel.getByTestId("estudo-real-2")).toContainText("Com ressalva");
    await expect(painel.getByTestId("estudo-real-2")).toContainText("cervical 0,30 mm");
    await expect(painel.getByTestId("estudo-real-2")).toContainText("não alinhado");
    // revisão derivada: sem nova IA, auditoria anterior vinculada à evidência antiga, oito posições com as ausentes declaradas
    const rev = painel.getByTestId("revisao-2");
    await expect(rev).toContainText("sem nova IA"); await rev.locator("summary").click();
    await expect(rev).toContainText("NÃO vale como auditoria desta revisão"); await expect(rev).toContainText("cor por RECEITA solicitada");
    await expect(rev.getByTestId("revisao-2-slots")).toContainText("STL3 projeto"); await expect(rev.getByTestId("revisao-2-slots")).toContainText("AUSENTE");
    await expect(rev.getByTestId("revisao-2-slots")).toContainText("GLB4 peça (lente)");
    // justificativa antiga da IA 2: aparece rotulada como NÃO VERIFICADO, nunca como prova
    await painel.getByTestId("estudo-real-2").getByText("Justificativa da IA 2 (projeto)").click();
    await expect(painel.getByTestId("justificativa-11")).toContainText("NÃO VERIFICADO");
    // comparação lado a lado: os dois estudos (24/12 consolidado e o que falhou) abrem juntos; desmarcar tira só o escolhido
    await expect(painel.getByTestId("estudo-real-1")).toContainText("Falhou");
    await page.screenshot({ path: `generated-artifacts/estudos-reais-${nome}.png` });
    await painel.getByTestId("marcar-estudo-1").click();
    await expect(painel.getByTestId("estudo-real-1")).toHaveCount(0);
    await expect(painel.getByTestId("estudo-real-2")).toHaveCount(1);
    await page.screenshot({ path: `generated-artifacts/estudos-reais-${nome}.png`, fullPage: false });
  });
}
