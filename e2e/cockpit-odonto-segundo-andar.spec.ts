import { expect, test, type Page } from "@playwright/test";

/**
 * Segundo andar odontológico do Cockpit. Sessão e API sintéticas, nenhum prontuário:
 * prova só a interface (três botões, submenus, ausência em Medicina, régua original e Imagens).
 */
const ROTULOS_REGUA = [
  "Prescrição", "Adesão & Medicações em Uso", "Injetáveis", "Implantes", "Exames", "Evolução",
  "Anamnese Prévia", "Documentos", "Protocolos", "Dieta e Treino", "Financeiro", "Cadastro", "Telegram",
];

async function preparar(page: Page, opcoes: { categoria: string; ceoComReferencia?: boolean }) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
  });
  const cliente = {
    id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  const clinicas = [{
    id: 99001, nome: "TESTE VISUAL Odontologia", status: "ATIVO", ativa: true,
    categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }],
  }];
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") {
      return json({ professional: {
        id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false,
        isPlatformOwner: Boolean(opcoes.ceoComReferencia), cpf: null, photoUrl: null, googleLinked: false,
        categoriaEmpresa: { slug: opcoes.categoria, nome: opcoes.categoria },
      } });
    }
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}

const abrir = (page: Page) => page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
test.describe.configure({ timeout: 120_000 });

for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test.describe(`segundo andar odontológico no ${nome}`, () => {
    test.use({ viewport });

    test("Odontologia: régua original intacta, três botões, submenus e modos", async ({ page }) => {
      await preparar(page, { categoria: "odontologia" });
      await abrir(page);
      const regua = page.locator(".cc-rail-list .cc-rail-item");
      await expect(regua).toHaveCount(13, { timeout: 90_000 });
      expect((await regua.allTextContents()).map((t) => t.replace(/^\d+/, "").trim())).toEqual(ROTULOS_REGUA);

      const andar = page.getByTestId("odonto-regua");
      await expect(andar.locator(".cc-odonto-botao")).toHaveCount(3);
      await expect(andar.locator(".cc-odonto-botao")).toHaveText(["Avaliação Odontológica", "Odontograma 3D", "Plano de Tratamento"]);
      // posição: abaixo da régua e acima do Espaço de Trabalho
      const yRegua = (await page.locator(".cc-rail").boundingBox())!.y;
      const yAndar = (await andar.boundingBox())!.y;
      const yEspaco = (await page.locator(".cc-workspace-bar").boundingBox())!.y;
      expect(yRegua).toBeLessThan(yAndar);
      expect(yAndar).toBeLessThan(yEspaco);

      await page.getByTestId("odonto-grupo-odontograma").click();
      await expect(page.locator(".cc-odonto-submenu .cc-odonto-sub")).toHaveText(
        ["Minha Arcada", "Dente Selecionado", "Implantes Dentários", "Estúdio de Lentes", "Marcação dos Dentes"]);
      await page.getByTestId("odonto-sub-estudio-lentes").click();
      const painel = page.locator('[data-odonto-painel="estudio-lentes"]');
      await expect(painel).toBeVisible();
      await expect(painel.getByTestId("odonto-indisponivel")).toContainText("INDISPONÍVEL NESTA ETAPA");
      await page.locator(".cc-panel:not([hidden]) [data-cockpit-tab]").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
      expect(await page.locator("[data-cockpit-section]:not([hidden])").count()).toBe(0);
      await page.screenshot({ path: `generated-artifacts/odonto-abas-${nome}.png` });

      await page.getByTestId("odonto-grupo-plano").click();
      await expect(page.locator(".cc-odonto-submenu .cc-odonto-sub")).toHaveText(
        ["Procedimentos e Prioridades", "Simulação de Sorriso e Gengiva", "Evolução por Dente", "Orçamento"]);
      await page.getByTestId("odonto-grupo-avaliacao").click();
      await expect(page.locator(".cc-odonto-submenu .cc-odonto-sub")).toHaveText(
        ["Anamnese Odontológica", "Exame Clínico", "Periodontia e Sondagem", "Medidas da Coroa"]);

      // ferramenta original reaparece ao clicar na régua
      await page.locator('.cc-rail-item[data-tool="exames"]').click();
      await expect(page.locator('[data-odonto-painel="estudio-lentes"]')).toBeHidden();
      await expect(page.locator('#cc-ferramenta-exames')).toBeVisible();

      // modos Telas e Ficha mostram as subtelas
      await page.getByRole("button", { name: /TELAS · TODAS ABERTAS/ }).click();
      await expect(page.locator("[data-odonto-section]:not([hidden])")).toHaveCount(13);
      await page.getByRole("button", { name: /FICHA CONTÍNUA/ }).click();
      await expect(page.locator("[data-odonto-section]:not([hidden])")).toHaveCount(13);
      await page.screenshot({ path: `generated-artifacts/odonto-ficha-${nome}.png` });
      await page.getByRole("button", { name: /^.*ABAS$/ }).first().click();
    });

    test("Odontologia: Imagens acrescenta quatro entradas sem upload", async ({ page }) => {
      await preparar(page, { categoria: "odontologia" });
      await abrir(page);
      await page.getByRole("button", { name: /IMAGENS/ }).click({ timeout: 90_000 });
      await expect(page.locator("#cc-imagem-cliente").getByText("Foto do cadastro")).toBeVisible();
      await expect(page.getByRole("button", { name: "Fotos de evolução" })).toBeVisible();
      await expect(page.locator('[data-testid^="odonto-imagem-"]')).toHaveText(
        ["Fotos Clínicas", "Radiografias", "Tomografia DICOM", "Escaneamentos STL"]);
      await page.getByTestId("odonto-imagem-tomografia-dicom").click();
      await expect(page.getByTestId("odonto-imagens").getByTestId("odonto-indisponivel")).toBeVisible();
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
    });

    test("Medicina: sem segundo andar e Imagens original", async ({ page }) => {
      await preparar(page, { categoria: "medicina" });
      await abrir(page);
      await expect(page.locator(".cc-rail-list .cc-rail-item")).toHaveCount(13, { timeout: 90_000 });
      await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
      await page.getByRole("button", { name: /IMAGENS/ }).click();
      await expect(page.getByRole("button", { name: "Fotos de evolução" })).toBeVisible();
      await expect(page.getByTestId("odonto-imagens")).toHaveCount(0);
    });

    test("CEO: prévia de Odontologia aparece e some ao voltar a CEO", async ({ page }) => {
      test.skip(nome === "celular", "O seletor Visões fica no menu lateral do computador.");
      await preparar(page, { categoria: "medicina", ceoComReferencia: true });
      await abrir(page);
      await expect(page.locator(".cc-rail-list .cc-rail-item")).toHaveCount(13, { timeout: 90_000 });
      await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
      await page.getByTestId("visoes-busca").click();
      await page.getByTestId("vitrine-visoes").getByRole("button", { name: "Odontologia", exact: true }).click();
      await page.getByTestId("clinica-foco-99001").click();
      await expect(page.getByTestId("odonto-regua")).toBeVisible();
      await page.getByTestId("odonto-grupo-plano").click();
      await page.getByTestId("odonto-sub-orcamento").click();
      await expect(page.locator('[data-odonto-painel="orcamento"]')).toBeVisible();
      await page.getByTestId("visoes-busca").click();
      await page.getByTestId("clinica-foco-todas").click();
      await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
      await expect(page.locator('[data-odonto-painel]')).toHaveCount(0);
    });
  });
}
