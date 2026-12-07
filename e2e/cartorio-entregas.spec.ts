import { test, expect, type Page } from "@playwright/test";

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const item = (id: number, status: string, escopo: string | null, pacienteId = 501) => ({
  id, pacienteId, pacienteNome: `Cliente Sintético ${pacienteId}`, titulo: `Documento sintético ${id}`,
  status, escopo, tipoDoc: "RAS", criadoEm: "2026-12-01T15:00:00Z", enviadoEm: null,
  concluidoEm: null, provedorCodigo: null, envelopeId: null,
});
const itens = [
  item(1, "REJEITADO", "RAS_FAP_ENTREGA"),
  item(2, "EXPIRADO", "RAS_FAP_ENTREGA:IM"),
  item(3, "ASSINADO", "RAS_FAP_ENTREGA_IV"),
  item(4, "REJEITADO", "OUTRO"),
  item(5, "ENVIADO", null, 502),
];

async function abrir(page: Page, pid = 501) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "e2e-sintetico");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 1, name: "Operador Sintético", role: "admin" }));
  });
  await page.route("**/api/**", (r) => r.fulfill(json([])));
  await page.route("**/api/assinaturas/templates", (r) => r.fulfill(json({ templates: [] })));
  await page.route("**/api/assinaturas/clausulas", (r) => r.fulfill(json({ clausulas: [] })));
  await page.route("**/api/collaborator/me", (r) => r.fulfill(json({
    professional: { id: 1, name: "Operador Sintético", role: "admin" }, isPlatformOwner: true,
  })));
  await page.route("**/api/assinaturas/contexto/*", (r) => {
    const id = Number(r.request().url().split("/").pop());
    return r.fulfill(json({
      paciente: { id, nome: `Cliente Sintético ${id}`, cpf: null, telefone: null, email: null },
      clinica: { escoreTotal: 0, gradeGlobal: "", redFlag: false, doencas: [], sintomas: [], alarmes: [] },
      ultimaEnfermagem: null, ultimoRasEvolutivo: null, sessoes: { total: 0, protocolosAtivos: 0 }, tokensMesclagem: {},
    }));
  });
  await page.route("**/api/assinaturas/timeline*", (r) => {
    const id = Number(new URL(r.request().url()).searchParams.get("pacienteId"));
    return r.fulfill(json({ itens: id ? itens.filter((it) => it.pacienteId === id) : itens }));
  });
  await page.route("**/api/assinaturas/solicitacoes-entrega*", (r) => {
    const id = Number(new URL(r.request().url()).searchParams.get("pacienteId"));
    return r.fulfill(json({ cadernos: itens.filter((it) => it.pacienteId === id && it.escopo?.startsWith("RAS_FAP_ENTREGA")) }));
  });
  await page.goto(`/cartorio?pacienteId=${pid}`);
  await expect(page.getByTestId("cartorio-cliente-filtro")).toContainText(`Cliente Sintético ${pid}`);
}

test("filtra cliente e escopo e libera somente os dois reenvios elegíveis", async ({ page }) => {
  await abrir(page);
  await expect(page.getByText("Documento sintético 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Documento sintético 5", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Entrega de Protocolo", { exact: true }).filter({ visible: true })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Reenviar", exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Entregas de Protocolo", exact: true }).click();
  await expect(page.getByText("Documento sintético 4", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Documento sintético 3", { exact: true })).toBeVisible();
  let posts = 0;
  await page.route("**/api/assinaturas/1/reenviar", async (r) => {
    posts++;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await page.route("**/api/assinaturas/solicitacoes-entrega*", (read) => read.fulfill(json({
      cadernos: [...itens.slice(0, 3), item(6, "ENVIADO", "RAS_FAP_ENTREGA")],
    })));
    await r.fulfill(json({ solicitacaoId: 6, status: "ENVIADO", mock: true, links: [] }));
  });
  const reenviar = page.getByRole("button", { name: "Reenviar", exact: true }).first();
  await reenviar.click();
  await expect(reenviar).toBeDisabled();
  await expect(page.getByText("Reenvio em MODO TESTE (simulado)", { exact: true })).toBeVisible();
  await expect(page.getByText("Documento sintético 6", { exact: true })).toBeVisible();
  expect(posts).toBe(1);
});

test("falha de reenvio não mostra sucesso e permite recuperar leitura", async ({ page }) => {
  await abrir(page);
  await page.route("**/api/assinaturas/1/reenviar", (r) => r.fulfill(json({ error: "status_nao_reenviavel" }, 409)));
  await page.getByRole("button", { name: "Reenviar", exact: true }).first().click();
  await expect(page.getByText("O status mudou. Recarregue a lista antes de continuar.", { exact: true })).toBeVisible();
  await page.route("**/api/assinaturas/timeline*", (r) => r.fulfill(json({ error: "erro" }, 500)));
  await page.getByRole("button", { name: "Recarregar documentos" }).click();
  await expect(page.getByText("Falha ao carregar a linha do tempo.", { exact: true })).toBeVisible();
  await page.route("**/api/assinaturas/timeline*", (r) => r.fulfill(json({ itens: [] })));
  await page.getByRole("button", { name: "Recarregar documentos" }).click();
  await expect(page.getByText("Nenhum documento enviado ainda.", { exact: true })).toBeVisible();
});

test("trocar cliente descarta uma resposta atrasada de entregas", async ({ page }) => {
  await abrir(page);
  let liberar!: () => void;
  const pendente = new Promise<void>((resolve) => { liberar = resolve; });
  await page.route("**/api/assinaturas/solicitacoes-entrega*", async (r) => {
    const id = Number(new URL(r.request().url()).searchParams.get("pacienteId"));
    if (id === 501) await pendente;
    await r.fulfill(json({ cadernos: id === 501 ? [itens[0]] : [] }));
  });
  await page.route("**/api/clients*", (r) => r.fulfill(json([
    { id: 502, name: "Cliente Sintético 502", cpf: null, email: null, phone: null },
  ])));
  await page.getByRole("button", { name: "Entregas de Protocolo", exact: true }).click();
  await page.getByRole("button", { name: "Trocar", exact: true }).click();
  await page.getByPlaceholder("Buscar por nome ou CPF…").fill("Cliente");
  await page.getByRole("button", { name: "Cliente Sintético 502", exact: true }).click();
  await expect(page.getByTestId("cartorio-cliente-filtro")).toContainText("502");
  liberar();
  await expect(page.getByText("Nenhum caderno de entrega encontrado.", { exact: true })).toBeVisible();
  await expect(page.getByText("Documento sintético 1", { exact: true })).toHaveCount(0);
});

for (const mobile of [false, true]) for (const dark of [false, true]) {
  test(`layout ${mobile ? "celular" : "desktop"} ${dark ? "escuro" : "claro"}`, async ({ page }) => {
    await page.setViewportSize(mobile ? { width: 402, height: 874 } : { width: 1440, height: 900 });
    await abrir(page);
    await page.evaluate((escuro) => document.documentElement.classList.toggle("dark", escuro), dark);
    await page.getByRole("button", { name: "Entregas de Protocolo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Reenviar", exact: true })).toHaveCount(2);
    const section = page.getByRole("heading", { name: "Linha do tempo" }).locator("..").locator("..");
    const box = await section.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(mobile ? 402 : 1440);
    await page.screenshot({ path: `/tmp/cartorio-${mobile ? "mobile" : "desktop"}-${dark ? "dark" : "light"}.png` });
  });
}
