/**
 * Upload do PaxCare: ÁREA -> NATUREZA -> TIPO, "QUEM PODE VER" e painel LIBERAÇÃO POR CLÍNICA E ÁREA.
 * API simulada com dados SINTÉTICOS (o servidor é provado nos testes de Postgres). Nenhum paciente real.
 */
import { test, expect, type Page } from "@playwright/test";

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const t = (id: string, rotulo: string, natureza: string, pasta: string) => ({ id, rotulo, natureza, pasta });
const CATALOGO = {
  naturezas: [{ id: "exame", rotulo: "EXAME" }, { id: "laudo", rotulo: "LAUDO" }, { id: "documento", rotulo: "DOCUMENTO" }],
  areas: [
    { id: "medicina", rotulo: "Medicina", perfil: "medico", bloqueada: false, tipos: [t("exame_sangue", "Exame de sangue", "exame", "EXAMES"), t("laudo", "Laudo", "laudo", "LAUDOS"), t("receita", "Receita", "documento", "RECEITAS")] },
    { id: "odontologia", rotulo: "Odontologia", perfil: "odontologico", bloqueada: false, tipos: [t("radiografia", "Radiografia", "exame", "IMAGENS"), t("prescricao_odontologica", "Prescrição odontológica", "documento", "RECEITAS")] },
    { id: "psicologia", rotulo: "Psicologia", perfil: "medico", bloqueada: true, motivo: "Sigilo absoluto não existe nesta versão.", tipos: [] },
  ],
};
const CLINICAS = [{ empresaId: 5, nome: "Clínica Sintética Cinco", origem: true }, { empresaId: 6, nome: "Clínica Sintética Seis", origem: false }];

async function preparar(page: Page) {
  const puts: unknown[] = [];
  const uploads: string[] = [];
  let liberados = [{ empresaId: 5, area: "odontologia", natureza: "exame" }];
  await page.route("**/api/client-portal/**", async (r) => {
    const req = r.request(); const u = new URL(req.url()).pathname;
    if (u.endsWith("/client-portal/identify")) return r.fulfill(json({ id: 10, name: "Maria Sintética", cpf: null, token: "token-sintetico" }));
    if (u.endsWith("/cofre/catalogo")) return r.fulfill(json(CATALOGO));
    if (u.endsWith("/cofre/liberacao") && req.method() === "GET") return r.fulfill(json({ clinicas: CLINICAS, liberados }));
    if (u.endsWith("/cofre/liberacao") && req.method() === "PUT") {
      const b = req.postDataJSON(); puts.push(b);
      liberados = b.liberado ? [...liberados, { empresaId: b.empresaId, area: b.area, natureza: b.natureza }] : liberados.filter((l) => !(l.empresaId === b.empresaId && l.area === b.area && l.natureza === b.natureza));
      return r.fulfill(json({ ok: true }));
    }
    if (u.endsWith("/cofre/regra")) return r.fulfill(json({ rigor: "nome", origem: "padrao", assinado: true, termo: null }));
    if (u.endsWith("/cofre/conferir")) return r.fulfill(json({ resultado: { status: "confirmado", motivos: [], nomeNoArquivo: null, cpfNoArquivo: null, nascimentoNoArquivo: null }, regra: { rigor: "nome", origem: "padrao", assinado: true }, selo: "selo-sintetico", bloqueado: false, pdfsLidos: [] }));
    if (u.endsWith("/client-portal/upload")) { uploads.push(req.postData() ?? ""); return r.fulfill(json({ success: true, fileName: "x.pdf", exameDocumentoId: null, processamento: "nao_aplicavel", liberadoPara: [5] })); }
    return r.fulfill(json([]));
  });
  await page.route("**/api/area-paciente/**", (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u.endsWith("/pre-cadastro")) return r.fulfill(json({ exigido: false, completo: true, pendentes: [], valores: {} }));
    if (u.endsWith("/resumo")) return r.fulfill(json({ client: { name: "Maria Sintética" }, protocolsCount: 0, activeProtocolsCount: 0, totalSessions: 0, completedSessions: 0, nextSession: null }));
    return r.fulfill(json([]));
  });
  return { puts, uploads };
}
async function abrir(page: Page) {
  await page.goto("/area");
  await page.getByPlaceholder("000.000.000-00").fill("11144477735");
  await page.getByPlaceholder("DD/MM/AAAA").fill("01011980");
  await page.getByRole("button", { name: /ENTRAR|CONTINUAR|ACESSAR/i }).first().click();
  await page.locator("nav").getByRole("button", { name: /UPLOAD EXAMES/ }).click({ timeout: 20000 });
}

for (const vp of [{ nome: "celular", width: 390, height: 844 }, { nome: "desktop", width: 1280, height: 900 }]) {
  test.describe(`Cofre área/natureza/tipo — ${vp.nome}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("ÁREA, NATUREZA e TIPO em cascata; psicologia indisponível; envio leva área, natureza, selo e clínicas marcadas", async ({ page }) => {
      const { uploads } = await preparar(page);
      await abrir(page);
      const area = page.locator("#upload-cofre select").first();
      await expect(area).toBeVisible({ timeout: 20000 });
      await expect(area.locator("option", { hasText: "Psicologia" })).toBeDisabled();
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      // Os dois painéis usam a mesma faixa superior; "QUEM PODE VER" mora no painel de baixo.
      await expect(page.locator(".login-card-topbar")).toHaveCount(2);
      await expect(page.locator("#upload-cofre").getByText("QUEM PODE VER ESTE ENVIO")).toHaveCount(0);
      await expect(page.locator("#quem-pode-ver")).toBeVisible();
      await area.selectOption("medicina");
      await page.getByRole("button", { name: "DOCUMENTO", exact: true }).click();
      const tipo = page.locator("#upload-cofre select").nth(1);
      await expect(tipo.locator("option", { hasText: "RECEITA" })).toHaveCount(1);
      await expect(tipo.locator("option", { hasText: "EXAME DE SANGUE" })).toHaveCount(0);
      await tipo.selectOption("receita");
      const seis = page.getByLabel(/Clínica Sintética Seis/);
      await expect(page.getByLabel(/Clínica Sintética Cinco/)).toBeChecked();
      await expect(seis).not.toBeChecked();
      await seis.check();
      await page.locator("#upload-cofre input[type=file]").setInputFiles({ name: "receita.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 sintetico") });
      await expect(page.getByText("IDENTIDADE CONFIRMADA")).toBeVisible();
      await page.getByRole("button", { name: /ENVIAR ARQUIVO/ }).click();
      await expect.poll(() => uploads.length).toBe(1);
      const corpo = uploads[0];
      for (const campo of ['name="area"\r\n\r\nmedicina', 'name="natureza"\r\n\r\ndocumento', 'name="fileType"\r\n\r\nreceita', 'name="selo"\r\n\r\nselo-sintetico', 'name="libera"\r\n\r\n5,6']) expect(corpo).toContain(campo);
    });

    test("odontologia + exame abre a trilha odontológica e mostra QUEM PODE VER", async ({ page }) => {
      await preparar(page);
      await abrir(page);
      await page.locator("#upload-cofre select").first().selectOption("odontologia");
      await page.getByRole("button", { name: "EXAME", exact: true }).click();
      await expect(page.getByText("QUEM PODE VER ESTE ENVIO")).toBeVisible();
      await expect(page.getByText("PEDIDO DE EXAME")).toHaveCount(0);
      await expect(page.getByLabel(/Clínica Sintética Cinco/)).toBeChecked();
    });

    test("matriz de liberação: SIM/NÃO envia PUT por clínica, área e natureza", async ({ page }) => {
      const { puts } = await preparar(page);
      await abrir(page);
      const painel = page.locator("#liberacao-clinica-area");
      await expect(painel).toBeVisible({ timeout: 20000 });
      const odonto = painel.getByRole("button", { name: "Odontologia EXAME" });
      await expect(odonto).toHaveText("SIM");
      await odonto.click();
      await expect(odonto).toHaveText("NÃO");
      expect(puts[0]).toMatchObject({ empresaId: 5, area: "odontologia", natureza: "exame", liberado: false });
      await painel.getByRole("button", { name: "Clínica Sintética Seis" }).click();
      const med = painel.getByRole("button", { name: "Medicina LAUDO" });
      await expect(med).toHaveText("NÃO");
      await med.click();
      await expect(med).toHaveText("SIM");
      expect(puts[1]).toMatchObject({ empresaId: 6, area: "medicina", natureza: "laudo", liberado: true });
      await expect(painel.getByText("Psicologia")).toHaveCount(0);
      const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vis: window.innerWidth }));
      expect(l.doc).toBeLessThanOrEqual(l.vis + 1);
    });
  });
}
